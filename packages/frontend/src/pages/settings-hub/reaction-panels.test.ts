/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { EmojiPalette } from '@/settings/emoji-palettes.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// 「リアクションと絵文字」のパネル。値を変える部品（settings-hub）と保存は本物を使う
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { alert: vi.fn(), confirm: vi.fn(), popupMenu: vi.fn(), pickEmoji: vi.fn(), inputText: vi.fn(), select: vi.fn(), waiting: vi.fn(() => () => {}) },
	copy: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { federation: 'none', policies: {} } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} } as Record<string, unknown>) }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: vi.fn() } }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => ({})) }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: mocks.copy }));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/components/MkButton.vue', async () => {
	const { h: create } = await import('vue');
	return { default: { render(this: any) { return create('button', this.$slots.default?.()); } } };
});

const { i18n } = await import('@/i18n.js');
const { settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;
let root: HTMLElement;
let unmount = () => {};

const a: EmojiPalette = { id: 'a', name: 'A', emojis: ['👍', '❤️'] };
const b: EmojiPalette = { id: 'b', name: '', emojis: ['🍮'] };

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), mocks.copy]) mock.mockReset();
	await prefer.commit('emojiPalettes', [a, b]);
});
afterEach(() => {
	unmount();
	unmount = () => {};
	vi.unstubAllGlobals();
});

async function open(key: string): Promise<void> {
	const panel = await settingDefs.get(key)!.panel!();
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(panel) });
	app.component('MkEmoji', { props: ['emoji'], render(this: any) { return h('span', { 'data-char': this.emoji }); } });
	app.component('MkCustomEmoji', { props: ['name'], render(this: any) { return h('span', { 'data-char': this.name }); } });
	app.provide(settingChangerKey, changer);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await nextTick();
}

const palette = (id: string) => root.querySelector<HTMLElement>(`[data-palette="${id}"]`)!;
const shown = (id: string) => [...palette(id).querySelectorAll<HTMLElement>('[data-char]')].map(el => el.dataset.char);
/** 押したあとの、確認や選ぶ所（代役なのですぐに答える）と保存が終わるまで待つ */
const settle = async () => {
	await new Promise(resolve => window.setTimeout(resolve, 0));
	await vi.waitFor(() => expect(changer.saving.value.size).toBe(0));
	await nextTick();
};
const press = async (id: string, name: string) => {
	palette(id).querySelector<HTMLButtonElement>(`[data-palette-${name}]`)!.click();
	await settle();
};
/** 開いたメニューの、1 つ目の項目を押す */
const chooseMenu = () => mocks.os.popupMenu.mock.calls.at(-1)![0][0].action();

