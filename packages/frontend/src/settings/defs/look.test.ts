/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer, createPreferFixture } from '../test-fixtures.js';
import type { SettingRow } from '../catalog.js';
import type { PrefKey, SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目・保存先・反映の待ちは本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(), alert: vi.fn(), select: vi.fn(), actions: vi.fn(), confirm: vi.fn(), chooseFileFromPc: vi.fn(), popupMenu: vi.fn() },
	drive: { uploadFile: vi.fn(), chooseDriveFile: vi.fn() },
	suggestReload: vi.fn(),
	consent: vi.fn(async () => ({})),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/utility/drive.js', () => mocks.drive);
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: (data: object) => { Object.assign($i!, data); } };
});
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/components/MkButton.vue', async () => {
	const { h: create } = await import('vue');
	return { default: { render(this: any) { return create('button', this.$slots.default?.()); } } };
});
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => endpoint === 'hata/consent/update' ? (mocks.consent as any)(params) : (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger, settingChangerKey } = await import('../change.js');
const { staged } = await import('../staged.js');
const { applyTextLook } = await import('../text-look.js');
const { i18n } = await import('@/i18n.js');
const { store } = await import('@/store.js');
const { themeMovedMeta } = await import('@/theme/theme-moved.js');
const { resetThemeSource, themeSource } = await import('../theme-source.js');
const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const server = createAccountServer();
holder.server = server;

// 付表の「外観」（テーマを除く）
const KEYS: Record<string, string[]> = {
	'look/theme': ['themeMove', 'darkMode', 'glassTheme', 'themeSource', 'themeLight', 'themeDark', 'themeFix', 'themeMake', 'themeInstall', 'themeManage', 'themeExplore', 'themeSync'],
	'look/text': ['fontSize', 'font', 'fontUpload', 'boldFont', 'squareAvatars', 'avatarDeco', 'emojiStyle', 'customCss'],
	'look/effect': ['blur', 'blurModal', 'glass', 'glassOpacity', 'sGlass', 'seasonal'],
	'look/hata': ['hatakyuIcon', 'widgetBorder', 'weatherFx', 'weatherFxLen', 'bgAt'],
	'look/cp': ['mobileHeader', 'avatarShapeFederation', 'modalDim', 'bannerDisplay', 'scrollHeader'],
};

const initial = { id: 'me', username: 'hata', setFederationAvatarShape: false, isSquareAvatars: false, policies: { canSetFederationAvatarShape: true } };
const html = window.document.documentElement;

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, structuredClone(initial));
	server.reset(initial);
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), ...Object.values(mocks.drive), mocks.suggestReload]) mock.mockReset();
	mocks.consent.mockClear();
	mocks.os.waiting.mockReturnValue(vi.fn());
	window.localStorage.setItem('ui', 'simple');
});
afterEach(() => {
	staged.discard();
	window.localStorage.clear();
	html.className = '';
	vi.restoreAllMocks();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

const change = (key: string, value: unknown) => changer.change(def(key), value);
const valueOf = (key: string) => changer.valueOf(def(key));

function keysInRows(rows: readonly SettingRow[]): string[] {
	return rows.flatMap(row => row.as === 'note' ? [] : 'rows' in row ? keysInRows(row.rows) : 'items' in row && Array.isArray(row.items) ? row.items.map(item => item.key) : 'key' in row ? [row.key] : []);
}

describe('項目の並び', () => {
	const category = settingCategories.find(c => c.id === 'look')!;

	test('外観の全項目が定義とページの両方にある', () => {
		expect(category.pages.map(page => page.path)).toEqual(Object.keys(KEYS));
		for (const [path, keys] of Object.entries(KEYS)) {
			expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...keys].sort());
			expect(pageOf(path)!.groups.flatMap(group => keysInRows(group.rows)).sort(), path).toEqual([...keys].sort());
			for (const key of keys) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
		}
		expect(Object.values(KEYS).flat()).toHaveLength(36);
	});

	test('四角形のアイコンは、「ノートの表示」にも添える', () => {
		expect(pageOf('timeline/note')!.groups.flatMap(group => keysInRows(group.rows))).toContain('squareAvatars');
	});

	test('ダイアログの背景を暗くするかは、ダイアログの背景をぼかす間だけ出す', async () => {
		await prefer.commit('useBlurEffect', true);
		await prefer.commit('useBlurEffectForModal', true);
		expect(isSettingShown(def('modalDim'))).toBe(true);
		await change('blurModal', false);
		expect(isSettingShown(def('modalDim'))).toBe(false);
		await change('blurModal', true);
		await change('blur', false);
		expect(isSettingShown(def('modalDim'))).toBe(false);
	});
});

