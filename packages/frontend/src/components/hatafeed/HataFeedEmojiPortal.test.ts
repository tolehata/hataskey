/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

const me = vi.hoisted(() => ({ value: { id: 'me', isAdmin: true } as Record<string, unknown>, moderator: true }));
vi.mock('@/i.js', () => ({ get $i() { return me.value; }, get iAmModerator() { return me.moderator; } }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _emojiTerms: text, _emojiChangeWizard: text, _emojiApprove: text, _notificationGroup: text } } }, tsx: { _hata: { _hatafeed: { _shared: {}, _notificationGroup: {} } } } } };
})().i18n));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItemAsJson: () => null, setItemAsJson: () => {} } }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => `proxy:${url}` }));
const clipboard = vi.hoisted(() => ({ copy: vi.fn() }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: clipboard.copy }));
vi.mock('@/custom-emojis.js', async () => { const { ref } = await import('vue'); return { customEmojisMap: new Map(), customEmojis: ref([{ name: 'a', url: 'https://example.invalid/a.png' }, { name: 'nsfw', url: 'https://example.invalid/nsfw.png', isSensitive: true }]) }; });
vi.mock('@/preferences.js', () => ({ prefer: { r: { animation: { value: true } } } }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: router.push } }));
const os = vi.hoisted(() => ({ selectRole: vi.fn() }));
vi.mock('@/os.js', () => os);
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
const ui = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: ui.notify }));
const pickers = vi.hoisted(() => ({ drive: vi.fn() }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => ({ selectDriveFiles: pickers.drive }) }));
vi.mock('@/components/HfAvatar.vue', () => ({ default: { template: '<span data-avatar/>' } }));
vi.mock('@/components/hatagoes/HataAppMark.vue', () => ({ default: { template: '<i/>' } }));

import HataFeedCreateMenu from './HataFeedCreateMenu.vue';
import HataFeedEmojiDesk from './HataFeedEmojiDesk.vue';
import HataFeedEmojiMovedGate from './HataFeedEmojiMovedGate.vue';
import HataFeedEmojiPortalPanel from './HataFeedEmojiPortalPanel.vue';

const emoji = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, host: null, publicUrl: `https://example.invalid/${id}.png`, originalUrl: '', uri: null, type: 'image/png', aliases: ['たぐ'], category: 'きもち', license: '自作', localOnly: false, isSensitive: false, updatedAt: '2026-11-20T00:00:00.000Z', roleIdsThatCanBeUsedThisEmojiAsReaction: [], ...extra });

let local: ReturnType<typeof emoji>[];
let cleanup: (() => void)[] = [];
let failList = false;

beforeEach(() => {
	me.value = { id: 'me', isAdmin: true, policies: {} };
	me.moderator = true;
	failList = false;
	local = [emoji('wave'), emoji('nod', { license: null, isSensitive: true }), emoji('hmm', { category: null })];
	for (const mock of [ui.notify, clipboard.copy, router.push, os.selectRole, pickers.drive]) mock.mockReset();
	window.HTMLElement.prototype.scrollTo = vi.fn() as never;
	window.HTMLElement.prototype.scrollIntoView = vi.fn() as never;
	api.call.mockReset().mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		switch (endpoint) {
			case 'v2/admin/emoji/list':
				if (failList) throw new Error('x');
				return (params.query as { hostType: string }).hostType === 'remote' ? { emojis: [], count: 0, allCount: 99, allPages: 1 } : { emojis: local.map(item => ({ ...item })), count: local.length, allCount: local.length, allPages: 1 };
			case 'admin/emoji/list-remote': return [{ id: 'r1', name: 'yatta', host: 'social.example', url: 'https://social.example/y.png', category: null, aliases: [], license: 'CC0' }, { id: 'r2', name: 'wave', host: 'social.example', url: 'https://social.example/w.png', category: null, aliases: [], license: null }];
			case 'hata/emoji-portal/remote-hosts': return [{ host: 'social.example', count: 2 }];
			case 'hata/emoji-portal/import': return (params.items as { key: string }[]).map(item => ({ key: item.key, ok: true, emojiId: 'n', error: null }));
			case 'admin/show-moderation-logs': return [];
			case 'hata/feedback/emoji-reviews': return { reviews: [], counts: { approved: 0, held: 0, rejected: 0 }, reviewers: [], queue: { add: {}, change: {} } };
			case 'hata/feedback/emoji-requests': case 'hata/feedback/emoji-change-requests': case 'hata/feedback/emoji-categories': return [];
			default: return {};
		}
	});
});
afterEach(() => { for (const run of cleanup) run(); cleanup = []; window.document.body.innerHTML = ''; });

