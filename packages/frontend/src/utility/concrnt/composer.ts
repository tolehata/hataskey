/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: CTL の投稿ポップアップとタイムラインが共有する、下書きとリスト選択の状態。
// ポップアップを閉じても下書きは残し、接続先の本人が変わった時だけ破棄する。

import { computed, reactive, ref, watch } from 'vue';
import type { Component, InjectionKey, Ref } from 'vue';
import { concrntState, loadConcrntListSelection, runConcrntAction, saveConcrntListSelection } from './runtime.js';
import { hasConcrntConsent } from './consent.js';
import type { ConcrntList, ConcrntMedia, ConcrntMessage, ConcrntPinnedList, ConcrntPublishResult } from './types.js';
import type { ConcrntSearchFilter, ConcrntSearchTab } from './explore.js';
import { i18n } from '@/i18n.js';
const composerCopy = i18n.ts._hata._concrnt._composer;
const composerCopyX = i18n.tsx._hata._concrnt._composer;

export const concrntListState = reactive({
	items: [] as ConcrntList[],
	/** The saved selection for the current identity has been read. */
	selectionReady: false,
	/** `items` reflect a successful fetch for the current identity. */
	ready: false,
	loading: false,
	pending: false,
	error: '',
	uri: '',
});

export const concrntDraft = reactive({
	body: '',
	attachments: [] as ConcrntMedia[],
	emojis: {} as Record<string, { imageURL?: string }>,
	target: null as ConcrntMessage | null,
	mode: 'reply' as 'reply' | 'quote',
	/** A send whose result is not confirmed must never be repeated from the same draft. */
	blocked: false,
	// world-app style destinations. `null` follows the selected list's defaults.
	profile: null as string | null,
	postHome: null as boolean | null,
	destinations: null as string[] | null,
	/** 旗鯖fork: 送り先を変えたときに窓を開いていた所（concrntPostSourceKey）。変えていなければ null。 */
	destinationSource: null as string | null,
});

/** Incremented after a confirmed post so open timelines can refresh. */
export const concrntPostedRevision = ref(0);

let listRequest = 0;

export function resetConcrntDraft(): void {
	concrntDraft.body = '';
	concrntDraft.attachments = [];
	concrntDraft.emojis = {};
	concrntDraft.target = null;
	concrntDraft.blocked = false;
	resetConcrntDestinations();
}

/** Back to the selected list's defaults (world-app's reset button). */
export function resetConcrntDestinations(): void {
	concrntDraft.profile = null;
	concrntDraft.postHome = null;
	concrntDraft.destinations = null;
}

/** 空の uri は「ホーム」（自分のホームの TL だけ）。先頭のピンのリストは選ばない（設計書 6.2）。 */
export const concrntSelectedList = computed(() => concrntListState.uri
	? concrntListState.items.find(list => list.uri === concrntListState.uri)
	: undefined);
/**
 * 旗鯖fork: 投稿窓を開いた所が自分のリストを持つとき（デッキの CTL の列）、そのリストの URI（空文字はホーム）。
 * null はナビバーと共有の選び（concrntListState.uri）。開く側が渡し、窓を閉じたら null に戻る（居座らない）。
 */
const concrntPostSource = ref<string | null>(null);
/**
 * 旗鯖fork: 投稿窓をコミュニティの TL（探すから開いたもの。設計書 6.10）から開いたとき、そのコミュニティの URI。
 * あるときは、リスト（ナビバーの隠れた選びを含む）を見ず、送り先の既定をホームとそのコミュニティにする（公式アプリの TL のページと同じ）。
 */
const concrntPostCommunity = ref<string | null>(null);
/** 投稿の既定の送り先を決めるリスト。渡されたリストが無い・消えているときは、ホームだけ（設計書の裁定 15）。 */
const concrntPostList = computed(() => {
	if (concrntPostCommunity.value) return undefined;
	const uri = concrntPostSource.value ?? concrntListState.uri;
	return uri ? concrntListState.items.find(list => list.uri === uri) : undefined;
});
/**
 * 旗鯖fork: 中の投稿カードの返信・引用が渡す送り先のリスト（空文字はホーム）。
 * デッキの CTL の列（ConcrntTimeline）は列のリストを、探すの投稿の結果・投稿の詳細のページ・プロフィールのページは ''（ホームだけ）を渡す
 * （そこでは共有の選びが見えていないので、見ていない所へ配らない。裁定 29）。提供の無い所（小窓など）は共有の選びのまま。
 */
