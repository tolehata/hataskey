/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown, loadUiC: vi.fn(async () => {}) }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/settings/v-store.js', async importOriginal => ({ ...await importOriginal<typeof import('@/settings/v-store.js')>(), loadUiC: (...args: []) => holder.loadUiC(...args) }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { default: SetSearch } = await import('./SetSearch.vue');

const fixture = createPreferFixture();
const select = vi.fn<(def: SettingDef) => void>();
let change: ReturnType<typeof vi.fn<ReturnType<typeof createSettingChanger>['change']>>;
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	setActiveUi('default');
	select.mockClear();
	mount();
	// かなの読み替えの読み込みを待つ
	await vi.dynamicImportSettled();
	await settle();
});
afterEach(() => {
	unmount();
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

function mount(props: Record<string, unknown> = {}): void {
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(SetSearch, { onSelect: select, ...props }, { default: () => h('p', { 'data-idle': '' }) }) });
	const changer = createSettingChanger();
	change = vi.fn(changer.change);
	app.provide(settingChangerKey, { ...changer, change });
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 3));
const input = () => root.querySelector('input')!;
const rows = () => [...root.querySelectorAll<HTMLElement>('[data-hit]')];
const keys = () => rows().map(row => row.dataset.hit);
const row = (key: string) => root.querySelector<HTMLElement>(`[data-hit="${key}"]`)!;
const toggle = (key: string) => row(key).querySelector<HTMLButtonElement>('[role="switch"]');
const status = () => root.querySelector('[role="status"]')!.textContent!.trim();
const more = () => [...root.querySelectorAll('button')].find(button => button.textContent!.includes('すべての結果'));
const focused = () => window.document.activeElement;

async function type(text: string): Promise<void> {
	input().value = text;
	input().dispatchEvent(new InputEvent('input', { bubbles: true }));
	await settle();
}

/** 決めた字のあとで、data を変換している途中 */
async function compose(data: string, before = ''): Promise<void> {
	input().value = before + data;
	input().dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data }));
	await settle();
}

/** 変換を決める */
async function commit(): Promise<void> {
	input().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
	await settle();
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
	const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
	focused()!.dispatchEvent(ev);
	return ev;
}

test('開いたときに UI C のサーバーの値を読み込む', () => {
	expect(holder.loadUiC).toHaveBeenCalled();
});

describe('結果の一覧', () => {
	test('名前と場所を出し、スイッチは切り替え、選ぶ項目は今の値の名前を添える', async () => {
		expect(rows()).toHaveLength(0);
		expect(status()).toBe('');
		await type('新しいノート');
		expect(row('newNoteNotice').textContent).toContain('新しいノートの通知');
		expect(row('newNoteNotice').textContent).toContain('タイムラインとノート › タイムライン');
		expect(row('newNoteNotice').textContent).toContain('件数を表示');
		expect(toggle('newNoteNotice')).toBeNull();
		await type('新しいタブ');
		expect(toggle('imgNewTab')!.getAttribute('aria-checked')).toBe('false');
	});

	test('同じ名前の項目は、切り替えの読み上げの名前でも見分けられる', async () => {
		await type('リノート');
		const ids = toggle('btnRenote')!.getAttribute('aria-labelledby')!.split(' ');
		expect(ids.map(id => window.document.getElementById(id)!.textContent!.trim())).toEqual(['リノート', 'タイムラインとノート › ボタン']);
	});

	test('候補は 5 件まで。「すべての結果」でその場に全部を出し、続きの先頭へフォーカスを移す', async () => {
		await type('表示');
		expect(rows()).toHaveLength(5);
		const first = keys();
		const total = Number(more()!.textContent!.match(/\d+/)![0]);
		expect(total).toBeGreaterThan(5);
		expect(status()).toBe(`${total}件`);
		more()!.click();
		await settle();
		expect(rows()).toHaveLength(total);
		expect(keys().slice(0, 5)).toEqual(first);
		expect(more()).toBeUndefined();
		expect(rows()[5].contains(focused())).toBe(true);
		// 打ち直すと、候補に戻る
		await type('表');
		expect(rows()).toHaveLength(5);
	});

	test('5 件以下なら「すべての結果」を出さない', async () => {
		await type('キャット');
		expect(rows().length).toBeGreaterThan(0);
		expect(more()).toBeUndefined();
	});

	test('無ければ「一致する設定がありません」', async () => {
		await type('ありえない語');
		expect(rows()).toHaveLength(0);
		expect(status()).toBe('一致する設定がありません');
		await type('');
		expect(status()).toBe('');
	});
});

