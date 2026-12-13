/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コンカレへの同時投稿の待ちと送り直し、写しの削除の待ち（設計書 6.8）。
// 待ちは送った記録（ConcrntOperation の type 'crosspost'。段を持たない）として端末に残し、
// 実際に送るのは ConcrntService.publish（その投稿の記録は publish が作る）。鍵と時刻は最初に決めたものを毎回使うので、
// 届いていたものを送り直しても写しは 1 つになる。写しの削除の待ちは Hataskey のサーバーの対応（hata/concrnt/copies/*）にある。
import { computed, reactive } from 'vue';
import * as Misskey from 'cherrypick-js';
import { forgetConcrntCopy } from './copy-cache.js';
import { concrntOwnPostProfile } from './post-key.js';
import { concrntState, initializeConcrnt, recheckConcrnt, runConcrntAction, withConcrntQueueStore } from './runtime.js';
import { isConcrntUploadableImage } from './crosspost.js';
import type { ConcrntCrosspostPlan } from './crosspost.js';
import type { ConcrntService } from './service.js';
import type { ConcrntCrosspostTarget, ConcrntMedia, ConcrntOperation, ConcrntPublishResult } from './types.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';

export type { ConcrntCrosspostTarget } from './types.js';

const queueCopy = i18n.ts._hata._concrnt._queue;

/** 同時投稿の待ちを諦めるまでの時間（最初に送れなかったときから）。写しの削除は諦めない。 */
export const CONCRNT_CROSSPOST_GIVE_UP_MS = 24 * 60 * 60 * 1000;

const QUEUE_LOCK = 'hataskey-concrnt-queue';
/** navigator.locks が無いときの「送っている」印の期限。送っている間は、この 3 分の 1 ごとに延ばす。 */
const SENDER_MARK_MS = 60 * 1000;
/** ドライブの画像を読むときの上限（答えが来ないまま、送るタブの印を持ち続けないように）。 */
const IMAGE_FETCH_TIMEOUT_MS = 30 * 1000;
/** 次に起きるまでのいちばん短い間（同じ失敗で、すぐ起き直し続けないように）。 */
const MIN_WAKE_MS = 1000;
const BUSY = Symbol('busy');

/** 送り直しの間隔。30 秒から 1.5 倍ずつ延ばし、10 分で頭打ち。attempts はそれまでに送れなかった回数から 1 を引いたもの（1 回目のあとは 0）。 */
export function nextConcrntRetryDelay(attempts: number): number {
	return Math.min(30000 * 1.5 ** attempts, 600000);
}

export type ConcrntQueueCopy = Misskey.entities.HataConcrntCopiesPendingResponse[number];

/** Hataskey のサーバーの写しの対応のうち、消す待ちと「ノートが消えた」の行（つないでいる端末が開いたときに取る）。 */
export const concrntQueueState = reactive({
	owner: null as string | null,
	copies: [] as ConcrntQueueCopy[],
});

/**
 * 2 段目の札と送った記録の板が使う件数。いまつないでいるアカウントのものだけを数える。
 * failed には、送れなかった・結果が分からない・送ったあとで対応を記録できなかった（partial）ものを数える。
 */
export const concrntQueueSummary = computed(() => {
	const ccid = concrntState.connection?.ccid;
	const crossposts = concrntState.operations.filter(operation => operation.type === 'crosspost');
	const copies = ccid && concrntQueueState.owner === concrntState.currentOwner ? concrntQueueState.copies.filter(item => item.ccid === ccid) : [];
	return {
		waiting: crossposts.filter(operation => operation.status === 'waiting').length,
		failed: crossposts.filter(operation => operation.status === 'failed' || operation.status === 'unknown' || operation.status === 'partial').length,
		deleting: copies.filter(item => item.state === 'delete-requested').length,
		noteDeleted: copies.filter(item => item.state === 'sent' && item.noteDeleted).length,
	};
});

/** 2 段目の札（と送信履歴の札）に出す数。待ち・送れなかった・削除待ち・Hataskey で削除されたノートの投稿・確かめられていないほかの操作の合計。0 なら札を出さない。 */
export const concrntQueueBadgeCount = computed(() => {
	const { waiting, failed, deleting, noteDeleted } = concrntQueueSummary.value;
	// 同時投稿に属する投稿の記録（送ってみたもの）は同時投稿の行で数えているので、重ねて数えない。それ以外の確かめられていない操作（投稿・リアクション・リストなど）は従来どおり数える。
	// 数えられている同時投稿（待ち・送れなかった・結果不明・一部完了）に属するものだけ。取り消したものに属する未確認の投稿は、それ自体を数える。
	const counted = new Set(['waiting', 'failed', 'unknown', 'partial']);
	const owned = new Set(concrntState.operations.flatMap(operation => operation.type === 'crosspost' && counted.has(operation.status) ? [...(operation.crosspost?.operationIds ?? []), ...(operation.crosspost?.operationId ? [operation.crosspost.operationId] : [])] : []));
	const others = concrntState.operations.filter(operation => operation.type !== 'crosspost' && (operation.status === 'unknown' || operation.status === 'partial') && !owned.has(operation.id)).length;
	return waiting + failed + deleting + noteDeleted + others;
});

/**
 * 自動で消してよい写しか。いまつないでいるアカウントの、同時投稿の投稿の鍵だけ（Hataskey のサーバーの行が偽でも、
 * プロフィール・リスト・ほかの人の記録などを、利用者の鍵で署名して消さない）。
 */
function ownCopy(copy: Pick<ConcrntQueueCopy, 'ccid' | 'messageUri'>): boolean {
	const ccid = concrntState.connection?.ccid;
	return !!ccid && copy.ccid === ccid && concrntOwnPostProfile(ccid, copy.messageUri) != null;
}

/** 待ちの仕組みが自動で消す写し（つないでいるアカウントの投稿の鍵で、削除を断られて止めていないもの）。 */
function autoDeletable(copy: ConcrntQueueCopy): boolean {
	return copy.state === 'delete-requested' && ownCopy(copy) && !concrntCopyDeleteRefused(copy.messageUri);
}

/**
 * 記録に添える一言。いまのつなぎと違うアカウントの写しは署名できないので送らない（「別のアカウントの投稿」）。
 * 同時投稿の投稿の鍵でない写しは削除しない（「同時投稿した投稿ではないため削除できません」）。削除を断られて止めた写しには、その理由を出す。
 */