export const concrntPostListKey: InjectionKey<Ref<string | undefined>> = Symbol('concrntPostList');
/** 旗鯖fork: コミュニティの TL（ConcrntTimeline）が中のカードに渡す、返信・引用の送り先のコミュニティ。undefined ならコミュニティの TL ではない。 */
export const concrntPostCommunityKey: InjectionKey<Ref<string | undefined>> = Symbol('concrntPostCommunity');
/** A list's default profile is used only if it is one of this account's profiles. */
export const concrntPostProfile = computed(() => {
	const owned = (id: string | null | undefined) => id != null && (concrntState.profiles.length === 0 || concrntState.profiles.some(profile => profile.id === id));
	if (owned(concrntDraft.profile)) return concrntDraft.profile!;
	const preset = concrntPostList.value?.defaultProfile;
	return owned(preset) ? preset! : concrntState.settings.profile;
});
export const concrntDestinations = computed(() => concrntDraft.destinations ?? (concrntPostCommunity.value ? [concrntPostCommunity.value] : concrntPostList.value?.defaultPostTimelines ?? []));
export const concrntPostHome = computed(() => concrntDraft.postHome ?? (concrntPostCommunity.value ? true : concrntPostList.value?.defaultPostHome !== false));
export const concrntDestinationsCustomized = computed(() => concrntDraft.profile != null || concrntDraft.postHome != null || concrntDraft.destinations != null);
/** Communities the user has put in a list (world-app's "known communities"), plus each list's own post defaults. */
export const concrntKnownTimelines = computed(() => [...new Set(concrntListState.items.flatMap(list => [...(list.communities ?? []), ...list.defaultPostTimelines]))]);

export const concrntDestinationLabel = computed(() => {
	if (!concrntListState.selectionReady || !concrntListState.ready || concrntListState.pending) return composerCopy.checking;
	const count = concrntDestinations.value.length;
	if (concrntPostHome.value) return count ? composerCopyX.homeAndCount({ count }) : composerCopy.home;
	return count ? composerCopyX.count({ count }) : composerCopy.unselected;
});

export const concrntDestinationProblem = computed(() => {
	if (concrntListState.pending) return composerCopy.saving;
	if (!concrntListState.selectionReady || !concrntListState.ready) return composerCopy.notReady;
	if (!concrntPostHome.value && !concrntDestinations.value.length) return composerCopy.noDestination;
	return '';
});

let inflight: { id: number; promise: Promise<boolean> } | null = null;

/**
 * Reads the saved selection once per identity, then fetches the lists. Returns false when stale or failed.
 * Concurrent callers (several CTL columns, the post form) share one request instead of invalidating each other.
 */
export function refreshConcrntLists(): Promise<boolean> {
	if (inflight?.id === listRequest) return inflight.promise;
	const entry = { id: listRequest + 1, promise: fetchLists() };
	inflight = entry;
	void entry.promise.finally(() => { if (inflight === entry) inflight = null; });
	return entry.promise;
}

async function fetchLists(): Promise<boolean> {
	const id = ++listRequest;
	const revision = concrntState.revision;
	concrntListState.loading = true;
	concrntListState.error = '';
	concrntListState.ready = false;
	const current = () => id === listRequest && revision === concrntState.revision;
	try {
		if (!concrntListState.selectionReady) {
			const saved = await loadConcrntListSelection();
			if (!current()) return false;
			concrntListState.uri = saved ?? '';
			concrntListState.selectionReady = true;
		}
		const items = await runConcrntAction(client => client.getLists(concrntState.settings.profile));
		if (!current()) return false;
		concrntListState.items = items;
		concrntListState.ready = true;
		return true;
	} catch {
		if (current()) concrntListState.error = composerCopy.listsFailed;
		return false;
	} finally {
		if (current()) concrntListState.loading = false;
	}
}

/** Persist first: the destination may change only after the selection is saved. */
export async function selectConcrntList(uri: string): Promise<boolean> {
	if (concrntListState.pending || (uri && !concrntListState.items.some(list => list.uri === uri))) return false;
	const revision = concrntState.revision;
	concrntListState.pending = true;
	try {
		await saveConcrntListSelection(uri || null);
		if (revision !== concrntState.revision) return false;
		concrntListState.uri = uri;
		concrntListState.selectionReady = true;
		return true;
	} finally {
		if (revision === concrntState.revision) concrntListState.pending = false;
	}
}

function clearLists(): void {
	listRequest++;
	inflight = null;
	Object.assign(concrntListState, { items: [], selectionReady: false, ready: false, loading: false, pending: false, error: '', uri: '' });
}

