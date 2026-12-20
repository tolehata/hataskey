/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

vi.mock('@/i.js', () => ({ $i: { id: 'me', username: 'me', name: '旗茶', isAdmin: true, isModerator: false } }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	const tx = new Proxy<Record<string, (params: Record<string, unknown>) => string>>({}, { get: (_target, key) => (params: Record<string, unknown>) => `${String(key)}:${JSON.stringify(params)}` });
	return { i18n: {
		ts: { somethingHappened: 'error', copiedContent: 'copied', _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _notificationGroup: text, _issue: text, _beta: text } } },
		tsx: { _hata: { _hatafeed: { _shared: tx, _notificationGroup: tx, _issue: tx } } },
	} };
})().i18n));
vi.mock('@@/js/config.js', () => ({ url: 'https://example.invalid', lang: 'ja-JP', version: 'test' }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
vi.mock('@/os.js', () => ({ apiWithDialog: (endpoint: string, params: unknown) => api.call(endpoint, params) }));
const dialogs = vi.hoisted(() => ({ alert: vi.fn(), confirm: vi.fn(async () => ({ canceled: false })) }));
vi.mock('@/utility/hatagoes-dialogs.js', () => ({ useHataGoesDialogs: () => dialogs }));
const pickers = vi.hoisted(() => ({ selectUser: vi.fn(async () => null), selectDriveFiles: vi.fn(async () => []) }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => pickers }));
const emojiPickers = vi.hoisted(() => ({ showReactionPicker: vi.fn(), showEmojiPicker: vi.fn() }));
vi.mock('@/utility/hatagoes-emoji-pickers.js', () => ({ useHataGoesEmojiPickers: () => emojiPickers }));
const menu = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopupMenu: () => menu.open }));
const notify = vi.hoisted(() => vi.fn());
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: notify }));
vi.mock('@/components/MkMediaList.vue', async () => { const { defineComponent: define, h: hh } = await import('vue'); return { default: define({ props: ['mediaList'], setup: () => () => hh('div', { 'data-media': '' }) }) }; });
vi.mock('@/components/MkReactionIcon.vue', async () => { const { defineComponent: define, h: hh } = await import('vue'); return { default: define({ props: ['reaction'], setup: props => () => hh('i', { 'data-reaction': props.reaction }) }) }; });
vi.mock('@/components/HfAvatar.vue', async () => { const { defineComponent: define, h: hh } = await import('vue'); return { default: define({ props: ['user', 'size'], setup: () => () => hh('span', { 'data-avatar': '' }) }) }; });

import HataFeedLookIssues from './HataFeedLookIssues.vue';

const user = (name: string) => ({ id: `u-${name}`, name, username: name });
const row = (number: number, extra: Record<string, unknown> = {}) => ({ id: `i${number}`, number, title: `題名${number}`, status: 'open', category: 'bug', createdAt: '2026-11-24T00:00:00.000Z', createdBy: user('こまち'), commentsCount: 3, agreementsCount: 12, pinned: false, closed: false, ...extra });

function respond(handlers: Record<string, (params: Record<string, unknown>) => unknown> = {}) {
	api.call.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		if (handlers[endpoint]) return handlers[endpoint](params);
		switch (endpoint) {
			case 'hata/feedback/issues': return [row(120, { pinned: true, title: 'はじめに' }), row(148), row(147, { status: 'planned' })];
			case 'hata/feedback/issues/status-counts': return params.includeClosed ? { total: 30, open: 2, planned: 3, inProgress: 1, resolved: 9 } : { total: 20, open: 2, planned: 3, inProgress: 1, resolved: 0 };
			case 'hata/feedback/issues/show': return { issue: { ...row(Number(String(params.issueId).slice(1))), description: '本文 #147 も', files: [], isAgreed: false, priority: 'normal' }, canManage: true, moderators: [user('しのぶ')], participants: [user('こまち'), user('みなと')] };
			case 'hata/feedback/comments': return [{ id: 'c1', text: 'コメント1', user: user('みなと'), createdAt: '2026-11-24T00:00:00.000Z', reactions: { ':yatta:': 2 }, myReaction: ':yatta:', mark: 'question', files: [] }];
			case 'hata/feedback/comments/create': return { id: 'c2', text: params.text, user: user('旗茶'), createdAt: '2026-11-24T00:00:00.000Z', reactions: {}, myReaction: null, mark: null, files: [], replyTo: null };
			case 'hata/feedback/agree': return { isAgreed: true };
			default: return {};
		}
	});
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; api.call.mockReset(); menu.open.mockReset(); notify.mockReset(); window.document.body.innerHTML = ''; });