export function concrntCopyNote(copy: Pick<ConcrntQueueCopy, 'ccid' | 'messageUri'>): string | null {
	if (!concrntState.connection) return null;
	if (copy.ccid !== concrntState.connection.ccid) return queueCopy.otherAccount;
	if (!ownCopy(copy)) return queueCopy.notOwnPost;
	return concrntCopyDeleteRefused(copy.messageUri) ? queueCopy.deleteRefused : null;
}

/**
 * 1 回の結果。sent はいま送れた（トーストを出す）。recorded・recordPending・unrecorded は、送れたあとの対応を書いた・書けず次に回す・書けなかった
 * （どれも前の回に送れていたもので、トーストを出し直さない）。
 */
type Outcome = 'sent' | 'recorded' | 'recordPending' | 'unrecorded' | 'waiting' | 'failed' | 'cancelled';
type Crosspost = NonNullable<ConcrntOperation['crosspost']>;
type Images = { file: File; comment: string | null; sensitive: boolean }[];

function uuid(): string {
	return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const tab = uuid();
let timer: ReturnType<typeof setTimeout> | undefined;
let chain: Promise<unknown> = Promise.resolve();
let queuedKick: { force: boolean; promise: Promise<void> } | null = null;
/** 写しの削除が続けて残った回数と、次に送ってよい時刻（このタブだけ。消せたら戻す）。 */
let deleteAttempts = 0;
let deleteNotBefore = 0;
/** 回そのもの（保存の読み書きなど）が続けて失敗した回数（このタブだけ）。保存が壊れていても、すぐ起き直し続けない。 */
let kickFailures = 0;
/** 1 件の送りが投げた（保存に書けないなど）ときの、その件の失敗の回数と次に試してよい時刻（このタブだけ）。 */
const itemFailures = new Map<string, number>();
const itemNotBefore = new Map<string, number>();

function itemFailed(id: string): void {
	const count = (itemFailures.get(id) ?? 0) + 1;
	itemFailures.set(id, count);
	itemNotBefore.set(id, Date.now() + nextConcrntRetryDelay(count - 1));
}

function itemSucceeded(id: string): void {
	itemFailures.delete(id);
	itemNotBefore.delete(id);
}

/** このタブの中で、待ちの仕事を 1 つずつ行う。 */
function serial<T>(work: () => Promise<T>): Promise<T> {
	const next = chain.then(work, work);
	chain = next.catch(() => undefined);
	return next;
}

/**
 * タブを何枚開いていても送るのは 1 枚。wait なら空くまで待つ（いま投稿した 1 件を送るとき）。
 * stillSender は、いまも送るタブかを返す（navigator.locks が無いときは印を延ばして確かめる）。
 */
async function withSender<T>(wait: boolean, work: (stillSender: () => Promise<boolean>) => Promise<T>): Promise<T | typeof BUSY> {
	const locks = globalThis.navigator?.locks;
	if (locks) {
		return locks.request(QUEUE_LOCK, wait ? {} : { ifAvailable: true }, async lock => lock ? work(async () => true) : BUSY);
	}
	// navigator.locks が無いブラウザは、端末の保存（HataskeyConcrnt/private）に期限つきの印を置く。
	const claim = () => withConcrntQueueStore((store, account) => store.claimQueueSender(account, tab, Date.now(), SENDER_MARK_MS)).catch(() => false);
	if (!await claim()) return BUSY;
	let lost = false;
	// 1 件の送り（読み直し・画像・送信）が印の期限より長くかかっても、ほかのタブに取られないよう、送っている間は延ばし続ける。
	const heartbeat = globalThis.setInterval(() => {
		void claim().then(claimed => { if (!claimed) lost = true; });
	}, SENDER_MARK_MS / 3);
	try {
		return await work(async () => !lost && await claim());
	} finally {
		globalThis.clearInterval(heartbeat);
		await withConcrntQueueStore((store, account) => store.releaseQueueSender(account, tab)).catch(() => undefined);
	}
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String((error as { message?: unknown } | null)?.message ?? error);
}

function aborted(error: unknown): boolean {
	return (error as { name?: string } | null)?.name === 'AbortError' || (error as { code?: string } | null)?.code === 'aborted';
}

async function isOffline(error: unknown): Promise<boolean> {
	if (aborted(error) || concrntState.status !== 'connected') return true;
	const { isConcrntOffline } = await import('./service.js');
	return isConcrntOffline(error);
}

function apiCode(error: unknown): string | undefined {
	return (error as { code?: unknown } | null)?.code as string | undefined;
}

function change(id: string, update: (operation: ConcrntOperation) => ConcrntOperation | undefined): Promise<ConcrntOperation> {
	return withConcrntQueueStore((store, account, ccid) => store.changeOperation(account, ccid, id, previous => previous ? update(previous) : undefined));
}

function loadAll(): Promise<ConcrntOperation[]> {
	return withConcrntQueueStore((store, account, ccid) => store.loadOperations(account, ccid));
}

async function readWrapper(id: string): Promise<ConcrntOperation | undefined> {
	return (await loadAll()).find(operation => operation.id === id);
}

function patch(operation: ConcrntOperation, status: ConcrntOperation['status'], crosspost: Partial<Crosspost>, error?: string): ConcrntOperation {
	const next: ConcrntOperation = { ...operation, status, crosspost: { ...operation.crosspost!, ...crosspost } };
	if (error) next.error = error;
	else delete next.error;
	return next;
}

/** concrntState の値は Vue の reactive（Proxy）なので、structuredClone できない。送った記録は JSON の値だけ。 */
function plain(operation: ConcrntOperation): ConcrntOperation {
	return JSON.parse(JSON.stringify(operation)) as ConcrntOperation;
}

function giveUpAt(crosspost: Crosspost): number | undefined {
	return crosspost.firstFailedAt ? Date.parse(crosspost.firstFailedAt) + CONCRNT_CROSSPOST_GIVE_UP_MS : undefined;
}

/** 次に試す時刻（送れなかった回数で延ばす）。送れた投稿の対応を書くだけのときは諦めないので、24 時間で止めない。 */
function backoff(crosspost: Crosspost, now: number): Pick<Crosspost, 'firstFailedAt' | 'attempts' | 'nextAttemptAt'> {
	const firstFailedAt = crosspost.firstFailedAt ?? new Date(now).toISOString();
	let next = now + nextConcrntRetryDelay(crosspost.attempts);
	// 諦める時刻ちょうどにも 1 回起きる（間隔が延びて 24 時間を越えて待たないように）。
	if (!crosspost.messageUri) next = Math.min(next, Date.parse(firstFailedAt) + CONCRNT_CROSSPOST_GIVE_UP_MS);
	return { firstFailedAt, attempts: crosspost.attempts + 1, nextAttemptAt: new Date(next).toISOString() };
}

/** 待ちのまま次に回す。最初に送れなかったときから 24 時間を過ぎたら諦める。extra は一緒に控える欄（送ってみた投稿の記録の id など）。 */
function postpone(id: string, extra: Partial<Crosspost> = {}): Promise<Outcome> {
	const now = Date.now();
	return change(id, operation => {
		if (operation.status !== 'waiting') return undefined;
		const crosspost = { ...operation.crosspost!, ...extra };
		const limit = giveUpAt(crosspost);
		if (!crosspost.messageUri && limit !== undefined && now >= limit) return patch(operation, 'failed', { ...extra, cancelReason: 'expired' });
		return patch(operation, 'waiting', { ...extra, ...backoff(crosspost, now) }, operation.error);
	}).then(outcomeOf);
}

function settle(id: string, status: 'failed' | 'cancelled' | 'unknown', crosspost: Partial<Crosspost>, error?: string): Promise<Outcome> {
	return change(id, operation => operation.status === 'waiting' ? patch(operation, status, crosspost, error) : undefined).then(outcomeOf);
}

function outcomeOf(operation: ConcrntOperation | undefined): Outcome {
	switch (operation?.status) {
		case 'complete': return 'recorded';
		case 'partial': return 'unrecorded';
		case 'waiting': return operation.crosspost?.messageUri ? 'recordPending' : 'waiting';
		case 'cancelled': case undefined: return 'cancelled';
		default: return 'failed';
	}
}

function attemptIds(crosspost: Crosspost, operationId: string): Pick<Crosspost, 'operationId' | 'operationIds'> {
	return { operationId, operationIds: [...new Set([...(crosspost.operationIds ?? []), operationId])] };
}

function noteChanged(note: Misskey.entities.Note, crosspost: Crosspost): boolean {
	// 送らないノートの決まり（crosspost.ts の planConcrntCrosspost）のうち、あとから変わりうるものをもう一度当てる。
	// 削除の予約が付いたノートも送らない（裁定 P16。編集で付いたときも）。
	return note.cw != null || note.visibility !== 'public' || note.localOnly === true || note.channelId != null || note.deleteAt != null || (note.updatedAt ?? null) !== crosspost.noteUpdatedAt;
}

/**
 * 送れた投稿の写しの対応を Hataskey のサーバーに書く。書けなかった（通信）ときは、送り直さずに対応だけを次に回す（諦めない）。
 * ノートが消えた・送れないノートになった・別の写しが記録されていたときは、送った投稿を「対応を記録できなかった投稿」（partial）として残す。
 * 自動では消さない（Hataskey のみ削除を選んだ人の意思とぶつかりうる。裁定 P14）。送信履歴から deleteUnrecordedConcrntCopy で削除できる。
 */
async function recordCopy(operation: ConcrntOperation): Promise<Outcome> {
	const crosspost = operation.crosspost!;
	try {
		await misskeyApi('hata/concrnt/copies/create', {
			noteId: crosspost.noteId, ccid: operation.ccid, domain: operation.domain, profile: crosspost.target.profile,
			messageUri: crosspost.messageUri!, mediaUris: crosspost.mediaUris ?? [],
		});
		forgetConcrntCopy(crosspost.noteId); // 旗鯖fork: 写しができたので、メニューの「無い」の控えを捨てる
	} catch (error) {
		const code = apiCode(error);
		if (code === 'NO_SUCH_NOTE' || code === 'NOT_CROSSPOSTABLE' || code === 'CONFLICT') {
			return change(operation.id, previous => previous.status === 'waiting' ? patch(previous, 'partial', { copyNotRecorded: true }, queueCopy.copyNotRecorded) : undefined).then(outcomeOf);
		}
		return postpone(operation.id);
	}
	return change(operation.id, previous => previous.status === 'waiting' ? patch(previous, 'complete', {}) : undefined).then(outcomeOf);
}

/**
 * publish が送れた（complete）。URI と画像を控えてから対応を書く。
 * 送っている間に取り消されていたら、待ちを開き直さず、「対応を記録できなかった投稿」として URI を控えるだけにする（裁定 P14）。
 */
async function markSent(id: string, result: ConcrntPublishResult, mediaUris: string[]): Promise<Outcome> {
	const operation = await change(id, previous => {
		const sent = { ...attemptIds(previous.crosspost!, result.operation.id), messageUri: result.messageUri, mediaUris };
		if (previous.status === 'cancelled') return patch(previous, 'partial', { ...sent, copyNotRecorded: true }, queueCopy.copyNotRecorded);
		if (previous.status === 'complete' || previous.status === 'partial') return undefined;
		return patch(previous, 'waiting', { ...sent, cancelReason: undefined, attempts: 0 });
	});
	if (operation.status === 'waiting' && operation.crosspost?.messageUri) await recordCopy(operation);
	return 'sent';
}

function recordKey(operation: ConcrntOperation): string | undefined {
	const record = operation.steps.find(step => step.id === 'record');
	try {
		return record ? (JSON.parse(record.document) as { key?: string }).key : undefined;
	} catch {
		return undefined;
	}
}

/** 同じ鍵で送れた投稿の記録（中断などで publish の答えを受け取れなかったときに拾う）。 */
async function findPublished(key: string): Promise<ConcrntPublishResult | undefined> {
	const found = samePosts(await loadAll(), key).find(operation => operation.status === 'complete');
	return found ? { status: 'complete', operation: found, messageUri: key } : undefined;
}

/** 同じ鍵で送ってみた投稿の記録の全部（operationIds に控えそこねたもの、たとえば publish が記録を保存してから中断したものも含む）。 */
function samePosts(operations: ConcrntOperation[], key: string): ConcrntOperation[] {
	return operations.filter(operation => operation.type === 'post' && recordKey(operation) === key);
}

/** 画像の読み込みが時間切れ・中断で終わったか（待てば読めるかもしれない）。 */
function timedOut(error: unknown): boolean {
	const name = (error as { name?: string } | null)?.name;
	return name === 'TimeoutError' || name === 'AbortError';
}

/** Hataskey のサーバーにはつながるか（画像だけが読めないのか、端末がつながっていないのかを見分ける）。 */
async function hataskeyReachable(): Promise<boolean> {
	if (globalThis.navigator?.onLine === false) return false;
	try {
		await misskeyApi('ping');
		return true;
	} catch {
		return false;
	}
}

/**
 * ドライブの画像を読み直す。fileGone は消えた（取り消す）、retry は待てば読めるかもしれない（時間切れ・端末がつながっていない・5xx など）、
 * unreadable は待っても読めない（Hataskey にはつながるのに読めない＝別のオリジンの置き場に CORS が無いなど、4xx、上げられない型）。
 * オブジェクトストレージのファイルは、元の画像のまま同じオリジンで読む道が無い（/files/ は 204、メディアプロキシは変換する）ので、file.url を読む。
 */
async function readImages(note: Misskey.entities.Note, crosspost: Crosspost): Promise<Images | 'fileGone' | 'retry' | 'unreadable'> {
	const images: Images = [];
	for (const id of crosspost.fileIds) {
		const source = note.files?.find(file => file.id === id);
		if (!source) return 'fileGone';
		let response: Response;
		try {
			const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS) : undefined;
			response = await globalThis.fetch(source.url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal });
		} catch (error) {
			if (timedOut(error) || globalThis.navigator?.onLine === false) return 'retry';
			return await hataskeyReachable() ? 'unreadable' : 'retry';
		}
		if (response.status === 404 || response.status === 410) return 'fileGone';
		// 408（時間切れ）・429（回数の制限）は待てば読める。ほかの 4xx は待っても変わらない。
		if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) return 'unreadable';
		if (!response.ok) return 'retry';
		const blob = await response.blob().catch(() => null);
		if (!blob) return 'retry';
		// 置き場が型を付けずに返すこともあるので、画像の型でなければドライブのファイルの型を使う。
		const type = blob.type.startsWith('image/') ? blob.type : source.type;
		if (!isConcrntUploadableImage(type) || blob.size === 0) return 'unreadable';
		images.push({ file: new File([blob], source.name, { type }), comment: source.comment, sensitive: source.isSensitive });
	}
	return images;
}

