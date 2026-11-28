/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28): Hatask の案内の窓と見本の絵。見本は本物の部品に見本の記録を渡して描く。
// 代役の部品（MkModal など）を vi.mock の中で作るため、部品の数・props の既定値・expose の close の規則はこのファイルでは外す。
/* eslint-disable vue/one-component-per-file, vue/require-default-prop, id-denylist */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

const fixtures = vi.hoisted(() => ({ api: vi.fn(), register: vi.fn(), intercept: vi.fn((_handler: (request: unknown) => boolean) => () => {}) }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) }, s: { animation: false } } }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/utility/hatafeed-scope.js', async () => {
	const { ref } = await import('vue');
	return { useHataFeedScope: () => ({ theme: ref('day'), light: ref(true), attrs: ref({ 'data-hatady-theme': 'look', style: { '--hl-bg': '#F3F1EC' } }) }) };
});
vi.mock('@/utility/hatady-prefs.js', async () => ({ hatadyTheme: (await import('vue')).ref('paper') }));
vi.mock('@/utility/hatady-ui.js', () => ({ registerHatadySurface: fixtures.register }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixtures.api }));
// 本物のホームの部品が読みに行く先（見本では出さないカード・表に出ていないときは読まないもの）。呼ばれたら分かるように代役にする
vi.mock('@/utility/hatagoes-home.js', () => ({ loadHatagoesPlanner: vi.fn(), loadHatagoesFlower: vi.fn(), loadHatagoesReading: vi.fn(), loadHatagoesIssues: vi.fn() }));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: vi.fn(), loadHatagoesJournalV3: vi.fn() }));
vi.mock('@/utility/hata-home-notices.js', () => ({ loadHataHomeNotices: vi.fn(), loadHataHomeUnread: vi.fn() }));
vi.mock('@/utility/hata-carousel.js', async importOriginal => ({ ...await importOriginal<typeof import('@/utility/hata-carousel.js')>(), loadHataCarousel: vi.fn() }));
vi.mock('@/utility/hatasaba-device-prefs.js', () => ({ readHatagoesDeviceCache: () => null, writeHatagoesDeviceCache: () => {} }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', name: 'あおい', username: 'aoi', avatarUrl: null, bannerUrl: null, policies: { canUseMascot: false } } }));
vi.mock('@/utility/mascot-store.js', async () => { const { ref } = await import('vue'); return { currentExpression: ref(null), expressionDisplayUrl: () => '', loadMascot: vi.fn(async () => {}) }; });
vi.mock('@/os.js', () => ({ registerPostFormInterceptor: fixtures.intercept, popup: vi.fn(() => ({ dispose: () => {} })), toast: vi.fn(), popups: { value: [] } }));
vi.mock('@/components/hataskey3/hk3-state.js', () => ({ hk3CanAdoptPostForm: () => true }));
vi.mock('@/components/MkSeasonalTree.vue', () => ({ default: { props: ['fit', 'animated', 'showCaption'], render: () => h('figure', { 'data-seasonal-tree': '' }) } }));
// タイムラインのカードは見本では出さない（htsHomeLayout）。読み込みの連鎖（ノートの部品）を避けるために代役にする
vi.mock('@/components/hatagoes/HatagoesTimelineCard.vue', () => ({ default: { setup: (_: unknown, { expose }: { expose: (value: object) => void }) => { expose({ adopt: () => false }); return () => h('div', { 'data-timeline-card': '' }); } } }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent } = await import('vue');
	return { default: defineComponent({
		props: { preferType: String, anchorElement: Object }, emits: ['closed', 'esc', 'click'],
		setup(_, { expose, emit }) { expose({ close: () => emit('closed') }); },
		template: '<div data-modal @keydown.esc="$emit(\'esc\')"><div class="_modalBg" @click="$emit(\'click\')"/><div><slot/></div></div>',
	}) };
});
import HataskTutorial from './HataskTutorial.vue';
import HataskTutorialExample from './HataskTutorialExample.vue';
import type { HataskTutorialKind, HataskTutorialScene } from '@/utility/hatask-tutorial-content.js';
import { getHataskTutorialPages } from '@/utility/hatask-tutorial-content.js';
import { prefer } from '@/preferences.js';

const cleanups: (() => void)[] = [];
const media = { phone: false, reduced: false, listeners: new Set<(event: MediaQueryListEvent) => void>() };
const SCENES: readonly HataskTutorialScene[] = ['today', 'todo', 'calendar', 'records', 'garden', 'apps', 'settings', 'design', 'home', 'nav', 'plans', 'feelings'];

async function settle() { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); } }

