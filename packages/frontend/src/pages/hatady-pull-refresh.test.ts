/* SPDX-License-Identifier: AGPL-3.0-only */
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
vi.mock('@/preferences.js', async () => ({ prefer: { s: { nicknameEnabled: false, advancedMfm: false }, r: { enablePullToRefresh: (await import('vue')).ref(true) } } }));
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
vi.mock('@/components/HyNav.vue', () => ({ default: {
	props: ['options', 'modelValue'], emits: ['update:modelValue'],
	template: '<nav><button v-for="option in options" :data-tab="option.value" @click="$emit(\'update:modelValue\', option.value)">{{ option.label }}</button></nav>',
} }));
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
vi.mock('@/components/HatadyHome.vue', () => ({ default: {
	props: ['headerDateTarget', 'headerActionsTarget', 'active'],
	template: '<section data-home :data-date-ready="!!headerDateTarget?.isConnected" :data-actions-ready="!!headerActionsTarget?.isConnected" :data-actions-location="headerActionsTarget?.dataset.anchor" :data-active="active"><slot name="greetingActions"/></section>',
} }));
vi.mock('@/components/HatadyProfile.vue', () => ({ default: {
	props: { headerActionsTarget: { type: null }, active: { type: null }, look: Boolean },
	template: '<section data-profile :data-actions-ready="!!headerActionsTarget?.isConnected" :data-active="active" :data-look="String(!!look)"/>',
} }));
vi.mock('@/components/HatadyModeration.vue', () => ({ default: { template: '<section/>' } }));
// 横断検索は開くときの引数だけを見る（中身は HatadySearch.test.ts）
vi.mock('@/components/HatadySearch.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HatadyActivityCard.vue', () => ({ default: { props: ['activity'], emits: ['deleted'], template: '<article>{{ activity.id }}<button data-delete-record @click="$emit(\'deleted\')">削除</button></article>' } }));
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
import { prefer } from '@/preferences.js';
import { hatadyMediaCopy } from '@/utility/hatady-media.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';

const cleanups: Array<() => void> = [];
const row = (id: string) => ({ id, type: 'study', occurredAt: '2026-09-18T00:00:00Z', study: { id, title: id, kind: 'study' } });
const page = (id: string, nextCursor: string | null = null) => ({ items: [row(id)], hasMore: !!nextCursor, nextCursor });
const calls = () => fixture.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/hatady/activities');

async function settle() { for (let i = 0; i < 6; i++) { await nextTick(); await Promise.resolve(); } }

function touch(target: EventTarget, type: string, x: number, y: number) {
	const event = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'touches', { value: type === 'touchend' || type === 'touchcancel' ? [] : [{ identifier: 1, screenX: x, screenY: y }] });
	target.dispatchEvent(event);
}

async function pull(target: HTMLElement, dx = 0, dy = 200) {
	touch(target, 'touchstart', 20, 20);
	touch(window, 'touchmove', 20 + dx, 20 + dy);
	touch(window, 'touchend', 20 + dx, 20 + dy);
	await settle();
	await vi.advanceTimersByTimeAsync(230);
	await settle();
}

async function chooseRecordKind(target: HTMLElement, value: string) {
	const trigger = target.querySelector<HTMLButtonElement>('button[aria-label^="活動の種類:"]');
	expect(trigger).not.toBeNull();
	trigger!.click();
	await settle();
	const options = window.document.querySelector<HTMLElement>('[role="listbox"][aria-label="活動の種類"]');
	const choice = [...(options?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])].find(button => button.textContent?.trim() === value);
	expect(choice).toBeDefined();
	choice!.click();
}