async function upload(client: ConcrntService, images: Images, target: ConcrntCrosspostTarget): Promise<ConcrntMedia[]> {
	const options = { profile: target.profile, postHome: target.postHome, destinations: target.destinations, visibility: 'inherit' as const };
	const media: ConcrntMedia[] = [];
	for (const image of images) {
		const uploaded = await client.uploadPreparedImage(image.file, await client.prepareImageUpload(image.file, options), options);
		// alt はドライブのファイルの説明だけ（ファイル名は送らない）。センシティブなファイルは warn。
		media.push({ url: uploaded.url, type: uploaded.type, ...(image.comment ? { alt: image.comment } : {}), ...(image.sensitive ? { flag: 'warn' } : {}) });
	}
	return media;
}

async function online(): Promise<boolean> {
	if (concrntState.status !== 'connected') return false;
	try {
		return await runConcrntAction(client => client.api.getServerOnlineStatus(client.domain));
	} catch {
		return false;
	}
}

/** 前の回に送ってみた投稿の記録を確かめる（読むだけ。送り直さない）。送れていたら、その結果。 */
async function checkLinked(crosspost: Crosspost, probe: () => Promise<boolean>): Promise<ConcrntPublishResult | undefined> {
	const linked = concrntState.operations.find(item => item.id === crosspost.operationId);
	if (!linked) return undefined;
	if (linked.status === 'complete') return { status: 'complete', operation: linked, messageUri: recordKey(linked) };
	if (linked.status !== 'unknown' || !await probe()) return undefined;
	try {
		const result = await runConcrntAction(client => client.resolveOperation(plain(linked)));
		return result.status === 'complete' ? { ...result, messageUri: result.messageUri ?? recordKey(result.operation) } : undefined;
	} catch {
		return undefined;
	}
}

