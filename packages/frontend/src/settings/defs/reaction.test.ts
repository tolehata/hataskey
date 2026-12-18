/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '../test-fixtures.js';
import type { SettingRow } from '../catalog.js';
import type { EmojiPalette } from '../emoji-palettes.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目と保存先は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(() => () => {}), alert: vi.fn(), select: vi.fn(), confirm: vi.fn() },
	suggestReload: vi.fn(),
	show: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} } as Record<string, any>) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => ({})) }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: vi.fn() } }));
vi.mock('@/utility/emoji-picker.js', () => ({ emojiPicker: { show: mocks.show } }));
vi.mock('@misskey-dev/emoji-data/indexes/ja-JP.json', () => ({ default: { 'いいね': ['👍'] } }));
vi.mock('@misskey-dev/emoji-data/indexes/ja-JP_hira.json', () => ({ default: { 'いいね': ['👍'] } }));
vi.mock('@misskey-dev/emoji-data/indexes/en-US.json', () => ({ default: { 'like': ['👍'] } }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { excludedPrefKeys, pendingPrefKeys } = await import('../coverage.js');
const { removePalette } = await import('../emoji-palettes.js');
const { emojiIndexDefs } = await import('./reaction.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { i18n } = await import('@/i18n.js');
const { store } = await import('@/store.js');

// 付表の「リアクションと絵文字」から、いいねボタンで使うリアクション（likeReaction）を除いた 17 の鍵
const KEYS: Record<string, string[]> = {
	'reaction/display': ['reactSize', 'reactCount', 'reactLimit', 'reactAvailFirst', 'reactConfirm', 'reactContext', 'reactRemote'],
	'reaction/picker': ['palettes', 'paletteMain', 'paletteReact', 'paletteSync', 'emojiDict', 'pickerSize', 'pickerCols', 'pickerHeight', 'pickerStyle', 'pickerPreview'],
};

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

const a: EmojiPalette = { id: 'a', name: 'A', emojis: ['👍'] };
const b: EmojiPalette = { id: 'b', name: '', emojis: ['🍮'] };

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), mocks.suggestReload, mocks.show]) mock.mockReset();
	await store.set('additionalUnicodeEmojiIndexes', {});
	await store.set('recentlyUsedEmojis', []);
	window.localStorage.setItem('ui', 'simple');
});
afterEach(() => {
	setActiveUi(undefined);
	window.localStorage.clear();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

const change = (key: string, value: unknown) => changer.change(def(key), value);
const valueOf = (key: string) => changer.valueOf(def(key));
const undo = () => changer.notice.value!.undo!();
const used = () => [prefer.s.emojiPaletteForMain, prefer.s.emojiPaletteForReaction];

function keysInRows(rows: readonly SettingRow[]): string[] {
	return rows.flatMap(row => row.as === 'note' ? [] : 'rows' in row ? keysInRows(row.rows) : 'items' in row && Array.isArray(row.items) ? row.items.map(item => item.key) : 'key' in row ? [row.key] : []);
}

describe('項目の並び', () => {
	const category = settingCategories.find(c => c.id === 'reaction')!;

	test('付表のリアクションから likeReaction を除いた 17 の鍵が、定義とページの両方にある', () => {
		expect(category.pages.map(page => page.path)).toEqual(Object.keys(KEYS));
		expect(Object.values(KEYS).flat()).toHaveLength(17);
		for (const [path, keys] of Object.entries(KEYS)) {
			expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...keys].sort());
			expect(pageOf(path)!.groups.flatMap(group => keysInRows(group.rows)).sort(), path).toEqual([...keys].sort());
			for (const key of keys) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
		}
		expect(settingDefs.has('likeReaction')).toBe(false);
	});

	test('行の種類と項目の種類が合い、開く先か、すること、保存先のどれかがある', () => {
		const kinds: Partial<Record<SettingRow['as'], string[]>> = { tiles: ['switch'], links: ['action', 'nav'], pictures: ['segment'], select: ['select'] };
		const check = (rows: readonly SettingRow[]) => {
			for (const row of rows) {
				if ('rows' in row) check(row.rows);
				else for (const key of keysInRows([row])) expect(kinds[row.as], key).toContain(def(key).kind);
			}
		};
		for (const page of category.pages) check(page.groups.flatMap(group => group.rows));
		for (const key of Object.values(KEYS).flat()) {
			const d = def(key);
			expect(d.kind === 'action' ? d.run : d.kind === 'nav' ? d.panel : d.store, key).toBeTruthy();
		}
	});

	test('移した鍵は、移す予定と除外から外れ、いいねボタンのリアクションは理由つきで除外する', () => {
		const keys = [...settingDefs.values()].filter(d => d.page.startsWith('reaction/')).flatMap(d => d.store?.prefKeys ?? []);
		expect(keys).toEqual(expect.arrayContaining(['emojiPalettes', 'emojiPaletteForMain', 'emojiPaletteForReaction', 'emojiPickerScale', 'reactableRemoteReactionEnabled']));
		for (const key of keys) {
			expect(pendingPrefKeys, key).not.toHaveProperty([key]);
			expect(excludedPrefKeys, key).not.toHaveProperty([key]);
		}
		expect(pendingPrefKeys).not.toHaveProperty(['selectReaction']);
		expect(excludedPrefKeys.selectReaction).toMatch(/like button/);
	});

	test('どの UI でも出す（UI S でも、ノートの詳細やチャンネルでは標準の部品が出る）', () => {
		for (const ui of ['simple', 'hataskey3', 'code', 'virtual', 'default'] as const) {
			setActiveUi(ui);
			for (const key of Object.values(KEYS).flat()) expect(isSettingShown(def(key)), `${ui} ${key}`).toBe(true);
		}
	});

	test('列の数は 5〜9 列', () => {
		expect(def('pickerCols').options!.map(o => [o.value, o.label])).toEqual([[1, '5'], [2, '6'], [3, '7'], [4, '8'], [5, '9']]);
	});
});

