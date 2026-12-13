/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App, Component } from 'vue';
import { host } from '@@/js/config.js';
import type * as os from '@/os.js';
import type { HataskRecapResult, HataskRecapStatus } from '@/utility/hatask-recap.js';

const api = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());
const meta = vi.hoisted(() => ({ name: 'はたすきー' as string | null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ toast, claimZIndex: () => 3000000 }));
vi.mock('@/instance.js', () => ({ instance: meta }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
// リールは重い（20 の場面）ので、名前だけの物に差しかえる。開いたかどうかは popup の記録で見る
vi.mock('@/components/hatask/recap/HataskRecapReel.vue', () => ({ default: { name: 'HataskRecapReelStub', render: () => null } }));
// はじめの窓の枠は slot を出すだけの物に差しかえる（Review Focus 5 の試しで、本物のはじめの窓を載せる）
vi.mock('@/components/hata-notice/HataNoticeFrame.vue', async () => {
	const { defineComponent, h: hh } = await import('vue');
	return {
		default: defineComponent({
			props: ['layout', 'label', 'theme', 'width', 'closeLabel'],
			emits: ['dismiss', 'closed'],
			setup(_props, { slots, emit, expose }) {
				expose({ leave: () => { emit('closed'); return Promise.resolve(); } });
				return () => hh('section', [hh('button', { type: 'button', 'data-test': 'dismiss', onClick: () => emit('dismiss') }), slots.default?.()]);
			},
		}),
	};
});

const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const hours = Array.from({ length: 24 }, (_, i) => i + 1);

// Task 1 の試しと同じ形
const result: HataskRecapResult = {
	year: 2026,
	createdAt: '2026-12-15T12:04:00.000Z',
	used: 1,
	personal: {
		version: 1,
		year: 2026,
		until: '2026-12-15T12:04:00.000Z',
		registeredAt: '2025-03-01T00:00:00.000Z',
		registeredThisYear: false,
		notes: { total: 1234, renotes: 20, replies: 30, months, hours, weekend: 400 },
		reactions: { given: 50, top: { reaction: ':heart:', count: 9 }, received: 60 },
		utage: { succeeded: 3, failed: 1, blocked: 2 },
		features: [
			{ key: 'todo', days: 30 }, { key: 'cal', days: 20 }, { key: 'mood', days: 15 },
			{ key: 'meal', days: 10 }, { key: 'hatady', days: 5 }, { key: 'garden', days: 2 },
		],
		todosDone: 40,
		flowers: { harvested: 7, species: 3, drops: 11, dropsFestival: 2 },
		login: { days: 200, longestStreak: 30, countedDays: 300 },
		hatady: { minutes: 600, booksFinished: 4 },
		together: { issues: 5, issuesSolved: 2, emojiRequests: 3, emojiApproved: 1 },
		title: { id: 'night', value: 23 },
	},
	global: {
		version: 1,
		year: 2026,
		computedAt: '2026-12-15T12:00:00.000Z',
		until: '2026-12-15T12:00:00.000Z',
		notes: { total: 99999, months, hours },
		activePeak: { count: 80, at: '2026-08-24T13:00:00.000Z', hours },
		reactions: [{ reaction: ':a:', count: 5 }, { reaction: ':b:', count: 4 }, { reaction: ':c:', count: 3 }],
		utage: { succeeded: 10, failed: 2 },
		flowers: { harvested: 100, drops: 200, festivalsBloomed: 3 },
		newcomers: 12,
	},
};

const status: HataskRecapStatus = { active: true, year: 2026, startsAt: '2026-12-14T15:00:00.000Z', endsAt: '2027-01-15T15:00:00.000Z', limit: 3, used: 1, remaining: 2, createdAt: null };
const me = { id: 'u1', username: 'hata', name: 'Hata', avatarUrl: 'https://hata.example/avatar.webp' };

// popup は呼ばれた部品と props と events を積む偽物
type Opened = { component: Component; props: Record<string, any>; events: Record<string, (...args: any[]) => void>; dispose: ReturnType<typeof vi.fn> };
let opened: Opened[] = [];
const popup = ((component: Component, props: Record<string, any>, events: Record<string, (...args: any[]) => void> = {}) => {
	const entry: Opened = { component, props, events, dispose: vi.fn() };
	opened.push(entry);
	return { dispose: entry.dispose };
}) as unknown as typeof os.popup;

/** misskeyApi が投げる失敗（id を持つ） */
const apiError = (id: string) => Object.assign(new Error('API error'), { id });

async function flushPromises(): Promise<void> {
	for (let i = 0; i < 5; i++) await new Promise(resolve => window.setTimeout(resolve, 0));
}

function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (e: unknown) => void;
	const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

// 試しの間でモジュールの状態（読んだ状態・作っている途中）が残らないよう、試しのたびに読み直す
async function load() {
	vi.resetModules();
	vi.doMock('@/i.js', () => ({ $i: me }));
	const open = await import('@/utility/hatask-recap-open.js');
	const statusModule = await import('@/utility/hatask-recap-status.js');
	const { default: HataskRecapReel } = await import('@/components/hatask/recap/HataskRecapReel.vue');
	const { default: HataskRecapStartDialog } = await import('@/components/hatask/recap/HataskRecapStartDialog.vue');
	return { ...open, ...statusModule, HataskRecapReel, HataskRecapStartDialog };
}

const mounted: { app: App<Element>; el: HTMLElement }[] = [];

/** popup に渡された部品を、その props と events で本当に載せる（はじめの窓の本物を動かす試しのため） */
function mountPopup(entry: Opened): { el: HTMLElement; app: App<Element> } {
	const el = window.document.createElement('div');
	window.document.body.append(el);
	const handlers = Object.fromEntries(Object.entries(entry.events).map(([k, fn]) => [`on${k[0].toUpperCase()}${k.slice(1)}`, fn]));
	const app = createApp({ render: () => h(entry.component, { ...entry.props, ...handlers }) });
	app.mount(el);
	mounted.push({ app, el });
	return { el, app };
}

beforeEach(() => {
	opened = [];
	api.mockReset();
	toast.mockReset();
	meta.name = 'はたすきー';
});

afterEach(() => {
	for (const { app, el } of mounted.splice(0)) {
		app.unmount();
		el.remove();
	}
	vi.restoreAllMocks();
});

describe('Recap を開く流れ', () => {
	test('見る：窓を閉じて見せ、リールを開く。リールの作り直すで、窓を作る形で開き直す', async () => {
		const { openHataskRecap, HataskRecapReel } = await load();
		api.mockImplementation(async (ep: string) => ep === 'hata/hatask/recap/show' ? result : { ...status, createdAt: '2026-12-15T12:04:00.000Z' });
		await openHataskRecap({ popup, theme: 'day', motion: true });
		opened[0].events.view(); opened[0].events.closed(); await flushPromises();
		expect(opened[1].component).toBe(HataskRecapReel);
		expect(opened[1].props.recap).toBe(result);
		// リールは remake のすぐ後に closed を出す。外してから、窓を作る形で開き直す
		opened[1].events.remake(); opened[1].events.closed(); await flushPromises();
		expect(opened[2].props.mode).toBe('make');
	});

	test('はじめの窓が閉じてから、リールを開く（view・made のどちらも）', async () => {
		const { openHataskRecap, HataskRecapReel } = await load();
		api.mockImplementation(async (ep: string) => ep === 'hata/hatask/recap/show' ? result : status);
		await openHataskRecap({ popup, theme: 'day', motion: true });
		opened[0].events.made(result); await flushPromises();
		// 窓が閉じる動きのあいだは、リールを開かない
		expect(opened).toHaveLength(1);
		opened[0].events.closed(); await flushPromises();
		expect(opened).toHaveLength(2);
		expect(opened[1].component).toBe(HataskRecapReel);
		expect(opened[1].props.recap).toBe(result);
		expect(api.mock.calls.some(c => c[0] === 'hata/hatask/recap/show')).toBe(false);
		opened[1].events.closed(); await flushPromises();

		await openHataskRecap({ popup, theme: 'day', motion: true });
		opened[2].events.view(); await flushPromises();
		expect(opened).toHaveLength(3);
		opened[2].events.closed(); await flushPromises();
		expect(opened).toHaveLength(4);
		expect(opened[3].component).toBe(HataskRecapReel);
		expect(opened[3].props.recap).toBe(result);
	});

	test('見る・作るを押さずに閉じたら、リールを開かない', async () => {
		const { openHataskRecap } = await load();
		api.mockResolvedValue(status);
		await openHataskRecap({ popup, theme: 'day', motion: true });
		opened[0].events.closed(); await flushPromises();
		expect(opened).toHaveLength(1);
		expect(opened[0].dispose).toHaveBeenCalledTimes(1);
	});

	test('期間の外なら窓を開かず、トーストだけ', async () => {
		const { openHataskRecap } = await load();
		api.mockResolvedValue({ ...status, active: false });
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened).toHaveLength(0);
		expect(toast).toHaveBeenCalled();
		expect(toast).toHaveBeenCalledWith('いまは Recap を作れる期間ではありません。');
	});

	test('開くたびに状態を読み直し、はじめの窓に読み直した状態とテーマ・動き・形・サーバー名を渡す', async () => {
		const { openHataskRecap, loadHataskRecapStatus, HataskRecapStartDialog } = await load();
		api.mockResolvedValue(status);
		await loadHataskRecapStatus();
		const fresh = { ...status, remaining: 1 };
		api.mockResolvedValue(fresh);
		await openHataskRecap({ popup, theme: 'rakugaki', motion: false });
		expect(api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/status')).toHaveLength(2);
		expect(opened[0].component).toBe(HataskRecapStartDialog);
		expect(opened[0].props).toEqual({ status: fresh, theme: 'rakugaki', motion: false, layout: 'dialog', mode: 'auto', serverName: 'はたすきー' });
	});

	test('狭い画面ではシートで出し、サーバー名が無ければ host を使う', async () => {
		const { openHataskRecap } = await load();
		meta.name = null;
		vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q === '(max-width: 599px)', media: q }) as MediaQueryList);
		api.mockResolvedValue(status);
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened[0].props.layout).toBe('sheet');
		expect(opened[0].props.serverName).toBe(host);
	});

	test('作った：窓から受け取った Recap で、そのままリールを開く（show は呼ばない）。リールには名前と住所と本人を渡す', async () => {
		const { openHataskRecap, HataskRecapReel } = await load();
		api.mockResolvedValue(status);
		await openHataskRecap({ popup, theme: 'night', motion: false });
		opened[0].events.made(result); opened[0].events.closed(); await flushPromises();
		expect(api.mock.calls.some(c => c[0] === 'hata/hatask/recap/show')).toBe(false);
		expect(opened[1].component).toBe(HataskRecapReel);
		expect(opened[1].props).toEqual({
			recap: result,
			theme: 'night',
			motion: false,
			serverName: 'はたすきー',
			host,
			user: { name: 'Hata', username: 'hata', avatarUrl: 'https://hata.example/avatar.webp' },
		});
	});

	test('どの popup も closed で外す。作り直すはリールを外してから窓を開く', async () => {
		const { openHataskRecap } = await load();
		api.mockResolvedValue({ ...status, createdAt: '2026-12-15T12:04:00.000Z' });
		await openHataskRecap({ popup, theme: 'day', motion: true });
		opened[0].events.made(result); opened[0].events.closed(); await flushPromises();
		expect(opened[0].dispose).toHaveBeenCalledTimes(1);
		opened[1].events.remake(); await flushPromises();
		// closed が来るまでは、窓を開き直さない
		expect(opened).toHaveLength(2);
		opened[1].events.closed(); await flushPromises();
		expect(opened[1].dispose).toHaveBeenCalledTimes(1);
		expect(opened).toHaveLength(3);
		expect(opened[1].dispose.mock.invocationCallOrder[0]).toBeLessThan(api.mock.invocationCallOrder.at(-1)!);
		// 作り直さずに閉じたリールは、外すだけ
		opened[2].events.made(result); opened[2].events.closed(); await flushPromises();
		opened[3].events.closed(); await flushPromises();
		expect(opened[3].dispose).toHaveBeenCalledTimes(1);
		expect(opened).toHaveLength(4);
	});

	test('見るのに失敗したら、リールは開かずに知らせ、状態を読み直す', async () => {
		const { openHataskRecap } = await load();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		api.mockImplementation(async (ep: string) => {
			if (ep === 'hata/hatask/recap/show') throw apiError('09ce648f-447c-45a7-8031-d0e93728f298');
			return { ...status, createdAt: '2026-12-15T12:04:00.000Z' };
		});
		await openHataskRecap({ popup, theme: 'day', motion: true });
		opened[0].events.view(); opened[0].events.closed(); await flushPromises();
		expect(opened).toHaveLength(1);
		expect(toast).toHaveBeenCalledWith('いまは Recap を作れる期間ではありません。');
		expect(api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/status')).toHaveLength(2);
	});

	test('状態を読んでいる間に続けて押しても、窓は 1 つだけ', async () => {
		const { openHataskRecap } = await load();
		api.mockResolvedValue(status);
		await Promise.all([openHataskRecap({ popup, theme: 'day', motion: true }), openHataskRecap({ popup, theme: 'day', motion: true })]);
		expect(opened).toHaveLength(1);
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened).toHaveLength(2);
	});

	// Review Focus 5：作る間に窓を閉じても作るのは続き、できたら状態が読み直されてタイルは「作った後」になる。閉じた後にリールは開かない
	test('作る間に窓を閉じても作るのは続き、できたら状態を読み直す。閉じた後にリールは開かない', async () => {
		const { openHataskRecap, hataskRecapStatus, hataskRecapScreenVisible } = await load();
		const making = deferred<HataskRecapResult>();
		const made = { ...status, used: 2, remaining: 1, createdAt: '2026-12-15T12:04:00.000Z' };
		let createdYet = false;
		api.mockImplementation((ep: string) => {
			if (ep === 'hata/hatask/recap/create') return making.promise.then(r => { createdYet = true; return r; });
			return Promise.resolve(createdYet ? made : status);
		});
		await openHataskRecap({ popup, theme: 'day', motion: true });

		const dialog = opened[0];
		const { el, app } = mountPopup(dialog);
		el.querySelector<HTMLButtonElement>('[data-act="make"]')!.click();
		await nextTick();
		expect(api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/create')).toHaveLength(1);
		el.querySelector<HTMLButtonElement>('[data-test="dismiss"]')!.click();
		await nextTick();
		expect(dialog.dispose).toHaveBeenCalledTimes(1);
		app.unmount();
		mounted.splice(0);

		expect(hataskRecapStatus.value?.createdAt).toBeNull();
		making.resolve(result);
		await flushPromises();
		expect(hataskRecapStatus.value).toEqual(made);
		expect(hataskRecapScreenVisible()).toBe(true);
		expect(opened).toHaveLength(1);
	});

	test('作っている途中に 2 つ目の窓を開くと「作る間」の形で開き、create は 1 回しか呼ばれない', async () => {
		const { openHataskRecap, hataskRecapStatus } = await load();
		const making = deferred<HataskRecapResult>();
		const made = { ...status, used: 2, remaining: 1, createdAt: '2026-12-15T12:04:00.000Z' };
		let createdYet = false;
		api.mockImplementation((ep: string) => {
			if (ep === 'hata/hatask/recap/create') return making.promise.then(r => { createdYet = true; return r; });
			return Promise.resolve(createdYet ? made : status);
		});
		await openHataskRecap({ popup, theme: 'day', motion: true });
		const first = mountPopup(opened[0]);
		first.el.querySelector<HTMLButtonElement>('[data-act="make"]')!.click();
		await nextTick();
		first.el.querySelector<HTMLButtonElement>('[data-test="dismiss"]')!.click();
		await nextTick();
		first.app.unmount();
		mounted.splice(0);

		// 作り終わる前に、タイルから開き直す（読み直した状態は、まだ作る前のもの）
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened[1].props.status.createdAt).toBeNull();
		const second = mountPopup(opened[1]);
		expect(second.el.querySelector('h2')?.textContent).toBe('数えています…');
		expect(second.el.querySelector('[data-act="make"]')).toBeNull();

		making.resolve(result);
		await flushPromises();
		expect(hataskRecapStatus.value).toEqual(made);
		expect(api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/create')).toHaveLength(1);
	});

	test('見るで作った Recap を読んでいる間に開いても、窓は開かない。読み終われば（失敗しても）また開ける', async () => {
		const { openHataskRecap } = await load();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const showing = deferred<HataskRecapResult>();
		api.mockImplementation((ep: string) => ep === 'hata/hatask/recap/show' ? showing.promise : Promise.resolve({ ...status, createdAt: '2026-12-15T12:04:00.000Z' }));
		await openHataskRecap({ popup, theme: 'day', motion: true });
		opened[0].events.view(); opened[0].events.closed();
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened).toHaveLength(1);
		showing.resolve(result);
		await flushPromises();
		expect(opened).toHaveLength(2);
		expect(opened[1].props.recap).toBe(result);
		opened[1].events.closed();
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened).toHaveLength(3);

		// 読むのに失敗しても、印は外す
		const failing = deferred<HataskRecapResult>();
		api.mockImplementation((ep: string) => ep === 'hata/hatask/recap/show' ? failing.promise : Promise.resolve({ ...status, createdAt: '2026-12-15T12:04:00.000Z' }));
		opened[2].events.view(); opened[2].events.closed();
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened).toHaveLength(3);
		failing.reject(new TypeError('Failed to fetch'));
		await flushPromises();
		expect(opened).toHaveLength(3);
		await openHataskRecap({ popup, theme: 'day', motion: true });
		expect(opened).toHaveLength(4);
	});
});
