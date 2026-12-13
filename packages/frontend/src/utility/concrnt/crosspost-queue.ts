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
import { concrntState, initializeConcrnt, recheckConcrnt, runConcrntAction, withConcrntQueueStore } from './runtime.js';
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
/** navigator.locks が無いときの「送っている」印の期限。 */
const SENDER_MARK_MS = 60 * 1000;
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

/** 2 段目の札と送った記録の板が使う件数。いまつないでいるアカウントのものだけを数える。 */
export const concrntQueueSummary = computed(() => {
	const ccid = concrntState.connection?.ccid;
	const crossposts = concrntState.operations.filter(operation => operation.type === 'crosspost');
	const copies = ccid && concrntQueueState.owner === concrntState.currentOwner ? concrntQueueState.copies.filter(item => item.ccid === ccid) : [];
	return {
		waiting: crossposts.filter(operation => operation.status === 'waiting').length,
		failed: crossposts.filter(operation => operation.status === 'failed' || operation.status === 'unknown').length,
		deleting: copies.filter(item => item.state === 'delete-requested').length,
		noteDeleted: copies.filter(item => item.state === 'sent' && item.noteDeleted).length,
	};
});

/** 記録に添える一言。いまのつなぎと違うアカウントの写しは署名できないので送らない（「別のアカウントの投稿」）。 */
export function concrntCopyNote(copy: Pick<ConcrntQueueCopy, 'ccid'>): string | null {
	return concrntState.connection && copy.ccid !== concrntState.connection.ccid ? queueCopy.otherAccount : null;
}

type Outcome = 'sent' | 'waiting' | 'failed' | 'cancelled';
type Crosspost = NonNullable<ConcrntOperation['crosspost']>;

