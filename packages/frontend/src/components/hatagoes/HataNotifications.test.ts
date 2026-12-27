/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';

const api = vi.hoisted(() => vi.fn());
const stream = vi.hoisted(() => ({ handlers: new Map<string, () => void>(), disposed: 0 }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/stream.js', () => ({ useStream: () => ({ useChannel: () => ({ on: (event: string, fn: () => void) => { stream.handlers.set(event, fn); }, dispose: () => { stream.disposed++; } }) }) }));
vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { props: ['feature', 'mode'], render(this: { feature: string }) { return h('i', { 'data-feature': this.feature }); } } }));
import HataNotifications from './HataNotifications.vue';

const nowMs = Date.now();
const ago = (minutes: number) => new Date(nowMs - minutes * 60_000).toISOString();
const daysAgo = (days: number) => { const d = new Date(nowMs); d.setDate(d.getDate() - days); d.setHours(10, 0, 0, 0); return d.toISOString(); };

type Item = { notification: Record<string, unknown>; isRead: boolean };
let items: Item[];
let counts: { count: number; hatask: number; hatady: number; hataFeed: number };

beforeEach(() => {
	stream.handlers.clear();
	items = [
		{ notification: { id: 'a', type: 'hatady', subtype: 'reaction', createdAt: ago(3), user: { name: 'ゆずき', username: 'yuzu', avatarUrl: null }, title: '雪国' }, isRead: false },
		{ notification: { id: 'b', type: 'hataskFlowerBloomed', createdAt: ago(30), header: 'Hatask', body: '花が咲きました', link: '/hatask?tab=garden' }, isRead: false },
		{ notification: { id: 'c', type: 'hataFeed', createdAt: daysAgo(1), header: 'HataFeed', body: '#12 が対応中になりました' }, isRead: true },
		{ notification: { id: 'd', type: 'hataskFlowerReady', createdAt: daysAgo(5), header: 'Hatask', body: '水やりできます' }, isRead: true },
	];
	counts = { count: 2, hatask: 1, hatady: 1, hataFeed: 0 };
	api.mockReset();
	api.mockImplementation(async (endpoint: string, params: { brand?: string; notificationIds?: string[] }) => {
		if (endpoint === 'hata/hatagoes/notifications/unread-count') return counts;
		if (endpoint === 'hata/hatagoes/notifications/list') {
			const brand = params.brand ?? 'all';
			return items.filter(item => brand === 'all' || (brand === 'hatask' ? String(item.notification.type).startsWith('hatask') : item.notification.type === brand));
		}
		if (endpoint === 'hata/hatagoes/notifications/mark-all-as-read') return { count: 2 };
		if (endpoint === 'notifications/mark-as-read') return undefined;
		throw new Error(endpoint);
	});
});

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });

async function flush() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(overrides: Record<string, unknown> = {}) {
	const props = reactive({ theme: 'night', layout: 'desktop', active: true, pollingActive: true, revision: 0, openTab: null as { tab: string; nonce: number } | null, ...overrides });
	const events: { count: number[]; navigate: string[] } = { count: [], navigate: [] };
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HataNotifications, { ...props, onCount: (v: number) => events.count.push(v), onNavigate: (v: string) => events.navigate.push(v) } as never) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();
	return { target, props, events };
}

const text = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map(el => el.textContent?.replace(/\s+/g, ' ').trim());
const button = (root: Element, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === label || el.getAttribute('aria-label') === label)!;

