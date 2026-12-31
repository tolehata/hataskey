/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));

type Item = { id: string; v?: number };
const item = (id: string, v = 0): Item => ({ id, v });
const ids = (items: readonly Item[]) => items.map(x => x.id);

async function load() {
	vi.resetModules();
	const page = await import('./timeline-first-page.js');
	const { Paginator } = await import('./paginator.js');
	return { ...page, open: (firstPage = {}) => new Paginator('notes/timeline', { params: { withRenotes: true }, useShallowRef: true, firstPage }) };
}

beforeEach(() => {
	api.mockReset();
	localStorage.clear();
});

describe('mergeFirstPage', () => {
	it('表示中のノートは同じオブジェクトのまま、最新のページを正として合わせる', async () => {
		const { mergeFirstPage } = await load();
		const saved = [item('d'), item('c'), item('b'), item('a')];
		const merged = mergeFirstPage(saved, [item('e', 1), item('d', 1), item('b', 1)], saved);
		// c は最新のページに無い＝消えた。a は取り直していない＝リアクションなどが古いかもしれないので、続きの読み込みに任せる
		expect(ids(merged)).toEqual(['e', 'd', 'b']);
		expect(merged[1]).toBe(saved[0]);
	});

	it('取り直す間に流れてきた新しいノートは残し、控えにだけある新しいノートは消えたものとして捨てる', async () => {
		const { mergeFirstPage } = await load();
		const saved = [item('e'), item('c')];
		expect(ids(mergeFirstPage([item('f'), ...saved], [item('d'), item('c')], saved))).toEqual(['f', 'd', 'c']);
	});
});