function uuid(): string {
	return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const tab = uuid();
let timer: ReturnType<typeof setTimeout> | undefined;
let chain: Promise<unknown> = Promise.resolve();
let queuedKick: { force: boolean; promise: Promise<void> } | null = null;
/** 写しの削除が続けて残った回数（このタブだけ。消せたら 0 に戻す）。 */
let deleteAttempts = 0;

/** このタブの中で、待ちの仕事を 1 つずつ行う。 */
function serial<T>(work: () => Promise<T>): Promise<T> {
	const next = chain.then(work, work);
	chain = next.catch(() => undefined);
	return next;
}

/** タブを何枚開いていても送るのは 1 枚。wait なら空くまで待つ（いま投稿した 1 件を送るとき）。 */
async function withSender<T>(wait: boolean, work: (stillSender: () => Promise<boolean>) => Promise<T>): Promise<T | typeof BUSY> {
	const locks = globalThis.navigator?.locks;
	if (locks) {
		return locks.request(QUEUE_LOCK, wait ? {} : { ifAvailable: true }, async lock => lock ? work(async () => true) : BUSY);
	}
	// navigator.locks が無いブラウザは、端末の保存（HataskeyConcrnt/private）に期限つきの印を置く。1 件ごとに延ばす。
	const claim = () => withConcrntQueueStore((store, account) => store.claimQueueSender(account, tab, Date.now(), SENDER_MARK_MS)).catch(() => false);
	if (!await claim()) return BUSY;
	try {
		return await work(claim);
	} finally {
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

function readWrapper(id: string): Promise<ConcrntOperation | undefined> {
	return withConcrntQueueStore(async (store, account, ccid) => (await store.loadOperations(account, ccid)).find(operation => operation.id === id));
}

function patch(operation: ConcrntOperation, status: ConcrntOperation['status'], crosspost: Partial<Crosspost>, error?: string): ConcrntOperation {
	const next: ConcrntOperation = { ...operation, status, crosspost: { ...operation.crosspost!, ...crosspost } };
	if (error) next.error = error;
	else delete next.error;
	return next;
}

/** 待ちのまま次に回す。最初に送れなかったときから 24 時間を過ぎたら諦める（送れた投稿の対応を書くだけのときは諦めない）。 */
function postpone(id: string): Promise<Outcome> {
	const now = Date.now();
	return change(id, operation => {
		if (operation.status !== 'waiting') return undefined;
		const crosspost = operation.crosspost!;
		const firstFailedAt = crosspost.firstFailedAt ?? new Date(now).toISOString();
		let next = now + nextConcrntRetryDelay(crosspost.attempts);
		if (!crosspost.messageUri) {
			const giveUpAt = Date.parse(firstFailedAt) + CONCRNT_CROSSPOST_GIVE_UP_MS;
			if (now >= giveUpAt) return patch(operation, 'failed', { firstFailedAt, cancelReason: 'expired' });
			// 諦める時刻ちょうどにも 1 回起きる（間隔が延びて 24 時間を越えて待たないように）。
			next = Math.min(next, giveUpAt);
		}
		return patch(operation, 'waiting', { firstFailedAt, attempts: crosspost.attempts + 1, nextAttemptAt: new Date(next).toISOString() }, operation.error);
	}).then(outcomeOf);
}

function settle(id: string, status: 'failed' | 'cancelled' | 'unknown', crosspost: Partial<Crosspost>, error?: string): Promise<Outcome> {
	return change(id, operation => operation.status === 'waiting' ? patch(operation, status, crosspost, error) : undefined).then(outcomeOf);
}

function outcomeOf(operation: ConcrntOperation | undefined): Outcome {
	switch (operation?.status) {
		case 'complete': return 'sent';
		case 'waiting': return operation.crosspost?.messageUri ? 'sent' : 'waiting';
		case 'cancelled': case undefined: return 'cancelled';
		default: return 'failed';
	}
}

function noteChanged(note: Misskey.entities.Note, crosspost: Crosspost): boolean {
	// 送らないノートの決まり（crosspost.ts の planConcrntCrosspost）のうち、あとから変わりうるものをもう一度当てる。
	return note.cw != null || note.visibility !== 'public' || note.localOnly === true || note.channelId != null || (note.updatedAt ?? null) !== crosspost.noteUpdatedAt;
}

/** 送れた投稿の写しの対応を Hataskey のサーバーに書く。書けなかった（通信）ときは待ちのまま次に回す。 */
async function recordCopy(operation: ConcrntOperation): Promise<Outcome> {
	const crosspost = operation.crosspost!;
	try {
		await misskeyApi('hata/concrnt/copies/create', {
			noteId: crosspost.noteId, ccid: operation.ccid, domain: operation.domain, profile: crosspost.target.profile,
			messageUri: crosspost.messageUri!, mediaUris: crosspost.mediaUris ?? [],
		});
	} catch (error) {
		const code = apiCode(error);
		// ノートが消えた・送れないノートになった・別の写しがある：送った投稿は残る（利用者が選ばずに消さない）。記録に残して終える。
		if (code === 'NO_SUCH_NOTE' || code === 'NOT_CROSSPOSTABLE' || code === 'CONFLICT') {
			return change(operation.id, previous => patch(previous, 'complete', {}, queueCopy.copyNotRecorded)).then(() => 'sent');
		}
		await postpone(operation.id);
		return 'sent';
	}
	return change(operation.id, previous => patch(previous, 'complete', {})).then(() => 'sent');
}

/** publish が送れた（complete）ら、URI と画像を控えてから対応を書く。待ちを取り消したあとに届いていても、写しがあるので控える。 */
async function markSent(id: string, result: ConcrntPublishResult, mediaUris: string[]): Promise<Outcome> {
	const operation = await change(id, previous => patch(previous, 'waiting', { operationId: result.operation.id, messageUri: result.messageUri, mediaUris, cancelReason: undefined }));
	return recordCopy(operation);
}

async function readImages(note: Misskey.entities.Note, crosspost: Crosspost): Promise<{ file: File; comment: string | null; sensitive: boolean }[] | 'fileGone' | 'retry'> {
	const images: { file: File; comment: string | null; sensitive: boolean }[] = [];
	for (const id of crosspost.fileIds) {
		const source = note.files?.find(file => file.id === id);
		if (!source) return 'fileGone';
		let response: Response;
		try {
			response = await globalThis.fetch(source.url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
		} catch {
			return 'retry';
		}
		if (response.status === 404 || response.status === 410) return 'fileGone';
		if (!response.ok) return 'retry';
		const blob = await response.blob().catch(() => null);
		if (!blob) return 'retry';
		images.push({ file: new File([blob], source.name, { type: blob.type || source.type }), comment: source.comment, sensitive: source.isSensitive });
	}
	return images;
}

async function upload(client: ConcrntService, images: { file: File; comment: string | null; sensitive: boolean }[], target: ConcrntCrosspostTarget): Promise<ConcrntMedia[]> {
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

/** 待ちの同時投稿を 1 回送ってみる。 */
async function attempt(id: string, probe: () => Promise<boolean>): Promise<Outcome> {
	const operation = await readWrapper(id);
	if (operation?.status !== 'waiting' || !operation.crosspost) return outcomeOf(operation);
	const crosspost = operation.crosspost;
	if (crosspost.messageUri) return recordCopy(operation);
	if (crosspost.firstFailedAt && Date.now() - Date.parse(crosspost.firstFailedAt) >= CONCRNT_CROSSPOST_GIVE_UP_MS) return settle(id, 'failed', { cancelReason: 'expired' });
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

	let media: ConcrntMedia[] = [];
	if (crosspost.schema === 'media') {
		const images = await readImages(note, crosspost);
		if (images === 'fileGone') return settle(id, 'cancelled', { cancelReason: 'fileGone' });
		if (images === 'retry') return postpone(id);
		try {
			media = await runConcrntAction(client => upload(client, images, crosspost.target));
		} catch (error) {
			return await isOffline(error) ? postpone(id) : settle(id, 'failed', {}, errorText(error));
		}
	}

	// ほかのタブで取り消されていないか、送る直前にもう一度見る。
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
		return await isOffline(error) ? postpone(id) : settle(id, 'failed', {}, errorText(error));
	}
	if (result.status === 'complete' && result.messageUri) return markSent(id, result, media.map(item => item.url));
	if (result.status === 'cancelled') return postpone(id);
	// 結果が分からない（時間切れなど）・断られた（古い時刻など）：自動では送り直さない。送った記録の「結果を確認」・再送信は利用者が選ぶ。
	return settle(id, result.status === 'failed' ? 'failed' : 'unknown', { operationId: result.operation.id }, result.error);
}

/** 結果が分からない・断られた待ちの、送ってみた投稿の記録を見る。確認で送れていたと分かったら対応を書く。 */
async function settleLinked(operation: ConcrntOperation, probe: () => Promise<boolean>): Promise<Outcome | undefined> {
	const crosspost = operation.crosspost!;
	const linked = concrntState.operations.find(item => item.id === crosspost.operationId);
	if (!linked) return undefined;
	let result: ConcrntPublishResult | undefined;
	if (linked.status === 'complete') {
		const record = linked.steps.find(step => step.id === 'record');
		result = { status: 'complete', operation: linked, messageUri: record ? (JSON.parse(record.document) as { key?: string }).key : undefined };
	} else if (linked.status === 'unknown' && await probe()) {
		// 確かめるのは読むだけで、送り直さない。
		try {
			result = await runConcrntAction(client => client.resolveOperation(plain(linked)));
		} catch {
			return undefined;
		}
	}
	if (result?.status !== 'complete' || !result.messageUri) return undefined;
	const messageUri = result.messageUri;
	const reopened = await change(operation.id, previous => previous.status === 'unknown' || previous.status === 'failed' ? patch(previous, 'waiting', { messageUri, mediaUris: previous.crosspost?.mediaUris ?? [] }) : undefined);
	return reopened.crosspost?.messageUri === messageUri && reopened.status === 'waiting' ? recordCopy(reopened) : undefined;
}

/** concrntState の値は Vue の reactive（Proxy）なので、structuredClone できない。送った記録は JSON の値だけ。 */
function plain(operation: ConcrntOperation): ConcrntOperation {
	return JSON.parse(JSON.stringify(operation)) as ConcrntOperation;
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

/** 写しを 1 つ消す。消せたら（または消えていたら）対応の行を消して true。何度送っても同じ結果になるので、残っていれば送り直す。 */
async function deleteCopy(copy: ConcrntQueueCopy): Promise<boolean> {
	const existing = concrntState.operations.find(operation => operation.type === 'delete-post' && deleteTarget(operation) === copy.messageUri && operation.status !== 'cancelled');
	let result: ConcrntPublishResult;
	try {
		if (existing?.status === 'complete') result = { status: 'complete', operation: existing };
		else if (existing && existing.steps.some(step => step.state === 'unknown' || step.state === 'submitting')) {
			result = await runConcrntAction(client => client.resolveOperation(plain(existing)));
			if (result.status !== 'complete' && retryable(result.operation)) {
				const reopened = result.operation;
				result = await runConcrntAction(client => client.retryOperation(plain(reopened)));
			}
		} else if (existing && retryable(existing)) result = await runConcrntAction(client => client.retryOperation(plain(existing)));
		else result = await runConcrntAction(client => client.deleteMessage({ messageUri: copy.messageUri, mediaUris: copy.mediaUris, domain: copy.domain }));
	} catch {
		return false;
	}
	if (result.status !== 'complete') return false;
	try {
		await misskeyApi('hata/concrnt/copies/delete', { copyId: copy.id });
	} catch {
		return false;
	}
	concrntQueueState.copies = concrntQueueState.copies.filter(item => item.id !== copy.id);
	return true;
}

async function loadCopies(): Promise<ConcrntQueueCopy[]> {
	const owner = concrntState.currentOwner;
	try {
		const copies = await misskeyApi('hata/concrnt/copies/pending', { include: ['delete-requested', 'note-deleted'], limit: 100 });
		if (owner === concrntState.currentOwner) {
			concrntQueueState.owner = owner;
			concrntQueueState.copies = copies;
		}
	} catch { /* 前に読んだものを使う。 */ }
	return concrntQueueState.owner === concrntState.currentOwner ? concrntQueueState.copies : [];
}

function memo(work: () => Promise<boolean>): () => Promise<boolean> {
	let value: Promise<boolean> | undefined;
	return () => value ??= work();
}

/** 次に起きる時刻を決める。いちばん早い待ちと、残った写しの削除の間隔。 */
function schedule(minimum = 0): void {
	globalThis.clearTimeout(timer);
	if (!concrntState.connection) return;
	const now = Date.now();
	const ccid = concrntState.connection.ccid;
	const times = concrntState.operations
		.filter(operation => operation.type === 'crosspost' && operation.status === 'waiting')
		.map(operation => Date.parse(operation.crosspost?.nextAttemptAt ?? '') || now);
	const deleting = concrntQueueState.owner === concrntState.currentOwner && concrntQueueState.copies.some(item => item.state === 'delete-requested' && item.ccid === ccid);
	if (deleting) times.push(now + nextConcrntRetryDelay(Math.max(deleteAttempts - 1, 0)));
	if (!times.length) return;
	const delay = Math.max(Math.min(...times) - now, minimum, 0);
	timer = globalThis.setTimeout(() => { void wake(); }, delay);
}

async function wake(): Promise<void> {
	// サーバーにつながらなかった接続は、つながり直しを確かめる（つながれば runtime から待ちを回す）。
	if (concrntState.status === 'offline' && concrntState.connection && !concrntState.busy) await recheckConcrnt().catch(() => undefined);
	await run(false);
}

/** 待ちを送り、消す待ちの写しを消す（送るタブになれたときだけ）。送れた数・送れなかった数を返す。 */
async function sweep(force: boolean, stillSender: () => Promise<boolean>): Promise<{ sent: number; failed: number }> {
	const counts = { sent: 0, failed: 0 };
	// ほかのタブの書き込みを拾う。
	await withConcrntQueueStore(async () => undefined);
	const copies = await loadCopies();
	const probe = memo(online);
	const now = Date.now();
	for (const operation of concrntState.operations.filter(item => item.type === 'crosspost')) {
		if (!await stillSender()) return counts;
		let outcome: Outcome | undefined;
		if (operation.status === 'waiting') {
			const due = force || operation.crosspost?.messageUri || Date.parse(operation.crosspost?.nextAttemptAt ?? '') <= now;
			if (!due) continue;
			outcome = await attempt(operation.id, probe).catch(() => undefined);
			if (outcome === 'failed') counts.failed++;
		} else if ((operation.status === 'unknown' || operation.status === 'failed') && operation.crosspost?.operationId) {
			outcome = await settleLinked(operation, probe).catch(() => undefined);
		}
		if (outcome === 'sent') counts.sent++;
	}
	// 写しの削除は諦めない。いまのつなぎと違うアカウントの写しは署名できないので送らない。
	const deleting = copies.filter(item => item.state === 'delete-requested' && item.ccid === concrntState.connection?.ccid);
	let left = deleting.length;
	if (left && await probe()) {
		for (const copy of deleting) {
			if (!await stillSender()) break;
			if (await deleteCopy(copy)) left--;
		}
	}
	deleteAttempts = left ? deleteAttempts + 1 : 0;
	return counts;
}

async function kick(force: boolean): Promise<void> {
	if (!concrntState.initialized) await initializeConcrnt().catch(() => undefined);
	if (!concrntState.connection) return;
	let result: { sent: number; failed: number } | typeof BUSY | undefined;
	try {
		result = await withSender(false, stillSender => sweep(force, stillSender));
	} catch {
		// 保存が読めない・接続が変わったなど。次のきっかけか、次に起きる時刻で回す。
		if (concrntQueueState.copies.length) deleteAttempts++;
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

function toastOutcome(outcome: Outcome): void {
	if (outcome === 'sent') os.toast(queueCopy.sent);
	else if (outcome === 'waiting') os.toast(queueCopy.waiting);
	else os.toast(queueCopy.failed);
}

/** 待ちを 1 件、いますぐ送ってみる（ほかのタブが送っている間は、空くまで待つ）。 */
async function sendNow(id: string): Promise<Outcome> {
	const outcome = await serial(async () => {
		const result = await withSender(true, () => attempt(id, memo(online)));
		return result === BUSY ? 'waiting' : result;
	}).catch(() => 'failed' as const);
	schedule();
	return outcome;
}

/**
 * Hataskey のノートが作れたあとに呼ぶ。鍵と時刻（ノートの createdAt）を決めて待ちとして記録し、すぐ 1 回送る。
 * つながらなければ待ち（つながったら送る）。送れたら写しの対応を書く。結果はトーストで 1 回知らせる。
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
	const outcome = await sendNow(id);
	toastOutcome(outcome);
	return outcome === 'cancelled' ? 'failed' : outcome;
}

/** 送れなかった・結果が分からない待ちを、利用者が選んで送り直す（同じ鍵と時刻。24 時間の数え直し）。 */
export async function retryConcrntCrosspost(operationId: string): Promise<'sent' | 'waiting' | 'failed'> {
	try {
		await change(operationId, operation => operation.type === 'crosspost' && (operation.status === 'failed' || operation.status === 'unknown')
			? patch(operation, 'waiting', { attempts: 0, firstFailedAt: undefined, cancelReason: undefined, nextAttemptAt: new Date().toISOString() })
			: undefined);
	} catch {
		return 'failed';
	}
	const outcome = await sendNow(operationId);
	return outcome === 'cancelled' ? 'failed' : outcome;
}

/** ノートの待ち（まだ送れていない同時投稿）を取り消す。取り消したら true。 */
export async function cancelConcrntCrosspost(noteId: string): Promise<boolean> {
	let cancelled = false;
	try {
		const operations = await withConcrntQueueStore((store, account, ccid) => store.loadOperations(account, ccid));
		for (const operation of operations) {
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