describe('その場の切り替え', () => {
	test('変更の受け口を通して変え、項目へは移らない', async () => {
		await type('新しいタブ');
		toggle('imgNewTab')!.click();
		await settle();
		expect(change.mock.calls).toEqual([[settingDefs.get('imgNewTab'), true]]);
		expect(toggle('imgNewTab')!.getAttribute('aria-checked')).toBe('true');
		expect(select).not.toHaveBeenCalled();
	});

	test('今は変えられない項目は切り替えられないが、押せば移れる', async () => {
		await type('引用');
		expect(toggle('btnQuote')!.disabled).toBe(false);
		toggle('separateQuote')!.click();
		await settle();
		expect(toggle('btnQuote')!.disabled).toBe(true);
		row('btnQuote').querySelector('button')!.click();
		expect(select).toHaveBeenCalledWith(settingDefs.get('btnQuote'));
	});

	test('閉じている中の項目は、親がオンになるまで切り替えられない。押せば移れる', async () => {
		await type('リノート');
		more()!.click();
		await settle();
		const parent = toggle('separateQuote')!, child = toggle('renoteConfirm')!;
		expect(child.disabled).toBe(false);
		parent.click();
		await settle();
		expect(child.disabled).toBe(true);
		child.click();
		expect(change).toHaveBeenCalledTimes(1);
		row('renoteConfirm').querySelector('button')!.click();
		expect(select).toHaveBeenCalledWith(settingDefs.get('renoteConfirm'));
		parent.click();
		await settle();
		expect(child.disabled).toBe(false);
	});

	test('切り替えで出す条件から外れても、候補から消えず、並びも変わらない', async () => {
		const self = settingDefs.get('imgNewTab')!, other = settingDefs.get('rawThumb')!;
		onTestFinished(() => { delete self.when; delete other.when; });
		self.when = () => self.store!.get() === false;
		other.when = () => self.store!.get() === false;
		await type('画像');
		more()!.click();
		await settle();
		const before = keys();
		expect(before).toContain('rawThumb');
		toggle('imgNewTab')!.click();
		await settle();
		expect(toggle('imgNewTab')!.getAttribute('aria-checked')).toBe('true');
		expect(keys()).toEqual(before);
	});
});

describe('キーの操作', () => {
	beforeEach(() => input().focus());

	test('Enter は先頭の候補へ移る。候補が無ければ何もしない', async () => {
		press('Enter');
		await type('ありえない語');
		press('Enter');
		expect(select).not.toHaveBeenCalled();
		await type('リノート');
		press('Enter');
		expect(select.mock.calls).toEqual([[settingDefs.get('collapseRenote')]]);
	});

	test('日本語の変換中の Enter・Esc・上下キーでは何もしない', async () => {
		await type('リノート');
		// Safari は、変換を決めた Enter の isComposing が false で、keyCode だけが 229 になる
		for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
			for (const key of ['Enter', 'Escape', 'ArrowDown', 'ArrowUp']) expect(press(key, init).defaultPrevented, key).toBe(false);
		}
		expect(select).not.toHaveBeenCalled();
		expect(focused()).toBe(input());
		expect(input().value).toBe('リノート');
	});

	test('上下キーで候補を選ぶ。先頭から上へは入力欄に戻る', async () => {
		await type('表示');
		expect(press('ArrowDown').defaultPrevented).toBe(true);
		expect(rows()[0].contains(focused())).toBe(true);
		press('ArrowDown');
		expect(rows()[1].contains(focused())).toBe(true);
		for (let i = 0; i < 9; i++) press('ArrowDown');
		expect(focused()).toBe(more());
		press('ArrowUp');
		expect(rows()[4].contains(focused())).toBe(true);
		for (let i = 0; i < 5; i++) press('ArrowUp');
		expect(focused()).toBe(input());
	});

	test('切り替えのボタンからも、上下キーで隣の候補へ動ける。Enter はそのボタンのまま', async () => {
		await type('リノート');
		toggle('btnRenote')!.focus();
		press('Enter');
		expect(select).not.toHaveBeenCalled();
		press('ArrowUp');
		expect(row('collapseRenote').contains(focused())).toBe(true);
	});

	test('候補にいるときに字を打つと、入力欄に戻る', async () => {
		await type('リノート');
		press('ArrowDown');
		press(' ');
		expect(focused()).not.toBe(input());
		press('d', { ctrlKey: true });
		expect(focused()).not.toBe(input());
		press('d');
		expect(focused()).toBe(input());
	});

	test('Esc で入力を消す。空なら何もしない', async () => {
		await type('リノート');
		press('ArrowDown');
		expect(press('Escape').defaultPrevented).toBe(true);
		await nextTick();
		expect(input().value).toBe('');
		expect(rows()).toHaveLength(0);
		expect(focused()).toBe(input());
		expect(press('Escape').defaultPrevented).toBe(false);
	});
});