async function flush() { for (let i = 0; i < 24; i++) { await Promise.resolve(); await nextTick(); } }

function mountWith(component: ReturnType<typeof defineComponent>) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp(component);
	app.component('MkTime', { render: () => h('time') });
	app.component('MkUserName', { render: () => h('span') });
	app.component('PageWithHeader', { setup: (_props, { slots }) => () => h('div', { 'data-page': '' }, slots.default?.()) });
	app.mount(target);
	cleanup.push(() => { app.unmount(); target.remove(); });
	return target;
}

async function desk(options: { isStaff?: boolean; canManage?: boolean; view?: 'own' | 'review' | 'portal'; compact?: boolean } = {}) {
	const overlay = window.document.createElement('div');
	window.document.body.append(overlay);
	const events: [string, ...unknown[]][] = [];
	const state = reactive({ view: options.view ?? 'portal' });
	const target = mountWith(defineComponent({ setup: () => () => h(HataFeedEmojiDesk, {
		isStaff: options.isStaff ?? true, canManage: options.canManage ?? true, active: true, view: state.view as never, kind: 'add', quota: null, compact: options.compact ?? false, overlay,
		onView: (view: 'own' | 'review' | 'portal') => { state.view = view; events.push(['view', view]); }, onRequest: () => events.push(['request']), onImportRemote: (list: { id: string }[]) => events.push(['importRemote', list.map(item => item.id)]), onPortalChanged: () => events.push(['portalChanged']),
	}) }));
	await flush();
	return { target, overlay, events, state };
}

async function phone() {
	const overlay = window.document.createElement('div');
	window.document.body.append(overlay);
	const events: [string, ...unknown[]][] = [];
	const target = mountWith(defineComponent({ setup: () => () => h(HataFeedEmojiPortalPanel, { overlay, onClose: () => events.push(['close']), onAdd: () => events.push(['add']), onImportRemote: (list: { id: string }[]) => events.push(['importRemote', list.map(item => item.id)]), onChanged: () => events.push(['changed']) }) }));
	await flush();
	return { target, overlay, events, sheet: () => overlay.querySelector<HTMLElement>('[data-open="true"]') };
}

const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === text || el.getAttribute('aria-label') === text)!;
const screens = (root: ParentNode) => [...root.querySelectorAll('[aria-label="絵文字の画面"] button, [role="tablist"] button')].map(el => el.getAttribute('aria-label'));
const calls = (endpoint: string) => api.call.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params as Record<string, unknown>);
const localLoads = () => calls('v2/admin/emoji/list').filter(params => (params.query as { hostType: string }).hostType === 'local');

async function click(element: HTMLElement) { element.click(); await flush(); }

async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
	element.value = value;
	element.dispatchEvent(new Event('input', { bubbles: true }));
	await flush();
}

describe('絵文字のタブの出し分け', () => {
	test('利用者には切り替えを出さない。モデレーターは審査、権限がある人はポータル', async () => {
		expect(screens((await desk({ isStaff: false, canManage: false, view: 'own' })).target)).not.toContain('カスタム絵文字ポータル');
		const moderator = screens((await desk({ isStaff: true, canManage: false, view: 'own' })).target);
		expect(moderator.some(label => label?.startsWith('審査'))).toBe(true);
		expect(moderator).not.toContain('カスタム絵文字ポータル');
		const manager = screens((await desk({ isStaff: false, canManage: true, view: 'own' })).target);
		expect(manager).toContain('カスタム絵文字ポータル');
		expect(manager.some(label => label?.startsWith('審査'))).toBe(false);
	});

	test('ポータルは、開くまで読まない。権限が無ければ、view が portal でも読まない', async () => {
		const { target, state } = await desk({ view: 'own' });
		expect(calls('v2/admin/emoji/list')).toEqual([]);
		await click(button(target, 'カスタム絵文字ポータル'));
		expect(state.view).toBe('portal');
		expect(localLoads().length).toBe(1);
		// リモートのタブには、全部の数を出す
		expect(target.querySelector('[aria-label="絵文字の種類"] [aria-label="リモート"]')?.textContent).toContain('99');
		api.call.mockClear();
		await desk({ canManage: false, view: 'portal' });
		expect(calls('v2/admin/emoji/list')).toEqual([]);
	});

	test('自分の申請のボタンも、権限がある人には「絵文字を追加」', async () => {
		const { target, events } = await desk({ view: 'own' });
		await click(button(target, '絵文字を追加'));
		expect(events).toEqual([['request']]);
		expect(button(target, '絵文字を申請')).toBeUndefined();
		// 陽性対照
		expect(button((await desk({ canManage: false, view: 'own' })).target, '絵文字を申請')).not.toBeUndefined();
	});
});

