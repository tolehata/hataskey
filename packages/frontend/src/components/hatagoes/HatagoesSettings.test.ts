/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { HATAGOES_CATALOG } from '@/utility/hatagoes-catalog.js';
import { HATASK_HOME_CARDS, HATASK_HOME_WIDGETS, defaultHataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import HatagoesSettings from './HatagoesSettings.vue';

vi.mock('@/store.js', async () => ({ store: { r: { darkMode: (await import('vue')).ref(true) } } }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
// 統合（2026-11-18）：Hatask の項目（pages/HataskSettings.vue）は受け取った値と送る合図だけを見る代役にする
// 旗鯖fork(2026-11-19): テーマを選ぶ窓（MkModal）は、開いているあいだ中身を出すだけの部品に置き換える
vi.mock('@/components/hatagoes/HatagoesDialog.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['open', 'responsiveSheet'], emits: ['close'], setup: (props, { slots }) => () => props.open ? hh('div', { 'data-test-dialog': '' }, slots.default?.()) : null }) };
});
vi.mock('@/pages/HataskSettings.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	// defineAsyncComponent は __esModule を見て default を取り出す（無いとモジュールそのものを部品と見なす）
	return { __esModule: true, default: defineComponent({
		props: { inline: Boolean, initialSection: String, revealNonce: Number },
		emits: ['changed', 'reopenTutorial'],
		setup: (props, { emit }) => () => render('div', { 'data-test-hatask-settings': '', 'data-inline': String(props.inline), 'data-section': props.initialSection ?? '', 'data-nonce': String(props.revealNonce ?? '') }, [
			render('button', { type: 'button', 'data-test-hatask-change': '', onClick: () => emit('changed', { animations: false }) }, 'change'),
			render('button', { type: 'button', 'data-test-hatask-tutorial': '', onClick: () => emit('reopenTutorial') }, 'tutorial'),
		]),
	}) };
});
let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });

async function mount(withFeed = false) {
	const props = reactive({
		pins: ['hatask.cal'], appPins: ['hatask.recipe'], homeLayout: defaultHataskHomeLayout() as HataskHomeLayout, canEditHomeInPlace: true,
		look: 'night' as HataLookTheme, lookReady: true, lookSaving: false, ready: true, saving: false, error: false,
		screens: HATAGOES_CATALOG.filter(screen => withFeed || screen.app !== 'hatafeed'),
	});
	const editAppPins = vi.fn();
	const appSettings = vi.fn();
	const navigate = vi.fn();
	const saveHomeLayout = vi.fn();
	const editHomeLayout = vi.fn();
	const saveLook = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HatagoesSettings, { ...props, onEditAppPins: editAppPins, onAppSettings: appSettings, onNavigate: navigate, onSaveLook: saveLook, onSaveHomeLayout: saveHomeLayout, onEditHomeLayout: editHomeLayout }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await nextTick();
	return { target, props, editAppPins, appSettings, navigate, saveLook, saveHomeLayout, editHomeLayout };
}