describe('日本語の入力', () => {
	test('変換の途中の、かなや漢字に続く、まだかなになっていない字は除いて探す', async () => {
		for (const [text, sought] of [['りのーt', 'りのー'], ['リノートs', 'リノート'], ['りのーとｓ', 'りのーと'], ['画像n', '画像']]) {
			await type(sought);
			const found = keys();
			expect(found.length, text).toBeGreaterThan(0);
			await compose(text);
			expect(keys(), text).toEqual(found);
		}
	});

	test('英字だけの字と、空白のあとの英字は、変換の途中でもそのまま探す', async () => {
		for (const text of ['mfc', 'ｍｆｃ', 'MFC', '表示 mfc']) {
			await type(text);
			const found = keys();
			expect(found, text).toContain('advancedMfm');
			await type('');
			await compose(text);
			expect(keys(), text).toEqual(found);
		}
		// 当たる物が無い英字でも、決めれば、無いと分かる
		await compose('zzz');
		expect(status()).toBe('');
		await commit();
		expect(status()).toBe('一致する設定がありません');
	});

	test('決めた英字のあとで変換を始めても、その英字は消えない', async () => {
		await compose('ひょうじ', 'MFC ');
		expect(keys()).toEqual([]);
		await compose('表示', 'MFC ');
		expect(keys()).toContain('advancedMfm');
		expect(keys()).not.toContain('gap');
		// かなに続く英字でも、先に決めた分は残す。「表示」だけの候補には戻らない
		await compose('t', '表示MFC');
		expect(keys()).toEqual([]);
	});

	test('変換の途中は、1 件も無くても「一致する設定がありません」を出さず、決めたら出す', async () => {
		await compose('ありえない語');
		expect(rows()).toHaveLength(0);
		expect(status()).toBe('');
		await commit();
		expect(status()).toBe('一致する設定がありません');
		// 続けて変換を始めると、また消える
		await compose('の', 'ありえない語');
		expect(status()).toBe('');
	});

	/** かなの読み替えをまだ読み込んでいない欄を描く。返した関数で、読み込みが終わる */
	async function mountUnloaded(): Promise<() => void> {
		unmount();
		vi.resetModules();
		let loaded = () => {};
		const loading = new Promise<void>(resolve => { loaded = resolve; });
		vi.doMock('wanakana', async importOriginal => {
			await loading;
			return await importOriginal();
		});
		onTestFinished(() => { vi.doUnmock('wanakana'); });
		const fresh = await import('./SetSearch.vue');
		const { settingChangerKey: key, createSettingChanger: create } = await import('@/settings/change.js');
		const { setActiveUi: setUi } = await import('@/utility/active-ui.js');
		setUi('default');
		root = window.document.createElement('div');
		window.document.body.append(root);
		const app = createApp({ render: () => h(fresh.default, { onSelect: select }) });
		app.provide(key, create());
		app.mount(root);
		unmount = () => {
			app.unmount();
			root.remove();
		};
		return loaded;
	}

	test('かなの読み替えを読み込む前に打った字も、終わると結果に反映する', async () => {
		const loaded = await mountUnloaded();
		await type('りのーと');
		expect(rows()).toHaveLength(0);
		loaded();
		await vi.waitFor(() => expect(keys()).toContain('btnRenote'));
	});

	test('読み込む前に「すべての結果」を出していても、全部を出したまま結果を入れ直し、フォーカスを失わない', async () => {
		await type('の');
		more()!.click();
		await settle();
		const expected = keys();
		const loaded = await mountUnloaded();
		await type('の');
		more()!.click();
		await settle();
		const before = keys();
		expect(before.length).toBeGreaterThan(5);
		expect(before.length).toBeLessThan(expected.length);
		const at = focused();
		expect(rows()[5].contains(at)).toBe(true);
		loaded();
		await vi.waitFor(() => expect(keys()).toEqual(expected));
		await settle();
		expect(more()).toBeUndefined();
		expect(focused()).toBe(at);
	});

	test('読み込みのあとで、フォーカスのある所が無くなったら、入力欄へ移す', async () => {
		const loaded = await mountUnloaded();
		const { settingDefs: defs } = await import('@/settings/catalog.js');
		await type('リノート');
		rows()[0].querySelector('button')!.focus();
		const key = keys()[0]!;
		defs.get(key)!.when = () => false;
		loaded();
		await vi.waitFor(() => expect(keys()).not.toContain(key));
		await settle();
		expect(focused()).toBe(input());
	});
});