describe('ポータル（PC）', () => {
	test('左にしぼり込み、中に一覧、右に最初の1件', async () => {
		const { target, events } = await desk();
		const tiles = () => [...target.querySelectorAll('[aria-label="絵文字の一覧"] img')].map(el => el.getAttribute('src'));
		expect(tiles()).toEqual(['https://example.invalid/wave.png', 'https://example.invalid/nod.png', 'https://example.invalid/hmm.png']);
		expect(target.querySelector('[aria-label="編集"] h2')?.textContent).toBe(':wave:');
		expect(target.querySelector('[role="status"]')?.textContent).toContain('3 / 3');
		const side = target.querySelector<HTMLElement>('[aria-label="しぼり込み"]')!;
		await click([...side.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('出典なし'))!);
		expect(tiles()).toEqual(['https://example.invalid/nod.png']);
		expect(events).toEqual([]);
	});

	test('カテゴリが多いときは、初めは上の5つだけ。↓ で開き、選んだものはたたんでも見える', async () => {
		local = ['い', 'ろ', 'は', 'に', 'ほ', 'へ', 'と'].map((category, index) => emoji(`x${index}`, { category }));
		const { target } = await desk();
		const group = target.querySelector<HTMLElement>('[role="group"][aria-label="カテゴリ"]')!;
		const shown = () => [...group.querySelectorAll<HTMLElement>('.hfp-item')].filter(el => !el.closest('[inert]')).map(el => el.textContent);
		const all = () => [...group.querySelectorAll('.hfp-item')].length;
		const more = () => group.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
		// すべて＋7つ＋カテゴリなし
		expect(all()).toBe(9);
		expect(shown()).toEqual(['すべて7', 'い1', 'と1', 'に1', 'は1']);
		expect([more().getAttribute('aria-expanded'), more().textContent, more().getAttribute('aria-label')]).toEqual(['false', 'あと4件', 'カテゴリをすべて表示（あと4件）']);
		await click(more());
		expect(shown()).toEqual(['すべて7', 'い1', 'と1', 'に1', 'は1', 'へ1', 'ほ1', 'ろ1', 'カテゴリなし0']);
		expect([more().getAttribute('aria-expanded'), more().textContent]).toEqual(['true', '折りたたむ']);
		await click([...group.querySelectorAll<HTMLElement>('.hfp-item')].find(el => el.textContent === 'ほ1')!);
		expect(target.querySelector('[role="status"]')?.textContent).toContain('1 / 7');
		// 開いているあいだも、二重に出さない
		expect(all()).toBe(9);
		await click(more());
		expect(shown()).toEqual(['すべて7', 'い1', 'と1', 'に1', 'は1', 'ほ1']);
		// 二重に出さない
		expect(all()).toBe(9);
		expect(more().textContent).toBe('あと3件');
	});

	test('カテゴリを探せる。当てはまるものを全部見せ、「すべて」は先頭に残す', async () => {
		local = ['たべもの', 'たべもの(冬)', 'ＡＢＣ', 'どうぶつ', 'きもち', 'ことば', 'きせつ'].map((category, index) => emoji(`x${index}`, { category }));
		const { target } = await desk();
		const group = () => target.querySelector<HTMLElement>('[role="group"][aria-label="カテゴリ"]')!;
		const shown = () => [...group().querySelectorAll<HTMLElement>('.hfp-item')].filter(el => !el.closest('[inert]')).map(el => el.textContent);
		const input = target.querySelector<HTMLInputElement>('input[aria-label="カテゴリを探す"]')!;
		expect(shown().length).toBe(5);
		await type(input, 'たべ');
		expect(shown()).toEqual(['すべて7', 'たべもの1', 'たべもの(冬)1']);
		expect(group().querySelector('button[aria-expanded]')).toBeNull();
		// 全角・半角と大文字・小文字は区別しない
		await type(input, 'abc');
		expect(shown()).toEqual(['すべて7', 'ＡＢＣ1']);
		await type(input, 'き');
		expect(shown()).toEqual(['すべて7', 'きせつ1', 'きもち1']);
		await click([...group().querySelectorAll<HTMLElement>('.hfp-item')][2]);
		expect([...target.querySelectorAll('[role="status"]')].some(el => el.textContent?.includes('1 / 7'))).toBe(true);
		await type(input, 'なし');
		expect(shown()).toEqual(['すべて7', 'カテゴリなし0']);
		await type(input, 'ぜんぜんない');
		expect(shown()).toEqual(['すべて7']);
		expect(target.querySelector('section[aria-label="しぼり込み"]')?.textContent).toContain('見つかりませんでした');
		// 消すと元どおり、たたんだ状態
		await type(input, '');
		expect(shown()).toEqual(['すべて7', 'ＡＢＣ1', 'きせつ1', 'きもち1', 'ことば1']);
		expect(target.querySelector('section[aria-label="しぼり込み"]')?.textContent).not.toContain('見つかりませんでした');
	});

	test('探して当てはまるものが多くても、たたまずに全部見せる', async () => {
		local = Array.from({ length: 9 }, (_, index) => emoji(`x${index}`, { category: index < 8 ? `か${index}` : 'ほか' }));
		const { target } = await desk();
		const group = () => target.querySelector<HTMLElement>('[role="group"][aria-label="カテゴリ"]')!;
		await type(target.querySelector<HTMLInputElement>('input[aria-label="カテゴリを探す"]')!, 'か');
		// すべて・か0〜か7・ほか・カテゴリなし（「カ」は別の字なので当てはまらない）
		expect([...group().querySelectorAll<HTMLElement>('.hfp-item')].filter(el => !el.closest('[inert]')).map(el => el.textContent)).toEqual(['すべて9', 'か01', 'か11', 'か21', 'か31', 'か41', 'か51', 'か61', 'か71', 'ほか1']);
		expect(group().querySelector('button[aria-expanded]')).toBeNull();
	});

	test('カテゴリが少ないときは、たたまない。探す欄も出さない', async () => {
		local = ['い', 'ろ', 'は', 'に'].map((category, index) => emoji(`x${index}`, { category }));
		const { target } = await desk();
		const group = target.querySelector<HTMLElement>('[role="group"][aria-label="カテゴリ"]')!;
		expect(group.querySelectorAll('.hfp-item').length).toBe(6);
		expect(group.querySelector('button[aria-expanded]')).toBeNull();
		expect(target.querySelector('input[aria-label="カテゴリを探す"]')).toBeNull();
	});

	test('リモートのサーバーも同じ。探しているあいだは全部見せる', async () => {
		vi.useFakeTimers();
		const before = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: unknown) => endpoint === 'hata/emoji-portal/remote-hosts' ? Array.from({ length: 12 }, (_, index) => ({ host: `s${index}.example`, count: 12 - index })) : before(endpoint, params));
		const { target } = await desk();
		await click(target.querySelector<HTMLElement>('[aria-label="絵文字の種類"] [aria-label="リモート"]')!);
		const group = () => target.querySelector<HTMLElement>('[role="group"][aria-label="サーバー"]')!;
		const shown = () => [...group().querySelectorAll<HTMLElement>('.hfp-item')].filter(el => !el.closest('[inert]')).length;
		expect(shown()).toBe(5);
		expect(group().querySelector('button[aria-expanded]')?.textContent).toBe('あと8件');
		await click([...group().querySelectorAll<HTMLElement>('.hfp-item')][1]);
		await vi.advanceTimersByTimeAsync(10);
		expect(calls('admin/emoji/list-remote').at(-1)).toMatchObject({ host: 's0.example' });
		await click([...group().querySelectorAll<HTMLElement>('.hfp-item')][0]);
		await vi.advanceTimersByTimeAsync(10);
		expect(calls('admin/emoji/list-remote').at(-1)).toMatchObject({ host: null });
		await type(target.querySelector<HTMLInputElement>('input[aria-label="サーバーを探す"]')!, 's');
		await vi.advanceTimersByTimeAsync(400);
		await flush();
		expect(shown()).toBe(13);
		expect(group().querySelector('button[aria-expanded]')).toBeNull();
		vi.useRealTimers();
	});

	test('1件を直して保存。誤りがあるあいだは保存できない', async () => {
		const { target, events } = await desk();
		const edit = target.querySelector<HTMLElement>('[aria-label="編集"]')!;
		expect(button(edit, '保存').disabled).toBe(true);
		const name = edit.querySelector<HTMLInputElement>('.hfp-name input')!;
		await type(name, 'nod');
		expect(edit.textContent).toContain('同じ名前の絵文字があります');
		expect(button(edit, '保存').disabled).toBe(true);
		await type(name, 'wave2');
		await type(edit.querySelector('textarea')!, '出典');
		await click(button(edit, '保存'));
		expect(calls('admin/emoji/update')).toEqual([{ id: 'wave', name: 'wave2', license: '出典' }]);
		expect(events).toContainEqual(['portalChanged']);
		expect(target.querySelector('[aria-label="編集"] h2')?.textContent).toBe(':wave2:');
	});

	test('画像の差し替え・URL のコピー', async () => {
		const { target } = await desk();
		pickers.drive.mockResolvedValueOnce([]);
		await click(button(target, '画像を差し替え'));
		expect(calls('admin/emoji/update')).toEqual([]);
		pickers.drive.mockResolvedValueOnce([{ id: 'f1' }]);
		await click(button(target, '画像を差し替え'));
		expect(calls('admin/emoji/update')).toEqual([{ id: 'wave', fileId: 'f1' }]);
		await click(button(target, 'URL をコピー'));
		expect(clipboard.copy).toHaveBeenCalledWith('https://example.invalid/wave.png');
	});

	test('削除は確認してから。キャンセルなら何もしない', async () => {
		const { target, overlay } = await desk();
		await click(button(target.querySelector('[aria-label="編集"]')!, '削除'));
		const dialog = () => overlay.querySelector<HTMLElement>('[role="alertdialog"]');
		expect(dialog()?.textContent).toContain(':wave: を削除しますか？');
		expect(calls('admin/emoji/delete-bulk')).toEqual([]);
		await click(button(dialog()!, 'キャンセル'));
		expect(dialog()).toBeNull();
		await click(button(target.querySelector('[aria-label="編集"]')!, '削除'));
		await click(button(dialog()!, '削除する'));
		expect(calls('admin/emoji/delete-bulk')).toEqual([{ ids: ['wave'] }]);
		expect(dialog()).toBeNull();
		// 次の1件を開く
		expect(target.querySelector('[aria-label="編集"] h2')?.textContent).toBe(':nod:');
	});

	test('選ぶと、右がまとめて編集になる', async () => {
		const { target } = await desk();
		await click(button(target, ':wave: を選ぶ'));
		await click(button(target, ':nod: を選ぶ'));
		const edit = target.querySelector<HTMLElement>('[aria-label="編集"]')!;
		expect(edit.querySelector('h2')?.textContent).toBe('2 件をまとめて編集');
		expect(button(edit, 'まとめて変更').disabled).toBe(true);
		await click([...edit.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent === 'オン')!);
		await click(button(edit, 'まとめて変更'));
		expect(calls('admin/emoji/update')).toEqual([{ id: 'wave', isSensitive: true }, { id: 'nod', isSensitive: true }]);
		expect(edit.querySelector('h2')?.textContent).toBe(':wave:');
	});

	test('表：その場で直し、下の帯でまとめて保存。左右の列はたたむ', async () => {
		const { target } = await desk();
		await click(button(target, '表'));
		const table = target.querySelector<HTMLElement>('[role="table"]')!;
		expect(table.querySelectorAll('[role="row"]').length).toBe(4);
		expect(target.querySelector('[aria-label="しぼり込み"]')?.hasAttribute('inert')).toBe(true);
		expect(target.querySelector('[aria-label="編集"]')?.hasAttribute('inert')).toBe(true);
		const cells = [...table.querySelectorAll<HTMLInputElement>('input[aria-label="作者・出典・利用条件"]')];
		await type(cells[0], 'A');
		await type(cells[1], 'B');
		expect(target.textContent).toContain('変更 2 件');
		expect(cells[0].hasAttribute('data-changed')).toBe(true);
		await click(button(target, '保存'));
		expect(calls('admin/emoji/update')).toEqual([{ id: 'wave', license: 'A' }, { id: 'nod', license: 'B' }]);
		expect(target.textContent).not.toContain('変更 2 件');
		// 選ぶと帯。まとめて編集でグリッドに戻る
		await click(button(table, ':hmm: を選ぶ'));
		await click(button(target.querySelector('[role="toolbar"]')!, 'まとめて編集'));
		expect(target.querySelector('[role="table"]')).toBeNull();
		expect(target.querySelector('[aria-label="編集"] h2')?.textContent).toBe('1 件をまとめて編集');
	});

	test('リモート：出典と名前を確かめて追加。選んだものは表へ', async () => {
		const { target, events } = await desk();
		await click(target.querySelector<HTMLElement>('[aria-label="絵文字の種類"] [aria-label="リモート"]')!);
		expect([...target.querySelectorAll('[aria-label="絵文字の一覧"] img')].map(el => el.getAttribute('src'))).toEqual(['proxy:https://social.example/y.png', 'proxy:https://social.example/w.png']);
		expect(target.textContent).toContain('同名あり');
		const edit = target.querySelector<HTMLElement>('[aria-label="編集"]')!;
		expect(edit.querySelector('h2')?.textContent).toBe(':yatta:');
		await click(button(edit, 'このサーバーに追加'));
		expect(calls('hata/emoji-portal/import').length).toBe(1);
		expect(edit.textContent).toContain('追加済み');
		expect(button(edit, 'カスタム絵文字で見る')).not.toBeUndefined();
		// 同じ名前・出典なしのものは追加できない。候補を押すと名前が直る
		await click(button(target.querySelector('[aria-label="絵文字の一覧"]')!, ':wave:（social.example）'));
		expect(button(edit, 'このサーバーに追加').disabled).toBe(true);
		expect(edit.textContent).toContain('確認が必要');
		await click(button(edit, ':wave_social: にする'));
		expect(button(edit, 'このサーバーに追加').disabled).toBe(true);
		await type(edit.querySelector('textarea')!, '作者に確認');
		expect(button(edit, 'このサーバーに追加').disabled).toBe(false);
		await click(button(target, ':wave: を選ぶ'));
		await click(button(edit, '表で確認して追加'));
		expect(events).toContainEqual(['importRemote', ['r2']]);
	});

	test('上の帯：絵文字を追加・書き出し・操作の記録', async () => {
		const { target, events } = await desk();
		await click(button(target, '絵文字を追加'));
		expect(events).toContainEqual(['request']);
		await click(button(target, 'ZIP で書き出し'));
		expect(calls('export-custom-emojis')).toEqual([{}]);
		expect(target.querySelector('aside[aria-label="操作の記録"]')).toBeNull();
		await click(button(target, '操作の記録'));
		expect(target.querySelector('aside[aria-label="操作の記録"]')?.textContent).toContain('記録はありません');
		expect(calls('admin/show-moderation-logs').length).toBe(3);
		await click(button(target.querySelector('aside[aria-label="操作の記録"]')!, '閉じる'));
		expect(target.querySelector('aside[aria-label="操作の記録"]')).toBeNull();
	});

	test('読み込めなかったら、再読み込みを出す', async () => {
		failList = true;
		const { target } = await desk();
		expect(target.querySelector('[role="alert"]')?.textContent).toContain('読み込めませんでした');
		failList = false;
		await click(button(target, '再読み込み'));
		expect(target.querySelector('[aria-label="編集"] h2')?.textContent).toBe(':wave:');
	});

	test('狭い窓（デッキ）では、スマホの見た目を見出しなしで出す', async () => {
		const { target, overlay } = await desk({ compact: true });
		expect(target.querySelector('[aria-label="しぼり込み"]')).toBeNull();
		expect(target.querySelector('h1')).toBeNull();
		await click(button(target, ':nod:'));
		expect(overlay.querySelector('[data-open="true"]')?.textContent).toContain(':nod:');
		await click(button(target, '操作の記録'));
		expect(overlay.querySelector('[data-open="true"]')?.textContent).toContain('記録はありません');
	});

	test('ロールは、モデレーターだけが選べる（一覧を読めるのがモデレーターだけのため）', async () => {
		os.selectRole.mockResolvedValue({ canceled: false, result: [{ id: 'r1', name: '絵師' }] });
		const { target } = await desk();
		const role = () => target.querySelector<HTMLButtonElement>('[aria-label="編集"] button[aria-label^="リアクションに使えるロール"]')!;
		await click(role());
		await vi.waitFor(() => { expect(role().getAttribute('aria-label')).toBe('リアクションに使えるロール：絵師'); });
		me.moderator = false;
		const other = (await desk({ isStaff: false })).target;
		expect(other.querySelector<HTMLButtonElement>('[aria-label="編集"] button[aria-label^="リアクションに使えるロール"]')!.disabled).toBe(true);
	});
});