/** 待ちの同時投稿を 1 回送ってみる。 */
async function attempt(id: string, probe: () => Promise<boolean>, stillSender: () => Promise<boolean>): Promise<Outcome> {
	const operation = await readWrapper(id);
	if (operation?.status !== 'waiting' || !operation.crosspost) return outcomeOf(operation);
	const crosspost = operation.crosspost;
	if (crosspost.messageUri) return recordCopy(operation);
	const limit = giveUpAt(crosspost);
	if (limit !== undefined && Date.now() >= limit) return settle(id, 'failed', { cancelReason: 'expired' });
	if (concrntState.status !== 'connected' || concrntState.connection?.ccid !== operation.ccid || concrntState.connection.domain !== operation.domain) return postpone(id);

	// 送る直前に Hataskey のノートを読み直す。消えた・変わったノートは送らない。
	let note: Misskey.entities.Note;
	try {
		note = await misskeyApi('notes/show', { noteId: crosspost.noteId });
	} catch (error) {
		return apiCode(error) === 'NO_SUCH_NOTE' ? settle(id, 'cancelled', { cancelReason: 'noteGone' }) : postpone(id);
	}
	if (noteChanged(note, crosspost)) return settle(id, 'cancelled', { cancelReason: 'noteChanged' });
	if (!await probe()) return postpone(id);

	// 前の回がつながらずに結果不明になっていたら、送り直す前に届いていたかを確かめる（届いていれば送らない）。
	const landed = await checkLinked(crosspost, probe);
	if (landed?.messageUri) return markSent(id, landed, crosspost.mediaUris ?? []);

	let media: ConcrntMedia[] = [];
	if (crosspost.schema === 'media') {
		const images = await readImages(note, crosspost);
		if (images === 'fileGone') return settle(id, 'cancelled', { cancelReason: 'fileGone' });
		if (images === 'retry') return postpone(id);
		// 待っても読めないものは「接続後に送信します」にせず、理由を出して送信できなかった記録にする（送信履歴から再送信できる）。
		if (images === 'unreadable') return settle(id, 'failed', {}, queueCopy.imageUnreadable);
		try {
			media = await runConcrntAction(client => upload(client, images, crosspost.target));
		} catch (error) {
			return await isOffline(error) ? postpone(id) : settle(id, 'failed', {}, errorText(error));
		}
	}

	// 送るタブのままか（印が切れていないか）、ほかのタブで取り消されていないかを、送る直前にもう一度見る。
	if (!await stillSender()) return 'waiting';
	const latest = await readWrapper(id);
	if (latest?.status !== 'waiting') return outcomeOf(latest);
	let result: ConcrntPublishResult;
	try {
		result = await runConcrntAction(client => client.publish({
			profile: crosspost.target.profile, body: crosspost.body, postHome: crosspost.target.postHome, destinations: crosspost.target.destinations,
			visibility: 'inherit', createdAt: crosspost.createdAt, key: crosspost.key,
			...(crosspost.schema === 'media' ? { media } : { format: 'mfm' as const }),
		}));
	} catch (error) {
		// 送れたあとで答えを受け取る前に中断した（接続が変わったなど）ときは、送った記録に残っている。送り直さない。
		const published = await findPublished(crosspost.key).catch(() => undefined);
		if (published) return markSent(id, published, media.map(item => item.url));
		// 記録を保存してから中断した送りは届いたかもしれないので、送ってみた記録として控える（今の時刻で送り直すときに鍵を作り直さないように）。
		const tried = await loadAll().then(operations => samePosts(operations, crosspost.key).map(operation => operation.id)).catch(() => [] as string[]);
		const ids = tried.length ? { operationIds: [...new Set([...(crosspost.operationIds ?? []), ...tried])] } : {};
		return await isOffline(error) ? postpone(id, ids) : settle(id, 'failed', ids, errorText(error));
	}
	const ids = attemptIds(crosspost, result.operation.id);
	if (result.status === 'complete' && result.messageUri) return markSent(id, result, media.map(item => item.url));
	if (result.status === 'cancelled') return postpone(id);
	// 送る段がつながらなかった（届かない・5xx）：同じ鍵と時刻で間隔をおいて送り直す（届いていても写しは 1 つ。裁定 P12）。
	if (result.status === 'unknown' && result.offline) return postpone(id, ids);
	const now = Date.now();
	// 時間切れなど結果が分からない：自動では送り直さない。次の回から、間隔をおいて読むだけの確認をする（24 時間まで）。
	if (result.status === 'unknown') return settle(id, 'unknown', { ...ids, ...backoff({ ...crosspost, attempts: 0 }, now) }, result.error);
	// 送る前に断られた（古い時刻など）：利用者が選ぶ（retryConcrntCrosspost、時刻を今にするなら { now: true }）。
	return settle(id, 'failed', ids, result.error);
}