describe('テーマ', () => {
	test('透き通るガラスは通常の配色や不透明度と独立して変更・解除できる', async () => {
		expect(def('glassTheme').uis).toEqual(['simple']);
		expect(valueOf('glassTheme')).toBe('off');
		const opacity = valueOf('glassOpacity');
		const before = prefer.s.lightTheme;
		for (const time of ['morning', 'dusk', 'night', 'off']) {
			await change('glassTheme', time);
			expect(prefer.s['simpleUi.glassTheme']).toBe(time);
			expect(valueOf('glassOpacity')).toBe(opacity);
			expect(prefer.s.lightTheme).toEqual(before);
		}
	});

	const misskeyDark = { id: 'mine-dark', name: 'mine', author: 'x', base: 'dark' as const, props: { accent: '#ff8800' } };

	afterEach(() => {
		themeMovedMeta.value = null;
		resetThemeSource();
	});

	test('明るさの「自動」は端末に合わせ、ライト・ダークを選ぶと合わせない', async () => {
		await change('darkMode', 'dark');
		expect(prefer.s.syncDeviceDarkMode).toBe(false);
		expect(store.s.darkMode).toBe(true);
		expect(valueOf('darkMode')).toBe('dark');
		await change('darkMode', 'auto');
		expect(prefer.s.syncDeviceDarkMode).toBe(true);
		expect(valueOf('darkMode')).toBe('auto');
		await change('darkMode', 'light');
		expect(prefer.s.syncDeviceDarkMode).toBe(false);
		expect(store.s.darkMode).toBe(false);
	});

	test('picking a theme goes through the entry', async () => {
		await change('themeDark', misskeyDark);
		expect(prefer.s.darkTheme).toEqual(misskeyDark);
		themeMovedMeta.value = { version: 1, at: '2026-12-19T00:00:00.000Z' };
		await change('themeDark', { ...misskeyDark, id: 'other-dark' });
		expect(prefer.s.darkTheme!.id).toBe('moved-other-dark');
		expect(prefer.s.themes.map(t => t.id)).toContain('moved-other-dark');
	});

	test('themeMake opens the panel', () => {
		const make = def('themeMake');
		expect(make.kind).toBe('nav');
		expect(make.panel).toBeTypeOf('function');
		expect(make.run).toBeUndefined();
	});

	test('move card only before moving', () => {
		expect(isSettingShown(def('themeMove'))).toBe(true);
		themeMovedMeta.value = { version: 1, at: '2026-12-19T00:00:00.000Z' };
		expect(isSettingShown(def('themeMove'))).toBe(false);
	});

	test('readable fix only outside Hataskey', () => {
		themeSource.value = 'hataskey';
		expect(isSettingShown(def('themeFix'))).toBe(false);
		themeSource.value = 'misskey';
		expect(isSettingShown(def('themeFix'))).toBe(true);
		themeSource.value = 'user';
		expect(isSettingShown(def('themeFix'))).toBe(true);
		themeMovedMeta.value = { version: 1, at: '2026-12-19T00:00:00.000Z' };
		themeSource.value = 'misskey';
		expect(isSettingShown(def('themeFix'))).toBe(false);
		expect(isSettingShown(def('themeLight'))).toBe(false);
		expect(isSettingShown(def('themeDark'))).toBe(false);
	});

	test('読みやすさの調整は、引き継いだあとに入るテーマの変換に使う', async () => {
		themeMovedMeta.value = { version: 1, at: '2026-12-19T00:00:00.000Z' };
		await change('themeFix', false);
		await change('themeDark', misskeyDark);
		const raw = prefer.s.darkTheme!;
		await change('themeFix', true);
		await change('themeDark', { ...misskeyDark });
		expect(prefer.s.darkTheme).not.toEqual(raw);
	});

	test('タブは、今のテーマの種類から開く', async () => {
		await change('darkMode', 'dark');
		expect(themeSource.value).toBe('misskey');
		await prefer.commit('themes', [misskeyDark]);
		await prefer.commit('darkTheme', misskeyDark);
		resetThemeSource();
		expect(themeSource.value).toBe('user');
		await change('themeDark', hataBuiltinTheme('night'));
		resetThemeSource();
		expect(themeSource.value).toBe('hataskey');
	});
});