describe('ポータル（スマホ）', () => {
	test('見出し・タブ・追加のボタン。戻る・追加を持ち主へ', async () => {
		const { target, events } = await phone();
		expect(target.querySelector('h1')?.textContent).toBe('Emoji Portal');
		await click(button(target, '絵文字へ戻る'));
		await click(button(target, '絵文字を追加'));
		expect(events).toEqual([['close'], ['add']]);
	});

	test('押すと下のシートで編集し、保存できたら閉じる', async () => {
		const { target, sheet, events } = await phone();
		await click(button(target, ':wave:'));
		expect(sheet()?.querySelector('h2')?.textContent).toBe(':wave:');
		await type(sheet()!.querySelector('textarea')!, 'あたらしい出典');
		await click(button(sheet()!, '保存'));
		expect(calls('admin/emoji/update')).toEqual([{ id: 'wave', license: 'あたらしい出典' }]);
		expect(sheet()).toBeNull();
		expect(events).toContainEqual(['changed']);
	});

	test('保存できなかったら、シートを開いたまま理由を出す', async () => {
		const { target, sheet } = await phone();
		await click(button(target, ':wave:'));
		await type(sheet()!.querySelector('textarea')!, 'x');
		const before = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: unknown) => { if (endpoint === 'admin/emoji/update') throw Object.assign(new Error('x'), { code: 'NO_SUCH_EMOJI' }); return before(endpoint, params); });
		await click(button(sheet()!, '保存'));
		expect(sheet()?.querySelector('[role="alert"]')?.textContent).toContain('この絵文字はもうありません');
	});

	test('選択：下の帯から、まとめて編集・削除の確認', async () => {
		const { target, overlay, sheet } = await phone();
		await click(button(target, '選択'));
		expect(button(target, '絵文字を追加')).toBeUndefined();
		await click(button(target, ':wave:'));
		await click(button(target, ':nod:'));
		const bar = () => target.querySelector<HTMLElement>('[role="toolbar"]')!;
		expect(bar().textContent).toContain('2 件');
		await click(button(bar(), '編集'));
		expect(sheet()?.querySelector('h2')?.textContent).toBe('2 件をまとめて編集');
		await click(button(bar(), '削除'));
		expect(sheet()).toBeNull();
		await click(button(overlay.querySelector('[role="alertdialog"]')!, '削除する'));
		expect(calls('admin/emoji/delete-bulk')).toEqual([{ ids: ['wave', 'nod'] }]);
	});

	test('リモート：シートで追加・選んだものは表へ', async () => {
		const { target, sheet, events } = await phone();
		await click(target.querySelector<HTMLElement>('[role="tab"][aria-label="リモート"]')!);
		await click(button(target, ':yatta:（social.example）'));
		await click(button(sheet()!, 'このサーバーに追加'));
		expect(calls('hata/emoji-portal/import').length).toBe(1);
		expect(sheet()).toBeNull();
		await click(button(target, '選択'));
		await click(button(target, ':wave:（social.example）'));
		await click(button(target, '表で確認'));
		expect(events).toContainEqual(['importRemote', ['r2']]);
	});

	test('しぼり込みのシートでカテゴリを探して選べる', async () => {
		local = ['い', 'ろ', 'は', 'に', 'ほ', 'へ', 'と'].map((category, index) => emoji(`x${index}`, { category }));
		const { target, sheet } = await phone();
		await click(button(target, '並べ方としぼり込み'));
		const group = () => sheet()!.querySelector<HTMLElement>('[role="group"][aria-label="カテゴリ"]')!;
		const shown = () => [...group().querySelectorAll<HTMLElement>('.hfp-item')].filter(el => !el.closest('[inert]')).map(el => el.textContent);
		expect(shown().length).toBe(5);
		expect(group().querySelector('button[aria-expanded]')?.textContent).toBe('あと4件');
		await type(sheet()!.querySelector<HTMLInputElement>('input[aria-label="カテゴリを探す"]')!, 'ろ');
		expect(shown()).toEqual(['すべて7', 'ろ1']);
		await click([...group().querySelectorAll<HTMLElement>('.hfp-item')][1]);
		expect(target.querySelector('[role="status"]')?.textContent).toBe('1 / 7');
		// 横に送る札にも、選んだことが出る（札は減らない）
		const chips = [...target.querySelectorAll<HTMLElement>('[role="group"][aria-label="カテゴリ"] button')];
		expect([chips.length, chips.find(el => el.getAttribute('aria-pressed') === 'true')?.textContent]).toEqual([9, 'ろ1']);
	});

	test('しぼり込みのシート', async () => {
		const { target, sheet } = await phone();
		await click(button(target, '並べ方としぼり込み'));
		await click([...sheet()!.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('センシティブ'))!);
		expect(target.querySelector('[role="status"]')?.textContent).toBe('1 / 3');
	});
});