function search(target: ParentNode, value: string) {
	const input = target.querySelector<HTMLInputElement>('input[type="search"]');
	if (!input) throw new Error('Missing settings search');
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('HataGoes settings categories', () => {
	// 旗鯖fork: 新デザインは強制。旧ホームへ戻る切り替えは置かない。
	test('there is no switch back to the old home, even when searched for', async () => {
		const { target } = await mount();
		expect(target.querySelector('[aria-label="新しいホーム"]')).toBeNull();
		search(target, '新しいホーム');
		await nextTick();
		expect(target.textContent).not.toContain('新しいホームを使う');
	});
	test('uses the brand font only for English application names', async () => {
		const view = await mount(true);
		const wordmarks = [...view.target.querySelectorAll<HTMLElement>('[class*="appWordmark"]')];
		// 統合（2026-11-18）：Hatask は「各アプリの設定」の行ではなく、同じ画面の「Hatask の項目」の節に並ぶ
		expect(wordmarks.map(node => node.textContent)).toEqual(expect.arrayContaining(['Hatady', 'HataFeed']));
		expect(wordmarks.every(node => /^(Hatady|HataFeed)$/u.test(node.textContent ?? ''))).toBe(true);
		await vi.waitFor(() => expect(view.target.querySelector('section[data-hatask-settings-section] [data-test-hatask-settings]')).not.toBeNull());
		expect(view.target.querySelector('section[aria-label="設定の検索結果"]')).toBeNull();
	});
	test('puts the new-design theme first and saves the theme without mount writes', async () => {
		const view = await mount(true);
		expect(view.saveHomeLayout).not.toHaveBeenCalled();
		expect(view.saveLook).not.toHaveBeenCalled();
		const sections = [...view.target.querySelectorAll<HTMLElement>('section')];
		expect(sections.find(section => section.getAttribute('aria-label') === 'テーマ')).toBe(sections[1]);
		expect(view.target.querySelector('section[aria-label="ホーム専用テーマ"]')).toBeNull();
		// 2026-11-19：設定の画面には今のテーマの1行だけ。押すと選ぶための窓が開く
		expect(view.target.querySelector('[role="radio"][data-theme]')).toBeNull();
		const open = view.target.querySelector<HTMLButtonElement>('[data-theme-open]')!;
		expect(open.textContent).toContain('夜');
		open.click(); await nextTick();
		expect(view.target.querySelector('[data-theme-modal]')).not.toBeNull();
		expect(view.target.querySelector('[data-theme-modal]')?.textContent).not.toContain('押すとすぐに変わります');
		const radios = [...view.target.querySelectorAll<HTMLButtonElement>('[role="radio"][data-theme]')];
		// 段階⑤：18種（系統ごと）。2026-11-27：芽吹き（Sprout・Firefly）を足して20種。2026-12-02：ハタキュを足して22種。2026-12-12：季節にクリスマス・お正月を足して24種
		expect(radios.map(radio => radio.dataset.theme)).toEqual(['night', 'day', 'sumi', 'yuki', 'sakura', 'koke', 'noel', 'hinata', 'holly', 'shogatsu', 'latte', 'espresso', 'soda', 'neon', 'paper', 'slate', 'parchment', 'walnut', 'nebula', 'opal', 'sprout', 'firefly', 'rakugaki', 'yofukashi']);
		expect(radios[0].getAttribute('aria-checked')).toBe('true');
		radios[5].click();
		expect(view.saveLook).toHaveBeenLastCalledWith('koke');
		expect(view.saveHomeLayout).not.toHaveBeenCalled();
		view.props.look = 'koke';
		await nextTick();
		expect(view.target.querySelector('[data-theme="koke"]')?.getAttribute('aria-checked')).toBe('true');
		expect(open.textContent).toContain('苔');
		view.target.querySelector<HTMLButtonElement>('[data-theme-modal] button[aria-label="閉じる"]')!.click(); await nextTick();
		expect(view.target.querySelector('[data-theme-modal]')).toBeNull();
		expect(view.target.textContent).not.toContain('端末の設定に合わせる');
		expect(view.target.textContent).not.toContain('上部ナビに表示するアプリ');
		expect(view.props.pins).toEqual(['hatask.cal']);
	});

	test('the theme cards move with the arrow keys and lock while saving', async () => {
		const view = await mount();
		view.target.querySelector<HTMLButtonElement>('[data-theme-open]')!.click(); await nextTick();
		const group = view.target.querySelector<HTMLElement>('[role="radiogroup"][aria-label="新デザインのテーマ"]')!;
		group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		expect(view.saveLook).toHaveBeenLastCalledWith('day');
		group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
		// 先頭から左は最後のテーマ（2026-12-02 に22種になり、最後はハタキュのよふかし）
		expect(view.saveLook).toHaveBeenLastCalledWith('yofukashi');
		view.props.lookSaving = true;
		await nextTick();
		const count = view.saveLook.mock.calls.length;
		view.target.querySelector<HTMLButtonElement>('[data-theme="koke"]')?.click();
		expect(view.saveLook).toHaveBeenCalledTimes(count);
		expect(view.target.querySelector<HTMLButtonElement>('[data-theme="koke"]')?.disabled).toBe(true);
	});

	test('the theme panel is found by the new theme names', async () => {
		const view = await mount();
		search(view.target, 'Sakura');
		await nextTick();
		expect(view.target.querySelector('section[aria-label="テーマ"]')).not.toBeNull();
		search(view.target, 'ハロウィン');
		await nextTick();
		expect(view.target.querySelector('section[aria-label="テーマ"]')).toBeNull();
	});
	test('searches common and app settings and hides HataFeed when unavailable', async () => {
		const view = await mount();
		expect(view.target.querySelector('section[aria-label="ホーム"]')).not.toBeNull();
		expect(view.target.textContent).not.toContain('先週のきょう');
		expect(view.target.textContent).not.toContain('みんなのきょう');
		expect([...view.target.querySelectorAll('section button')].some(button => button.textContent === 'HataFeed')).toBe(false);
		search(view.target, 'Hatady');
		await nextTick();
		expect(view.target.textContent).toContain('Hatadyの管理');
		const hatady = [...view.target.querySelectorAll<HTMLButtonElement>('section button')].find(button => button.textContent === 'Hatady');
		hatady?.click();
		expect(view.appSettings).toHaveBeenCalledExactlyOnceWith('hatady');
		search(view.target, 'Appピン');
		await nextTick();
		await vi.waitFor(() => expect(view.target.querySelectorAll('section[aria-label="テーマ"]')).toHaveLength(0));
		const edit = [...view.target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('＋メニューの項目を編集'));
		edit?.click();
		expect(view.editAppPins).toHaveBeenCalledOnce();
		search(view.target, '存在しない設定');
		await nextTick();
		expect(view.target.textContent).toContain('一致する設定はありません。');
	});

	test('opens real app sections and existing account and notification routes from search', async () => {
		const view = await mount();
		search(view.target, '週の始まり');
		await nextTick();
		const calendar = [...view.target.querySelectorAll<HTMLButtonElement>('[aria-label="設定の検索結果"] button')].find(button => button.textContent?.includes('カレンダー'));
		expect(calendar).toBeDefined();
		calendar?.click();
		await vi.waitFor(() => expect(view.target.querySelector('[data-test-hatask-settings]')?.getAttribute('data-section')).toBe('calendar'));
		// 統合（2026-11-18）：Hatask の項目は同じ画面の中で見せ、別の窓（appSettings）は開かない。検索も外れる
		expect(view.appSettings).not.toHaveBeenCalled();
		expect(view.target.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');
		expect(view.target.querySelector('[data-test-hatask-settings]')?.getAttribute('data-nonce')).toBe('1');
		search(view.target, 'プロフィール');
		await nextTick();
		const profile = [...view.target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('プロフィールとアカウント設定'));
		profile?.click();
		expect(view.navigate).toHaveBeenCalledWith('/settings/account/profile');
		search(view.target, '通知設定');
		await nextTick();
		const notifications = [...view.target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('アカウント全体の通知配信'));
		notifications?.click();
		expect(view.navigate).toHaveBeenCalledWith('/settings/notify/receive');
		expect(view.target.textContent).toContain('Hatady・HataFeed の通知一覧は各アプリから確認できます。');
	});

	// 利用者の指摘（2026-11-25）：HataFeed の設定のテーマから来たときは、途中ではなく一番上から
	test('reveals the theme from the very top, once the view is shown', async () => {
		const state = reactive({ hataskReveal: null as { section?: string; nonce: number } | null });
		const target = window.document.createElement('div');
		target.style.overflowY = 'auto';
		window.document.body.append(target);
		const app = createApp({ render: () => h(HatagoesSettings, { pins: [], look: 'night' as HataLookTheme, lookReady: true, ready: true, saving: false, error: false, screens: HATAGOES_CATALOG, hataskReveal: state.hataskReveal }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await vi.waitFor(() => expect(target.querySelector('[data-test-hatask-settings]')).not.toBeNull());
		const root = target.firstElementChild as HTMLElement;
		let shown: Element | null = null;
		Object.defineProperty(root, 'offsetParent', { configurable: true, get: () => shown });
		search(target, 'Hatady');
		target.scrollTop = 640;
		state.hataskReveal = { section: 'theme', nonce: 1 };
		await nextTick();
		await nextTick();
		expect(target.scrollTop).toBe(640); // 陽性対照: 隠れているあいだは動かさない
		shown = target;
		await vi.waitFor(() => expect(target.scrollTop).toBe(0));
		expect(window.document.activeElement).toBe(target.querySelector('[data-theme-open]'));
		expect(target.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');
		// 陽性対照: ほかの項目のときは一番上に戻さない
		target.scrollTop = 640;
		state.hataskReveal = { section: 'moodReminder', nonce: 2 };
		await vi.waitFor(() => expect(target.querySelector('[data-test-hatask-settings]')?.getAttribute('data-section')).toBe('moodReminder'));
		expect(target.scrollTop).toBe(640);
	});

	// 利用者の指示（2026-11-26）：HataFeed の設定の「テーマ」からは、テーマを選ぶ窓まで一度に開く（テーマを読み終えてから）
	test('opens the theme picker directly for the themePicker reveal, waiting until the theme is loaded', async () => {
		const state = reactive({ hataskReveal: null as { section?: string; nonce: number } | null, lookReady: false });
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(HatagoesSettings, { pins: [], look: 'night' as HataLookTheme, lookReady: state.lookReady, ready: true, saving: false, error: false, screens: HATAGOES_CATALOG, hataskReveal: state.hataskReveal }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		// 陽性対照: 「theme」は先頭へ移るだけで、窓は開かない
		state.lookReady = true;
		state.hataskReveal = { section: 'theme', nonce: 1 };
		await nextTick(); await nextTick();
		expect(window.document.querySelector('[data-theme-modal]')).toBeNull();
		state.lookReady = false;
		state.hataskReveal = { section: 'themePicker', nonce: 2 };
		for (let i = 0; i < 6; i++) { await nextTick(); await Promise.resolve(); }
		await new Promise(resolve => window.setTimeout(resolve, 0));
		// テーマを読み終えるまでは開かない（行の aria-expanded が窓の開き具合）
		expect(target.querySelector('[data-theme-open]')?.getAttribute('aria-expanded')).toBe('false');
		expect(window.document.querySelector('[data-theme-modal]')).toBeNull();
		state.lookReady = true;
		await vi.waitFor(() => expect(window.document.querySelector('[data-theme-modal]')).not.toBeNull());
		expect(target.querySelector('[data-theme-open]')?.getAttribute('aria-expanded')).toBe('true');
	});

	// 統合（2026-11-18）：Hatask の設定はこの画面の節。外（歯車・Hatask の画面）からの「この項目へ」と、保存・チュートリアルの合図を通す
	test('shows the Hatask items inline, follows reveal requests and forwards changes and the tutorial', async () => {
		const state = reactive({ hataskReveal: null as { section?: string; nonce: number } | null });
		const changed = vi.fn();
		const tutorial = vi.fn();
		const appSettings = vi.fn();
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(HatagoesSettings, {
			pins: [], look: 'night' as HataLookTheme,
			ready: true, saving: false, error: false, screens: HATAGOES_CATALOG, hataskReveal: state.hataskReveal,
			onHataskChanged: changed, onHataskTutorial: tutorial, onAppSettings: appSettings,
		}) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		const inline = () => target.querySelector('[data-test-hatask-settings]');
		await vi.waitFor(() => expect(inline()).not.toBeNull());
		expect(inline()?.getAttribute('data-inline')).toBe('true');
		expect([...target.querySelectorAll('section button')].some(button => button.textContent === 'Hatask')).toBe(false);
		search(target, 'Hatady');
		await nextTick();
		await vi.waitFor(() => expect(inline()).toBeNull()); // 陽性対照: 検索で節が隠れる（TransitionGroup の退場を待つ）
		state.hataskReveal = { section: 'moodReminder', nonce: 1 };
		await vi.waitFor(() => expect(inline()?.getAttribute('data-section')).toBe('moodReminder'));
		expect(target.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');
		state.hataskReveal = { section: 'moodReminder', nonce: 2 };
		await vi.waitFor(() => expect(inline()?.getAttribute('data-nonce')).toBe('2'));
		target.querySelector<HTMLButtonElement>('[data-test-hatask-change]')?.click();
		expect(changed).toHaveBeenCalledExactlyOnceWith({ animations: false });
		target.querySelector<HTMLButtonElement>('[data-test-hatask-tutorial]')?.click();
		expect(tutorial).toHaveBeenCalledOnce();
		const reminder = [...target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('きもち通知の時間'));
		expect(reminder).toBeDefined();
		reminder?.click();
		await nextTick();
		expect(inline()?.getAttribute('data-nonce')).toBe('3');
		expect(appSettings).not.toHaveBeenCalled();
	});

	test('lists HataFeed among the app settings when it is available', async () => {
		const view = await mount(true);
		expect([...view.target.querySelectorAll('section button')].some(button => button.textContent === 'HataFeed')).toBe(true);
	});

	// 段階⑥：統合ホームの配置（キャンバス MergedPC の「Home」の設定）。保存はシェルに任せ、ここは新しい値を送るだけ
	test('the home section toggles cards, picks up to two widgets, switches dark sync and starts in-place editing', async () => {
		const view = await mount();
		const home = view.target.querySelector<HTMLElement>('section[aria-label="ホーム"]');
		expect(home).not.toBeNull();
		expect(view.saveHomeLayout).not.toHaveBeenCalled(); // 開いただけでは保存しない
		const switches = [...home!.querySelectorAll<HTMLInputElement>('input[role="switch"]')];
		expect(switches.map(input => input.getAttribute('aria-label'))).toEqual([...HATASK_HOME_CARDS.map(card => `${card.label}を表示`), 'Hatady・HataFeed もダークにする']);
		home!.querySelector<HTMLInputElement>('input[aria-label="Mealを表示"]')!.click();
		expect(view.saveHomeLayout).toHaveBeenLastCalledWith(expect.objectContaining({ hidden: ['meal'] }));
		const widgets = [...home!.querySelectorAll<HTMLButtonElement>('[aria-label="ウィジェット"] button')];
		expect(widgets.map(button => button.textContent)).toEqual(HATASK_HOME_WIDGETS.map(widget => widget.label));
		// 既定の2つ（時計・メモ）が選ばれ、ほかは選べない
		expect(widgets.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent)).toEqual(['時計', 'メモ']);
		expect(widgets.find(button => button.textContent === 'RSS')?.disabled).toBe(true);
		widgets.find(button => button.textContent === 'メモ')!.click();
		expect(view.saveHomeLayout).toHaveBeenLastCalledWith(expect.objectContaining({ widgets: ['digitalClock'] }));
		home!.querySelector<HTMLInputElement>('input[aria-label="Hatady・HataFeed もダークにする"]')!.click();
		expect(view.saveHomeLayout).toHaveBeenLastCalledWith(expect.objectContaining({ darkSync: false }));
		home!.querySelector<HTMLButtonElement>('button')!.click();
		expect(view.editHomeLayout).toHaveBeenCalledOnce();
	});

	test('the home section follows the saved layout, locks while saving and hides in-place editing on phones', async () => {
		const view = await mount();
		view.props.homeLayout = { ...defaultHataskHomeLayout(), hidden: ['timeline'], widgets: ['rss'] };
		await nextTick();
		const home = () => view.target.querySelector<HTMLElement>('section[aria-label="ホーム"]')!;
		expect(home().querySelector<HTMLInputElement>('input[aria-label="Timelineを表示"]')?.checked).toBe(false);
		expect(home().querySelector<HTMLInputElement>('input[aria-label="Notificationsを表示"]')?.checked).toBe(true);
		expect([...home().querySelectorAll<HTMLButtonElement>('[aria-label="ウィジェット"] button')].find(button => button.textContent === 'トレンド')?.disabled).toBe(false);
		view.props.saving = true;
		await nextTick();
		home().querySelector<HTMLInputElement>('input[aria-label="Mealを表示"]')!.click();
		expect(view.saveHomeLayout).not.toHaveBeenCalled();
		view.props.canEditHomeInPlace = false;
		await nextTick();
		expect([...home().querySelectorAll('button')].some(button => button.textContent?.includes('画面で並べ替える'))).toBe(false);
		// 利用者の指示（2026-11-25）：不要な説明は出さない（陽性対照：残す説明は出ている）
		expect(view.target.textContent).toContain('ホームに出すカードとウィジェット');
		for (const text of ['ここでまとめて整えます', 'Hatask 全体の色です', 'カラムの並べ替えは', 'を選択中', 'どちらかを外して']) expect(view.target.textContent).not.toContain(text);
		search(view.target, 'ウィジェット');
		await nextTick();
		expect(view.target.querySelector('section[aria-label="ホーム"]')).not.toBeNull();
	});
});