// Reconnecting or changing notification preferences must not discard the current draft.
// Credentials and profiles still form a strict boundary: never move a draft to another identity.
watch(() => JSON.stringify([concrntState.currentOwner, concrntState.connection?.ccid, concrntState.connection?.ckid, concrntState.connection?.domain, concrntState.settings.profile]), resetConcrntDraft);
watch(() => concrntState.revision, clearLists);
watch(() => concrntState.revision, clearPins);

async function openDialog(load: () => Promise<{ default: Component }>, props: Record<string, unknown> = {}, onClosed?: () => void): Promise<void> {
	const [os, component] = await Promise.all([import('@/os.js'), load()]);
	const { dispose } = os.popup(component.default, props, { closed: () => { onClosed?.(); dispose(); } });
}

/** The send journal: results to confirm and unsent steps to continue. */
export function openConcrntHistory(onClosed?: () => void): Promise<void> {
	return openDialog(() => import('@/components/concrnt/ConcrntHistoryDialog.vue'), {}, onClosed);
}

/**
 * 投稿の詳細のページの道すじに載せてよい URI か確かめ、そのまま返す（設計書 6.5）。道すじの :uri は人が書き換えられるので、
 * cckv:// か ccfs:// で、持ち主（ホスト）が CCID の形、ユーザー・ポート・クエリ・# が無く、パスに空白・バックスラッシュ・「..」の段が無いものだけ。
 * それ以外は undefined（ページは読みに行かず、見つからないと出す）。
 */