/**
 * 結果が分からない・断られた待ちの、送ってみた投稿の記録を見る。送れていたと分かったら対応を書く。
 * 結果が分からないものは読むだけの確認を間隔をおいて行い、24 時間で自動の確認をやめる（送信履歴から手で確かめられる）。
 * つながらずに待ちへ戻したあとで取り消した待ちも、前の送りが届いていたかを確かめ、届いていたら「対応を記録できなかった投稿」にする（裁定 P14）。
 */
async function settleLinked(operation: ConcrntOperation, probe: () => Promise<boolean>): Promise<Outcome | undefined> {
	const crosspost = operation.crosspost!;
	const reading = operation.status === 'unknown' || operation.status === 'cancelled';
	const result = await checkLinked(crosspost, reading ? probe : async () => false);
	if (result?.messageUri && operation.status === 'cancelled') {
		const messageUri = result.messageUri;
		await change(operation.id, previous => previous.status === 'cancelled' && !previous.crosspost?.messageUri
			? patch(previous, 'partial', { messageUri, mediaUris: previous.crosspost?.mediaUris ?? [], copyNotRecorded: true }, queueCopy.copyNotRecorded)
			: undefined);
		return 'unrecorded';
	}
	if (result?.messageUri) {
		const messageUri = result.messageUri;
		const reopened = await change(operation.id, previous => previous.status === 'unknown' || previous.status === 'failed'
			? patch(previous, 'waiting', { messageUri, mediaUris: previous.crosspost?.mediaUris ?? [], attempts: 0 })
			: undefined);
		if (reopened.status !== 'waiting' || reopened.crosspost?.messageUri !== messageUri) return undefined;
		await recordCopy(reopened);
		return 'sent';
	}
	if (reading) {
		const now = Date.now();
		const status = operation.status;
		await change(operation.id, previous => previous.status === status ? patch(previous, status, backoff(previous.crosspost!, now), previous.error) : undefined);
	}
	return undefined;
}

function retryable(operation: ConcrntOperation): boolean {
	return operation.steps.some(step => step.state === 'prepared') && operation.steps.every(step => step.state === 'prepared' || step.state === 'confirmed');
}

function deleteTarget(operation: ConcrntOperation): string | undefined {
	try {
		return (JSON.parse(operation.steps[0]?.document ?? '{}') as { value?: string }).value;
	} catch {
		return undefined;
	}
}

/**
 * 送る前に断られた（failed）削除の記録が、この数たまったら自動では送らない。断られた削除は、同じ記録（最初の時刻）では送り直さず、
 * 時刻を今にした削除を 1 回だけ作り直す（古い時刻を断るサーバーのため）。それも断られたら、理由を出して止める（送信履歴から再送信できる）。
 */
const DELETE_REFUSAL_LIMIT = 2;

/** その投稿を消そうとした記録（取り消したものは除く）。 */
function deleteRecords(messageUri: string): ConcrntOperation[] {
	return concrntState.operations.filter(operation => operation.type === 'delete-post' && deleteTarget(operation) === messageUri && operation.status !== 'cancelled');
}

/** その投稿の削除が、時刻を今にして作り直しても断られ、自動では送らなくなったか。 */
export function concrntCopyDeleteRefused(messageUri: string): boolean {
	return deleteRecords(messageUri).filter(operation => operation.status === 'failed').length >= DELETE_REFUSAL_LIMIT;
}

