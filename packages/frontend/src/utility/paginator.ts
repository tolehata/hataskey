/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, shallowRef, triggerRef } from 'vue';
import * as Misskey from 'misskey-js';
import type { ComputedRef, Ref, ShallowRef } from 'vue';
import type { TimelineAdMarker } from '@/utility/timeline-ad.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { firstPageEpoch, firstPageKey, mergeFirstPage, readFirstPage, saveFirstPage, takeBootRequest } from '@/utility/timeline-first-page.js';
import { markTimelineAdPage } from '@/utility/timeline-ad.js';

const MAX_ITEMS = 30;
const MAX_QUEUE_ITEMS = 100;
const FIRST_FETCH_LIMIT = 15;
/** 旗鯖fork: 控えを出しているとき、取り直しに失敗したら送り直すまでの待ち */
const FIRST_PAGE_RETRY_DELAYS_MS = [2000, 5000];
const SECOND_FETCH_LIMIT = 30;

export type MisskeyEntity = TimelineAdMarker & {
	id: string;
	createdAt: string;
};

type FilterByEpRes<E extends Record<string, any>> = {
	[K in keyof E]: E[K]['res'] extends Array<{ id: string }> ? K : never
}[keyof E];
export type PaginatorCompatibleEndpointPaths = FilterByEpRes<Misskey.Endpoints>;
export type PaginatorCompatibleEndpoints = {
	[K in PaginatorCompatibleEndpointPaths]: Misskey.Endpoints[K];
};

export type PaginatorReplacementState = {
	canFetchOlder: boolean;
	canFetchNewer: boolean;
	initialId?: string | null;
	initialDate?: number | null;
	initialDirection?: 'newer' | 'older';
};

export interface IPaginator<T = unknown, _T = T & MisskeyEntity> {
	/**
	 * 外部から直接操作しないでください
	 */
	items: Ref<_T[]> | ShallowRef<_T[]>;
	queuedAheadItemsCount: Ref<number>;
	/** Snapshot for previews; queue mutations remain owned by the paginator. */
	readonly queuedAheadItems: Readonly<ShallowRef<readonly _T[]>>;
	fetching: Ref<boolean>;
	fetchingOlder: Ref<boolean>;
	fetchingNewer: Ref<boolean>;
	canFetchOlder: Ref<boolean>;
	canFetchNewer: Ref<boolean>;
	canSearch: boolean;
	error: Ref<boolean>;
	fetchOlderFailed: Ref<boolean>;
	computedParams: ComputedRef<Misskey.Endpoints[PaginatorCompatibleEndpointPaths]['req'] | null | undefined> | null;
	initialId: MisskeyEntity['id'] | null;
	initialDate: number | null;
	initialDirection: 'newer' | 'older';
	noPaging: boolean;
	searchQuery: Ref<null | string>;
	order: Ref<'newest' | 'oldest'>;

	init(): Promise<void>;
	reload(): Promise<void>;
	fetchOlder(): Promise<void>;
	fetchNewer(options?: { toQueue?: boolean }): Promise<void>;
	trim(trigger?: boolean): void;
	unshiftItems(newItems: (_T)[]): void;
	pushItems(oldItems: (_T)[]): void;
	prepend(item: _T): void;
	enqueue(item: _T): void;
	releaseQueue(): void;
	removeItem(id: string): void;
	updateItem(id: string, updater: (item: _T) => _T): void;
	insertItemAt(item: _T, index: number, queue?: boolean): void;
	/** Commit a fully prepared page and retire requests belonging to the previous page. */
	replaceItems?(items: _T[], state: PaginatorReplacementState): void;
	/** 旗鯖fork: 次に開くときすぐ出せるよう、先頭のページを控える */
	keepFirstPage?(): void;
	/** 旗鯖fork: 1 ページ目を受け取ってからストリームにつながるまでに投稿された分を取る */
	fetchMissed?(options?: { toQueue?: boolean }): Promise<void>;
	/** 旗鯖fork: 一覧の先頭に新着をつなぐ直前に呼ぶ。最初の読み込み・続き・控えとの合流・入れ替えでは呼ばない */
	beforePrepend?: (() => void) | null;
}

export class Paginator<
	Endpoint extends PaginatorCompatibleEndpointPaths,
	E extends PaginatorCompatibleEndpoints[Endpoint] = PaginatorCompatibleEndpoints[Endpoint],
	T extends E['res'][number] & MisskeyEntity = E['res'][number] & MisskeyEntity,
	SRef extends boolean = false,
