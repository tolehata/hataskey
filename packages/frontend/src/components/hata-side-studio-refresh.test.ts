/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import HataSideStudioEarthquake from './HataSideStudioEarthquake.vue';
import HataSideStudioFlowers from './HataSideStudioFlowers.vue';

const fixture = vi.hoisted(() => ({ api: vi.fn(), current: vi.fn(), handlers: new Map<string, (value?: unknown) => void>(), stream: { state: 'connected' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn(), pushByPath: vi.fn() }) }));
vi.mock('@/stream.js', () => ({ useStream: () => ({
	get state() { return fixture.stream.state; },
	on: (name: string, handler: () => void) => { fixture.handlers.set(name, handler); },
	off: (name: string) => { fixture.handlers.delete(name); },
}) }));
vi.mock('@/utility/hatask-flower-growth.js', () => ({ HATASK_FLOWER_GROWTH_EVENT: 'test:growth', currentHataskFlowerGrowth: fixture.current }));
vi.mock('@/utility/hatask-flora.js', () => ({ localizeFloraName: (name: string) => name }));
vi.mock('@/utility/hatagoes-navigation.js', () => ({ hatagoesUrl: (path: string) => path }));
vi.mock('@/utility/earthquake.js', () => ({ pruneOld: (list: unknown[]) => list, tsunamiGradeColor: () => '', tsunamiGradeLabel: () => '' }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _hataSideStudio: { _flowers: { growing: 'growing', bloomed: 'bloomed', soon: 'soon', hoursRemaining: '{hours}h' } } } } } }));
vi.mock('@/components/hatask/HataskFlowerImage.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkEarthquakeTicker.vue', () => ({ default: { render: () => null } }));

let hidden: ReturnType<typeof vi.spyOn>;
let unmount: (() => void) | undefined;
const show = (visible: boolean) => { hidden.mockReturnValue(!visible); window.document.dispatchEvent(new Event('visibilitychange')); };
const mount = (component: typeof HataSideStudioEarthquake | typeof HataSideStudioFlowers) => {
	const root = window.document.createElement('div');
	const app = createApp({ render: () => h(component, { size: 'normal' }) });
	app.mount(root);
	unmount = () => app.unmount();
	return root;
};

beforeEach(() => {
	vi.useFakeTimers();
	hidden = vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
	fixture.api.mockReset().mockResolvedValue([]);
	fixture.current.mockReset().mockReturnValue(null);
	fixture.handlers.clear();
	fixture.stream.state = 'connected';
});
afterEach(() => { unmount?.(); unmount = undefined; hidden.mockRestore(); vi.useRealTimers(); });

describe('サイドメニューの地震・津波', () => {
	/** 取りに行った回数（1 回は履歴と津波の 2 要求） */
	const loads = () => fixture.api.mock.calls.length / 2;

	test('stream がつながっている間は取りに行かず、つながり直したら 1 回読む', async () => {
		mount(HataSideStudioEarthquake);
		await vi.advanceTimersByTimeAsync(600_000);
		expect(loads()).toBe(1);
		fixture.stream.state = 'reconnecting';
		fixture.handlers.get('_disconnected_')!();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(loads()).toBe(3);
		fixture.stream.state = 'connected';
		fixture.handlers.get('_connected_')!();
		expect(loads()).toBe(4);
		await vi.advanceTimersByTimeAsync(600_000);
		expect(loads()).toBe(4);
	});

	test('隠れている間は切れていても取りに行かず、戻ったらすぐ 1 回読む', async () => {
		mount(HataSideStudioEarthquake);
		show(false);
		fixture.stream.state = 'reconnecting';
		fixture.handlers.get('_disconnected_')!();
		await vi.advanceTimersByTimeAsync(600_000);
		fixture.stream.state = 'connected';
		fixture.handlers.get('_connected_')!();
		expect(loads()).toBe(1);
		show(true);
		expect(loads()).toBe(2);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(loads()).toBe(2);
	});

	test('読めなかったら、1 分後に読み直す', async () => {
		fixture.api.mockRejectedValue(new Error('offline'));
		mount(HataSideStudioEarthquake);
		await vi.advanceTimersByTimeAsync(0);
		fixture.api.mockResolvedValue([]);
		await vi.advanceTimersByTimeAsync(180_000);
		expect(loads()).toBe(2);
	});

	test('つながる前に開いたときは、つながったあとの 1 分後に、間の分を 1 回だけ読む', async () => {
		fixture.stream.state = 'initializing';
		mount(HataSideStudioEarthquake);
		fixture.stream.state = 'connected';
		fixture.handlers.get('_connected_')!();
		await vi.advanceTimersByTimeAsync(300_000);
		expect(loads()).toBe(2);
	});
});

test('サイドメニューの花は、最後に配られた花から始め、自分では取りに行かない', async () => {
	fixture.current.mockReturnValue({ name: '今の花', totalMinutes: 480, targetMinutes: 960 });
	const root = mount(HataSideStudioFlowers);
	await nextTick();
	expect(root.textContent).toContain('今の花');
	window.dispatchEvent(new CustomEvent('test:growth', { detail: { name: '次の花', totalMinutes: 0, targetMinutes: 960 } }));
	await vi.advanceTimersByTimeAsync(600_000);
	expect(root.textContent).toContain('次の花');
	expect(fixture.api).not.toHaveBeenCalled();
});