function setPhone(phone: boolean) {
	media.phone = phone;
	for (const listener of media.listeners) listener({ matches: phone } as MediaQueryListEvent);
}

async function mount(kind: HataskTutorialKind) {
	const target = window.document.createElement('div'); window.document.body.append(target);
	const done = vi.fn(), closed = vi.fn();
	const app = createApp({ render: () => h(HataskTutorial, { kind, onDone: done, onClosed: closed }) });
	app.mount(target); cleanups.push(() => { app.unmount(); target.remove(); }); await settle();
	return { target, done, closed };
}

async function mountExample(scene: HataskTutorialScene, phone = false) {
	const target = window.document.createElement('div'); window.document.body.append(target);
	const app = createApp({ render: () => h(HataskTutorialExample, { scene, phone }) });
	app.mount(target); cleanups.push(() => { app.unmount(); target.remove(); }); await settle();
	return { target, root: () => { const root = target.querySelector<HTMLElement>('[data-scene]'); if (!root) throw new Error('Missing example'); return root; } };
}

function button(target: HTMLElement, selector: string): HTMLButtonElement {
	const result = target.querySelector<HTMLButtonElement>(selector);
	if (!result) throw new Error('Missing tutorial button ' + selector);
	return result;
}

/** 見本の中で通信したもの（本物のホームの部品が PC で読む共有レシピの一覧だけは許す） */
function unexpectedRequests(): unknown[] {
	return fixtures.api.mock.calls.filter(([endpoint]) => endpoint !== 'hatask/recipes/list');
}

