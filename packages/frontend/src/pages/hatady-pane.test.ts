/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-12-04): 単独の画面（/hatady）はやめたので、Hatask（シェル）のペインの中の Hatady だけを見る
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue';

const fixture = vi.hoisted(() => ({ api: vi.fn(), changed: vi.fn(), openRecord: vi.fn(), popup: vi.fn(), capturePageTurn: vi.fn(() => ({ play: vi.fn(), cancel: vi.fn() })) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/router.js', async () => {
	const { ref } = await import('vue');
	return { useRouter: () => ({ push: vi.fn(), currentRef: ref({ _parsedRoute: { queryString: '' } }) }) };
});
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'viewer', username: 'viewer', name: '本人 :self_badge:', host: null, emojis: {} } }));
vi.mock('@/os.js', () => ({ popup: fixture.popup, popupMenu: vi.fn() }));
vi.mock('@/components/MkPopupMenu.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/HatadyBookForm.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/HatadyMediaWorkForm.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { nicknameEnabled: false, advancedMfm: false }, r: {} } }));
vi.mock('@/store.js', async () => ({ store: { r: { darkMode: (await import('vue')).ref(false) } } }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@/utility/hatady.js', () => ({ hyBookmarkColor: () => '' }));
vi.mock('@/utility/hatady-subjects.js', () => ({ loadHySubjects: vi.fn().mockResolvedValue([]) }));
vi.mock('@/utility/hatady-prefs.js', async () => ({ hatadyTheme: (await import('vue')).ref('light'), hatadyTzOffset: () => 0, loadHatadyDisplay: vi.fn() }));
vi.mock('@/utility/hatady-tutorial-launcher.js', () => ({ showHatadyTutorial: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/utility/hatady-record-launcher.js', () => ({ openHatadyRecord: fixture.openRecord }));
vi.mock('@/utility/hatady-page-slide.js', () => ({ captureHatadyPageSlide: fixture.capturePageTurn }));
vi.mock('@/utility/hatady-list-motion.js', () => ({ createHatadyListEntrance: () => ({ play: vi.fn(), finish: vi.fn(), cancel: vi.fn() }) }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/utility/touch.js', async () => ({ isHorizontalSwipeSwiping: (await import('vue')).ref(false) }));
vi.mock('@/utility/hatady-ui.js', async () => ({
	HATADY_ACTIVITY_CHOICES: ['study', 'movie', 'game', 'exercise', 'work'].map(value => ({ value, label: value, icon: 'ti ti-book' })),
	HATADY_RECORD_TAGS: [], hatadyDialogSurfaces: (await import('vue')).ref([]), hatadyDuration: () => '', hatadySeconds: () => null, hatadyNotify: vi.fn(),
	registerHatadySurface: () => () => {},
}));
vi.mock('@/components/HyCapsule.vue', () => ({ default: {
	props: ['options', 'modelValue', 'label'], emits: ['update:modelValue'],
	template: '<div :aria-label="label"><button v-for="option in options" :data-value="option.value" @click="$emit(\'update:modelValue\', option.value)">{{ option.label }}</button></div>',
} }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, watch } = await import('vue');
	return { default: defineComponent({
		props: ['preferType', 'anchorElement', 'manualShowing'],
		emits: ['closed'],
		setup(props, { emit, expose }) {
			expose({ close: () => emit('closed') });
			watch(() => props.manualShowing, shown => { if (shown === false) emit('closed'); });
		},
		template: '<div v-if="manualShowing !== false" :data-modal-type="preferType" :data-anchor-label="anchorElement?.getAttribute(\'aria-label\')"><slot/></div>',
	}) };
});
vi.mock('@/components/HyBookCover.vue', () => ({ default: { template: '<span/>' } }));
vi.mock('@/components/HyMediaCover.vue', () => ({ default: { template: '<span/>' } }));
vi.mock('@/components/HatadyProfile.vue', () => ({ default: {
	props: { headerActionsTarget: { type: null }, active: { type: null }, look: Boolean },
	template: '<section data-profile :data-actions-ready="!!headerActionsTarget?.isConnected" :data-active="active" :data-look="String(!!look)"/>',
} }));
vi.mock('@/components/HatadyModeration.vue', () => ({ default: { template: '<section/>' } }));
// 横断検索は開くときの引数だけを見る（中身は HatadySearch.test.ts）
vi.mock('@/components/HatadySearch.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/hatady/HatadyLookActivityCard.vue', () => ({ default: { props: ['activity'], emits: ['deleted'], template: '<article>{{ activity.id }}<button data-delete-record @click="$emit(\'deleted\')">削除</button></article>' } }));
// Exercise the real username and MFM parser without fetching emoji images.
vi.mock('@/components/global/MkCustomEmoji.vue', () => ({ default: {
	props: ['name', 'url', 'host', 'normal'], template: '<img data-custom-emoji :alt="name" :src="url" :data-host="host" :data-normal="normal"/>',
} }));
vi.mock('@/components/global/MkA.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkUrl.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkTime.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkEmoji.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkLink.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkMention.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkCode.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkCodeInline.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkGoogle.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkSparkle.vue', () => ({ default: { render: () => null } }));
import Hatady from './hatady.vue';
import MkUserName from '@/components/global/MkUserName.vue';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';

const cleanups: Array<() => void> = [];
const row = (id: string) => ({ id, type: 'study', occurredAt: '2026-09-18T00:00:00Z', study: { id, title: id, kind: 'study' } });
const page = (id: string, nextCursor: string | null = null) => ({ items: [row(id)], hasMore: !!nextCursor, nextCursor });

async function settle() { for (let i = 0; i < 6; i++) { await nextTick(); await Promise.resolve(); } }

/** シェル（HatagoesPane）が渡す置き場を用意して、ペインの中の Hatady を描く */
async function mount(withHeader = false, withLook = false) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const header = window.document.createElement('nav');
	const headerDate = window.document.createElement('div');
	const headerActions = window.document.createElement('div');
	header.append(headerDate, headerActions);
	if (withHeader) window.document.body.append(header);
	const headerTargets = { date: ref<HTMLElement | null>(headerDate), actions: ref<HTMLElement | null>(headerActions), overview: ref<HTMLElement | null>(null) };
	const hostActive = ref(true);
	const hostWide = ref(true);
	// 2026-11-26 段階8：PC の新しい見出しの置き場（右の先頭・2段目・メニュー）
	const lookActions = window.document.createElement('div');
	// 2026-11-27 段階8g：スマホの2段目の置き場（3タブ・通知・＋）
	const lookRow2 = window.document.createElement('div');
	// 2026-11-27 段階8g：スマホの画面全体の面（じぶん・管理）を出す、シェルの重ねる面
	const lookOverlay = window.document.createElement('div');
	if (withLook) window.document.body.append(lookActions, lookRow2, lookOverlay);
	const hatadyLook = withLook ? { actions: ref<HTMLElement | null>(lookActions), row2: ref<HTMLElement | null>(lookRow2), pop: ref<HTMLElement | null>(null), overlay: ref<HTMLElement | null>(lookOverlay) } : undefined;
	const pageProps = reactive({ embedded: true, paneActive: true, requestedTab: 'records' });
	const app = createApp(defineComponent({ setup: () => () => h(Hatady, pageProps) }));
	app.provide(HATA_GOES_HOST, { active: hostActive, wide: hostWide, hatadyHeader: withHeader ? headerTargets : undefined, hatadyLook, register: () => () => {}, changed: fixture.changed });
	app.component('MkStickyContainer', { setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.component('MkLoading', { template: '<span role="status">更新中</span>' });
	app.component('MkUserName', MkUserName);
	// eslint-disable-next-line vue/multi-word-component-names -- Register the existing production global name.
	app.component('Mfm', Mfm);
	app.mount(target);
	let mounted = true;
	const unmount = () => {
		if (!mounted) return;
		mounted = false;
		app.unmount(); target.remove(); header.remove(); lookActions.remove(); lookRow2.remove(); lookOverlay.remove();
	};
	cleanups.push(unmount);
	await settle();
	return { target, main: target.querySelector('main')!, pageProps, header, headerTargets, hostActive, hostWide, lookActions, lookRow2, lookOverlay, unmount };
}

/** スマホの新しい見た目の「記録の範囲」（じぶん・みんな・フォロー中の順） */
function scopeButton(target: HTMLElement, index: number): HTMLButtonElement {
	const button = target.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="記録の範囲"] [role="radio"]')[index];
	if (!button) throw new Error('Missing record scope');
	return button;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
	window.localStorage.removeItem('hatadyActiveTab');
	window.localStorage.removeItem('hatadyLogKinds');
	window.localStorage.removeItem('hatadyCollectionKind');
	fixture.api.mockReset().mockImplementation(async endpoint => endpoint === 'hata/hatady/activities' ? page('kept', 'old-cursor') : { count: 0 });
	fixture.changed.mockReset();
	fixture.openRecord.mockReset();
	fixture.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
	fixture.capturePageTurn.mockClear();
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	window.localStorage.removeItem('hatadyActiveTab');
	window.localStorage.removeItem('hatadyLogKinds');
	window.localStorage.removeItem('hatadyCollectionKind');
});

test('Hatagoes omits duplicate Hatady headings while keeping the record action available', async () => {
	const { main, header, pageProps } = await mount(true);
	expect(header.querySelector('h1')).toBeNull();
	expect(main.querySelector('h1')).toBeNull();
	const recordButton = header.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._hatady._home.recordActivity}"]`);
	expect(recordButton).not.toBeNull();
	recordButton?.click();
	await settle();
	expect(fixture.openRecord).toHaveBeenCalledOnce();
	expect(fixture.openRecord).toHaveBeenCalledWith({ onDone: expect.any(Function), popup: expect.any(Function) });
	pageProps.requestedTab = 'collection';
	await settle();
	expect(header.querySelector('h1')).toBeNull();
	expect(main.querySelector('h1')).toBeNull();
});

test('Hatady record action follows pane and shell lifetime', async () => {
	const { header, headerTargets, hostActive, pageProps, unmount } = await mount(true);
	const actionsTarget = headerTargets.actions.value;
	pageProps.paneActive = false;
	await settle();
	expect(header.querySelector('h1, button')).toBeNull();
	pageProps.paneActive = true;
	await settle();
	expect(header.querySelector('h1')).toBeNull();
	expect(header.querySelectorAll('button')).toHaveLength(1);
	hostActive.value = false;
	await settle();
	expect(header.querySelector('h1, button')).toBeNull();
	hostActive.value = true;
	headerTargets.actions.value = null;
	await settle();
	expect(header.querySelector('h1, button')).toBeNull();
	headerTargets.actions.value = actionsTarget;
	await settle();
	expect(header.querySelectorAll('button')).toHaveLength(1);
	unmount();
	expect(header.querySelector('h1, button')).toBeNull();
});

test('the page never draws a heading or tabs of its own', async () => {
	const { target, pageProps } = await mount(false, true);
	for (const tab of ['records', 'collection', 'home']) {
		pageProps.requestedTab = tab;
		await settle();
		// 前の単独の画面は、本文の上に自前の見出し（ロゴ・タブ・＋・検索・通知・設定）を置いていた
		expect(target.querySelector('[data-hatady-lang] > header')).toBeNull();
		expect(target.querySelector('nav[aria-label="Hatady"]')).toBeNull();
	}
});

test('Hatadyの埋込タブ変更は初回表示を動かさず、外側からの遷移で既存motionを起動する', async () => {
	const { main, pageProps } = await mount(false, true);
	expect(fixture.capturePageTurn).not.toHaveBeenCalled();
	pageProps.requestedTab = 'collection';
	await settle();
	expect(main.getAttribute('data-look-tab')).toBe('collection');
	expect(fixture.capturePageTurn).toHaveBeenCalledTimes(1);
	expect(fixture.capturePageTurn).toHaveBeenCalledWith(expect.any(HTMLElement), 1);
	// 戻る向き（タブの並びで前のタブへ）は逆向き（2026-11-26 左右に滑るフェードの向き）
	pageProps.requestedTab = 'records';
	await settle();
	expect(fixture.capturePageTurn).toHaveBeenLastCalledWith(expect.any(HTMLElement), -1);
});

// 旗鯖fork(2026-11-26 利用者の指摘): 範囲・種別を切り替えるたびに画面全体を読み直したように見えていた
test('switching the record scope keeps the previous list until the new one arrives, then slides only the list', async () => {
	const { target, main, hostWide } = await mount(false, true);
	hostWide.value = false;
	await settle();
	expect(target.textContent).toContain('kept');
	let resolve!: (value: unknown) => void;
	fixture.api.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
	scopeButton(target, 2).click();
	await settle();
	// 一覧を空にせず、薄くして残す。ページ全体はまだ動かさない
	expect(target.textContent).toContain('kept');
	const list = main.querySelector<HTMLElement>('[data-hy-records-list]');
	expect(list?.hasAttribute('data-switching')).toBe(true);
	expect(fixture.capturePageTurn).not.toHaveBeenCalled();
	resolve(page('fresh'));
	await settle();
	expect(target.textContent).toContain('fresh');
	expect(target.textContent).not.toContain('kept');
	expect(main.querySelector('[data-hy-records-list]')?.hasAttribute('data-switching')).toBe(false);
	// 写しは一覧の入れ物だけ（ページ全体の main ではない）
	expect(fixture.capturePageTurn).toHaveBeenCalledTimes(1);
	const [container, direction] = fixture.capturePageTurn.mock.calls[0] as unknown as [HTMLElement, number];
	expect(container.hasAttribute('data-hy-records-list')).toBe(true);
	expect(container).not.toBe(main);
	expect(direction).toBe(1);
});

test('a failed switch does not leave the previous condition\'s records on screen', async () => {
	const { target, hostWide } = await mount(false, true);
	hostWide.value = false;
	await settle();
	fixture.api.mockImplementationOnce(async () => { throw new Error('offline'); });
	scopeButton(target, 2).click();
	await settle();
	expect(target.textContent).not.toContain('kept');
	expect(fixture.capturePageTurn).not.toHaveBeenCalled();
});

test('a record deletion notifies the shared home once after success', async () => {
	const { target } = await mount(false, true);
	expect(target.querySelector('[data-delete-record]')).not.toBeNull();
	expect(fixture.changed).not.toHaveBeenCalled();
	target.querySelector<HTMLButtonElement>('[data-delete-record]')!.click();
	await settle();
	expect(fixture.changed).toHaveBeenCalledOnce();
});

test('removes a successfully deleted record even when reloading the list fails', async () => {
	const { target } = await mount(false, true);
	expect(target.querySelector('article')?.textContent).toContain('kept');
	fixture.api.mockImplementation(async endpoint => {
		if (endpoint === 'hata/hatady/activities') throw new Error('offline');
		return { count: 0 };
	});
	target.querySelector<HTMLButtonElement>('[data-delete-record]')!.click();
	await settle();
	expect(target.querySelector('article')).toBeNull();
	expect(target.textContent).toContain('記録を読み込めませんでした');
});

// 2026-11-26 段階8：PC の新しいデザイン（キャンバス HatadyPC）。シェルが新しい見出しの置き場を渡すと、
// ＋（活動を記録／コレクションでは作品を登録）と横断検索を見出しの右の先頭に差し込み、Hatask のテーマで表示する
test('the PC look header receives the plus and the cross search, and the page uses the Hatask theme', async () => {
	const { target, pageProps, lookActions, lookRow2, lookOverlay, hostWide } = await mount(false, true);
	const root = target.querySelector<HTMLElement>('[data-hatady-lang]')!;
	expect(root.getAttribute('data-hatady-theme')).toBe('look');
	expect(root.getAttribute('data-look-wide')).toBe('true');
	expect(root.style.getPropertyValue('--hl-bg')).not.toBe('');
	const labels = () => Array.from(lookActions.querySelectorAll('button'), item => item.getAttribute('aria-label'));
	expect(labels()).toEqual([i18n.ts._hata._hatady._home.recordActivity, '横断検索（ログ・本・メモ）']);
	// PC の横断検索は今までどおりの窓（look ではない）
	fixture.popup.mockReturnValueOnce({ dispose: vi.fn() });
	lookActions.querySelector<HTMLButtonElement>('button[aria-label="横断検索（ログ・本・メモ）"]')!.click();
	await vi.dynamicImportSettled();
	await settle();
	expect(fixture.popup.mock.calls.at(-1)?.[1]).toEqual({ initialQuery: '', look: false });
	pageProps.requestedTab = 'collection';
	await settle();
	expect(labels()).toEqual([i18n.ts._hata._hatady._page.addMedia, '横断検索（ログ・本・メモ）']);
	pageProps.paneActive = false;
	await settle();
	expect(labels()).toEqual([]);
	pageProps.paneActive = true;
	await settle();
	expect(labels()).toHaveLength(2);
	// 2026-11-27 段階8g：狭い画面（スマホ）はキャンバス HatadyMobile の見出し。右は 横断検索・設定・じぶん、2段目は3タブ・通知・＋。テーマは Hatask のまま
	hostWide.value = false;
	await settle();
	expect(labels()).toEqual(['横断検索', '設定', 'じぶん']);
	// 2026-11-27 段階8g-5：スマホの横断検索はキャンバス HatadyMobile の見た目（look）で開く
	fixture.popup.mockReturnValueOnce({ dispose: vi.fn() });
	lookActions.querySelector<HTMLButtonElement>('button[aria-label="横断検索"]')!.click();
	await vi.dynamicImportSettled();
	await settle();
	expect(fixture.popup.mock.calls.at(-1)?.[1]).toEqual({ initialQuery: '', look: true });
	expect(Array.from(lookRow2.querySelectorAll('[role="tab"]'), item => item.getAttribute('aria-label'))).toEqual(['記録', 'コレクション', 'タイムライン']);
	expect(lookRow2.querySelector('[data-dy-mobile="create"]')?.getAttribute('aria-label')).toBe(i18n.ts._hata._hatady._page.addMedia);
	expect(root.getAttribute('data-hatady-theme')).toBe('look');
	expect(root.hasAttribute('data-look-wide')).toBe(false);
	expect(root.getAttribute('data-look-narrow')).toBe('true');
	// スマホの「記録」タブ＝PC のホームの部品を1列で（右の列のタイムラインは置かない）
	pageProps.requestedTab = 'home';
	await settle();
	expect(target.querySelector('[data-layout="mobile"]')).not.toBeNull();
	expect(target.querySelector('[data-layout="mobile"] [data-hy-records-list]')).toBeNull();
	// スマホのコレクション：種類と＋の段（キャンバス HatadyMobile の isCollection）と、表紙の3列の本文
	pageProps.requestedTab = 'collection';
	await settle();
	expect(target.querySelector('[role="radiogroup"][aria-label="作品の種類"]')).not.toBeNull();
	expect(target.querySelector('section[aria-label="コレクション"]')?.getAttribute('data-layout')).toBe('mobile');
	// スマホのタイムライン：期間・範囲・種類の段と、活動カードの一覧（キャンバス HatadyMobile の isTimeline）
	pageProps.requestedTab = 'records';
	await settle();
	expect(target.querySelector('[data-tl-row] [role="radiogroup"][aria-label="記録の範囲"]')).not.toBeNull();
	expect(target.querySelector('section[aria-label="日々の記録"][data-hy-records-list]')).not.toBeNull();
	// じぶん：画面全体の面で開き（タブはそのまま）、← で戻る
	lookActions.querySelector<HTMLButtonElement>('button[aria-label="じぶん"]')!.click();
	await settle();
	const view = lookOverlay.querySelector<HTMLElement>('section[role="dialog"]')!;
	expect(view.querySelector('h1')?.textContent).toBe(i18n.ts._hata._hatady._page.myself);
	expect(view.querySelector('[data-profile]')).not.toBeNull();
	// 2026-11-27 段階8g-6：中の じぶん もキャンバス HatadyMobile の見た目（look）
	expect(view.querySelector('[data-profile]')?.getAttribute('data-look')).toBe('true');
	expect(lookRow2.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('aria-label')).toBe('タイムライン');
	view.querySelector<HTMLButtonElement>('button[aria-label="戻る"]')!.click();
	await settle();
	expect(lookOverlay.querySelector('section[role="dialog"]')).toBeNull();
	// 住所などで じぶん のタブを開かれたときも、スマホでは面で開いて下のタブは記録
	pageProps.requestedTab = 'profile';
	await settle();
	expect(lookOverlay.querySelector('section[role="dialog"] [data-profile]')).not.toBeNull();
	// 本文の側には じぶん を出さない（下のタブは記録のまま）
	expect(target.querySelector('main [data-profile]')).toBeNull();
	expect(lookRow2.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('aria-label')).toBe('記録');
});