describe('HATabo に送る', () => {
	const send = vi.fn<(text: string) => void>();
	beforeEach(async () => {
		send.mockClear();
		unmount();
		mount({ hatabo: true, onSend: send });
		await settle();
		input().focus();
	});

	test('Enter on the field sends to HATabo, Enter on a hit selects it', async () => {
		await type('  リノート ');
		expect(press('Enter').defaultPrevented).toBe(true);
		expect(send.mock.calls).toEqual([['リノート']]);
		expect(select).not.toHaveBeenCalled();
		// 候補へ移ってからの Enter は、その行のボタンのもの
		press('ArrowDown');
		expect(press('Enter').defaultPrevented).toBe(false);
		expect(send).toHaveBeenCalledTimes(1);
		// 送るボタンも同じ
		input().focus();
		root.querySelector<HTMLButtonElement>('button[aria-label="送信"]')!.click();
		expect(send).toHaveBeenCalledTimes(2);
		// 空のまま送らない
		await type(' ');
		press('Enter');
		expect(send).toHaveBeenCalledTimes(2);
	});

	test('スマホでは案内を短くし、依頼できることは読み上げに残す', async () => {
		unmount();
		const media = window.matchMedia('(max-width: 699px)');
		vi.spyOn(window, 'matchMedia').mockReturnValue(media);
		Object.defineProperty(media, 'matches', { configurable: true, value: true });
		mount({ hatabo: true });
		expect(input().placeholder).toBe('設定を検索…');
		expect(input().getAttribute('aria-label')).toBe('設定を検索、または HATabo に依頼');
		Object.defineProperty(media, 'matches', { configurable: true, value: false });
		media.dispatchEvent(new Event('change'));
		await nextTick();
		expect(input().placeholder).toBe('設定を検索、または変更を依頼');
	});

	test('no hits say that sending asks HATabo', async () => {
		expect(input().placeholder).toBe('設定を検索、または変更を依頼');
		expect(input().getAttribute('aria-label')).toBe('設定を検索、または HATabo に依頼');
		expect(input().getAttribute('enterkeyhint')).toBe('send');
		await type('ありえない語');
		expect(status()).toBe('送信すると、HATabo に依頼できます');
		unmount();
		mount();
		await settle();
		await type('ありえない語');
		expect(status()).toBe('一致する設定がありません');
		expect(root.querySelector('button[aria-label="送信"]')).toBeNull();
	});

	test('with HATabo the field is the HATabo card: the face, the field and a round send button beside it, with no examples', async () => {
		expect(root.querySelector('[data-hub-face] [data-app="hatabo"]')).not.toBeNull();
		expect(root.querySelector('.ti-search')).toBeNull();
		const sendButton = root.querySelector<HTMLButtonElement>('button[aria-label="送信"]')!;
		expect(input().closest('[data-hub-pill]')).not.toBeNull();
		expect(sendButton.closest('[data-hub-pill]')).toBeNull();
		expect(sendButton.querySelector('i')!.className).toBe('ti ti-arrow-up');
		expect(root.textContent).not.toContain('すりガラス効果をオンにして');
		unmount();
		mount();
		await settle();
		expect(root.querySelector('.ti-search')).not.toBeNull();
		expect(root.querySelector('[data-hub-face]')).toBeNull();
		expect(root.querySelector('button[aria-label="HATabo について"]')).toBeNull();
	});

	test('the note that HATabo is not AI waits behind the i button, which turns into × while open', async () => {
		const about = () => root.querySelector<HTMLButtonElement>('button[aria-label="HATabo について"]')!;
		const note = () => root.querySelector<HTMLElement>(`#${about().getAttribute('aria-controls')}`);
		expect(about().getAttribute('aria-expanded')).toBe('false');
		// 閉じている間は、無い注記を指さない
		expect(about().hasAttribute('aria-controls')).toBe(false);
		expect(about().querySelector('i')!.className).toBe('ti ti-info-circle');
		expect(root.textContent).not.toContain('AIではありません');
		about().click();
		await nextTick();
		expect(about().getAttribute('aria-expanded')).toBe('true');
		expect(about().querySelector('i')!.className).toBe('ti ti-x');
		expect(note()!.textContent).toBe('AIではありません。決まった操作だけできます。');
		expect(note()!.id).toBe(about().getAttribute('aria-controls'));
		// Esc で閉じ、ボタンにとどまる。板などは閉じない
		about().focus();
		const esc = press('Escape');
		await nextTick();
		expect(esc.defaultPrevented).toBe(true);
		expect(note()).toBeNull();
		expect(focused()).toBe(about());
		// 外を押しても閉じる
		about().click();
		await nextTick();
		window.document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await nextTick();
		expect(note()).toBeNull();
	});

	test('Esc on the open note closes only the note, even though the hub listens for Esc first on the document', async () => {
		// 設定画面（use-hub-keys）は document の capture で Esc を受け、板を閉じる。注記はそれより先に受ける
		const hub = vi.fn();
		window.document.addEventListener('keydown', hub, true);
		onTestFinished(() => window.document.removeEventListener('keydown', hub, true));
		const about = () => root.querySelector<HTMLButtonElement>('button[aria-label="HATabo について"]')!;
		const open = async () => {
			about().click();
			await nextTick();
			expect(about().getAttribute('aria-expanded')).toBe('true');
		};
		await open();
		about().focus();
		press('Escape', { isComposing: true });
		await nextTick();
		expect(about().getAttribute('aria-expanded')).toBe('true');
		hub.mockClear();
		expect(press('Escape').defaultPrevented).toBe(true);
		await nextTick();
		expect(about().getAttribute('aria-expanded')).toBe('false');
		expect(hub).not.toHaveBeenCalled();
		// 注記の字を押して焦点が本文に移っていても、注記だけを閉じる
		await open();
		(window.document.activeElement as HTMLElement | null)?.blur();
		press('Escape');
		await nextTick();
		expect(about().getAttribute('aria-expanded')).toBe('false');
		expect(hub).not.toHaveBeenCalled();
		// 閉じたあとの Esc は、今までどおり設定画面に渡す
		press('Escape');
		expect(hub).toHaveBeenCalledTimes(1);
	});

	test('the idle slot shows only while the field is empty', async () => {
		const idle = () => root.querySelector<HTMLElement>('[data-idle]')!.parentElement!;
		expect(idle().style.display).toBe('');
		await type('リノート');
		expect(idle().style.display).toBe('none');
		await type('');
		expect(idle().style.display).toBe('');
	});
});