describe('パレットの編集', () => {
	test('開いたまま、ほかの所でパレットに絵文字が足されると、画面に出て、次の変更で消えない', async () => {
		await open('palettes');
		expect(shown('a')).toEqual(['👍', '❤️']);
		// 絵文字のメニューの「パレットに追加」や、ほかの端末からの同期
		await prefer.commit('emojiPalettes', [{ ...a, emojis: [...a.emojis, '🎉'] }, b]);
		await nextTick();
		expect(shown('a')).toEqual(['👍', '❤️', '🎉']);
		mocks.os.pickEmoji.mockResolvedValue('😇');
		await press('a', 'add');
		expect(prefer.s.emojiPalettes[0].emojis).toEqual(['👍', '❤️', '🎉', '😇']);
		expect(shown('a')).toEqual(['👍', '❤️', '🎉', '😇']);
	});

	test('同じ絵文字は足さない', async () => {
		await open('palettes');
		mocks.os.pickEmoji.mockResolvedValue('👍');
		await press('a', 'add');
		expect(prefer.s.emojiPalettes[0].emojis).toEqual(['👍', '❤️']);
	});

	test('絵文字を押して「削除」を選ぶと消え、矢印キーで並べ替える', async () => {
		await open('palettes');
		const emoji = (char: string) => palette('a').querySelector<HTMLElement>(`[data-char="${char}"]`)!.closest('button')!;
		emoji('👍').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		await settle();
		expect(prefer.s.emojiPalettes[0].emojis).toEqual(['❤️', '👍']);
		emoji('❤️').click();
		expect(mocks.os.popupMenu.mock.calls[0][0].map((item: { text: string }) => item.text)).toEqual([i18n.ts.remove]);
		chooseMenu();
		await settle();
		expect(prefer.s.emojiPalettes[0].emojis).toEqual(['👍']);
	});

	test('名前の変更・コピー・パレットの追加', async () => {
		await open('palettes');
		mocks.os.inputText.mockResolvedValue({ canceled: false, result: 'よく使う' });
		await press('b', 'rename');
		expect(mocks.os.inputText).toHaveBeenCalledWith({ title: i18n.ts.rename, default: '' });
		expect(prefer.s.emojiPalettes[1].name).toBe('よく使う');
		await press('a', 'copy');
		expect(mocks.copy).toHaveBeenCalledWith('👍 ❤️');
		root.querySelector<HTMLButtonElement>('[data-palette-new]')!.click();
		await settle();
		expect(prefer.s.emojiPalettes).toHaveLength(3);
		expect(prefer.s.emojiPalettes[2]).toMatchObject({ name: '', emojis: [] });
	});

	test('貼り付けは確認してから置き換え、キャンセルすると書かず、読めなければ確認も出さない', async () => {
		const readText = vi.fn(async () => '👍 :blob:');
		vi.stubGlobal('navigator', { ...window.navigator, clipboard: { readText } });
		await open('palettes');
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await press('b', 'paste');
		expect(mocks.os.confirm).toHaveBeenCalledWith({ type: 'warning', text: i18n.ts.overwriteContentConfirm });
		expect(prefer.s.emojiPalettes[1].emojis).toEqual(['🍮']);

		mocks.os.confirm.mockResolvedValue({ canceled: false });
		await press('b', 'paste');
		expect(prefer.s.emojiPalettes[1].emojis).toEqual(['👍', ':blob:']);

		mocks.os.confirm.mockClear();
		for (const text of ['', 'こんにちは']) {
			readText.mockResolvedValue(text);
			await press('b', 'paste');
			expect(mocks.os.confirm).not.toHaveBeenCalled();
			expect(prefer.s.emojiPalettes[1].emojis).toEqual(['👍', ':blob:']);
		}
	});

	test('使用中のパレットや、最後の 1 つを削除しても、使用先は「自動」に戻り、空のパレットが 1 つ残る', async () => {
		await prefer.commit('emojiPaletteForMain', 'a');
		await prefer.commit('emojiPaletteForReaction', 'b');
		await open('palettes');
		await press('a', 'delete');
		expect(mocks.os.popupMenu.mock.calls.at(-1)![0][0].text).toBe(i18n.ts.delete);
		chooseMenu();
		await settle();
		expect(prefer.s.emojiPalettes).toEqual([b]);
		expect([prefer.s.emojiPaletteForMain, prefer.s.emojiPaletteForReaction]).toEqual([null, 'b']);
		await press('b', 'delete');
		chooseMenu();
		await settle();
		expect(prefer.s.emojiPalettes).toHaveLength(1);
		expect(prefer.s.emojiPalettes[0]).toMatchObject({ name: '', emojis: [] });
		expect([prefer.s.emojiPaletteForMain, prefer.s.emojiPaletteForReaction]).toEqual([null, null]);
		expect(root.querySelectorAll('[data-palette]')).toHaveLength(1);
		// 1 つの変更なので、元に戻すと 2 つ目の削除の前に戻る
		await changer.notice.value!.undo!();
		expect(prefer.s.emojiPalettes).toEqual([b]);
		expect(prefer.s.emojiPaletteForReaction).toBe('b');
	});
});

describe('絵文字の追加辞書', () => {
	test('日本語・ひらがな・英語のスイッチが並ぶ', async () => {
		await open('emojiDict');
		const switches = [...root.querySelectorAll('[role="switch"]')];
		expect(switches.map(el => el.getAttribute('aria-label'))).toEqual(['ja', 'hira', 'en'].map(key => i18n.ts._hata._settingsHub._reaction._dictionary[key as 'ja']));
		expect(switches.map(el => el.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
	});
});