> implements IPaginator {
	/**
	 * 外部から直接操作しないでください
	 */
	public items: SRef extends true ? ShallowRef<T[]> : Ref<T[]>;

	public queuedAheadItemsCount = ref(0);
	public readonly queuedAheadItems = shallowRef<readonly T[]>([]);
	public fetching = ref(true);
	public fetchingOlder = ref(false);
	public fetchingNewer = ref(false);
	public canFetchOlder = ref(false);
	public canFetchNewer = ref(false);
	public canSearch = false;
	public error = ref(false);
	public fetchOlderFailed = ref(false);
	private endpoint: Endpoint;
	private limit: number;
	private params: E['req'] | (() => E['req']);
	public computedParams: ComputedRef<E['req'] | null | undefined> | null;
	public initialId: MisskeyEntity['id'] | null = null;
	public initialDate: number | null = null;

	// 初回読み込み時、initialIdを基準にそれより新しいものを取得するか古いものを取得するか
	// newer: initialIdより新しいものを取得する
	// older: initialIdより古いものを取得する (default)
	public initialDirection: 'newer' | 'older';

	private offsetMode: boolean;
	public noPaging: boolean;
	public searchQuery = ref<null | string>('');
	private searchParamName: keyof E['req'] | 'search';
	private canFetchDetection: 'safe' | 'limit' | null = null;
	private aheadQueue: T[] = [];
	private requestGeneration = 0;
	private useShallowRef: SRef;
	private firstPage: { isReading?(): boolean; onRefreshed?(fresh: readonly T[], requestedAt: number): void; onRequested?(endpoint: string, data: Record<string, unknown>, fromBoot: boolean): void } | null;
	public beforePrepend: (() => void) | null = null;
	private firstPageUsed = false;
	/** 旗鯖fork: 待たせている分と一覧の間が抜けているので、出すときは一覧ごと入れ替える */
	private queueReplacesItems = false;
	private firstPageKey: string | null = null;
	/** サーバーから 1 ページ目を受け取れたときの、控えの世代と、その中でいちばん新しい ID */
	private firstPageReceived: { epoch: number; newestId: string | null } | null = null;
	/** 取り直した 1 ページ目。表示中のノートは控えのオブジェクトのまま残すので、次の控えにはこちらの新しい中身を残す（残さないと、開くたびに古いリアクション数から始まる） */
	private firstPageFresh = new Map<string, T>();

	// 配列内の要素をどのような順序で並べるか
	// newest: 新しいものが先頭 (default)
	// oldest: 古いものが先頭
	// NOTE: このようなプロパティを用意してこっち側で並びを管理せずに、Setで持っておき参照者側が好きに並び変えるような設計の方がすっきりしそうなものの、Vueのレンダリングのたびに並び替え処理が発生することになったりしそうでパフォーマンス上の懸念がある
	public order: Ref<'newest' | 'oldest'>;

	constructor(endpoint: Endpoint, props: {
		limit?: number;
		params?: E['req'] | (() => E['req']);
		computedParams?: ComputedRef<E['req'] | null | undefined>;

		/**
		 * 検索APIのような、ページング不可なエンドポイントを利用する場合
		 * (そのようなAPIをこの関数で使うのは若干矛盾してるけど)
		 */
		noPaging?: boolean;

		offsetMode?: boolean;

		initialId?: MisskeyEntity['id'];
		initialDate?: number | null;
		initialDirection?: 'newer' | 'older';

		order?: 'newest' | 'oldest';

		// 一部のAPIはさらに遡れる場合でもパフォーマンス上の理由でlimit以下の結果を返す場合があり、その場合はsafe、それ以外はlimitにすることを推奨
		canFetchDetection?: 'safe' | 'limit';

		useShallowRef?: SRef;

		canSearch?: boolean;
		searchParamName?: keyof E['req'];

		/** 旗鯖fork: 直前に開いていた 1 ページ目をすぐ出し、裏で最新に合わせる（timeline-first-page.ts） */
		firstPage?: {
			/** 一覧の途中を読んでいるか。読んでいる間は、最新が届いても一覧を動かさず、新しい分を待たせる */
			isReading?(): boolean;
			/** 控えを出したあとに最新が届いたとき。表示中のノートへ新しい値を渡すために使う。requestedAt は要求を送った時刻 */
			onRefreshed?(fresh: readonly T[], requestedAt: number): void;
			/** 1 ページ目を普通に取ったとき。要求の形を渡す */
			onRequested?(endpoint: string, data: Record<string, unknown>, fromBoot: boolean): void;
		};
	}) {
		this.endpoint = endpoint;
		this.useShallowRef = (props.useShallowRef ?? false) as SRef;
		if (this.useShallowRef) {
			this.items = shallowRef<T[]>([]);
		} else {
			this.items = ref<T[]>([]) as Ref<T[]>;
		}

		this.limit = props.limit ?? FIRST_FETCH_LIMIT;
		this.params = props.params ?? {};
		this.computedParams = props.computedParams ?? null;
		this.order = ref(props.order ?? 'newest');
		this.initialId = props.initialId ?? null;
		this.initialDate = props.initialDate ?? null;
		this.initialDirection = props.initialDirection ?? 'older';
		this.canFetchDetection = props.canFetchDetection ?? null;
		this.noPaging = props.noPaging ?? false;
		this.offsetMode = props.offsetMode ?? false;
		this.canSearch = props.canSearch ?? false;
		this.searchParamName = props.searchParamName ?? 'search';
		this.firstPage = props.firstPage ?? null;

		this.getNewestId = this.getNewestId.bind(this);
		this.getOldestId = this.getOldestId.bind(this);
		this.init = this.init.bind(this);
		this.reload = this.reload.bind(this);
		this.fetchOlder = this.fetchOlder.bind(this);
		this.fetchNewer = this.fetchNewer.bind(this);
		this.unshiftItems = this.unshiftItems.bind(this);
		this.pushItems = this.pushItems.bind(this);
		this.prepend = this.prepend.bind(this);
		this.enqueue = this.enqueue.bind(this);
		this.releaseQueue = this.releaseQueue.bind(this);
		this.removeItem = this.removeItem.bind(this);
		this.updateItem = this.updateItem.bind(this);
		this.insertItemAt = this.insertItemAt.bind(this);
		this.replaceItems = this.replaceItems.bind(this);
	}

	private getNewestId(): string | null | undefined {
		// 様々な要因により並び順は保証されないのでソートが必要
		if (this.aheadQueue.length > 0) {
			return this.aheadQueue.map(x => x.id).sort().at(-1);
		}
		return this.items.value.map(x => x.id).sort().at(-1);
	}

	private getOldestId(): string | null | undefined {
		// 様々な要因により並び順は保証されないのでソートが必要
		return this.items.value.map(x => x.id).sort().at(0);
	}

	public async init(): Promise<void> {
		const generation = ++this.requestGeneration;
		this.items.value = [];
		this.setAheadQueue([]);
		this.queueReplacesItems = false;
		this.fetching.value = true;
		this.fetchingOlder.value = false;
		this.fetchingNewer.value = false;
		this.fetchOlderFailed.value = false;

		const data: E['req'] = {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			...(this.searchQuery.value != null && this.searchQuery.value.trim() !== '' ? { [this.searchParamName]: this.searchQuery.value } : {}),
			limit: this.limit ?? FIRST_FETCH_LIMIT,
			allowPartial: true,
			...((this.initialId == null && this.initialDate == null) && this.initialDirection === 'newer' ? {
				sinceId: '0',
			} : this.initialDirection === 'newer' ? {
				sinceId: this.initialId ?? undefined,
				sinceDate: this.initialDate ?? undefined,
			} : (this.initialId || this.initialDate) && this.initialDirection === 'older' ? {
				untilId: this.initialId ?? undefined,
				untilDate: this.initialDate ?? undefined,
			} : {}),
		};

		// 旗鯖fork: 控えがあれば先に出す。手で更新したとき（2 回目以降の init）は、今までどおり取り直してから出す
		const latest = this.firstPage != null && this.initialId == null && this.initialDate == null && this.initialDirection === 'older' && !this.searchQuery.value;
		this.firstPageKey = latest ? firstPageKey(this.endpoint, data) : null;
		const saved = this.firstPageKey != null && !this.firstPageUsed ? readFirstPage<T>(this.firstPageKey) : null;
		const booted = this.firstPageKey != null && !this.firstPageUsed ? takeBootRequest(this.endpoint, data) as Promise<E['res']> | null : null;
		this.firstPageUsed = true;
		this.firstPageReceived = null;
		this.firstPageFresh.clear();
		let epoch = firstPageEpoch();
		let requestedAt = Date.now();
		if (saved != null) {
			this.pushItems(saved);
			this.canFetchOlder.value = true;
			this.error.value = false;
			this.fetching.value = false;
		}
		if (latest) this.firstPage?.onRequested?.(this.endpoint, data, booted != null);

		const request = () => misskeyApi<E['res'], Endpoint, E['req']>(this.endpoint, data);
		// 先取りが失敗していたら、普通に取り直す
		let apiRes = (await (booted?.catch(request) ?? request()).catch(() => null)) as T[] | null;
		// 控えを出しているときは、見せたまま少し待って送り直す。控えとの間が抜けたまま新しいノートが積まれないようにする
		for (const delay of saved != null ? FIRST_PAGE_RETRY_DELAYS_MS : []) {
			if (apiRes != null || generation !== this.requestGeneration) break;
			await new Promise(resolve => window.setTimeout(resolve, delay));
			if (generation !== this.requestGeneration) return;
			epoch = firstPageEpoch();
			requestedAt = Date.now();
			apiRes = (await request().catch(() => null)) as T[] | null;
		}

		if (generation !== this.requestGeneration) return;
		if (apiRes == null) {
			this.items.value = [];
			this.error.value = true;
			this.fetching.value = false;
			return;
		}
		this.firstPageReceived = { epoch, newestId: apiRes.map(x => x.id).sort().at(-1) ?? null };

		if (saved != null) {
			const fresh = markTimelineAdPage(apiRes, 'initial');
			this.firstPageFresh = new Map(fresh.map(x => [x.id, x]));
			this.refreshFirstPage(fresh, saved);
			this.firstPage?.onRefreshed?.(apiRes, requestedAt);
			return;
		}

		// 逆順で返ってくるので
		if ((this.initialId || this.initialDate) && this.initialDirection === 'newer') {
			apiRes.reverse();
		}

		this.pushItems(markTimelineAdPage(apiRes, 'initial'));

		if (this.canFetchDetection === 'limit') {
			if (apiRes.length < FIRST_FETCH_LIMIT) {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = false;
			} else {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = true;
			}
		} else if (this.canFetchDetection === 'safe' || this.canFetchDetection == null) {
			if (apiRes.length === 0 || this.noPaging) {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = false;
			} else {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = true;
			}
		}

		this.error.value = false;
		this.fetching.value = false;
	}

	/** 旗鯖fork: 控え saved を出している一覧に、取り直した 1 ページ目 fresh を合わせる */
	private refreshFirstPage(fresh: T[], saved: readonly T[]): void {
		const current = this.items.value as T[];
		const savedIds = new Set(saved.map(x => x.id));

		if (fresh.length > 0 && this.firstPage?.isReading?.()) {
			// 読んでいるノートを動かさない。消えたノートだけを外し、新しい分は「新しいノート」として待たせる
			const freshIds = new Set(fresh.map(x => x.id));
			const oldestFresh = fresh.map(x => x.id).sort()[0];
			const connected = current.some(x => freshIds.has(x.id));
			const next = current.filter(x => freshIds.has(x.id) || x.id < oldestFresh || !savedIds.has(x.id));
			if (next.length !== current.length) this.items.value = next;
			this.queueReplacesItems = !connected;
			this.insertInOrder(fresh, true);
			return;
		}

		// 控えの続きを取りに行っている途中なら、その結果は捨てて取り直す（最新の後ろにつなぐと、間が抜ける）
		const oldestSaved = saved.map(x => x.id).sort()[0];
		const olderRequested = this.fetchingOlder.value || current.some(x => !savedIds.has(x.id) && x.id < oldestSaved);
		++this.requestGeneration;
		this.fetchingOlder.value = false;
		this.fetchingNewer.value = false;
		// サーバーは 1 ページ目を limit より少なく返すことがある（allowPartial）。fresh より古い分は、消えたのではなくまだ取っていないだけなので、
		// 続きが届くまで見せておく（外すと、開くたびに一度消えてからまた出る）
		const oldestFresh = fresh.map(x => x.id).sort().at(0);
		const unchecked = oldestFresh == null ? [] : current.filter(x => x.id < oldestFresh);
		this.items.value = [...mergeFirstPage(current, fresh, saved), ...unchecked];
		this.canFetchOlder.value = fresh.length > 0;
		if (oldestFresh != null && (olderRequested || unchecked.length > 0)) void this.refreshOlder(oldestFresh);
	}

	/** 旗鯖fork: 控えのうち 1 ページ目に入らなかった分（untilId より古い分）を、取り直した続きに合わせる */
	private async refreshOlder(untilId: string): Promise<void> {
		const generation = this.requestGeneration;
		this.fetchingOlder.value = true;
		this.fetchOlderFailed.value = false;
		const requestedAt = Date.now();
		const apiRes = (await misskeyApi<E['res'], Endpoint, E['req']>(this.endpoint, {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			limit: SECOND_FETCH_LIMIT,
			untilId,
		}).catch(() => null)) as T[] | null;
		if (generation !== this.requestGeneration) return;

		const current = this.items.value as T[];
		const checked = current.filter(x => x.id >= untilId);
		if (apiRes == null) {
			// 確かめられない分は、消えたノートや抜けがあるかもしれないので残さない。「もっと見る」から取り直せる
			this.items.value = checked;
			this.fetchOlderFailed.value = true;
			this.fetchingOlder.value = false;
			return;
		}
		const shown = new Map(current.map(x => [x.id, x]));
		const page = markTimelineAdPage(apiRes, 'older');
		for (const item of page) this.firstPageFresh.set(item.id, item);
		this.items.value = [...checked, ...page.map(x => shown.get(x.id) ?? x)];
		this.canFetchOlder.value = page.length > 0;
		this.fetchingOlder.value = false;
		this.firstPage?.onRefreshed?.(apiRes, requestedAt);
	}

	/** 旗鯖fork: まだ持っていないノートを ID の順の位置に入れる。toQueue なら、一覧のどれよりも新しい分は待たせる */
	private insertInOrder(candidates: readonly T[], toQueue: boolean): void {
		const items = this.items.value as T[];
		const known = new Set([...items, ...this.aheadQueue].map(x => x.id));
		const missed = candidates.filter(x => !known.has(x.id)).sort((a, b) => a.id < b.id ? 1 : -1);
		if (missed.length === 0) return;
		const insert = (list: T[], item: T) => {
			const index = list.findIndex(x => x.id < item.id);
			list.splice(index === -1 ? list.length : index, 0, item);
		};
		const shownNewest = items.map(x => x.id).sort().at(-1) ?? '';
		const next = items.slice();
		const queue = this.aheadQueue.slice();
		for (const item of missed) insert(toQueue && item.id > shownNewest ? queue : next, item);
		if (next.length !== items.length) this.items.value = next;
		if (queue.length !== this.aheadQueue.length) this.setAheadQueue(queue.slice(0, MAX_QUEUE_ITEMS));
	}

	private setAheadQueue(queue: T[]): void {
		this.aheadQueue = queue;
		this.queuedAheadItems.value = queue.slice();
		this.queuedAheadItemsCount.value = queue.length;
	}

	/** 旗鯖fork: 閉じるときに、いま先頭にある分を次に開くときの控えにする */
	public keepFirstPage(): void {
		if (this.firstPageKey == null || this.initialId != null || this.initialDate != null || this.fetching.value || this.error.value) return;
		// 取り直せていない控えの期限を延ばさない。ミュート・ブロックが変わる前に取った一覧も控えない
		if (this.firstPageReceived?.epoch !== firstPageEpoch()) return;
		const items = (this.queueReplacesItems ? this.aheadQueue : this.items.value) as T[];
		saveFirstPage(this.firstPageKey, items.map(x => this.firstPageFresh.get(x.id) ?? x));
	}

	/**
	 * 旗鯖fork: 1 ページ目を受け取ってからストリームにつながるまでに投稿された分を取り、ID の順の位置に入れる。
	 * 先に流れてきたノートがあっても、その前後が入れ替わったり抜けたりしない（fetchNewer は先頭に足すだけなので使わない）
	 */
	public async fetchMissed(options: { toQueue?: boolean } = {}): Promise<void> {
		const sinceId = this.firstPageReceived?.newestId;
		if (sinceId == null) return;
		const generation = this.requestGeneration;
		const apiRes = (await misskeyApi<E['res'], Endpoint, E['req']>(this.endpoint, {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			limit: SECOND_FETCH_LIMIT,
			sinceId,
		}).catch(() => null)) as T[] | null;
		if (apiRes == null || generation !== this.requestGeneration) return;

		this.insertInOrder(apiRes, options.toQueue ?? false);
	}

	public reload(): Promise<void> {
		return this.init();
	}

	public replaceItems(items: T[], state: PaginatorReplacementState): void {
		++this.requestGeneration;
		this.setAheadQueue([]);
		this.queueReplacesItems = false;
		this.initialId = state.initialId ?? null;
		this.initialDate = state.initialDate ?? null;
		this.initialDirection = state.initialDirection ?? 'older';
		this.items.value = items.slice();
		this.canFetchOlder.value = state.canFetchOlder;
		this.canFetchNewer.value = state.canFetchNewer;
		this.error.value = false;
		this.fetching.value = false;
		this.fetchingOlder.value = false;
		this.fetchingNewer.value = false;
		this.fetchOlderFailed.value = false;
	}

	public async fetchOlder(): Promise<void> {
		if (!this.canFetchOlder.value || this.fetching.value || this.fetchingOlder.value || this.items.value.length === 0) return;
		const generation = this.requestGeneration;
		this.fetchingOlder.value = true;

		const data: E['req'] = {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			...(this.searchQuery.value != null && this.searchQuery.value.trim() !== '' ? { [this.searchParamName]: this.searchQuery.value } : {}),
			limit: SECOND_FETCH_LIMIT,
			...(this.offsetMode ? {
				offset: this.items.value.length,
			} : {
				untilId: this.getOldestId(),
			}),
		};

		const apiRes = (await misskeyApi<E['res'], Endpoint, E['req']>(this.endpoint, data).catch(err => {
			return null;
		})) as T[] | null;

		if (generation !== this.requestGeneration) return;
		this.fetchingOlder.value = false;

		if (apiRes == null) {
			this.fetchOlderFailed.value = true;
			return;
		}

		this.fetchOlderFailed.value = false;

		const markedRes = markTimelineAdPage(apiRes, 'older');

		if (this.order.value === 'oldest') {
			this.unshiftItems(markedRes.toReversed(), false);
		} else {
			this.pushItems(markedRes);
		}

		if (this.canFetchDetection === 'limit') {
			if (apiRes.length < FIRST_FETCH_LIMIT) {
				this.canFetchOlder.value = false;
			} else {
				this.canFetchOlder.value = true;
			}
		} else if (this.canFetchDetection === 'safe' || this.canFetchDetection == null) {
			if (apiRes.length === 0) {
				this.canFetchOlder.value = false;
			} else {
				this.canFetchOlder.value = true;
			}
		}
	}

	public async fetchNewer(options: {
		toQueue?: boolean;
	} = {}): Promise<void> {
		if (this.fetchingNewer.value) return;
		const generation = this.requestGeneration;
		this.fetchingNewer.value = true;

		const data: E['req'] = {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			...(this.searchQuery.value != null && this.searchQuery.value.trim() !== '' ? { [this.searchParamName]: this.searchQuery.value } : {}),
			limit: SECOND_FETCH_LIMIT,
			...(this.offsetMode ? {
				offset: this.items.value.length,
			} : {
				sinceId: this.getNewestId(),
			}),
		};

		const apiRes = (await misskeyApi(this.endpoint, data).catch(err => {
			return null;
		})) as T[] | null;

		if (generation !== this.requestGeneration) return;
		this.fetchingNewer.value = false;

		if (apiRes == null || apiRes.length === 0) {
			this.canFetchNewer.value = false;
			// 余計なre-renderを防止するためここで終了
			return;
		}

		if (options.toQueue) {
			this.aheadQueue.unshift(...apiRes.toReversed());
			if (this.aheadQueue.length > MAX_QUEUE_ITEMS) {
				this.aheadQueue = this.aheadQueue.slice(0, MAX_QUEUE_ITEMS);
			}
			this.queuedAheadItems.value = this.aheadQueue.slice();
			this.queuedAheadItemsCount.value = this.aheadQueue.length;
		} else {
			if (this.order.value === 'oldest') {
				this.pushItems(apiRes);
			} else {
				this.beforePrepend?.();
				this.unshiftItems(apiRes.toReversed(), false);
			}
		}

		if (this.canFetchDetection === 'limit') {
			if (apiRes.length < FIRST_FETCH_LIMIT) {
				this.canFetchNewer.value = false;
			} else {
				this.canFetchNewer.value = true;
			}
		}
		// canFetchDetectionが'safe'の場合・apiRes.length === 0 の場合は apiRes.length === 0 の場合に canFetchNewer.value = false になるが、
		// 余計な re-render を防ぐために上部で処理している。そのため、ここでは何もしない
	}

	public trim(trigger = true): void {
		if (this.items.value.length >= MAX_ITEMS) this.canFetchOlder.value = true;
		this.items.value = this.items.value.slice(0, MAX_ITEMS);
		if (this.useShallowRef && trigger) triggerRef(this.items);
	}

	public unshiftItems(newItems: T[], trim = true): void {
		if (newItems.length === 0) return; // これやらないと余計なre-renderが走る
		this.items.value.unshift(...newItems.filter(x => !this.items.value.some(y => y.id === x.id))); // ストリーミングやポーリングのタイミングによっては重複することがあるため
		if (trim) this.trim(true);
		if (this.useShallowRef) triggerRef(this.items);
	}

	public pushItems(oldItems: T[]): void {
		if (oldItems.length === 0) return; // これやらないと余計なre-renderが走る
		this.items.value.push(...oldItems);
		if (this.useShallowRef) triggerRef(this.items);
	}

	public prepend(item: T): void {
		if (this.items.value.some(x => x.id === item.id)) return;
		this.beforePrepend?.();
		this.items.value.unshift(item);
		this.trim(false);
		if (this.useShallowRef) triggerRef(this.items);
	}

	public enqueue(item: T): void {
		this.aheadQueue.unshift(item);
		if (this.aheadQueue.length > MAX_QUEUE_ITEMS) {
			this.aheadQueue.pop();
		}
		this.queuedAheadItems.value = this.aheadQueue.slice();
		this.queuedAheadItemsCount.value = this.aheadQueue.length;
	}

	public releaseQueue(): void {
		if (this.aheadQueue.length === 0) return; // これやらないと余計なre-renderが走る
		if (this.queueReplacesItems) {
			// 旗鯖fork: 前の控えとは間が抜けているので、つながずに入れ替える。途中だった古い分の読み込みも捨てる
			++this.requestGeneration;
			this.fetchingOlder.value = false;
			this.fetchingNewer.value = false;
			this.queueReplacesItems = false;
			this.items.value = this.aheadQueue.slice(0, MAX_ITEMS);
			this.canFetchOlder.value = true;
		} else {
			this.beforePrepend?.();
			this.unshiftItems(this.aheadQueue);
		}
		this.setAheadQueue([]);
	}

	public removeItem(id: string): void {
		this.aheadQueue = this.aheadQueue.filter(item => item.id !== id);
		this.queuedAheadItems.value = this.aheadQueue.slice();
		this.queuedAheadItemsCount.value = this.aheadQueue.length;

		const index = this.items.value.findIndex(x => x.id === id);
		if (index !== -1) {
			this.items.value.splice(index, 1);
			if (this.useShallowRef) triggerRef(this.items);
		}
	}

	public updateItem(id: string, updater: (item: T) => T): void {
		this.aheadQueue = this.aheadQueue.map(item => item.id === id ? updater(item) : item);
		this.queuedAheadItems.value = this.aheadQueue.slice();

		const index = this.items.value.findIndex(x => x.id === id);
		if (index !== -1) {
			const item = this.items.value[index]!;
			this.items.value[index] = updater(item);
			if (this.useShallowRef) triggerRef(this.items);
		}
	}

	public insertItemAt(item: T, index: number, queue = false): void {
		if (this.items.value.some(existing => existing.id === item.id) || this.aheadQueue.some(existing => existing.id === item.id)) return;
		if (queue) {
			this.aheadQueue.splice(Math.max(0, Math.min(index, this.aheadQueue.length)), 0, item);
			this.queuedAheadItems.value = this.aheadQueue.slice();
			this.queuedAheadItemsCount.value = this.aheadQueue.length;
		} else {
			this.items.value.splice(Math.max(0, Math.min(index, this.items.value.length)), 0, item);
			if (this.useShallowRef) triggerRef(this.items);
		}
	}
}