async function flush() { for (let i = 0; i < 10; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(options: { isStaff?: boolean; unassigned?: boolean; compact?: boolean } = {}) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const selected = ref<string | null>(null);
	const compact = ref(options.compact ?? false);
	const open = ref(false);
	const events: [string, ...unknown[]][] = [];
	const app = createApp(defineComponent({ setup: () => () => h(HataFeedLookIssues, {
		projectId: 'p', isStaff: options.isStaff ?? true, active: true, selectedId: selected.value, unassigned: options.unassigned, compact: compact.value, detailOpen: open.value,
		'onUpdate:detailOpen': (value: boolean) => { open.value = value; },
		onSelect: (id: string | null) => { selected.value = id; events.push(['select', id]); },
		onChanged: () => events.push(['changed']), onFullscreen: (id: string) => events.push(['fullscreen', id]), onAdmin: (id: string) => events.push(['admin', id]), onClearUnassigned: () => events.push(['clearUnassigned']),
	}) }));
	app.component('MkTime', { props: ['time', 'mode'], render: () => h('time') });
	app.component('MkUserName', { props: ['user'], setup: props => () => h('span', (props.user as { name: string }).name) });
	app.component('Mfm', { props: ['text', 'author'], setup: props => () => h('span', { 'data-mfm': '' }, props.text as string) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();
	return { target, events, selected, compact, open };
}

const calls = (endpoint: string) => api.call.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params as Record<string, unknown>);

describe('HataFeed issues (new design)', () => {
	test('開くと先頭の（固定でない）イシューを選び、右に詳細を出す', async () => {
		respond();
		const { target, events } = await mount();
		expect(events[0]).toEqual(['select', 'i148']);
		expect([...target.querySelectorAll('[class*="rowTitle_"], [class*="rowTitle"][data-closed]')].length).toBeGreaterThan(0);
		expect(target.querySelector('[aria-current="true"]')?.textContent).toContain('題名148');
		const detail = target.querySelector<HTMLElement>('section[aria-label="イシューの詳細"]')!;
		expect(detail.textContent).toContain('#148');
		expect(detail.querySelector('h3')?.textContent).toBe('題名148');
		// 本文の「#147」はイシューへのリンク（MFM）
		expect([...detail.querySelectorAll('[data-mfm]')].some(el => el.textContent?.includes('[#147](https://example.invalid/hatafeed/n/147)'))).toBe(true);
		expect(detail.querySelector('[aria-label="参加者 2人"]')).not.toBeNull();
		// 固定のイシューには固定の印
		expect(target.querySelector('[aria-label="固定"]')).not.toBeNull();
	});

	test('状態のタブは件数つき。押すとその状態をまとめて読む。名前が開くのは選んだタブだけ', async () => {
		respond();
		const { target } = await mount();
		const tabs = [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
		expect(tabs.map(el => el.getAttribute('aria-label'))).toEqual(['すべて 20件', '受付中 2件', '対応予定 3件', '対応中 1件', '解決済み 9件']);
		const opened = (el: Element) => el.querySelectorAll('[data-on="true"]').length;
		expect(tabs.map(opened)).toEqual([1, 0, 0, 0, 0]);
		tabs[3].click();
		await flush();
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ statuses: ['inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'monitoring'], offset: 0 });
		expect(tabs.map(opened)).toEqual([0, 0, 0, 1, 0]);
	});

	test('並べ替え・カテゴリのメニュー。選ぶと閉じて並べ直し、外側を押しても閉じる', async () => {
		respond();
		const { target } = await mount({ isStaff: false });
		const button = (label: string) => [...target.querySelectorAll<HTMLButtonElement>('button')].find(el => el.getAttribute('aria-label')?.startsWith(label))!;
		const menus = () => [...target.querySelectorAll('[role="menu"]')];
		button('並べ替え').click();
		await flush();
		expect([...menus()[0].querySelectorAll('[role="menuitemradio"]')].map(el => el.textContent)).toEqual(['新しい順', '古い順', '更新順', 'いいねの多い順', 'コメントの多い順']);
		menus()[0].querySelectorAll<HTMLButtonElement>('button')[3].click();
		await flush();
		expect(menus()).toHaveLength(0);
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ sort: 'agreements' });
		button('カテゴリ').click();
		await flush();
		const categories = [...target.querySelectorAll('[role="menuitemradio"]')].map(el => el.textContent);
		// 利用者にはセキュリティ・改善予定を出さない
		expect(categories).not.toContain('categorySecurity');
		expect(categories).not.toContain('categoryImprovement');
		expect(categories).toContain('categoryBug');
		window.document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await flush();
		expect(menus()).toHaveLength(0);
	});

	test('モデレーターにはカテゴリのセキュリティも出す（利用者に出さないことの陽性対照）', async () => {
		respond();
		const { target } = await mount({ isStaff: true });
		[...target.querySelectorAll<HTMLButtonElement>('button')].find(el => el.getAttribute('aria-label') === 'カテゴリ')!.click();
		await flush();
		expect([...target.querySelectorAll('[role="menuitemradio"]')].map(el => el.textContent)).toContain('categorySecurity');
	});

	test('担当未定で開いたときは印を出し、外すと全部に戻す', async () => {
		respond();
		const { target, events } = await mount({ unassigned: true });
		expect(calls('hata/feedback/issues')[0]).toMatchObject({ assignment: 'unassigned' });
		expect(calls('hata/feedback/issues')[0].statuses).not.toContain('resolved');
		target.querySelector<HTMLButtonElement>('[aria-label="「担当未定」の絞り込みを外す"]')!.click();
		await flush();
		expect(events).toContainEqual(['clearUnassigned']);
		expect(calls('hata/feedback/issues').at(-1)?.assignment).toBeUndefined();
	});

	test('詳細：いいね・質問の印・状態の変更・コメントの送信・全画面', async () => {
		respond();
		const { target, events } = await mount();
		const detail = target.querySelector<HTMLElement>('section[aria-label="イシューの詳細"]')!;
		const like = [...detail.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.startsWith('いいね'))!;
		expect(like.getAttribute('aria-pressed')).toBe('false');
		like.click();
		await flush();
		expect(like.getAttribute('aria-pressed')).toBe('true');
		expect(like.textContent).toContain('13');
		expect(detail.textContent).toContain('質問');
		const status = detail.querySelector<HTMLSelectElement>('select')!;
		status.value = 'monitoring';
		status.dispatchEvent(new Event('change'));
		await flush();
		expect(calls('hata/feedback/issues/update').at(-1)).toEqual({ issueId: 'i148', status: 'monitoring' });
		const textarea = detail.querySelector('textarea')!;
		// 書いた行数に合わせて伸びる（値の決め方は use-growing-textarea.test.ts）
		Object.defineProperties(textarea, { offsetHeight: { configurable: true, get: () => 56 }, clientHeight: { configurable: true, get: () => 56 }, scrollHeight: { configurable: true, get: () => 96 } });
		textarea.value = '  ありがとうございます  ';
		textarea.dispatchEvent(new Event('input'));
		await flush();
		expect(textarea.style.height).toBe('96px');
		detail.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		await flush();
		expect(calls('hata/feedback/comments/create').at(-1)).toMatchObject({ issueId: 'i148', text: 'ありがとうございます', replyToId: null });
		expect(detail.textContent).toContain('ありがとうございます');
		expect(textarea.value).toBe('');
		detail.querySelector<HTMLButtonElement>('[aria-label="全画面で表示"]')!.click();
		expect(events.at(-1)).toEqual(['fullscreen', 'i148']);
	});

	// デッキの窓（キャンバス HataFeedDeck）
	test('狭い窓：はじめは一覧だけ。選ぶと同じ面が詳細に入れ替わり、← で一覧の同じ行へ戻る', async () => {
		respond();
		const { target, events, open, compact } = await mount({ compact: true });
		const list = target.querySelector<HTMLElement>('section[aria-label="イシューの一覧"]')!;
		const detail = target.querySelector<HTMLElement>('section[aria-label="イシューの詳細"]')!;
		// 勝手に選ばない（開いていない詳細を読み込まない）
		expect(events).toEqual([]);
		expect(calls('hata/feedback/issues/show')).toHaveLength(0);
		expect([list.hasAttribute('inert'), detail.hasAttribute('inert'), detail.dataset.open]).toEqual([false, true, 'false']);
		expect(detail.classList.contains('hfl-rise')).toBe(false);
		const row = target.querySelector<HTMLButtonElement>('[data-issue="i147"]')!;
		row.click();
		await flush();
		expect(open.value).toBe(true);
		expect([list.hasAttribute('inert'), detail.hasAttribute('inert'), detail.dataset.open]).toEqual([true, false, 'true']);
		expect(detail.querySelector('h3')?.textContent).toBe('題名147');
		expect(window.document.activeElement).toBe(detail);
		detail.querySelector<HTMLButtonElement>('[aria-label="一覧に戻る"]')!.click();
		await flush();
		expect(open.value).toBe(false);
		expect([list.hasAttribute('inert'), detail.hasAttribute('inert'), detail.dataset.open]).toEqual([false, true, 'false']);
		// 閉じる動きのあいだ、中身は残す
		expect(detail.querySelector('h3')?.textContent).toBe('題名147');
		expect(window.document.activeElement).toBe(row);
		// 窓を広げると、並べて出す（← は無い）
		compact.value = false;
		await flush();
		expect([list.hasAttribute('inert'), detail.hasAttribute('inert'), detail.hasAttribute('data-open')]).toEqual([false, false, false]);
		expect(detail.querySelector('[aria-label="一覧に戻る"]')).toBeNull();
	});

	test('狭い窓：読み込み中・見られないイシューでも ← で戻れる。広げたときは先頭を選ぶ', async () => {
		respond({ 'hata/feedback/issues/show': () => { throw new Error('no'); } });
		const { target, open, compact, selected } = await mount({ compact: true });
		target.querySelector<HTMLButtonElement>('[data-issue="i147"]')!.click();
		await flush();
		const detail = target.querySelector<HTMLElement>('section[aria-label="イシューの詳細"]')!;
		expect(detail.textContent).toContain('unavailableTitle');
		const back = detail.querySelectorAll<HTMLButtonElement>('[aria-label="一覧に戻る"]');
		expect(back).toHaveLength(1);
		back[0].click();
		await flush();
		expect(open.value).toBe(false);
		selected.value = null;
		compact.value = false;
		await flush();
		expect(selected.value).toBe('i148');
	});

	test('見られないイシューは案内を出す（空白にしない）', async () => {
		respond({ 'hata/feedback/issues/show': () => { throw new Error('denied'); } });
		const { target } = await mount();
		const detail = target.querySelector<HTMLElement>('section[aria-label="イシューの詳細"]')!;
		expect(detail.textContent).toContain('unavailableTitle');
	});

	test('詳細：右上のコピーメニューから題名・本文・両方をコピーでき、本文・コメントのテキスト選択とコメントメニューのコピーもできる', async () => {
		const writeText = vi.fn(async () => {});
		Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } });
		respond();
		const { target } = await mount();
		const detail = target.querySelector<HTMLElement>('section[aria-label="イシューの詳細"]')!;
		// タイトル・本文・コメント本文はテキスト選択コピー可能
		expect(detail.querySelector('h3')?.classList.contains('_selectable')).toBe(true);
		expect([...detail.querySelectorAll('._selectable')].map(el => el.textContent)).toEqual(
			expect.arrayContaining(['題名148', '本文 [#147](https://example.invalid/hatafeed/n/147) も', 'コメント1']),
		);
		expect(detail.querySelector('button[aria-label="copyBody"]')).toBeNull();
		// 右上のコピーボタンのメニューから題名・本文・両方をコピーできる
		detail.querySelector<HTMLButtonElement>('button[aria-label="copy"]')!.click();
		const issueItems = menu.open.mock.calls[0][0] as { text?: string; action?: () => void }[];
		expect(issueItems.map(item => item.text)).toEqual(['題名をコピー', 'copyBody', '題名と本文をコピー']);
		issueItems[0].action!();
		await flush();
		expect(writeText).toHaveBeenLastCalledWith('題名148');
		expect(notify).toHaveBeenLastCalledWith('copied:{"label":"title"}');
		issueItems[1].action!();
		await flush();
		expect(writeText).toHaveBeenLastCalledWith('本文 #147 も');
		expect(notify).toHaveBeenLastCalledWith('copied:{"label":"body"}');
		issueItems[2].action!();
		await flush();
		expect(writeText).toHaveBeenLastCalledWith('題名148\n\n本文 #147 も');
		expect(notify).toHaveBeenLastCalledWith('copied:{"label":"題名と本文"}');
		// コメントの「…」メニューからコメント本文をコピーできる
		detail.querySelector<HTMLButtonElement>('button[aria-label="コメントの操作"]')!.click();
		const commentItems = menu.open.mock.calls[1][0] as { text?: string; action?: () => void }[];
		commentItems.find(item => item.text === 'copyContent')!.action!();
		await flush();
		expect(writeText).toHaveBeenLastCalledWith('コメント1');
		expect(notify).toHaveBeenLastCalledWith('copied:{"label":"comment"}');
	});
});