describe('控え', () => {
	it('2 回目に開いたときは待たずに出し、裏で最新に合わせる', async () => {
		const { open } = await load();
		api.mockResolvedValueOnce([item('b'), item('a')]);
		const first = open();
		await first.init();
		first.keepFirstPage();

		let finish!: (items: Item[]) => void;
		api.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
		const onRefreshed = vi.fn();
		const second = open({ onRefreshed });
		const pending = second.init();
		expect(ids(second.items.value)).toEqual(['b', 'a']);
		expect(second.fetching.value).toBe(false);
		finish([item('c'), item('b'), item('a')]);
		await pending;
		expect(ids(second.items.value)).toEqual(['c', 'b', 'a']);
		expect(onRefreshed).toHaveBeenCalledOnce();
	});

	/** 控えを 1 つ作っておく */
	async function keep(open: Awaited<ReturnType<typeof load>>['open'], items: Item[]) {
		api.mockResolvedValueOnce(items);
		const paginator = open();
		await paginator.init();
		paginator.keepFirstPage();
	}

	describe('取り直した 1 ページ目が、控えより手前までしか無いとき', () => {
		/** 控え d〜a を出し、1 ページ目が d だけで届いたところまで進める */
		async function short(onRefreshed = vi.fn()) {
			const { open } = await load();
			await keep(open, [item('d'), item('c'), item('b'), item('a')]);
			let finish!: (items: Item[] | null) => void;
			api.mockResolvedValueOnce([item('d', 1)]).mockReturnValueOnce(new Promise((resolve, reject) => { finish = items => items ? resolve(items) : reject(new Error('offline')); }));
			const paginator = open({ onRefreshed });
			await paginator.init();
			return { open, paginator, finish, onRefreshed };
		}

		it('続きが届くまで消さずに見せ、届いたら同じオブジェクトのまま合わせる', async () => {
			const { open, paginator, finish, onRefreshed } = await short();
			expect(ids(paginator.items.value)).toEqual(['d', 'c', 'b', 'a']);
			expect(api.mock.lastCall?.[1]).toMatchObject({ untilId: 'd' });
			const shown = paginator.items.value.slice();
			// b は消えていて、a より古い分もある
			finish([item('c', 1), item('a', 1), item('0', 1)]);
			await vi.waitFor(() => expect(paginator.fetchingOlder.value).toBe(false));
			expect(ids(paginator.items.value)).toEqual(['d', 'c', 'a', '0']);
			expect(paginator.items.value[1]).toBe(shown[1]);
			expect(paginator.items.value[2]).toBe(shown[3]);
			// 続きの分も、表示中のノートへ新しい値を渡し、次の控えに残す
			expect(ids(onRefreshed.mock.lastCall![0])).toEqual(['c', 'a', '0']);
			paginator.keepFirstPage();
			api.mockReturnValueOnce(new Promise(() => {}));
			const next = open();
			void next.init();
			expect(next.items.value).toEqual([item('d', 1), item('c', 1), item('a', 1), item('0', 1)]);
		});

		it('待つ間に流れてきたノートは残し、続きを二重に取らない', async () => {
			const { paginator, finish } = await short();
			paginator.prepend(item('e') as never);
			const calls = api.mock.calls.length;
			await paginator.fetchOlder();
			expect(api).toHaveBeenCalledTimes(calls);
			finish([item('c')]);
			await vi.waitFor(() => expect(paginator.fetchingOlder.value).toBe(false));
			expect(ids(paginator.items.value)).toEqual(['e', 'd', 'c']);
		});

		it('続きが取れないときは、確かめられない分を外して再試行できるようにする', async () => {
			const { paginator, finish } = await short();
			finish(null);
			await vi.waitFor(() => expect(paginator.fetchingOlder.value).toBe(false));
			expect(ids(paginator.items.value)).toEqual(['d']);
			expect(paginator.fetchOlderFailed.value).toBe(true);
			expect(paginator.canFetchOlder.value).toBe(true);
		});
	});

	it('最新に合わせたあとの控えには、取り直した中身を残す', async () => {
		const { open } = await load();
		await keep(open, [item('b'), item('a')]);
		// 表示中のノートは前のオブジェクトのまま（作り直さない）
		api.mockResolvedValueOnce([item('b', 1), item('a', 1)]);
		const second = open();
		await second.init();
		expect(second.items.value).toEqual([item('b'), item('a')]);
		second.keepFirstPage();

		api.mockReturnValueOnce(new Promise(() => {}));
		const third = open();
		void third.init();
		expect(third.items.value).toEqual([item('b', 1), item('a', 1)]);
	});

	it('控える数は、取り直す 1 ページ目と同じ', async () => {
		const { saveFirstPage, readFirstPage } = await load();
		saveFirstPage('k', Array.from({ length: 40 }, (_, i) => item(String(99 - i))));
		expect(readFirstPage('k')).toHaveLength(15);
	});

	it('最新が取れないときは、控えを見せたまま送り直す', async () => {
		vi.useFakeTimers();
		try {
			const { open } = await load();
			await keep(open, [item('a')]);
			api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([item('b'), item('a')]);
			const paginator = open();
			const pending = paginator.init();
			await vi.advanceTimersByTimeAsync(100);
			expect(paginator.error.value).toBe(false);
			expect(ids(paginator.items.value)).toEqual(['a']);
			await vi.advanceTimersByTimeAsync(3000);
			await pending;
			expect(ids(paginator.items.value)).toEqual(['b', 'a']);
		} finally { vi.useRealTimers(); }
	});

	it('送り直しても取れなければ、抜けたまま見せ続けず再試行できる表示にする。控えの期限も延ばさない', async () => {
		vi.useFakeTimers();
		try {
			const m = await load();
			await keep(m.open, [item('a')]);
			api.mockRejectedValue(new Error('offline'));
			const paginator = m.open();
			const pending = paginator.init();
			await vi.advanceTimersByTimeAsync(1000);
			paginator.keepFirstPage();
			await vi.advanceTimersByTimeAsync(10_000);
			await pending;
			expect(api).toHaveBeenCalledTimes(4);
			expect(paginator.error.value).toBe(true);
			expect(paginator.items.value).toEqual([]);
			await vi.advanceTimersByTimeAsync(m.FIRST_PAGE_MAX_AGE_MS - 5000);
			void m.open().init();
			const late = m.open();
			void late.init();
			expect(late.items.value).toEqual([]);
		} finally { vi.useRealTimers(); }
	});

	it('途中だった古い分の読み込みは、最新に合わせたら捨てて続きから取り直す', async () => {
		const { open } = await load();
		await keep(open, [item('b'), item('a')]);
		let fresh!: (items: Item[]) => void;
		let older!: (items: Item[]) => void;
		api.mockReturnValueOnce(new Promise(resolve => { fresh = resolve; })).mockReturnValueOnce(new Promise(resolve => { older = resolve; })).mockResolvedValueOnce([item('x')]);
		const paginator = open();
		const pending = paginator.init();
		const fetchingOlder = paginator.fetchOlder();
		fresh([item('z'), item('y')]);
		await pending;
		older([item('0')]);
		await fetchingOlder;
		await vi.waitFor(() => expect(paginator.fetchingOlder.value).toBe(false));
		// 捨てた分は、最新のいちばん古いノートの続きから取り直す（「もっと見る」が見えたままだと、ほかに取り直すきっかけが無い）
		expect(api.mock.lastCall?.[1]).toMatchObject({ untilId: 'y' });
		expect(ids(paginator.items.value)).toEqual(['z', 'y', 'x']);
	});

	it('ミュート・ブロックが変わったら控えを捨て、変わる前に取った一覧も控えない', async () => {
		const { open, clearFirstPages } = await load();
		api.mockResolvedValue([item('a')]);
		const shown = open();
		await shown.init();
		clearFirstPages();
		shown.keepFirstPage();
		const next = open();
		const pending = next.init();
		expect(next.items.value).toEqual([]);
		await pending;
		next.keepFirstPage();
		const last = open();
		void last.init();
		expect(ids(last.items.value)).toEqual(['a']);
	});

	it('手で更新したときは控えを使わない', async () => {
		const { open } = await load();
		api.mockResolvedValue([item('a')]);
		const paginator = open();
		await paginator.init();
		paginator.keepFirstPage();
		const pending = paginator.reload();
		expect(paginator.items.value).toEqual([]);
		await pending;
		expect(ids(paginator.items.value)).toEqual(['a']);
	});

	it('古い控えと削除されたノートは出さない', async () => {
		const { saveFirstPage, readFirstPage, forgetNoteInFirstPages, FIRST_PAGE_MAX_AGE_MS } = await load();
		saveFirstPage('k', [item('b'), item('a')], 0);
		forgetNoteInFirstPages('b');
		expect(ids(readFirstPage('k', 1)!)).toEqual(['a']);
		expect(readFirstPage('k', FIRST_PAGE_MAX_AGE_MS + 1)).toBeNull();
	});
});