export function concrntMessageUriOf(value: unknown): string | undefined {
	if (typeof value !== 'string' || value.length > 1000) return undefined;
	const match = /^(cckv|ccfs):\/\/([a-zA-Z0-9]{1,100})(\/[^\s\\?#]*)?$/.exec(value);
	if (!match) return undefined;
	const path = match[3] ?? '';
	if (path.split('/').some(segment => segment === '.' || segment === '..')) return undefined;
	return value;
}

/** 投稿の詳細のページの道すじ。URI は 1 つの段にまとめて符号化する。 */
export function concrntMessagePath(uri: string): string {
	return `/concrnt/messages/${encodeURIComponent(uri)}`;
}

/**
 * 投稿の詳細のページへ進む（設計書 6.5。前のポップアップ ConcrntNoteDialog の置き換え）。
 * ページの中から呼ぶときはその枠のルーターを渡す。渡さなければメインのルーター（押したときだけ読む）。
 */
export async function openConcrntMessage(uri: string, router?: { pushByPath: (path: string) => void } | null): Promise<void> {
	const path = concrntMessagePath(uri);
	if (router) { router.pushByPath(path); return; }
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath(path);
}

/** 元の文書と署名の窓（「…」→「詳細」）。 */
export function openConcrntDocument(uri: string, webUrl: string): Promise<void> {
	return openDialog(() => import('@/components/concrnt/ConcrntDocumentDialog.vue'), { uri, webUrl });
}

/** プロフィールのページの道すじ（設計書 6.4）。main は省く。 */
export function concrntUserPath(ccid: string, profile = 'main'): string {
	return `/concrnt/users/${encodeURIComponent(ccid)}${profile && profile !== 'main' ? `/${encodeURIComponent(profile)}` : ''}`;
}

/**
 * プロフィールのページへ進む。ページの中（デッキの列・HataGoes の枠など）から呼ぶときは、その枠のルーターを渡す。
 * 渡さなければ（ポップアップなど）メインのルーター。ルーターは押したときだけ読む（試しやポップアップで読み込みを重くしない）。
 */
export async function openConcrntUser(ccid: string, profile = 'main', router?: { pushByPath: (path: string) => void } | null): Promise<void> {
	const path = concrntUserPath(ccid, profile);
	if (router) { router.pushByPath(path); return; }
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath(path);
}

let dialogOpen = false;

/**
 * 旗鯖fork: いま投稿窓を開いている所（無ければナビバー）の印。コミュニティ・渡されたリスト・共有の選び（その値）で分ける。
 * 送り先を変えた下書きは、この印が違う所から開くと送り先だけ既定に戻す（見ていない所へ配らない。裁定 30）。
 */
function concrntPostSourceKey(): string {
	if (concrntPostCommunity.value) return `community:${concrntPostCommunity.value}`;
	if (concrntPostSource.value !== null) return `list:${concrntPostSource.value}`;
	return `shared:${concrntListState.uri}`;
}

// 送り先を変えたら、そのときの所を下書きに覚える（既定に戻したら忘れる）。
watch(() => [concrntDraft.profile, concrntDraft.postHome, concrntDraft.destinations], () => {
	concrntDraft.destinationSource = concrntDestinationsCustomized.value ? concrntPostSourceKey() : null;
}, { flush: 'sync' });

/** Open the CTL post form. A reply/quote target replaces the previous one unless a send is unresolved. */
export async function openConcrntPostForm(options: { target?: ConcrntMessage; mode?: 'reply' | 'quote'; list?: string; community?: string } = {}): Promise<void> {
	if (options.target && !concrntDraft.blocked) {
		concrntDraft.target = options.target;
		concrntDraft.mode = options.mode ?? 'reply';
	}
	if (dialogOpen) return;
	dialogOpen = true;
	// 開いている窓の送り先は途中で替えない。開くたびに、渡されたリスト（無ければ共有の選び）で決め直す。
	concrntPostSource.value = options.list ?? null;
	concrntPostCommunity.value = options.community ?? null;
	// 送り先を変えた下書きを別の所から開いたら、送り先だけ既定に戻す（本文と画像は残す）。
	if (concrntDestinationsCustomized.value && concrntDraft.destinationSource !== concrntPostSourceKey()) resetConcrntDestinations();
	const release = () => { dialogOpen = false; concrntPostSource.value = null; concrntPostCommunity.value = null; };
	try {
		await openDialog(() => import('@/components/concrnt/ConcrntPostFormDialog.vue'), {}, release);
	} catch (error) {
		release();
		throw error;
	}
}

/** 旗鯖fork: 探す（設計書 6.10）を開くときに渡すもの。札の名前（labels）は札の値（URI・CCID）ごとの見出し。 */
export interface ConcrntExploreOpening {
	target?: ConcrntSearchTab;
	filters?: ConcrntSearchFilter[];
	labels?: Record<string, string>;
}

/** CTL の探すを出せる画面（Hataskey UI の通常表示）が出ている間だけ true。simple.vue が書く。 */
export const concrntExploreHost = ref(false);
/** ほかのページ（プロフィールの 🔍）から頼まれた探す。simple.vue が CTL に移って開き、null に戻す。 */
export const concrntExploreRequest = ref<ConcrntExploreOpening | null>(null);

/** CTL に移って探すを開く（プロフィールの 🔍）。ルーターは押したときだけ読む。 */
export async function openConcrntExplore(opening: ConcrntExploreOpening): Promise<void> {
	concrntExploreRequest.value = opening;
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath('/');
}

/** 2 段目に出すピン。指すリストが消えたピンは黙って飛ばし（文書は書き換えない）、ピンの順を保つ。 */
export function concrntVisiblePins(pins: readonly ConcrntPinnedList[], lists: readonly ConcrntList[]): ConcrntPinnedList[] {
	const known = new Set(lists.map(list => list.uri));
	return pins.filter(pin => known.has(pin.uri));
}

/** 公式アプリと共用のピン（2 段目の並び）。リストの一覧（concrntListState）とは別に読む。 */
export const concrntPinState = reactive({
	items: [] as ConcrntPinnedList[],
	/** `items` reflect a successful read for the current identity. */
	ready: false,
	loading: false,
	saving: false,
});

let pinRequest = 0;

function clearPins(): void {
	pinRequest++;
	Object.assign(concrntPinState, { items: [], ready: false, loading: false, saving: false });
}

/** ピンを読み直す。同意が無い間は何も送らず false を返す。 */
export async function refreshConcrntPins(): Promise<boolean> {
	if (!hasConcrntConsent()) return false;
	const id = ++pinRequest;
	const revision = concrntState.revision;
	const current = () => id === pinRequest && revision === concrntState.revision;
	concrntPinState.loading = true;
	try {
		const items = await runConcrntAction(client => client.getPinnedLists(concrntState.settings.profile));
		if (!current()) return false;
		concrntPinState.items = items;
		concrntPinState.ready = true;
		return true;
	} catch {
		return false;
	} finally {
		if (current()) concrntPinState.loading = false;
	}
}

/**
 * ピンを書く（service が書く直前に読み直して change に通し、送った記録を通す）。書いたあとはピンとリストを読み直す。
 * 同意が無い間は何も読まず書かずに null を返す。
 */
export async function saveConcrntPins(change: (current: ConcrntPinnedList[]) => ConcrntPinnedList[]): Promise<ConcrntPublishResult | null> {
	if (!hasConcrntConsent()) return null;
	const revision = concrntState.revision;
	concrntPinState.saving = true;
	try {
		return await runConcrntAction(client => client.savePinnedLists(concrntState.settings.profile, change));
	} finally {
		if (revision === concrntState.revision) {
			await Promise.all([refreshConcrntPins(), refreshConcrntLists()]);
			if (revision === concrntState.revision) concrntPinState.saving = false;
		}
	}
}