/**
 * 断られて止めた削除を、利用者が選んでもう一度試せるようにする（断られた削除の記録を取り消し＝中断にする。ConcrntService が
 * 書かずに止めた記録と同じ形）。送信履歴の「再送信」と、もう一度「削除」を選んだときに呼ぶ。
 * 段は prepared のまま書くので、ほかのタブがその間に送っていれば（段が進んでいれば）、保存の決まりで段の状態が勝つ。
 */
export async function resetConcrntCopyDelete(messageUri: string): Promise<void> {
	// 書けなくても（つないでいないなど）、利用者の操作は止めない。そのときは前と同じく止めたままになる。
	try {
		for (const operation of deleteRecords(messageUri).filter(item => item.status === 'failed' && item.steps.every(step => step.state === 'prepared'))) {
			await withConcrntQueueStore((store, account) => store.saveOperation(account, { ...plain(operation), status: 'cancelled' }));
		}
	} catch { /* 前のまま */ }
}

/**
 * 投稿を 1 つ消す（消えていれば済み）。何度送っても同じ結果になるので、残っていれば送り直す。
 * 結果が分からない・まだ送っていない前の削除の記録があれば使う。断られた記録は使わず、時刻を今にして作り直す（DELETE_REFUSAL_LIMIT まで）。
 */
async function deletePost(messageUri: string, mediaUris: string[], domain: string): Promise<boolean> {
	// 消すのは、つないでいるアカウントの投稿の鍵だけ（呼ぶ側でも確かめる。ここでは署名の前の最後の確かめ）。
	const ccid = concrntState.connection?.ccid;
	if (!ccid || concrntOwnPostProfile(ccid, messageUri) == null) return false;
	const attempts = deleteRecords(messageUri);
	if (attempts.some(operation => operation.status === 'complete')) return true;
	if (concrntCopyDeleteRefused(messageUri)) return false;
	const pendingResult = attempts.find(operation => operation.steps.some(step => step.state === 'unknown' || step.state === 'submitting'));
	const unsent = attempts.find(operation => operation.status !== 'failed' && retryable(operation));
	let result: ConcrntPublishResult;
	try {
		if (pendingResult) {
			result = await runConcrntAction(client => client.resolveOperation(plain(pendingResult)));
			if (result.status !== 'complete' && retryable(result.operation)) {
				const reopened = result.operation;
				result = await runConcrntAction(client => client.retryOperation(plain(reopened)));
			}
		} else if (unsent) result = await runConcrntAction(client => client.retryOperation(plain(unsent)));
		else result = await runConcrntAction(client => client.deleteMessage({ messageUri, mediaUris, domain }));
	} catch {
		return false;
	}
	return result.status === 'complete';
}

/** 消す待ちの写しを 1 つ消す。消せたら対応の行を消して true。 */
async function deleteCopy(copy: ConcrntQueueCopy): Promise<boolean> {
	if (!await deletePost(copy.messageUri, copy.mediaUris, copy.domain)) return false;
	try {
		await misskeyApi('hata/concrnt/copies/delete', { copyId: copy.id });
	} catch {
		return false;
	}
	concrntQueueState.copies = concrntQueueState.copies.filter(item => item.id !== copy.id);
	return true;
}

/** 削除待ちを読むときの 1 回の件数と、1 回の見直しで読む回数の上限（それより多い分は、消し終えたあとの回で読む）。 */
const PENDING_PAGE = 100;
const PENDING_PAGES = 10;

/**
 * Hataskey のサーバーの写しの対応を読む。削除待ちは、ほかの種類の行がいくらたまっても埋もれないよう、それだけを
 * sinceId でページを送って読む。「ノートが消えた」行は札に数えるためだけなので、最初の 100 件だけ。
 */
async function loadCopies(): Promise<ConcrntQueueCopy[]> {
	const owner = concrntState.currentOwner;
	try {
		const deleting: ConcrntQueueCopy[] = [];
		let sinceId: string | undefined;
		for (let page = 0; page < PENDING_PAGES; page++) {
			const rows = await misskeyApi('hata/concrnt/copies/pending', { include: ['delete-requested'], limit: PENDING_PAGE, ...(sinceId ? { sinceId } : {}) });
			deleting.push(...rows);
			if (rows.length < PENDING_PAGE) break;
			sinceId = rows[rows.length - 1].id;
		}
		const noteDeleted = await misskeyApi('hata/concrnt/copies/pending', { include: ['note-deleted'], limit: PENDING_PAGE });
		if (owner === concrntState.currentOwner) {
			concrntQueueState.owner = owner;
			concrntQueueState.copies = [...deleting, ...noteDeleted];
		}
	} catch { /* 前に読んだものを使う。 */ }
	return concrntQueueState.owner === concrntState.currentOwner ? concrntQueueState.copies : [];
}

function memo(work: () => Promise<boolean>): () => Promise<boolean> {
	let value: Promise<boolean> | undefined;
	return () => value ??= work();
}

/** その件を次に試してよい時刻。自動で試さない件は undefined。 */
function dueAt(operation: ConcrntOperation, now: number): number | undefined {
	const crosspost = operation.crosspost;
	if (operation.type !== 'crosspost' || !crosspost) return undefined;
	if (operation.status === 'waiting') {
		return Math.max(Date.parse(crosspost.nextAttemptAt) || now, itemNotBefore.get(operation.id) ?? 0);
	}
	// 取り消した待ちは、つながらずに結果不明のままの送りが残っているときだけ確かめる。
	const linkedUnknown = () => concrntState.operations.some(item => item.id === crosspost.operationId && item.status === 'unknown');
	if (crosspost.operationId && (operation.status === 'unknown' || (operation.status === 'cancelled' && !crosspost.messageUri && linkedUnknown()))) {
		const limit = giveUpAt(crosspost);
		if (limit !== undefined && now >= limit) return undefined;
		return Math.max(Date.parse(crosspost.nextAttemptAt) || now, itemNotBefore.get(operation.id) ?? 0);
	}
	return undefined;
}