async function mount(embedded = false, withHeader = false, withLook = false) {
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
	const pageProps = reactive({ embedded, paneActive: true, requestedTab: 'records' });
	const app = createApp(defineComponent({ setup: () => () => h(Hatady, pageProps) }));
	if (embedded) app.provide(HATA_GOES_HOST, { active: hostActive, wide: hostWide, hatadyHeader: withHeader ? headerTargets : undefined, hatadyLook, register: () => () => {}, changed: fixture.changed });
	app.component('MkStickyContainer', { setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.component('MkLoading', { template: '<span role="status">更新中</span>' });
	app.component('MkUserName', MkUserName);
	// eslint-disable-next-line vue/multi-word-component-names -- Register the existing production global name.
	app.component('Mfm', Mfm);
	// Happy DOM does not lay out imported CSS. Supply only the existing .main overflow rule;
	// the production getScrollContainer still walks the real mounted ancestor chain.
	const originalStyle = window.getComputedStyle.bind(window);
	vi.spyOn(window, 'getComputedStyle').mockImplementation(element => {
		if (element.tagName === 'MAIN') (element as HTMLElement).style.overflowY = 'auto';
		return originalStyle(element);
	});
	app.mount(target);
	let mounted = true;
	const unmount = () => {
		if (!mounted) return;
		mounted = false;
		app.unmount(); target.remove(); header.remove(); lookActions.remove(); lookRow2.remove(); lookOverlay.remove();
	};
	cleanups.push(unmount);
	await settle();
	return { target, main: target.querySelector('main')!, list: target.querySelector<HTMLElement>('main > div')!, pageProps, header, headerTargets, hostActive, hostWide, lookActions, lookRow2, lookOverlay, unmount };
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
	window.localStorage.setItem('hatadyActiveTab', 'records');
	window.localStorage.removeItem('hatadyLogKinds');
	window.localStorage.removeItem('hatadyCollectionKind');
	prefer.r.enablePullToRefresh.value = true;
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
	const { main, header, pageProps } = await mount(true, true);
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

test('Hatady record action follows pane and shell lifetime and restores the inline fallback', async () => {
	const { main, header, headerTargets, hostActive, pageProps, unmount } = await mount(true, true);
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
	expect(main.querySelector('h1')?.textContent).toBe('日々の記録');
	expect(header.querySelector('h1, button')).toBeNull();
	headerTargets.actions.value = actionsTarget;
	await settle();
	expect(main.querySelector('h1')).toBeNull();
	expect(header.querySelectorAll('button')).toHaveLength(1);
	unmount();
	expect(header.querySelector('h1, button')).toBeNull();
});

test('standalone Hatady keeps its heading inside the page', async () => {
	const { main, header } = await mount(false, true);
	expect(main.querySelector('h1')?.textContent).toBe('日々の記録');
	expect(header.querySelector('h1, button')).toBeNull();
});

test('only embedded home and profile receive navigation targets and follow pane activity', async () => {
	const { target, main, pageProps, hostActive } = await mount(true, true);
	expect(main.getAttribute('data-home-fit')).toBe('false');
	pageProps.requestedTab = 'home';
	await settle();
	expect(main.getAttribute('data-home-fit')).toBe('true');
	expect(main.querySelector('[data-home]')?.getAttribute('data-date-ready')).toBe('true');
	expect(main.querySelector('[data-home]')?.getAttribute('data-actions-ready')).toBe('true');
	pageProps.paneActive = false;
	await settle();
	expect(main.querySelector('[data-home]')?.getAttribute('data-active')).toBe('false');
	pageProps.requestedTab = 'profile';
	await settle();
	expect(main.getAttribute('data-home-fit')).toBe('false');
	expect(main.querySelector('[data-profile]')?.getAttribute('data-actions-ready')).toBe('true');
	expect(main.querySelector('[data-profile]')?.getAttribute('data-active')).toBe('false');
	pageProps.paneActive = true;
	await settle();
	expect(main.querySelector('[data-profile]')?.getAttribute('data-active')).toBe('true');
	hostActive.value = false;
	await settle();
	expect(main.querySelector('[data-profile]')?.getAttribute('data-active')).toBe('false');
	pageProps.embedded = false;
	await settle();
	expect(main.querySelector('[data-profile]')?.getAttribute('data-actions-ready')).toBe('false');
	target.querySelector<HTMLButtonElement>('button[data-tab="home"]')!.click();
	await settle();
	expect(main.getAttribute('data-home-fit')).toBe('false');
	expect(main.querySelector('[data-home]')?.getAttribute('data-date-ready')).toBe('false');
	expect(main.querySelector('[data-home]')?.getAttribute('data-actions-ready')).toBe('false');
});

test('mobile home uses its overview target while the record and profile controls keep their own target', async () => {
	const { main, header, headerTargets, hostWide, pageProps } = await mount(true, true);
	const overviewTarget = window.document.createElement('div');
	overviewTarget.dataset.anchor = 'mobile-toolbar';
	header.append(overviewTarget);
	headerTargets.overview.value = overviewTarget;
	pageProps.requestedTab = 'home';
	await settle();
	const bell = `[data-home] button[aria-label="${i18n.ts._hata._hatady._home.notifications}"]`;
	expect(main.querySelector(bell)).not.toBeNull();
	hostWide.value = false;
	await settle();
	expect(main.getAttribute('data-home-fit')).toBe('true');
	expect(main.querySelector(bell)).toBeNull();
	expect(main.querySelector('[data-home]')?.getAttribute('data-date-ready')).toBe('true');
	expect(main.querySelector('[data-home]')?.getAttribute('data-actions-location')).toBe('mobile-toolbar');
	expect(headerTargets.actions.value?.querySelector('button')).not.toBeNull();
	expect(overviewTarget.querySelector('button')).toBeNull();
	pageProps.requestedTab = 'profile';
	await settle();
	expect(main.querySelector('[data-profile]')?.getAttribute('data-actions-ready')).toBe('true');
	expect(headerTargets.actions.value?.querySelector('button')).not.toBeNull();
});

test('embedded record controls keep readable period and kind labels', async () => {
	const { target } = await mount(true);
	const period = target.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._hatady._home.period}"]`)!;
	expect(period).not.toBeNull();
	expect(period.classList.contains('hy-icon-button')).toBe(false);
	expect(period.textContent).toContain('すべて');
	expect(target.querySelector('button[aria-label^="活動の種類:"]')?.textContent).toContain('活動の種類');
});

test('mobile records place the anchored date jump before scope and the activity picker after it', async () => {
	const { target, hostWide } = await mount(true, true);
	hostWide.value = false;
	await settle();
	const scopes = target.querySelector('[aria-label="記録の範囲"]');
	const periodLabel = i18n.ts._hata._hatady._home.period;
	const period = target.querySelector<HTMLButtonElement>(`button[aria-label="${periodLabel}"]`);
	const kind = target.querySelector<HTMLButtonElement>('button[aria-label^="活動の種類:"]');
	if (!period || !scopes || !kind) throw new Error('Missing mobile record controls');
	expect(period.compareDocumentPosition(scopes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	expect(scopes.compareDocumentPosition(kind) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	expect(period.getAttribute('aria-haspopup')).toBe('dialog');
	scopes.querySelector<HTMLButtonElement>('[data-value="recent"]')?.click();
	await settle();
	await chooseRecordKind(target, 'game');
	await settle();
	period.click();
	await settle();
	expect(period.getAttribute('aria-expanded')).toBe('true');
	const panel = window.document.querySelector(`[data-modal-type="popup"][data-anchor-label="${periodLabel}"] [role="dialog"]`);
	const jump = panel?.querySelector<HTMLInputElement>(`input[aria-label="${i18n.ts._hata._hatady._home.jumpTo}"]`);
	if (!jump) throw new Error('Missing jump input in the anchored period popup');
	expect(target.contains(jump)).toBe(false);
	jump.value = '2026-09-18';
	jump.dispatchEvent(new Event('input', { bubbles: true }));
	jump.dispatchEvent(new Event('change', { bubbles: true }));
	await settle();
	expect(calls().at(-1)?.[1]).toMatchObject({
		scope: 'recent', kinds: ['game'],
		sinceDate: new Date('2026-09-18T00:00:00.000').getTime(), untilDate: new Date('2026-09-18T23:59:59.999').getTime(),
	});
	expect(period.getAttribute('aria-expanded')).toBe('false');
});

test('mobile saved record filters use only their icon while retaining the filter name and saved selection', async () => {
	window.localStorage.setItem('hatadyLogKinds', JSON.stringify(['study', 'game']));
	const { target, hostWide } = await mount(true, true);
	hostWide.value = false;
	await settle();
	const trigger = target.querySelector<HTMLButtonElement>('button[aria-label="活動の種類: 保存した絞り込み"]');
	if (!trigger) throw new Error('Missing saved record filter');
	expect(trigger.textContent.trim()).toBe('');
	expect(trigger.getAttribute('title')).toBe('活動の種類: 保存した絞り込み');
	expect(trigger.querySelectorAll('i')).toHaveLength(1);
	expect(trigger.querySelector('.ti-filter')).not.toBeNull();
	expect(calls().at(-1)?.[1]).toMatchObject({ kinds: ['study', 'game'] });
	trigger.click();
	await settle();
	const selected = window.document.querySelector('[role="listbox"][aria-label="活動の種類"] [aria-selected="true"]');
	expect(selected?.textContent.trim()).toBe('保存した絞り込み');
	expect(window.localStorage.getItem('hatadyLogKinds')).toBe(JSON.stringify(['study', 'game']));
	hostWide.value = true;
	await settle();
	expect(trigger.textContent).toContain('保存した絞り込み');
});

test('Hatadyの埋込タブ変更は初回表示を動かさず、外側からの遷移で既存motionを起動する', async () => {
	const { target, pageProps } = await mount(true);
	expect(fixture.capturePageTurn).not.toHaveBeenCalled();
	pageProps.requestedTab = 'collection';
	await settle();
	expect(target.querySelector('main h1')?.textContent).toBe('コレクション');
	expect(fixture.capturePageTurn).toHaveBeenCalledTimes(1);
	expect(fixture.capturePageTurn).toHaveBeenCalledWith(expect.any(HTMLElement), 1);
	// 戻る向き（タブの並びで前のタブへ）は逆向き（2026-11-26 左右に滑るフェードの向き）
	pageProps.requestedTab = 'records';
	await settle();
	expect(fixture.capturePageTurn).toHaveBeenLastCalledWith(expect.any(HTMLElement), -1);
});

// 旗鯖fork(2026-11-26 利用者の指摘): 範囲・種別を切り替えるたびに画面全体を読み直したように見えていた
test('switching the record scope keeps the previous list until the new one arrives, then slides only the list', async () => {
	const { target, main } = await mount();
	expect(target.textContent).toContain('kept');
	let resolve!: (value: unknown) => void;
	fixture.api.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
	target.querySelector<HTMLButtonElement>('[aria-label="記録の範囲"] [data-value="following"]')!.click();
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
	const { target } = await mount();
	fixture.api.mockImplementationOnce(async () => { throw new Error('offline'); });
	target.querySelector<HTMLButtonElement>('[aria-label="記録の範囲"] [data-value="following"]')!.click();
	await settle();
	expect(target.textContent).not.toContain('kept');
	expect(fixture.capturePageTurn).not.toHaveBeenCalled();
});

test.each(['mine', 'recent', 'following'])('refreshes the selected %s scope with activity and date filters, replacing rather than appending', async scope => {
	const { target, main, list } = await mount();
	expect(main.style.touchAction).toContain('pan-x');
	target.querySelector<HTMLButtonElement>(`[aria-label="記録の範囲"] [data-value="${scope}"]`)!.click();
	await settle();
	await chooseRecordKind(target, 'game');
	await settle();
	target.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._hatady._home.period}"]`)!.click();
	await settle();
	for (const [label, value] of [['開始日', '2026-09-01'], ['終了日', '2026-09-18']]) {
		const input = target.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
		input.value = value;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}
	target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
	await settle();
	const previous = calls().at(-1)![1], before = calls().length;
	fixture.api.mockResolvedValueOnce(page('fresh'));
	await pull(list);
	expect(calls()).toHaveLength(before + 1);
	expect(calls().at(-1)![1]).toEqual(previous);
	expect(previous).toMatchObject({ scope, kinds: ['game'], sinceDate: expect.any(Number), untilDate: expect.any(Number) });
	expect(previous).not.toHaveProperty('cursor');
	expect(target.textContent).toContain('fresh');
	expect(target.textContent).not.toContain('kept');
});

test('a failed pull retains entries and pagination, and a pending refresh cannot start another fetch', async () => {
	const { target, list } = await mount();
	let reject!: (reason: Error) => void;
	fixture.api.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
	await pull(list);
	expect(calls()).toHaveLength(2);
	await pull(list);
	expect(calls()).toHaveLength(2);
	expect(target.textContent).toContain('kept');
	reject(new Error('offline'));
	await settle();
	await vi.advanceTimersByTimeAsync(230);
	expect(target.textContent).toContain('記録を読み込めませんでした');
	expect(target.textContent).toContain('kept');
	const loadMore = [...target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === hatadyMediaCopy().loadMore);
	expect(loadMore).toBeDefined();
	loadMore!.click();
	await settle();
	expect(calls().at(-1)![1]).toMatchObject({ cursor: 'old-cursor' });
});

test('an embedded record deletion notifies the shared home once after success', async () => {
	const { target } = await mount(true);
	expect(target.querySelector('[data-delete-record]')).not.toBeNull();
	expect(fixture.changed).not.toHaveBeenCalled();
	target.querySelector<HTMLButtonElement>('[data-delete-record]')!.click();
	await settle();
	expect(fixture.changed).toHaveBeenCalledOnce();
});

test('does not fetch from a scrolled position, a horizontal gesture, or a cancelled touch', async () => {
	const { main, list } = await mount();
	main.scrollTop = 80;
	await pull(list);
	main.scrollTop = 0;
	await pull(list, 280, 210);
	touch(list, 'touchstart', 20, 20);
	touch(window, 'touchmove', 20, 240);
	touch(window, 'touchcancel', 20, 240);
	touch(window, 'touchend', 20, 240);
	await vi.advanceTimersByTimeAsync(450);
	expect(calls()).toHaveLength(1);
});

test('respects the existing preference and cancels a pull when leaving records', async () => {
	const { target, list } = await mount();
	touch(list, 'touchstart', 20, 20);
	touch(window, 'touchmove', 20, 240);
	target.querySelector<HTMLButtonElement>('[data-tab="home"]')!.click();
	await settle();
	touch(window, 'touchend', 20, 240);
	await vi.advanceTimersByTimeAsync(450);
	expect(calls()).toHaveLength(1);
	prefer.r.enablePullToRefresh.value = false;
	target.querySelector<HTMLButtonElement>('[data-tab="records"]')!.click();
	await settle();
	const before = calls().length;
	await pull(target.querySelector('main > section')!);
	expect(calls()).toHaveLength(before);
});

test('removes a successfully deleted record even when reloading the list fails', async () => {
	const { target } = await mount();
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

test('mobile collection picks a kind beside the scope tabs and keeps it when the scope changes', async () => {
	window.localStorage.setItem('hatadyCollectionKind', 'movies');
	fixture.api.mockImplementation(async endpoint => endpoint === 'hata/hatady/activities' ? page('kept', null) : []);
	const { target, pageProps, hostWide } = await mount(true, true);
	pageProps.requestedTab = 'collection';
	hostWide.value = false;
	await settle();
	const scopes = target.querySelector('[aria-label="コレクションの範囲"]');
	const picker = scopes?.nextElementSibling;
	const trigger = picker?.querySelector<HTMLButtonElement>('button[aria-haspopup]');
	if (!trigger || !scopes) throw new Error('Missing collection kind picker beside scope tabs');
	const sort = scopes.previousElementSibling as HTMLButtonElement;
	const sortLabel = `${i18n.ts._hata._hatady._page.sortOrder} / ${hatadyMediaCopy().advancedFilters}`;
	expect(sort.tagName).toBe('BUTTON');
	expect(sort.getAttribute('aria-haspopup')).toBe('dialog');
	expect(sort.getAttribute('aria-label')).toBe(sortLabel);
	expect(sort.textContent.trim()).toBe('');
	sort.click();
	await settle();
	expect(sort.getAttribute('aria-expanded')).toBe('true');
	const filterPanel = window.document.querySelector(`[data-modal-type="popup"][data-anchor-label="${sortLabel}"] [role="dialog"]`);
	expect(filterPanel?.querySelector('input[type="search"]')).not.toBeNull();
	expect(filterPanel?.querySelector('option[value="title"]')).not.toBeNull();
	const close = filterPanel?.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts.close}"]`);
	if (!close) throw new Error('Missing collection filter close action');
	close.click();
	await settle();
	expect(sort.getAttribute('aria-expanded')).toBe('false');
	expect(picker?.querySelectorAll('button')).toHaveLength(1);
	expect(trigger.getAttribute('aria-label')).toBe('作品の種類: 映画');
	expect(trigger.textContent.trim()).toBe('');
	expect(trigger.querySelectorAll('i')).toHaveLength(1);
	expect(trigger.querySelector('.ti-movie')).not.toBeNull();
	trigger.click();
	await settle();
	const list = window.document.querySelector('[role="listbox"][aria-label="作品の種類"]');
	const options = Array.from(list?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);
	expect(options.map(option => option.textContent.trim())).toEqual(['すべて', '本', '映画', 'ゲーム', '作業']);
	expect(options.find(option => option.getAttribute('aria-selected') === 'true')?.textContent.trim()).toBe('映画');
	options[3].click();
	await settle();
	expect(window.document.querySelector('[role="listbox"][aria-label="作品の種類"]')).toBeNull();
	expect(trigger.getAttribute('aria-label')).toBe('作品の種類: ゲーム');
	expect(trigger.textContent.trim()).toBe('');
	expect(trigger.querySelector('.ti-device-gamepad-2')).not.toBeNull();
	expect(window.localStorage.getItem('hatadyCollectionKind')).toBe('game');
	expect(fixture.api).toHaveBeenCalledWith('hata/hatady/media/works/list', expect.objectContaining({ scope: 'mine', kind: 'game' }));
	scopes.querySelector<HTMLButtonElement>('[data-value="following"]')?.click();
	await settle();
	expect(fixture.api).toHaveBeenCalledWith('hata/hatady/media/works/list', expect.objectContaining({ scope: 'following', kind: 'game' }));
	hostWide.value = true;
	await settle();
	expect(target.querySelector('[aria-label="作品の種類"] [aria-haspopup]')).toBeNull();
	expect(target.querySelectorAll('[aria-label="作品の種類"] [data-value]')).toHaveLength(5);
});

test('mobile collection replaces only its header plus with work registration and restores recording on other tabs', async () => {
	fixture.api.mockImplementation(async endpoint => endpoint === 'hata/hatady/activities' ? page('kept', null) : []);
	const { target, header, pageProps, hostWide } = await mount(true, true);
	pageProps.requestedTab = 'collection';
	hostWide.value = false;
	await settle();
	const register = header.querySelector<HTMLButtonElement>('button[aria-label="作品を登録"]');
	if (!register) throw new Error('Missing collection header registration action');
	expect(header.querySelectorAll('button')).toHaveLength(1);
	expect([...target.querySelectorAll('button')].some(button => button.textContent.includes('作品を登録'))).toBe(false);
	register.click();
	await vi.dynamicImportSettled();
	await settle();
	const firstChooser = fixture.popup.mock.calls.at(-1);
	expect(firstChooser?.[1]).toEqual({ anchorElement: register });
	expect(firstChooser?.[2].choose).toEqual(expect.any(Function));
	expect(fixture.openRecord).not.toHaveBeenCalled();
	firstChooser?.[2].closed();
	target.querySelector<HTMLButtonElement>('[aria-label="コレクションの範囲"] [data-value="following"]')!.click();
	await settle();
	expect(header.querySelector('button[aria-label="作品を登録"]')).toBe(register);
	register.click();
	await vi.dynamicImportSettled();
	await settle();
	const followingChooser = fixture.popup.mock.calls.at(-1);
	expect(followingChooser?.[1]).toEqual({ anchorElement: register });
	followingChooser?.[2].choose('game');
	followingChooser?.[2].closed();
	await vi.dynamicImportSettled();
	await settle();
	expect(fixture.popup.mock.calls.at(-1)?.[1]).toEqual({ kind: 'game' });
	target.querySelector<HTMLButtonElement>('button[aria-label="作品の種類: すべて"]')!.click();
	await settle();
	const workOption = [...window.document.querySelectorAll<HTMLButtonElement>('[role="listbox"][aria-label="作品の種類"] [role="option"]')].find(option => option.textContent.trim() === '作業');
	expect(workOption).toBeDefined();
	workOption?.click();
	await settle();
	const addWork = header.querySelector<HTMLButtonElement>('button[aria-label="作業を登録"]');
	expect(addWork).not.toBeNull();
	addWork?.click();
	await vi.dynamicImportSettled();
	await settle();
	expect(fixture.popup.mock.calls.at(-1)?.[1]).toEqual({ kind: 'work' });
	pageProps.requestedTab = 'records';
	await settle();
	const recordButton = header.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._hatady._home.recordActivity}"]`);
	expect(header.querySelector('button[aria-label="作品を登録"]')).toBeNull();
	expect(recordButton).not.toBeNull();
	recordButton?.click();
	await settle();
	expect(fixture.openRecord).toHaveBeenCalledOnce();
	pageProps.requestedTab = 'collection';
	hostWide.value = true;
	await settle();
	expect(header.querySelector(`button[aria-label="${i18n.ts._hata._hatady._home.recordActivity}"]`)).not.toBeNull();
});

test('all collections combine kinds and qualify ambiguous statuses without changing a stored category', async () => {
	window.localStorage.setItem('hatadyActiveTab', 'collection');
	window.localStorage.setItem('hatadyCollectionKind', 'movie');
	const works = [
		{ id: 'movie', title: 'Movie title', kind: 'movie', status: 'planned', userId: 'viewer' },
		{ id: 'game', title: 'Game title', kind: 'game', status: 'planned', userId: 'viewer' },
		{ id: 'work', title: 'Work title', kind: 'work', status: 'in_progress', userId: 'viewer' },
	];
	fixture.api.mockImplementation(async (endpoint, params) => {
		if (endpoint === 'hata/hatady/books') return [{ id: 'book', title: 'Book title', status: 'reading', userId: 'viewer' }];
		if (endpoint === 'hata/hatady/media/works/list') return params.kind ? works.filter(work => work.kind === params.kind) : works;
		return { count: 0 };
	});
	const { target } = await mount();
	expect(target.querySelectorAll('h2')).toHaveLength(1);
	expect(target.textContent).toContain('Movie title');
	target.querySelector<HTMLButtonElement>('[aria-label="作品の種類"] [data-value="all"]')!.click();
	await settle();
	expect([...target.querySelectorAll('h2')].map(node => node.textContent?.trim()).sort()).toEqual(['Book title', 'Game title', 'Movie title', 'Work title']);
	expect(window.localStorage.getItem('hatadyCollectionKind')).toBe('all');
	const filter = [...target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.querySelector('.ti-filter'))!;
	filter.click();
	await settle();
	const status = target.querySelector<HTMLSelectElement>('select')!;
	expect([...status.options].map(option => option.value)).toEqual(expect.arrayContaining(['book:reading', 'movie:planned', 'game:planned', 'work:in_progress']));
	status.value = 'game:planned';
	status.dispatchEvent(new Event('change', { bubbles: true }));
	await settle();
	expect([...target.querySelectorAll('h2')].map(node => node.textContent)).toEqual(['Game title']);
	const query = target.querySelector<HTMLInputElement>('input[type="search"]')!;
	query.value = 'unmatched';
	query.dispatchEvent(new Event('input', { bubbles: true }));
	await settle();
	expect(target.querySelector('h2')).toBeNull();
});

test.each([false, true])('collection owner names render custom emoji and preserve fallbacks (embedded=%s)', async embedded => {
	window.localStorage.setItem('hatadyActiveTab', 'collection');
	const kinds = ['book', 'movie', 'game', 'work'];
	const rows = kinds.map(kind => ({
		id: kind, kind, title: `${kind} title`, status: kind === 'book' ? 'reading' : 'planned', userId: `owner-${kind}`,
		user: { id: `owner-${kind}`, username: `owner_${kind}`, name: '名前 :flower:', host: `${kind}.test`, emojis: { flower: `https://${kind}.test/flower.webp` } },
	}));
	const ownWork = { id: 'own', kind: 'work', title: '本人の作業', status: 'in_progress', userId: 'viewer' };
	const unnamedWork = { id: 'unnamed', kind: 'game', title: '表示名なし', status: 'planned', userId: 'unnamed', user: { id: 'unnamed', username: 'plain_owner', name: null, host: null, emojis: {} } };
	fixture.api.mockImplementation(async (endpoint, params) => {
		if (endpoint === 'hata/hatady/activities') return page('kept');
		if (endpoint === 'hata/hatady/books') return params.scope === 'mine' ? [] : rows.filter(collectionItem => collectionItem.kind === 'book');
		if (endpoint === 'hata/hatady/media/works/list') return params.scope === 'mine' ? [ownWork] : [...rows.filter(collectionItem => collectionItem.kind !== 'book'), ownWork, unnamedWork];
		return { count: 0 };
	});
	const { target, pageProps } = await mount(embedded);
	if (embedded) {
		pageProps.requestedTab = 'collection';
		await settle();
	}
	const recent = target.querySelector<HTMLButtonElement>('[data-value="recent"]');
	expect(recent).not.toBeNull();
	recent?.click();
	await settle();
	const cardFor = (title: string) => [...target.querySelectorAll<HTMLButtonElement>('main button[data-kind]')].find(card => card.querySelector('h2')?.textContent.trim() === title);
	for (const kind of kinds) {
		const card = cardFor(`${kind} title`);
		expect(card).toBeDefined();
		const image = card?.querySelector<HTMLImageElement>('[data-custom-emoji]');
		expect(image?.getAttribute('src')).toBe(`https://${kind}.test/flower.webp`);
		expect(image?.getAttribute('data-host')).toBe(`${kind}.test`);
		expect(image?.getAttribute('data-normal')).toBe('true');
		expect(card?.textContent).toContain('名前');
		expect(card?.textContent).not.toContain(':flower:');
	}
	const ownCard = cardFor('本人の作業');
	expect(ownCard?.textContent).toContain('本人');
	expect(ownCard?.querySelector('[data-custom-emoji]')?.getAttribute('alt')).toBe('self_badge');
	expect(cardFor('表示名なし')?.textContent).toContain('plain_owner');
	expect(target.querySelectorAll('[data-custom-emoji]')).toHaveLength(5);
});

// 2026-11-26 段階8：PC の新しいデザイン（キャンバス HatadyPC）。シェルが新しい見出しの置き場を渡すと、
// ＋（活動を記録／コレクションでは作品を登録）と横断検索を見出しの右の先頭に差し込み、Hatask のテーマで表示する
test('the PC look header receives the plus and the cross search, and the page uses the Hatask theme', async () => {
	const { target, pageProps, lookActions, lookRow2, lookOverlay, hostWide } = await mount(true, false, true);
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