describe('HataGoes notifications (PC)', () => {
	test('groups by day, colors the unread, and counts per app; never marks anything read just by opening the page', async () => {
		const { target, events } = await mount();
		expect(target.querySelector('h1')?.textContent).toBe('Notifications2');
		expect(text(target, 'h2')).toEqual(['TODAY', 'YESTERDAY', 'EARLIER']);
		const rows = [...target.querySelectorAll<HTMLElement>('[data-unread]')];
		expect(rows.map(row => [row.dataset.unread, row.querySelector('[aria-label="未読"], [aria-label="既読"]')?.getAttribute('aria-label')])).toEqual([['true', '未読'], ['true', '未読'], ['false', '既読'], ['false', '既読']]);
		expect(rows[0].textContent?.replace(/\s+/g, ' ')).toContain('ゆずき がリアクション');
		expect(rows[0].textContent).toContain('3分');
		expect(text(target, 'nav[aria-label="通知のアプリ"] button[aria-pressed]')).toEqual(['All2', 'Hatask1', 'Hatady1', 'HataFeed0']);
		expect(events.count).toEqual([2]);
		expect(api.mock.calls.some(([endpoint]) => endpoint === 'notifications/mark-as-read' || endpoint === 'hata/hatagoes/notifications/mark-all-as-read')).toBe(false);
		expect(target.querySelector<HTMLElement>('section')!.getAttribute('style')).toContain('--hl-bg: #0E1117');
	});

	test('opening one marks it read and goes to its place inside the shell', async () => {
		const { target, events } = await mount();
		const row = [...target.querySelectorAll<HTMLButtonElement>('[data-unread]')][1];
		row.click();
		await flush();
		expect(api).toHaveBeenCalledWith('notifications/mark-as-read', { notificationIds: ['b'] });
		expect(row.dataset.unread).toBe('false');
		expect(events.navigate).toEqual(['/hatask?tab=garden']);
	});

	test('tabs show one app; read-all reads only that app', async () => {
		const { target } = await mount();
		button(target, 'Hatask1').click();
		await flush();
		expect(api).toHaveBeenLastCalledWith('hata/hatagoes/notifications/list', { brand: 'hatask', limit: 30 });
		expect([...target.querySelectorAll('[data-unread]')]).toHaveLength(2);
		button(target, 'すべて既読').click();
		await flush();
		expect(api).toHaveBeenCalledWith('hata/hatagoes/notifications/mark-all-as-read', { brand: 'hatask' });
		expect([...target.querySelectorAll<HTMLElement>('[data-unread]')].map(row => row.dataset.unread)).toEqual(['false', 'false']);
	});

	// 利用者の指示（2026-11-18）：通知ボタンを押したときに使っていたアプリのタブで開く（シェルが openTab で知らせる）
	test('opens on the tab the shell asks for, and switches again on each new request', async () => {
		const { props } = await mount({ openTab: { tab: 'hatady', nonce: 1 } });
		expect(api.mock.calls.filter(([endpoint]) => endpoint === 'hata/hatagoes/notifications/list').at(-1)?.[1]).toMatchObject({ brand: 'hatady' });
		props.openTab = { tab: 'hataFeed', nonce: 2 };
		await flush();
		expect(api).toHaveBeenLastCalledWith('hata/hatagoes/notifications/list', { brand: 'hataFeed', limit: 30 });
		props.openTab = { tab: 'hatask', nonce: 3 };
		await flush();
		expect(api).toHaveBeenLastCalledWith('hata/hatagoes/notifications/list', { brand: 'hatask', limit: 30 });
	});

	test('unread only hides what was read; nothing left says ぜんぶ読みました。', async () => {
		const { target } = await mount();
		target.querySelector<HTMLButtonElement>('[role="switch"]')!.click();
		await flush();
		expect([...target.querySelectorAll('[data-unread]')]).toHaveLength(2);
		expect(text(target, 'h2')).toEqual(['TODAY']);
		items = items.map(item => ({ ...item, isRead: true }));
		button(target, '通知を更新').click();
		await flush();
		expect(target.textContent).toContain('ぜんぶ読みました。');
	});

	test('a stream event refreshes the count and the list; a failed list offers a retry', async () => {
		const { target, events } = await mount();
		vi.useFakeTimers();
		counts = { count: 3, hatask: 2, hatady: 1, hataFeed: 0 };
		stream.handlers.get('notification')!();
		vi.advanceTimersByTime(400);
		vi.useRealTimers();
		await flush();
		expect(events.count.at(-1)).toBe(3);
		api.mockImplementationOnce(async () => { throw new Error('nope'); });
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (endpoint: string, params: never) => endpoint === 'hata/hatagoes/notifications/list' ? Promise.reject(new Error('nope')) : original(endpoint, params));
		button(target, 'Hatady1').click();
		await flush();
		expect(target.querySelector('[role="alert"]')?.textContent).toContain('読み込めませんでした。');
	});

	test('more than one page offers もっと見る', async () => {
		items = Array.from({ length: 30 }, (_, i) => ({ notification: { id: `n${i}`, type: 'hataskFlowerReady', createdAt: ago(i), header: 'Hatask' }, isRead: true }));
		const { target } = await mount();
		items = [{ notification: { id: 'old', type: 'hataskFlowerReady', createdAt: daysAgo(9), header: 'Hatask', body: '古い' }, isRead: true }];
		button(target, 'もっと見る').click();
		await flush();
		expect(api).toHaveBeenLastCalledWith('hata/hatagoes/notifications/list', { brand: 'all', limit: 30, untilId: 'n29' });
		expect([...target.querySelectorAll('[data-unread]')]).toHaveLength(31);
		expect(target.textContent).not.toContain('もっと見る');
	});
});

describe('HataGoes notifications (phone)', () => {
	test('a capsule of apps, the read-all and refresh buttons, and no unread-only switch', async () => {
		const { target } = await mount({ layout: 'mobile' });
		const tabs = [...target.querySelectorAll<HTMLButtonElement>('nav[aria-label="通知のアプリ"] button')];
		expect(tabs.map(tab => [tab.getAttribute('aria-label'), tab.getAttribute('aria-pressed')])).toEqual([['All', 'true'], ['Hatask', 'false'], ['Hatady', 'false'], ['HataFeed', 'false']]);
		expect(tabs[0].textContent?.replace(/\s+/g, '')).toBe('All2');
		expect(target.querySelector('[role="switch"]')).toBeNull();
		expect(button(target, 'すべて既読')).toBeTruthy();
		expect(target.querySelector('[aria-label="通知の設定"]')).toBeNull();
	});

	test('while the tab is hidden it stops counting, and counts once as soon as the tab comes back', async () => {
		vi.useFakeTimers();
		const hidden = vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
		const counted = () => api.mock.calls.filter(([endpoint]) => endpoint === 'hata/hatagoes/notifications/unread-count').length;
		const show = (value: boolean) => { hidden.mockReturnValue(!value); window.document.dispatchEvent(new Event('visibilitychange')); };
		const { props } = await mount({ active: false });
		await vi.advanceTimersByTimeAsync(30_000);
		expect(counted()).toBe(2);
		show(false);
		await vi.advanceTimersByTimeAsync(600_000);
		expect(counted()).toBe(2);
		show(true);
		expect(counted()).toBe(3);
		// シェルを離れているときは、タブが戻っても読まない
		props.pollingActive = false;
		await flush();
		show(true);
		expect(counted()).toBe(3);
		hidden.mockRestore();
	});

	test('while the shell is hidden it stops; it counts again when it comes back', async () => {
		const { props, events } = await mount({ active: false, pollingActive: false });
		expect(api.mock.calls.some(([endpoint]) => endpoint === 'hata/hatagoes/notifications/list')).toBe(false);
		props.pollingActive = true;
		await flush();
		expect(events.count.length).toBe(2);
		props.active = true;
		await flush();
		expect(api.mock.calls.some(([endpoint]) => endpoint === 'hata/hatagoes/notifications/list')).toBe(true);
	});
});