/** 次に起きる時刻を決める。いちばん早い待ちと、残った写しの削除の間隔。回が失敗し続けていれば、その間隔より早くは起きない。 */
function schedule(minimum = 0): void {
	globalThis.clearTimeout(timer);
	if (!concrntState.connection) return;
	const now = Date.now();
	const ccid = concrntState.connection.ccid;
	const times = concrntState.operations.map(operation => dueAt(operation, now)).filter((time): time is number => time !== undefined);
	const deleting = concrntQueueState.owner === concrntState.currentOwner && concrntQueueState.copies.some(item => item.ccid === ccid && autoDeletable(item));
	if (deleting) times.push(Math.max(deleteNotBefore, now));
	if (!times.length) return;
	const floor = Math.max(minimum, MIN_WAKE_MS, kickFailures ? nextConcrntRetryDelay(kickFailures - 1) : 0);
	timer = globalThis.setTimeout(() => { void wake(); }, Math.max(Math.min(...times) - now, floor));
}

async function wake(): Promise<void> {
	// サーバーにつながらなかった接続は、つながり直しを確かめる（つながれば runtime から待ちを回す）。
	if (concrntState.status === 'offline' && concrntState.connection && !concrntState.busy) await recheckConcrnt().catch(() => undefined);
	await run(false);
}

/** 待ちを送り、消す待ちの写しを消す（送るタブになれたときだけ）。いま送れた数・送れなかった数を返す。 */
async function sweep(force: boolean, stillSender: () => Promise<boolean>): Promise<{ sent: number; failed: number }> {
	const counts = { sent: 0, failed: 0 };
	// ほかのタブの書き込みを拾う。
	await loadAll();
	const copies = await loadCopies();
	const probe = memo(online);
	const now = Date.now();
	for (const operation of concrntState.operations.filter(item => item.type === 'crosspost')) {
		const due = dueAt(operation, now);
		const settledFailure = operation.status === 'failed' && operation.crosspost?.operationId;
		if (due === undefined && !settledFailure) continue;
		if (due !== undefined && !force && due > now) continue;
		if (!await stillSender()) return counts;
		let outcome: Outcome | undefined;
		try {
			outcome = operation.status === 'waiting' ? await attempt(operation.id, probe, stillSender) : await settleLinked(operation, probe);
			itemSucceeded(operation.id);
		} catch {
			// 保存に書けないなど。この件だけ、このタブの中で間隔をおく（すぐ試し直し続けない）。
			itemFailed(operation.id);
		}
		if (outcome === 'sent') counts.sent++;
		if (outcome === 'failed' && operation.status === 'waiting') counts.failed++;
	}
	// 写しの削除は諦めない。いまのつなぎと違うアカウントの写しは署名できないので送らない。同時投稿の投稿の鍵でない写しは、署名せずに飛ばす（送信履歴に理由を出す）。
	// 時刻を今にして作り直しても断られた削除は、自動では送らない（送信履歴に理由を出し、再送信を選べる）。
	const deleting = copies.filter(autoDeletable);
	if (!deleting.length) {
		deleteAttempts = 0;
		deleteNotBefore = 0;
		return counts;
	}
	if (!force && now < deleteNotBefore) return counts;
	let left = deleting.length;
	if (await probe()) {
		for (const copy of deleting) {
			if (!await stillSender()) break;
			if (await deleteCopy(copy)) left--;
		}
	}
	deleteAttempts = left ? deleteAttempts + 1 : 0;
	deleteNotBefore = left ? Date.now() + nextConcrntRetryDelay(deleteAttempts - 1) : 0;
	return counts;
}

async function kick(force: boolean): Promise<void> {
	if (!concrntState.initialized) await initializeConcrnt().catch(() => undefined);
	if (!concrntState.connection) return;
	let result: { sent: number; failed: number } | typeof BUSY | undefined;
	try {
		result = await withSender(false, stillSender => sweep(force, stillSender));
		kickFailures = 0;
	} catch {
		// 保存が読めない・接続が変わったなど。続けて失敗する間は、送り直しと同じ間隔で起きる。
		kickFailures++;
	} finally {
		// ほかのタブが送っているときは、そのタブに任せて、しばらくしてから見直す。
		schedule(result === BUSY ? SENDER_MARK_MS : 0);
	}
	if (result && result !== BUSY) {
		if (result.sent) os.toast(queueCopy.sent);
		if (result.failed) os.toast(queueCopy.failed);
	}
}

/** 待っている回が 1 つあれば、それにまとめる（きっかけの回なら、まとめた回も期限を待たずに送る）。 */
function run(force: boolean): Promise<void> {
	if (queuedKick) {
		queuedKick.force ||= force;
		return queuedKick.promise;
	}
	const entry = { force, promise: Promise.resolve() };
	entry.promise = serial(async () => {
		if (queuedKick === entry) queuedKick = null;
		await kick(entry.force);
	});
	queuedKick = entry;
	return entry.promise;
}

/** 待ちを送り、消す待ちの写しを消す。つないだとき・開き直したとき・online のとき（runtime.ts）と、送った記録の板から呼ぶ。 */
export function kickConcrntQueue(): Promise<void> {
	return run(true);
}

/** 公開する結果。いま送れた・前に送れていた（対応だけ）はどちらも sent。 */
function publicOutcome(outcome: Outcome): 'sent' | 'waiting' | 'failed' {
	if (outcome === 'sent' || outcome === 'recorded' || outcome === 'recordPending' || outcome === 'unrecorded') return 'sent';
	return outcome === 'waiting' ? 'waiting' : 'failed';
}

/** 待ちを 1 件、いますぐ送ってみる（ほかのタブが送っている間は、空くまで待つ）。 */
async function sendNow(id: string): Promise<Outcome> {
	const outcome = await serial(async () => {
		const result = await withSender(true, stillSender => attempt(id, memo(online), stillSender));
		itemSucceeded(id);
		return result === BUSY ? 'waiting' : result;
	}).catch(() => {
		itemFailed(id);
		return 'failed' as const;
	});
	schedule();
	return outcome;
}

/**
 * Hataskey のノートが作れたあとに呼ぶ。鍵と時刻（ノートの createdAt）を決めて待ちとして記録し、すぐ 1 回送る。
 * つながらなければ待ち（つながったら送る）。送れたら写しの対応を書く。結果はトーストで 1 回知らせる（呼ぶ側はトーストを出さない）。
 */