describe('パレットの削除', () => {
	test('使用中のパレットを消すと、使用先は null。元に戻すと 3 つともそろって戻る', async () => {
		await prefer.commit('emojiPalettes', [a, b]);
		await prefer.commit('emojiPaletteForMain', 'a');
		await prefer.commit('emojiPaletteForReaction', 'b');
		await change('palettes', removePalette(valueOf('palettes'), 'a', 'new'));
		expect(prefer.s.emojiPalettes).toEqual([b]);
		expect(used()).toEqual([null, 'b']);
		await undo();
		expect(prefer.s.emojiPalettes).toEqual([a, b]);
		expect(used()).toEqual(['a', 'b']);
	});

	test('最後の 1 つを消すと、空のパレットが 1 つ残り、使用先は「自動」でそれを指す', async () => {
		await prefer.commit('emojiPalettes', [a]);
		await prefer.commit('emojiPaletteForMain', 'a');
		await prefer.commit('emojiPaletteForReaction', 'a');
		await change('palettes', removePalette(valueOf('palettes'), 'a', 'new'));
		expect(prefer.s.emojiPalettes).toEqual([{ id: 'new', name: '', emojis: [] }]);
		expect(used()).toEqual([null, null]);
		// ピッカーは「自動」のとき先頭のパレットを読む
		expect(prefer.s.emojiPalettes[0].emojis).toEqual([]);
	});

	test('名前や絵文字を変えただけでは、使用先は変えない', async () => {
		await prefer.commit('emojiPalettes', [a, b]);
		await prefer.commit('emojiPaletteForMain', 'b');
		const commit = vi.spyOn(prefer, 'commit');
		await change('palettes', [{ ...a, name: 'AA' }, b]);
		expect(commit.mock.calls.map(([key]) => key)).toEqual(['emojiPalettes']);
		expect(used()).toEqual(['b', null]);
	});
});

describe('使用するパレット', () => {
	test('選択肢は「自動」と今のパレット。名前の無いパレットは「名前なし」', async () => {
		await prefer.commit('emojiPalettes', [a, b]);
		expect(def('paletteMain').options).toEqual([
			{ value: null, label: i18n.ts.auto },
			{ value: 'a', label: 'A' },
			{ value: 'b', label: `(${i18n.ts.noName})` },
		]);
		await prefer.commit('emojiPalettes', [b]);
		expect(def('paletteReact').options!.map(o => o.value)).toEqual([null, 'b']);
	});

	test('投稿とリアクションは、別の鍵に書く', async () => {
		await prefer.commit('emojiPalettes', [a, b]);
		await change('paletteMain', 'a');
		await change('paletteReact', 'b');
		expect(used()).toEqual(['a', 'b']);
	});
});