beforeEach(() => {
	fixtures.api.mockReset().mockImplementation(async (endpoint: string) => {
		if (endpoint === 'hatask/recipes/list') return { items: [] };
		throw new Error('No real requests from examples');
	});
	fixtures.register.mockReset().mockReturnValue(vi.fn());
	fixtures.intercept.mockClear();
	prefer.r.animation.value = false;
	media.phone = false; media.reduced = false; media.listeners.clear();
	vi.stubGlobal('matchMedia', (query: string) => ({
		get matches() { return query.includes('max-width') ? media.phone : query.includes('reduced-motion') ? media.reduced : false; },
		addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => { if (query === '(max-width: 732px)') media.listeners.add(listener); },
		removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => media.listeners.delete(listener),
	}));
});
afterEach(() => { cleanups.splice(0).forEach(close => close()); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('Hatask の案内の窓', () => {
	test.each((['initial', 'update'] as const).flatMap(kind => [false, true].map(phone => ({ kind, phone }))))('$kind スマホ=$phone：全部のページを見本の絵つきで出し、最後で完了する', async ({ kind, phone }) => {
		media.phone = phone;
		const { target, done, closed } = await mount(kind);
		const pages = getHataskTutorialPages(kind, { phone });
		const title = kind === 'initial' ? 'Hatask の使い方' : '新しくなった Hatask';
		expect(target.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(title);
		for (const [index, page] of pages.entries()) {
			expect(target.querySelector('.page')?.getAttribute('data-page')).toBe(page.id);
			expect(target.querySelector('.copy h3')?.textContent).toBe(page.title);
			expect(target.querySelector('figure')?.getAttribute('aria-label')).toBe(page.figure);
			const example = target.querySelector('[data-scene]');
			expect([example?.getAttribute('data-scene'), example?.getAttribute('data-phone'), example?.getAttribute('aria-hidden'), example?.hasAttribute('inert')]).toEqual([page.scene, String(phone), 'true', true]);
			expect(example?.textContent.trim()).toBeTruthy();
			const label = button(target, '.actions .hy-primary').textContent.trim();
			expect(label).toBe(index < pages.length - 1 ? '次へ' : 'Hatask を使う');
			button(target, '.actions .hy-primary').click(); await settle();
		}
		expect(done).toHaveBeenCalledOnce(); expect(closed).toHaveBeenCalledOnce();
		expect(unexpectedRequests()).toEqual([]);
	});

	test('窓の幅が変わると、同じページのままスマホの文と絵に入れ替わる', async () => {
		const { target } = await mount('update');
		button(target, '.steps button:nth-child(3)').click(); await settle();
		const desk = target.querySelector('.copy p')?.textContent;
		expect(target.querySelector('[data-scene]')?.getAttribute('data-phone')).toBe('false');
		setPhone(true); await settle();
		expect(target.querySelector('.page')?.getAttribute('data-page')).toBe('nav');
		expect(target.querySelector('[data-scene]')?.getAttribute('data-phone')).toBe('true');
		expect(target.querySelector('.copy p')?.textContent).not.toBe(desk);
		expect(target.querySelector('.copy p')?.textContent).toContain('下のナビ');
		expect(media.listeners.size).toBe(1);
		cleanups.splice(0).forEach(close => close());
		expect(media.listeners.size).toBe(0);
	});
});

describe('Hatask の案内の見本の絵', () => {
	test.each(SCENES.flatMap(scene => [false, true].map(phone => ({ scene, phone }))))('$scene スマホ=$phone：中身を描き、押せず読み上げない。通信しない', async ({ scene, phone }) => {
		const { root } = await mountExample(scene, phone);
		expect(root().getAttribute('aria-hidden')).toBe('true');
		expect(root().hasAttribute('inert')).toBe(true);
		expect(root().textContent.trim().length).toBeGreaterThan(0);
		expect(unexpectedRequests()).toEqual([]);
	});

	test('ホームは本物の部品に見本の記録を渡して描く（予定・ToDo・お花の名前が出る）', async () => {
		for (const phone of [false, true]) {
			const { root } = await mountExample('today', phone);
			for (const text of ['冬用タイヤの予約', 'サザンカ']) expect([phone, text, root().textContent.includes(text)]).toEqual([phone, text, true]);
		}
	});

	test('見本のホームは、表に出ていない扱いなので投稿欄を横取りしない', async () => {
		await mountExample('today');
		const interceptor = fixtures.intercept.mock.calls[0]?.[0] as ((request: unknown) => boolean) | undefined;
		expect(interceptor?.({})).toBe(false);
	});

	test('ToDo・カレンダー・きもち・Apps も本物の部品で描く', async () => {
		const cases: [HataskTutorialScene, string][] = [['todo', '企画書のたたき台'], ['calendar', 'あおいと夕食'], ['records', 'きもち'], ['apps', 'Hatask App']];
		for (const [scene, text] of cases) {
			const { root } = await mountExample(scene);
			expect([scene, root().textContent.includes(text)]).toEqual([scene, true]);
		}
	});

	test('スマホの Today・Apps・移動には下のナビを描く', async () => {
		for (const scene of ['today', 'home', 'apps', 'nav'] as const) {
			const { root } = await mountExample(scene, true);
			expect([scene, root().textContent]).toEqual([scene, expect.stringContaining('HataFeed')]);
			expect([scene, root().textContent]).toEqual([scene, expect.stringContaining('Apps')]);
		}
	});

	test('動きが無効なら、新しいデザインの絵のテーマは移り変わらない。有効なら移り変わる', async () => {
		vi.useFakeTimers();
		const still = await mountExample('design');
		const first = still.root().getAttribute('style');
		vi.advanceTimersByTime(6000); await settle();
		expect(still.root().getAttribute('style')).toBe(first);
		// 陽性対照：動きを有効にすると移り変わる
		prefer.r.animation.value = true;
		const moving = await mountExample('design');
		const start = moving.root().getAttribute('style');
		vi.advanceTimersByTime(2700); await settle();
		expect(moving.root().getAttribute('style')).not.toBe(start);
	});

	test('動きを減らす設定では、動きを有効にしていても移り変わらない', async () => {
		vi.useFakeTimers();
		media.reduced = true; prefer.r.animation.value = true;
		const { root } = await mountExample('design');
		const first = root().getAttribute('style');
		vi.advanceTimersByTime(6000); await settle();
		expect(root().getAttribute('style')).toBe(first);
	});
});