describe('文字', () => {
	test('文字の大きさを 10 にすると、html の class は f-10 だけで、端末の値も 10 になる', async () => {
		html.className = 'f-3 f-12 other';
		await change('fontSize', 10);
		expect([...html.classList].sort()).toEqual(['f-10', 'other']);
		expect(window.localStorage.getItem('fontSize')).toBe('10');
		expect(prefer.s.fontSize).toBe(10);
		await changer.notice.value!.undo!();
		expect([...html.classList].sort()).toEqual(['f-8', 'other']);
		expect(window.localStorage.getItem('fontSize')).toBe('8');
	});

	test('太字と書体を変えても、起動のときに読む文字の大きさは変わらない', async () => {
		window.localStorage.setItem('fontSize', '3');
		applyTextLook();
		await prefer.commit('fontSize', 12);
		await change('boldFont', true);
		expect([...html.classList].sort()).toEqual(['f-3', 'useBoldFont']);
		expect(window.localStorage.getItem('useBoldFont')).toBe('true');
		await change('boldFont', false);
		expect([...html.classList]).toEqual(['f-3']);
		expect(window.localStorage.getItem('useBoldFont')).toBeNull();
		expect(window.localStorage.getItem('fontSize')).toBe('3');
	});

	// backend の boot.js と同じ条件
	test.each([
		[{}, []],
		[{ fontSize: '10', useBoldFont: 'true', useSystemFont: 't' }, ['f-10', 'useBoldFont', 'useSystemFont']],
		[{ fontSize: '', useBoldFont: '', useSystemFont: '' }, []],
		[{ useBoldFont: 'false' }, ['useBoldFont']],
	])('端末の値 %o は、起動のときと同じ class になる', (values, classes) => {
		html.className = 'f-1 useBoldFont useSystemFont';
		for (const [key, value] of Object.entries(values)) window.localStorage.setItem(key, value);
		applyTextLook();
		expect([...html.classList].sort()).toEqual(classes);
	});

	test('システムフォントは 2 つの値に書き、ほかを選ぶと端末の値も消える', async () => {
		expect(valueOf('font')).toBe('line-seed-jp');
		await change('font', 'system');
		expect(prefer.s['hataFont.id']).toBe('system');
		expect(window.localStorage.getItem('useSystemFont')).toBe('t');
		expect(html.classList.contains('useSystemFont')).toBe(true);
		await changer.notice.value!.undo!();
		expect(prefer.s['hataFont.id']).toBe('line-seed-jp');
		expect(window.localStorage.getItem('useSystemFont')).toBeNull();
		expect(html.classList.contains('useSystemFont')).toBe(false);
	});

	test('以前の画面でシステムフォントだけをオンにした人は、システムに見える', async () => {
		window.localStorage.setItem('useSystemFont', 't');
		expect(valueOf('font')).toBe('system');
		await change('font', 'line-seed-jp');
		expect(valueOf('font')).toBe('line-seed-jp');
		expect(window.localStorage.getItem('useSystemFont')).toBeNull();
	});

	test('アップロードした物が無ければ、カスタムフォントは選べない', async () => {
		expect(def('font').locked!('custom')).toBe('未追加');
		await prefer.commit('hataFont.id', 'custom');
		expect(valueOf('font')).toBe('line-seed-jp');
		await prefer.commit('hataFont.customUrl', 'https://example.test/a.ttf');
		await prefer.commit('hataFont.customFontConsent', true);
		expect(def('font').locked!('custom')).toBeNull();
		expect(valueOf('font')).toBe('custom');
	});
});