describe('作成メニュー', () => {
	const labels = (props: { isStaff: boolean; canManage?: boolean }) => {
		const picked: string[] = [];
		const target = mountWith(defineComponent({ setup: () => () => h(HataFeedCreateMenu, { ...props, onPick: (kind: string) => { picked.push(kind); } }) }));
		return { target, picked, text: [...target.querySelectorAll('button')].map(el => el.textContent?.trim()) };
	};

	test('権限がある人は「絵文字を追加」「カスタム絵文字」、無い人は今までどおり', async () => {
		expect(labels({ isStaff: true }).text).toEqual(expect.arrayContaining(['絵文字を申請', '申請した絵文字', '絵文字の審査']));
		const { target, picked, text } = labels({ isStaff: false, canManage: true });
		expect(text).toEqual(expect.arrayContaining(['絵文字を追加', 'カスタム絵文字']));
		expect(text.some(item => item?.includes('申請'))).toBe(false);
		await click(button(target, '絵文字を追加'));
		await click(button(target, 'カスタム絵文字'));
		expect(picked).toEqual(['emoji', 'portal']);
	});
});

describe('従来の画面の前のお知らせ', () => {
	const gate = (beta = false) => mountWith(defineComponent({ setup: () => () => h(HataFeedEmojiMovedGate, { beta }, { default: () => h('p', { 'data-old': '' }, '従来の中身') }) }));

	test('先にお知らせ。ポータルへ行く・従来の画面を開く（帯から戻れる）', async () => {
		const target = gate();
		expect(target.querySelector('[data-old]')).toBeNull();
		expect(target.querySelector('h2')?.textContent).toContain('新しいカスタム絵文字ポータルに');
		await click(button(target, 'ポータルを開く'));
		expect(router.push).toHaveBeenLastCalledWith('/hatafeed?tab=emoji&portal=1');
		await click(button(target, '従来の管理画面を開く'));
		expect(target.querySelector('[data-old]')?.textContent).toBe('従来の中身');
		expect(target.querySelector('[role="note"]')?.textContent).toContain('従来の管理画面');
		router.push.mockReset();
		await click(button(target, 'ポータルを開く'));
		expect(router.push).toHaveBeenCalledTimes(1);
	});

	test('beta の入口では、beta の画面だと分かる', () => {
		expect(button(gate(true), '従来の管理画面（beta）を開く')).not.toBeUndefined();
	});

	test('見本の絵に、センシティブなものは使わない', () => {
		const sources = [...gate().querySelectorAll('img')].map(el => el.getAttribute('src'));
		expect(sources).toContain('https://example.invalid/a.png');
		expect(sources).not.toContain('https://example.invalid/nsfw.png');
	});

	test('ポータルを使えない人には、従来の画面をそのまま出す', () => {
		me.value = { id: 'm', isModerator: true, policies: { canManageCustomEmojis: false } };
		expect(gate().querySelector('[data-old]')).not.toBeNull();
		// 権限はあるが HataFeed を開けない人
		me.value = { id: 'm', policies: { canManageCustomEmojis: true, canAccessHataFeed: false } };
		expect(gate().querySelector('[data-old]')).not.toBeNull();
		// 陽性対照
		me.value = { id: 'm', policies: { canManageCustomEmojis: true, canAccessHataFeed: true } };
		expect(gate().querySelector('[data-old]')).toBeNull();
	});
});