describe('起動時の先取り', () => {
	const saved = { userId: 'me', path: '/', endpoint: 'notes/timeline', data: { withRenotes: true, limit: 15, allowPartial: true } };

	it('同じ要求なら 1 回だけ使い、通信を重ねない', async () => {
		const m = await load();
		let asked: Record<string, unknown> | undefined;
		api.mockResolvedValue([item('a')]);
		await m.open({ onRequested: (_: string, data: Record<string, unknown>) => { asked = data; } }).init();
		m.rememberFirstBootRequest({ userId: 'me', path: '/', endpoint: 'notes/timeline', data: asked! });
		api.mockClear();

		const send = vi.fn().mockResolvedValue([item('boot')]);
		m.startBootRequest({ userId: 'me', path: '/' }, send);
		const paginator = m.open();
		await paginator.init();
		expect(send).toHaveBeenCalledOnce();
		expect(api).not.toHaveBeenCalled();
		expect(ids(paginator.items.value)).toEqual(['boot']);
		await m.open().init();
		expect(api).toHaveBeenCalledOnce();
	});

	it('先取りが失敗したら普通に取り直す', async () => {
		const m = await load();
		let asked: Record<string, unknown> | undefined;
		api.mockResolvedValue([item('a')]);
		await m.open({ onRequested: (_: string, data: Record<string, unknown>) => { asked = data; } }).init();
		m.rememberFirstBootRequest({ userId: 'me', path: '/', endpoint: 'notes/timeline', data: asked! });
		m.startBootRequest({ userId: 'me', path: '/' }, () => Promise.reject(new Error('x')));
		const paginator = m.open();
		await paginator.init();
		expect(ids(paginator.items.value)).toEqual(['a']);
		expect(paginator.error.value).toBe(false);
	});

	it.each([
		['別のアカウント', { userId: 'other', path: '/' }, saved],
		['別のページ', { userId: 'me', path: '/settings' }, saved],
		['タイムラインでない API', { userId: 'me', path: '/' }, { ...saved, endpoint: 'notes/delete' }],
	])('%s では送らない', async (_, context, value) => {
		const m = await load();
		localStorage.setItem('bootTimelineRequest', JSON.stringify(value));
		const send = vi.fn().mockResolvedValue([]);
		m.startBootRequest(context, send);
		expect(send).not.toHaveBeenCalled();
	});
});