export async function startConcrntCrosspost(note: Misskey.entities.Note, plan: Extract<ConcrntCrosspostPlan, { send: true }>, target: ConcrntCrosspostTarget): Promise<'sent' | 'waiting' | 'failed'> {
	const id = uuid();
	try {
		if (!concrntState.initialized) await initializeConcrnt();
		if (!concrntState.connection) throw new Error('Concrnt is not linked');
		const { newConcrntPostKey } = await import('./service.js');
		const now = new Date().toISOString();
		await withConcrntQueueStore((store, account, ccid) => store.changeOperation(account, ccid, id, previous => previous ? undefined : {
			version: 1, id, ccid, domain: concrntState.connection!.domain, profile: target.profile, createdAt: now, type: 'crosspost', status: 'waiting', steps: [], visibility: 'inherit',
			crosspost: {
				noteId: note.id, noteUpdatedAt: note.updatedAt ?? null, schema: plan.schema, body: plan.body, fileIds: plan.images.map(image => image.id),
				target: { profile: target.profile, postHome: target.postHome, destinations: [...target.destinations] },
				key: newConcrntPostKey(ccid, target.profile), createdAt: note.createdAt, attempts: 0, nextAttemptAt: now,
			},
		}));
	} catch {
		os.toast(queueCopy.failed);
		return 'failed';
	}
	const outcome = publicOutcome(await sendNow(id));
	os.toast(outcome === 'sent' ? queueCopy.sent : outcome === 'waiting' ? queueCopy.waiting : queueCopy.failed);
	return outcome;
}

/**
 * 送れなかった・結果が分からない待ちを、利用者が選んで送り直す（24 時間の数え直し）。ふだんは同じ鍵と時刻。
 * now: true は、古い時刻を断られたときに時刻を今にして送る（裁定 P13）。前の送りが届いたかもしれない（送信の段まで進み、断られていない）ときは、
 * 同じ鍵のまま時刻だけを変える（届いていた投稿を書き換え、写しを 2 つにしない）。どの送りも断られていた（何も届いていない）ときは、
 * 鍵も今の時刻で作り直す（鍵の中の時刻と投稿の時刻をそろえる）。
 */
export async function retryConcrntCrosspost(operationId: string, options: { now?: boolean } = {}): Promise<'sent' | 'waiting' | 'failed'> {
	try {
		const operations = await loadAll();
		const current = operations.find(operation => operation.id === operationId);
		const crosspost = current?.crosspost;
		if (!current || !crosspost || current.type !== 'crosspost' || crosspost.messageUri || (current.status !== 'failed' && current.status !== 'unknown')) return 'failed';
		const now = new Date().toISOString();
		const retime: Partial<Crosspost> = {};
		if (options.now) {
			// 控えた id の記録と、同じ鍵で送ってみた記録の全部を見る（控えそこねた送りも見落とさない）。
			const listed = (crosspost.operationIds ?? (crosspost.operationId ? [crosspost.operationId] : [])).map(id => operations.find(operation => operation.id === id));
			const tried = [...listed, ...samePosts(operations, crosspost.key)];
			// 断られた（failed）・取り消された記録だけなら何も届いていない。見つからない記録は届いたかもしれないとみなす。
			const nothingLanded = tried.every(operation => operation && (operation.status === 'failed' || operation.status === 'cancelled'));
			const { newConcrntPostKey } = await import('./service.js');
			Object.assign(retime, { createdAt: now, ...(nothingLanded ? { key: newConcrntPostKey(current.ccid, crosspost.target.profile) } : {}) });
		}
		await change(operationId, operation => operation.type === 'crosspost' && !operation.crosspost?.messageUri && (operation.status === 'failed' || operation.status === 'unknown')
			? patch(operation, 'waiting', { ...retime, attempts: 0, firstFailedAt: undefined, cancelReason: undefined, nextAttemptAt: now })
			: undefined);
	} catch {
		return 'failed';
	}
	return publicOutcome(await sendNow(operationId));
}

/** ノートの待ち（まだ送れていない同時投稿）を取り消す。取り消したら true。 */
export async function cancelConcrntCrosspost(noteId: string): Promise<boolean> {
	let cancelled = false;
	try {
		for (const operation of await loadAll()) {
			if (operation.type !== 'crosspost' || operation.crosspost?.noteId !== noteId || operation.crosspost.messageUri) continue;
			if (operation.status !== 'waiting' && operation.status !== 'failed') continue;
			const next = await change(operation.id, previous => (previous.status === 'waiting' || previous.status === 'failed') && !previous.crosspost?.messageUri ? patch(previous, 'cancelled', {}) : undefined);
			if (next.status === 'cancelled') cancelled = true;
		}
	} catch {
		return cancelled;
	}
	schedule();
	return cancelled;
}

/**
 * 送ったあとで写しの対応を記録できなかった投稿（status partial・copyNotRecorded）を、利用者が選んで削除する（送信履歴の「削除」。裁定 P14）。
 * 消せたら（消えていたら）true で、記録は取り消し（copyDeleted）にする。消せなければ false で、記録はそのまま（もう一度選べる）。
 */
export async function deleteUnrecordedConcrntCopy(operationId: string): Promise<boolean> {
	return serial(async () => {
		const operation = await readWrapper(operationId);
		const crosspost = operation?.crosspost;
		if (!operation || operation.status !== 'partial' || !crosspost?.copyNotRecorded || !crosspost.messageUri) return false;
		if (concrntState.status !== 'connected' || concrntState.connection?.ccid !== operation.ccid) return false;
		// 同時投稿の投稿の鍵でなければ署名せず、送信できなかった記録にする（理由を出す）。
		if (concrntOwnPostProfile(operation.ccid, crosspost.messageUri) == null) {
			await change(operationId, previous => previous.status === 'partial' ? patch(previous, 'failed', { copyNotRecorded: undefined }, queueCopy.notOwnPost) : undefined);
			return false;
		}
		// 利用者が選んだ削除なので、前に断られて止めていても、もう一度試す。
		await resetConcrntCopyDelete(crosspost.messageUri);
		if (!await deletePost(crosspost.messageUri, crosspost.mediaUris ?? [], operation.domain)) return false;
		await change(operationId, previous => previous.status === 'partial' ? patch(previous, 'cancelled', { copyNotRecorded: undefined, copyDeleted: true }) : undefined);
		return true;
	}).catch(() => false);
}