describe('パレットの同期', () => {
	const sync = () => valueOf('paletteSync');

	test('オンにすると同期し、オフにすると外れる', async () => {
		expect(sync()).toBe(false);
		await change('paletteSync', true);
		expect(prefer.isSyncEnabled('emojiPalettes')).toBe(true);
		await change('paletteSync', false);
		expect(prefer.isSyncEnabled('emojiPalettes')).toBe(false);
	});

	test('同期の確認を取り消すとオフのまま', async () => {
		await prefer.commit('emojiPalettes', [a]);
		vi.spyOn((prefer as any).io, 'cloudGet').mockResolvedValue({ value: [b] });
		mocks.os.select.mockResolvedValue({ canceled: true });
		await change('paletteSync', true);
		expect(mocks.os.select).toHaveBeenCalledTimes(1);
		expect(sync()).toBe(false);
		expect(prefer.s.emojiPalettes).toEqual([a]);
		expect(changer.notice.value).toBeNull();
	});
});

describe('絵文字の追加辞書', () => {
	const [ja, hira, en] = emojiIndexDefs;

	test('日本語・ひらがな・英語の 3 つ', () => {
		expect(emojiIndexDefs.map(d => d.key)).toEqual(['emojiDict.ja-JP', 'emojiDict.ja-JP_hira', 'emojiDict.en-US']);
		expect(hira.label).toBe(i18n.ts._hata._settingsHub._reaction._dictionary.hira);
	});

	test('入れると新しいオブジェクトを書き、前の値の中は書き換えない。元に戻すと前の辞書に戻る', async () => {
		/** 書く前の値と、その中身の写し。中を書き換えると、2 つが違ってくる */
		const keep = () => {
			const before = store.s.additionalUnicodeEmojiIndexes;
			const copied = JSON.parse(JSON.stringify(before));
			return () => expect(before).toEqual(copied);
		};
		let unchanged = keep();
		await changer.change(ja, true);
		unchanged();
		expect(store.s.additionalUnicodeEmojiIndexes).toEqual({ 'ja-JP': { 'いいね': ['👍'] } });
		unchanged = keep();
		await changer.change(en, true);
		unchanged();
		expect(Object.keys(store.s.additionalUnicodeEmojiIndexes)).toEqual(['ja-JP', 'en-US']);
		unchanged = keep();
		await changer.change(ja, false);
		unchanged();
		expect(Object.keys(store.s.additionalUnicodeEmojiIndexes)).toEqual(['en-US']);
		expect([changer.valueOf(ja), changer.valueOf(en), valueOf('emojiDict')]).toEqual([false, true, { 'en-US': { like: ['👍'] } }]);
		await undo();
		expect(Object.keys(store.s.additionalUnicodeEmojiIndexes)).toEqual(['ja-JP', 'en-US']);
	});
});

describe('表示の確認', () => {
	test('押したボタンからピッカーを開き、閉じたら最近使った絵文字を前のままにする', async () => {
		await store.set('recentlyUsedEmojis', ['😇']);
		const anchor = window.document.createElement('button');
		await def('pickerPreview').run!({ anchor });
		expect(mocks.show).toHaveBeenCalledWith(anchor, undefined, expect.any(Function));
		// ピッカーで選ぶと、最近使った絵文字に入る
		await store.set('recentlyUsedEmojis', ['🍮', '😇']);
		mocks.show.mock.calls[0][2]();
		expect(store.s.recentlyUsedEmojis).toEqual(['😇']);
	});

	test('ボタンが無ければ開かない', async () => {
		await def('pickerPreview').run!();
		expect(mocks.show).not.toHaveBeenCalled();
	});
});

describe('変えたあと', () => {
	test('大きさと横幅はタイムラインを描き直し、リモートの絵文字と並びは再読み込みをすすめる', async () => {
		expect(def('reactSize').after).toEqual(['timeline', 'notification']);
		expect(def('reactLimit').after).toEqual(['timeline', 'notification']);
		await change('reactRemote', false);
		await change('reactAvailFirst', true);
		expect(mocks.suggestReload).toHaveBeenCalledTimes(2);
		expect([prefer.s.reactableRemoteReactionEnabled, prefer.s.showAvailableReactionsFirstInNote]).toEqual([false, true]);
	});
});