describe('ストリームにつながるまでの分', () => {
	async function opened() {
		const { open } = await load();
		api.mockResolvedValueOnce([item('c'), item('a')]);
		const paginator = open();
		await paginator.init();
		return paginator;
	}

	it('先に流れてきたノートがあっても、受け取った 1 ページ目の続きから取り、ID の順の位置に入れる', async () => {
		const paginator = await opened();
		paginator.prepend(item('f') as never);
		api.mockResolvedValueOnce([item('d'), item('e'), item('f')]);
		await paginator.fetchMissed();
		expect(api.mock.lastCall?.[1]).toMatchObject({ sinceId: 'c' });
		expect(ids(paginator.items.value)).toEqual(['f', 'e', 'd', 'c', 'a']);
	});

	it('上端を見ていないときは、いちばん新しいノートより新しい分だけを待たせる', async () => {
		const paginator = await opened();
		paginator.enqueue(item('f') as never);
		api.mockResolvedValueOnce([item('d'), item('g')]);
		await paginator.fetchMissed({ toQueue: true });
		expect(ids(paginator.items.value)).toEqual(['c', 'a']);
		expect(ids(paginator.queuedAheadItems.value)).toEqual(['g', 'f', 'd']);
	});
});

describe('一覧の途中を読んでいる間に最新が届いたとき', () => {
	/** 控え saved を出し、最新 fresh が届くまで進める */
	async function readingWhile(saved: Item[], fresh: Item[], before?: (paginator: ReturnType<Awaited<ReturnType<typeof load>>['open']>) => Promise<void> | void) {
		const { open } = await load();
		api.mockResolvedValueOnce(saved);
		const first = open();
		await first.init();
		first.keepFirstPage();
		let resolve!: (items: Item[]) => void;
		api.mockReturnValueOnce(new Promise(r => { resolve = r; }));
		const paginator = open({ isReading: () => true });
		const pending = paginator.init();
		await before?.(paginator);
		resolve(fresh);
		await pending;
		return paginator;
	}

	it('読んでいるノートと読み込み済みの古い分は残し、新しい分だけを待たせる', async () => {
		const paginator = await readingWhile([item('d'), item('c'), item('b')], [item('f'), item('e'), item('d'), item('c')], async p => {
			api.mockResolvedValueOnce([item('a')]);
			await p.fetchOlder();
			p.enqueue(item('f') as never);
		});
		expect(ids(paginator.items.value)).toEqual(['d', 'c', 'b', 'a']);
		expect(ids(paginator.queuedAheadItems.value)).toEqual(['f', 'e']);
		paginator.releaseQueue();
		expect(ids(paginator.items.value)).toEqual(['f', 'e', 'd', 'c', 'b', 'a']);
	});

	it('間が抜けるほど新着があるときは、上に戻ったときに一覧ごと入れ替える', async () => {
		const paginator = await readingWhile([item('b'), item('a')], [item('z'), item('y')]);
		expect(ids(paginator.items.value)).toEqual(['b', 'a']);
		paginator.releaseQueue();
		expect(ids(paginator.items.value)).toEqual(['z', 'y']);
		expect(paginator.canFetchOlder.value).toBe(true);
		expect(paginator.queuedAheadItemsCount.value).toBe(0);
	});

	it('消えたノートは、読んでいる間でも外す', async () => {
		const paginator = await readingWhile([item('d'), item('c'), item('b')], [item('d'), item('b')]);
		expect(ids(paginator.items.value)).toEqual(['d', 'b']);
	});
});
