/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import MkStreamingNotesTimeline from './MkStreamingNotesTimeline.vue';
import { globalEvents } from '@/events.js';
import { clearFirstPages } from '@/utility/timeline-first-page.js';

const fixture = vi.hoisted(() => ({
	api: vi.fn(),
	ui: 'simple',
	settings: {} as Record<string, unknown>,
	scroller: null as HTMLElement | null,
	receive: null as ((note: unknown) => void) | null,
	rendered: [] as string[],
	appear: null as (() => void) | null,
	haptic: vi.fn(),
}));

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...args: unknown[]) => fixture.api(...args) }));
vi.mock('@/preferences.js', () => ({ prefer: {
	s: new Proxy({}, { get: (_, key: string) => fixture.settings[key] }),
	r: new Proxy({}, { get: (_, key: string) => ({ get value() { return fixture.settings[key]; } }) }),
} }));
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true } } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _timelineCustom: {}, _highlights: {} }, loadMore: 'more', noNotes: 'empty', newNoteRecived: 'new' }, tsx: {} } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/instance.js', () => ({ instance: { notesPerOneAd: 0 } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: (key: string) => key === 'ui' ? fixture.ui : null, setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock('@/stream.js', () => ({ useStream: () => ({
	state: 'connected', on: vi.fn(), off: vi.fn(),
	useChannel: () => ({ on: (_: string, listener: (note: unknown) => void) => { fixture.receive = listener; }, dispose: vi.fn() }),
}) }));
vi.mock('@/os.js', () => ({ post: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/sound.js', () => ({ playMisskeySfx: vi.fn(), playMisskeySfxFile: vi.fn() }));
vi.mock('@/utility/haptic.js', () => ({ haptic: fixture.haptic, hapticConfirm: vi.fn() }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/utility/scroll-to-visibility.js', async () => { const { ref } = await import('vue'); return { scrollToVisibility: () => ({ showEl: ref(false), showEl2: ref(false) }) }; });
vi.mock('@/utility/weather-effect-manager.js', () => ({ getWeatherEffectManager: () => ({ setEnabled: vi.fn(), setWeather: vi.fn(), requestClear: vi.fn() }) }));
vi.mock('@/utility/muted-users.js', async () => { const { ref } = await import('vue'); return { isMutedUser: () => false, mutedUsersRevision: ref(0) }; });
vi.mock('@/composables/use-note-capture.js', () => ({ emitRefreshedNotes: vi.fn() }));
vi.mock('@@/js/scroll.js', () => ({ getScrollContainer: () => fixture.scroller, scrollToTop: vi.fn() }));
vi.mock('@/components/MkPullToRefresh.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkNoteMediaGrid.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkNote.vue', async () => {
	const { defineComponent, h: element, inject } = await import('vue');
	return { default: defineComponent({
		props: ['note', 'withHardMute'],
		setup(props) {
			const safe = inject<{ value: boolean } | null>('noteSkipRenderSafe', null);
			return () => {
				fixture.rendered.push(props.note.id);
				return element('article', { 'data-skip-safe': String(safe?.value) }, props.note.id);
			};
		},
	}) };
});

const note = (id: string) => ({ id, createdAt: '2026-12-25T03:00:00.000Z', userId: 'u', user: { id: 'u' }, text: '', reactions: {} });

const cleanups: (() => void)[] = [];

async function settle() {
	for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); }
}

async function nextFrame() {
	await new Promise<void>(resolve => { window.requestAnimationFrame(() => resolve()); });
	await settle();
}

async function mount(props: Record<string, unknown> = {}, initial: string[] = ['n1'], deckFrame = false) {
	fixture.api.mockResolvedValue(initial.map(note));
	const outer = window.document.createElement('div');
	if (deckFrame) outer.dataset.deckFrame = 'frame';
	const scroller = window.document.createElement('div');
	outer.append(scroller);
	window.document.body.append(outer);
	fixture.scroller = scroller;
	const state = reactive<Record<string, unknown>>({ src: 'local', ...props });
	const app = createApp({ render: () => h(MkStreamingNotesTimeline, { ...state } as unknown as InstanceType<typeof MkStreamingNotesTimeline>['$props']) });
	for (const name of ['MkLoading', 'MkError', 'MkResult', 'MkAd', 'I18n']) app.component(name, { render: () => null });
	app.directive('appear', { mounted: (_, binding) => { fixture.appear = binding.value; } });
	app.directive('tooltip', {});
	app.mount(scroller);
	cleanups.push(() => { app.unmount(); outer.remove(); });
	await settle();
	const shown = () => [...scroller.querySelectorAll('article')].map(element => element.textContent);
	const safe = () => [...new Set([...scroller.querySelectorAll('article')].map(element => element.getAttribute('data-skip-safe')))];
	const arrive = async (id: string) => { fixture.receive!(note(id)); await settle(); };
	return { state, scroller, shown, safe, arrive };
}

beforeEach(() => {
	clearFirstPages();
	fixture.api.mockReset();
	fixture.haptic.mockClear();
	fixture.rendered.length = 0;
	fixture.receive = null;
	fixture.ui = 'simple';
	fixture.settings = {
		animation: false, enableInfiniteScroll: false, enablePullToRefresh: false, showGapBetweenNotesInTimeline: true, pollingInterval: 3,
		dataSaver: {}, timelineAnimationDirection: 'left', newNoteReceivedNotificationBehavior: 'default', displayHeaderNavBarWhenScroll: 'all',
		'simpleUi.disableBubbleInHatasabaDeck': true,
	};
	vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});

afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.unstubAllGlobals();
});

describe('先頭の新着', () => {
	test('新着が入っても、出ている投稿は描き直さない', async () => {
		fixture.settings.animation = true;
		const { shown, arrive } = await mount({}, ['n3', 'n2', 'n1']);
		fixture.rendered.length = 0;
		await arrive('n4');
		expect(shown()).toEqual(['n4', 'n3', 'n2', 'n1']);
		expect(fixture.rendered).toEqual(['n4']);
	});
});

describe('coveredByPage', () => {
	test('隠れている間は待たせ、戻ったとき先頭にいればその場で出す', async () => {
		const { state, shown, arrive } = await mount();
		state.coveredByPage = true;
		await settle();
		await arrive('n2');
		await arrive('n3');
		expect(shown()).toEqual(['n1']);
		state.coveredByPage = false;
		await settle();
		// 親がスクロールの位置を戻し終わるまでは、届いた新着も足さない
		await arrive('n4');
		expect(shown()).toEqual(['n1']);
		await nextFrame();
		expect(shown()).toEqual(['n4', 'n3', 'n2', 'n1']);
		expect(fixture.haptic).not.toHaveBeenCalled();
		await arrive('n5');
		expect(shown()[0]).toBe('n5');
	});

	test('途中を読んでいたなら出さず、先頭へ戻ったときに出す', async () => {
		const { state, scroller, shown, arrive } = await mount({ coveredByPage: true });
		await arrive('n2');
		scroller.scrollTop = 500;
		state.coveredByPage = false;
		await settle();
		await nextFrame();
		expect(shown()).toEqual(['n1']);
		scroller.scrollTop = 0;
		scroller.dispatchEvent(new Event('scroll'));
		await settle();
		expect(shown()).toEqual(['n2', 'n1']);
	});

	test('隠れている間は、30 件を超えて読んでいた分を切り詰めない', async () => {
		const ids = Array.from({ length: 40 }, (_, i) => `n${99 - i}`);
		const { state, shown, arrive } = await mount({}, ids);
		state.coveredByPage = true;
		await settle();
		await arrive('z1');
		expect(shown()).toEqual(ids);
	});

	test('すぐまた隠れたら出さない', async () => {
		const { state, shown, arrive } = await mount({ coveredByPage: true });
		await arrive('n2');
		state.coveredByPage = false;
		await settle();
		state.coveredByPage = true;
		await nextFrame();
		expect(shown()).toEqual(['n1']);
	});
});

describe('続きを手前で取りに行く', () => {
	const older = () => fixture.api.mock.calls.filter(([, params]) => (params as { untilId?: string }).untilId != null).length;

	async function mountLong() {
		fixture.settings.enableInfiniteScroll = true;
		const view = await mount({}, Array.from({ length: 15 }, (_, i) => `n${99 - i}`));
		const more = view.scroller.querySelector<HTMLElement>('button')!;
		more.getBoundingClientRect = () => new DOMRect(0, window.innerHeight + 100, 400, 40);
		view.scroller.getBoundingClientRect = () => new DOMRect(0, 0, 400, window.innerHeight);
		let next = 80;
		fixture.api.mockImplementation(async () => [note(`n${next--}`)]);
		return { ...view, more };
	}

	test('先頭にいる間は、「もっと見る」が実際に見えるまで取らない', async () => {
		const { scroller, more } = await mountLong();
		fixture.appear!(); await settle();
		expect(older()).toBe(0);
		more.getBoundingClientRect = () => new DOMRect(0, 100, 400, 40);
		fixture.appear!(); await settle();
		expect(older()).toBe(1);
		more.getBoundingClientRect = () => new DOMRect(0, window.innerHeight + 100, 400, 40);
		scroller.scrollTop = 500;
		scroller.dispatchEvent(new Event('scroll'));
		fixture.appear!(); await settle();
		expect(older()).toBe(2);
	});

	test('取っても一覧が伸びないときは 3 回で止め、読み進めたらまた取る', async () => {
		const { scroller } = await mountLong();
		scroller.scrollTop = 500;
		for (let i = 0; i < 5; i++) { fixture.appear!(); await settle(); }
		expect(older()).toBe(3);
		scroller.dispatchEvent(new Event('scroll'));
		fixture.appear!(); await settle();
		expect(older()).toBe(4);
	});

	test('いちばん下でスクロールが起きなくても、一覧が伸びている間は取り続ける', async () => {
		const { scroller, more } = await mountLong();
		Object.defineProperty(more, 'offsetTop', { get: () => scroller.querySelectorAll('article').length * 100 });
		scroller.scrollTop = 500;
		for (let i = 0; i < 8; i++) { fixture.appear!(); await settle(); }
		expect(older()).toBe(8);
	});
});

describe('描画を省いてよいと投稿へ伝える所', () => {
	test.each([
		['吹き出し表示の Hataskey UI', 'simple', {}, false, 'true'],
		['Hataskey UI デッキの列', 'simple', { 'simpleUi.deckMode': true }, true, 'true'],
		['デッキのまま開いたページの中', 'simple', { 'simpleUi.deckMode': true }, false, 'false'],
		['投稿の間隔が無い表示', 'simple', { showGapBetweenNotesInTimeline: false }, false, 'false'],
		['Misskey UI', 'default', {}, false, 'false'],
		['従来のデッキ', 'deck', {}, false, 'false'],
		['Hataskey UI S', 'hataskey3', {}, false, 'false'],
		['Hataskey UI V', 'virtual', {}, false, 'false'],
	] as const)('%s', async (_, ui, settings, deckFrame, expected) => {
		fixture.ui = ui;
		Object.assign(fixture.settings, settings);
		const { safe } = await mount({}, ['n1'], deckFrame);
		expect(safe()).toEqual([expected]);
		// 投稿を描いたあとで判定が変わると、全部の投稿が描き直される
		expect(fixture.rendered).toEqual(['n1']);
	});
});

describe('アンテナからの個別の削除', () => {
	test('開いているアンテナの分だけを、投稿の削除と同じ動きで詰める', async () => {
		fixture.settings.animation = true;
		const { scroller, shown } = await mount({ src: 'antenna', antenna: 'a1' }, ['n2', 'n1']);
		const row = scroller.querySelector<HTMLElement>('[data-note-removal-id="n2"]')!;
		Object.defineProperty(row, 'offsetHeight', { configurable: true, value: 80 });
		let finish!: () => void;
		const animate = vi.fn(() => ({ finished: new Promise<void>(resolve => { finish = resolve; }), cancel: vi.fn() }));
		Object.defineProperty(row, 'animate', { configurable: true, value: animate });
		globalEvents.emit('noteRemovedFromAntenna', 'other', 'n2');
		expect(animate).not.toHaveBeenCalled();
		globalEvents.emit('noteRemovedFromAntenna', 'a1', 'n2');
		expect(animate).toHaveBeenCalledTimes(1);
		expect(shown()).toEqual(['n2', 'n1']);
		finish();
		await settle();
		expect(shown()).toEqual(['n1']);
	});
});