describe('フォントのアップロード', () => {
	let root: HTMLElement;
	let unmount = () => {};
	afterEach(() => unmount());

	async function open(): Promise<void> {
		const Panel = await def('fontUpload').panel!();
		root = window.document.createElement('div');
		const app = createApp({ render: () => h(Panel) });
		app.component('MkResult', { render: () => null });
		app.provide(settingChangerKey, changer);
		app.mount(root);
		unmount = () => app.unmount();
	}

	const press = (name: string) => root.querySelector<HTMLElement>(`[data-font-${name}]`)!.click();
	const file = { name: 'Hata.ttf', type: 'font/ttf', url: 'https://example.test/files/hata.ttf' };

	test('同意をキャンセルすると、アップロードは始まらない', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await open();
		press('upload');
		press('drive');
		await vi.waitFor(() => expect(mocks.os.confirm).toHaveBeenCalledTimes(2));
		await nextTick();
		expect(mocks.os.chooseFileFromPc).not.toHaveBeenCalled();
		expect(mocks.drive.uploadFile).not.toHaveBeenCalled();
		expect(mocks.drive.chooseDriveFile).not.toHaveBeenCalled();
		expect(mocks.consent).not.toHaveBeenCalled();
		expect(prefer.s['hataFont.customFontConsent']).toBe(false);
	});

	test('同意してアップロードすると、そのフォントになり、既定に戻せる', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		mocks.os.chooseFileFromPc.mockResolvedValue([new File(['a'], 'Hata.ttf', { type: 'font/ttf' })]);
		mocks.drive.uploadFile.mockReturnValue({ filePromise: Promise.resolve(file) });
		await open();
		press('upload');
		await vi.waitFor(() => expect(valueOf('font')).toBe('custom'));
		expect(valueOf('fontUpload')).toEqual({ url: file.url, name: 'Hata' });
		expect(mocks.consent).toHaveBeenCalledExactlyOnceWith({ type: 'customFont', agree: true });
		expect(prefer.s).toMatchObject({ 'hataConsent.customFont': true, 'hataConsent.customFontDate': expect.any(String) });
		await vi.waitFor(() => expect(root.querySelector('[data-font-reset]')).not.toBeNull());
		press('reset');
		await vi.waitFor(() => expect(valueOf('font')).toBe('line-seed-jp'));
		expect(prefer.s).toMatchObject({ 'hataFont.customUrl': '', 'hataFont.customName': '' });
	});

	test('ドライブから、フォントでないファイルを選ぶと、何も変えない', async () => {
		await prefer.commit('hataFont.customFontConsent', true);
		mocks.drive.chooseDriveFile.mockResolvedValue([{ ...file, name: 'a.png', type: 'image/png' }]);
		await open();
		press('drive');
		await vi.waitFor(() => expect(mocks.os.alert).toHaveBeenCalledTimes(1));
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		expect(prefer.s).toMatchObject({ 'hataFont.id': 'line-seed-jp', 'hataFont.customUrl': '' });
	});
});

describe('ヘッダー画像を背景に表示する場所', () => {
	const ALL = ['tl', 'deck', 'side', 'right', 'profile'];

	test('タイムラインを外すと、2 つの UI の鍵だけを書く', async () => {
		const commit = vi.spyOn(prefer, 'commit');
		expect(valueOf('bgAt')).toEqual(ALL);
		await change('bgAt', ALL.slice(1));
		expect(prefer.s).toMatchObject({ 'simpleUi.normalNoBannerBg': true, hataskeyUi3TimelineBackground: false });
		expect(commit.mock.calls.map(([key]) => key as PrefKey).sort()).toEqual(['hataskeyUi3TimelineBackground', 'simpleUi.normalNoBannerBg']);
	});

	test('Hataskey UI だけオフの人は、Hataskey UI ではオフ、UI S ではオンに見える', async () => {
		await prefer.commit('simpleUi.normalNoBannerBg', true);
		expect(valueOf('bgAt')).not.toContain('tl');
		for (const ui of ['hataskey3', 'virtual', 'default']) {
			window.localStorage.setItem('ui', ui);
			expect(def('bgAt').store!.get(), ui).toContain('tl');
		}
	});

	test('ほかの場所を変えても、UI ごとに違うタイムラインの値はそのままで、元に戻せる', async () => {
		await prefer.commit('simpleUi.normalNoBannerBg', true);
		await change('bgAt', ['side', 'right', 'profile']);
		expect(prefer.s).toMatchObject({ 'simpleUi.normalNoBannerBg': true, hataskeyUi3TimelineBackground: true, 'simpleUi.deckNoBannerBg': true });
		await changer.notice.value!.undo!();
		expect(prefer.s).toMatchObject({ 'simpleUi.normalNoBannerBg': true, hataskeyUi3TimelineBackground: true, 'simpleUi.deckNoBannerBg': false });
	});
});