describe('つなぎ先', () => {
	const source = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

	test('従来の3つの入口はお知らせを通り、従来の画面は残っている', () => {
		const routes = source('router.definition.ts');
		const at = (path: string) => routes.slice(routes.indexOf(`path: '${path}'`), routes.indexOf(`path: '${path}'`) + 260);
		expect(at('/custom-emojis-manager')).toContain("import('@/pages/custom-emojis-manager-gate.vue')");
		expect(at('/emojis')).toContain("import('@/pages/custom-emojis-manager-gate.vue')");
		expect(at('/emojis2')).toContain("import('@/pages/admin/custom-emojis-manager2-gate.vue')");
		expect(source('pages/custom-emojis-manager-gate.vue')).toContain("import('@/pages/custom-emojis-manager.vue')");
		expect(source('pages/admin/custom-emojis-manager2-gate.vue')).toContain("import('@/pages/admin/custom-emojis-manager2.vue')");
		expect(source('pages/custom-emojis-manager.vue').length).toBeGreaterThan(1000);
		expect(source('pages/admin/custom-emojis-manager2.vue').length).toBeGreaterThan(500);
	});

	test('/hatafeed は portal の指定を受け取り、ウィザードへ権限を渡す', () => {
		expect(source('router.definition.ts')).toContain("portal: 'portal'");
		const page = source('pages/hatafeed.vue');
		expect(page).toContain(':manage="canManage"');
	});
});