describe('アイコンの形', () => {
	test('反映がオフなら、形を変えても帯に出ない', async () => {
		await change('squareAvatars', true);
		expect(prefer.s.squareAvatars).toBe(true);
		expect(staged.size.value).toBe(0);
		expect(server.sent).toEqual([]);
	});

	test('反映がオンなら、通信せずに帯へためて、元の形に戻すと無くなる', async () => {
		$i.setFederationAvatarShape = true;
		await change('squareAvatars', true);
		expect(staged.size.value).toBe(1);
		expect(valueOf('avatarShapeFederation')).toEqual({ on: true, square: true });
		await change('squareAvatars', false);
		expect(staged.size.value).toBe(0);
		await change('squareAvatars', true);
		await changer.notice.value!.undo!();
		expect(staged.size.value).toBe(0);
		expect(server.sent).toEqual([]);
	});

	test('「破棄」しても、画面の四角形のアイコンは残る', async () => {
		$i.setFederationAvatarShape = true;
		await change('squareAvatars', true);
		staged.discard();
		expect(prefer.s.squareAvatars).toBe(true);
		expect(valueOf('avatarShapeFederation')).toEqual({ on: true, square: false });
		expect(server.sent).toEqual([]);
	});

	test('反映すると、今の形を 1 回だけ送り、端末の値もそろう', async () => {
		await prefer.commit('setFederationAvatarShape', false);
		await change('squareAvatars', true);
		await change('avatarShapeFederation', { on: true, square: true });
		expect(prefer.s.setFederationAvatarShape).toBe(false);
		expect(await changer.applyStaged()).toBe(true);
		expect(server.sent).toEqual([{ setFederationAvatarShape: true, isSquareAvatars: true }]);
		expect(prefer.s.setFederationAvatarShape).toBe(true);
		// オフにするときは、形は送られている物のまま
		await change('squareAvatars', false);
		await change('avatarShapeFederation', { on: false, square: false });
		expect(await changer.applyStaged()).toBe(true);
		expect(server.sent.at(-1)).toEqual({ setFederationAvatarShape: false, isSquareAvatars: true });
		expect(prefer.s.setFederationAvatarShape).toBe(false);
	});

	test('ロールで使えなければ、出さず、ためもしない', async () => {
		$i.setFederationAvatarShape = true;
		$i.policies.canSetFederationAvatarShape = false;
		expect(isSettingShown(def('avatarShapeFederation'))).toBe(false);
		await change('squareAvatars', true);
		expect(staged.size.value).toBe(0);
	});
});

describe('天気のエフェクトの注意', () => {
	const other = i18n.ts._hata._customSettings._other;
	const cautionLines = (rows: readonly SettingRow[]): string[] => rows.flatMap(row => row.as === 'caution' ? [...row.lines] : 'rows' in row ? cautionLines(row.rows) : []);

	test('以前の設定画面の注意を 4 つとも出す。説明はいつも、ほかはオンの間だけ', () => {
		const group = pageOf('look/hata')!.groups.find(g => keysInRows(g.rows).includes('weatherFx'))!;
		const reveal = group.rows.find(row => row.as === 'reveal' && row.when === 'weatherFx');
		expect(cautionLines(group.rows)).toEqual([other.weatherEffectsCaption, other.weatherWordNote, other.greetingNote, other.safetyNote]);
		expect(cautionLines(reveal != null && 'rows' in reveal ? reveal.rows : [])).toEqual([other.weatherWordNote, other.greetingNote, other.safetyNote]);
	});

	test('札に警告の印を付ける注意を持つ', () => {
		expect(def('weatherFx').caution).toEqual([other.weatherEffectsCaption, other.safetyNote]);
	});

	test('オンにする前に注意を出し、キャンセルすれば変えない', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await change('weatherFx', true);
		expect(mocks.os.confirm).toHaveBeenCalledWith({ type: 'warning', title: other.enableWeatherEffects, text: `${other.weatherEffectsCaption}\n\n${other.safetyNote}` });
		expect(valueOf('weatherFx')).toBe(false);
	});

	test('注意に同意すればオンになり、オフにするときは聞かない', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		await change('weatherFx', true);
		expect(valueOf('weatherFx')).toBe(true);
		mocks.os.confirm.mockClear();
		await change('weatherFx', false);
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		expect(valueOf('weatherFx')).toBe(false);
	});
});
