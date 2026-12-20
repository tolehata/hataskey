/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

vi.mock('@/i.js', () => ({ $i: { id: 'me', username: 'me', name: 'なぎさ', isAdmin: false, isModerator: false }, iAmModerator: false }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	const tx = new Proxy<Record<string, (params: Record<string, unknown>) => string>>({}, { get: (_target, key) => (params: Record<string, unknown>) => `${String(key)}:${JSON.stringify(params)}` });
	return { i18n: {
		ts: { somethingHappened: 'error', copiedContent: 'copied', _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _notificationGroup: text, _issue: text, _beta: text }, _hatady: new Proxy({}, { get: () => text }) } },
		tsx: { _hata: { _hatafeed: { _shared: tx, _notificationGroup: tx, _issue: tx } } },
	} };
})().i18n));
vi.mock('@@/js/config.js', () => ({ url: 'https://example.invalid', lang: 'ja-JP', version: 'test' }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
vi.mock('@/os.js', () => ({ apiWithDialog: (endpoint: string, params: unknown) => api.call(endpoint, params) }));
vi.mock('@/utility/hatagoes-dialogs.js', () => ({ useHataGoesDialogs: () => ({ alert: vi.fn(), confirm: vi.fn(async () => ({ canceled: false })) }) }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => ({ selectUser: vi.fn(), selectDriveFiles: vi.fn() }) }));
vi.mock('@/utility/hatagoes-emoji-pickers.js', () => ({ useHataGoesEmojiPickers: () => ({ showReactionPicker: vi.fn(), showEmojiPicker: vi.fn() }) }));
const menu = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopupMenu: () => menu.open }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: notify }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
const surface = vi.hoisted(() => ({ register: vi.fn(), release: vi.fn() }));
vi.mock('@/utility/hatady-ui.js', () => ({ registerHatadySurface: (element: HTMLElement) => { surface.register(element); return surface.release; } }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkReactionIcon.vue', () => ({ default: { template: '<i/>' } }));
vi.mock('@/components/HfAvatar.vue', () => ({ default: { template: '<span data-avatar/>' } }));

import HataFeedMobile from './HataFeedMobile.vue';
import { HATAFEED_ICONS } from '@/utility/hatafeed-icons.js';

const user = (name: string) => ({ id: `u-${name}`, name, username: name });
const row = (number: number, extra: Record<string, unknown> = {}) => ({ id: `i${number}`, number, title: `題名${number}`, status: 'open', category: 'bug', createdAt: '2026-11-24T00:00:00.000Z', createdBy: user('こまち'), commentsCount: 3, agreementsCount: 12, pinned: false, closed: false, ...extra });
const notif = (id: string, type: string, extra: Record<string, unknown> = {}) => ({ id, createdAt: '2026-11-24T03:00:00.000Z', type, message: '', isRead: false, actor: user('こまち'), feedbackId: null, emojiRequestId: null, ...extra });
const emoji = (id: string, status: string, extra: Record<string, unknown> = {}) => ({ id, name: id, status, createdAt: '2026-11-20T00:00:00.000Z', resolvedAt: null, resolvedComment: null, imageUrl: `https://example.invalid/${id}.webp`, currentEmoji: undefined, latestChange: null, ...extra });

type Data = { notifications?: unknown[]; own?: unknown[]; mine?: unknown[] };

function respond(data: Data) {
	api.call.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		switch (endpoint) {
			case 'hata/feedback/notifications': return { notifications: data.notifications ?? [], unreadCount: (data.notifications ?? []).length };
			case 'hata/feedback/issues/status-counts': return params.createdById ? { total: (data.mine ?? []).length, resolved: 0, open: (data.mine ?? []).length } : { total: 12, open: 3, planned: 2, inProgress: 1, resolved: 4 };
			case 'hata/feedback/issues': if (params.createdById && failMine) throw new Error('x'); return params.createdById ? (data.mine ?? []).slice(Number(params.offset ?? 0), Number(params.offset ?? 0) + Number(params.limit)) : params.assignment ? [row(148), row(144)] : [row(120, { pinned: true }), row(148), row(147), row(146), row(145), row(144)].slice(0, Number(params.limit));
			case 'hata/feedback/emoji-requests': return params.mine ? data.own ?? [] : params.status === 'pending' ? [emoji('tea_time', 'pending', { aliases: [], requestedBy: user('こまち') })] : [];
			case 'hata/feedback/emoji-change-requests': return [{ id: 'ch', kind: 'updateImage', status: 'approved', reason: '表情を明るく', events: [{ status: 'pending', at: '2026-11-18T00:00:00.000Z', comment: null }, { status: 'approved', at: '2026-11-19T00:00:00.000Z', comment: null }] }];
			case 'hata/feedback/emoji-categories': return ['きもち'];
			case 'hata/feedback/emoji-reviews': return { reviews: [], counts: params.since && params.limit === 0 ? { approved: 12, held: 3, rejected: 2 } : { approved: 0, held: 0, rejected: 0 }, reviewers: [], queue: { add: { pending: 1 }, change: {} } };
			case 'hata/feedback/issues/show': return { issue: { ...row(Number(String(params.issueId).slice(1))), description: '本文', files: [], isAgreed: false, priority: 'normal' }, canManage: true, moderators: [], participants: [] };
			case 'hata/feedback/comments': return [{ id: 'c1', text: 'コメント本文', user: user('みなと'), createdAt: '2026-11-24T00:00:00.000Z', reactions: {}, myReaction: null, mark: null, files: [] }];
			default: return {};
		}
	});
}

let failMine = false;
const notify = vi.hoisted(() => vi.fn());
let cleanup: (() => void) | undefined;
let scroll: ReturnType<typeof vi.fn>;
beforeEach(() => {
	failMine = false;
	notify.mockReset();
	scroll = vi.fn();
	window.HTMLElement.prototype.scrollIntoView = scroll as never;
	window.HTMLElement.prototype.scrollTo = vi.fn() as never;
});
afterEach(() => { cleanup?.(); cleanup = undefined; api.call.mockReset(); surface.register.mockReset(); surface.release.mockReset(); menu.open.mockReset(); window.document.body.innerHTML = ''; });

async function flush() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(options: Data & { isStaff?: boolean; canManage?: boolean; tab?: 'issues' | 'emoji' } = {}) {
	respond(options);
	const hosts = { header: window.document.createElement('span'), caseHost: window.document.createElement('div'), overlay: window.document.createElement('div') };
	const target = window.document.createElement('div');
	window.document.body.append(hosts.header, hosts.caseHost, hosts.overlay, target);
	const state = reactive({ tab: options.tab ?? 'issues', panel: null as string | null, issueId: null as string | null, active: true, manage: null as string | null, reviewKind: 'add', reviewFocus: null as { id: string; change: boolean } | null, focusOwn: null as string | null });
	const events: [string, ...unknown[]][] = [];
	const on = (name: string) => (...args: unknown[]) => { events.push([name, ...args]); };
	const app = createApp(defineComponent({ setup: () => () => h(HataFeedMobile, {
		projectId: 'p', isStaff: options.isStaff ?? false, canManage: options.canManage ?? false, active: state.active, tab: state.tab as never, panel: state.panel as never, issueId: state.issueId, manageOpen: state.manage != null, manageIssueId: state.manage || null, canAddRoadmap: options.isStaff ?? false,
		emojiRequests: options.isStaff ? [emoji('tea_time', 'pending')] as never : [], emojiChangeRequests: [], emojiQuota: { limit: 3, remaining: 2, resetAt: '2026-11-30T03:00:00.000Z' }, hosts,
		onTab: (tab: string) => { state.tab = tab as never; events.push(['tab', tab]); }, onPanel: (panel: string | null) => { state.panel = panel; events.push(['panel', panel]); },
		onIssue: (id: string) => { state.issueId = id; events.push(['issue', id]); }, onCloseIssue: () => { state.issueId = null; events.push(['closeIssue']); },
		onCreate: on('create'), onReview: on('review'), onAddRoadmap: on('addRoadmap'), onChange: (request: { id: string }, kind: string) => events.push(['change', request.id, kind]), onResubmit: (request: { id: string }) => events.push(['resubmit', request.id]), onEmojiChanged: on('emojiChanged'), onReviewKind: on('reviewKind'), onFocused: on('focused'),
		reviewKind: state.reviewKind as never, reviewFocus: state.reviewFocus, focusOwn: state.focusOwn,
		onOpenManage: (id: string) => { state.manage = id; events.push(['openManage', id]); }, onCloseManage: () => { state.manage = null; events.push(['closeManage']); }, onProjectsChanged: on('projectsChanged'), onImportRemote: on('importRemote'), onChanged: on('changed'), onUnread: on('unread'),
	}) }));
	app.component('MkTime', { props: ['time', 'mode'], render: () => h('time') });
	app.component('MkUserName', { props: ['user'], setup: props => () => h('span', (props.user as { name: string }).name) });
	app.component('Mfm', { props: ['text', 'author'], setup: props => () => h('span', props.text as string) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();
	return { target, hosts, state, events, reload: async () => { state.active = false; await flush(); state.active = true; await flush(); } };
}

const label = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.getAttribute('aria-label')?.startsWith(text) || el.textContent?.trim().startsWith(text))!;
const calls = (endpoint: string) => api.call.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params as Record<string, unknown>);

describe('HataFeed on the phone (new design)', () => {
	test('入れ物に2タブ。選んだタブだけ弾むアイコンと名前。本文はイシュー／絵文字', async () => {
		const { target, hosts, state } = await mount();
		const tabs = () => [...hosts.caseHost.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
		expect(tabs().map(el => [el.textContent, el.getAttribute('aria-selected')])).toEqual([['イシュー', 'true'], ['絵文字', 'false']]);
		expect(tabs().map(el => el.querySelectorAll('[class*="tabWord"]').length)).toEqual([1, 0]);
		expect([...target.querySelectorAll('h2')].map(el => el.textContent?.replace(/\d+$/u, ''))).toEqual(['やれること', 'やったこと', 'イシュー', '軌跡']);
		tabs()[1].click();
		await flush();
		expect(state.tab).toBe('emoji');
		expect(tabs().map(el => el.querySelectorAll('[class*="tabWord"]').length)).toEqual([0, 1]);
		expect([...target.querySelectorAll('h2')].map(el => el.textContent)).toEqual(['やれること', 'やったこと']);
	});

	test('アクションが必要：最初は開き、畳むと「!」が残る。押すと行き先へ', async () => {
		const { hosts, events, state } = await mount({
			isStaff: true,
			notifications: [notif('n1', 'commentQuestion', { feedbackId: 'i147', issue: { number: 147, title: 'カレンダー' } })],
			own: [emoji('hmm', 'held', { resolvedComment: '線の太さ' })],
		});
		const region = () => hosts.caseHost.querySelector<HTMLElement>('[role="region"]')!;
		expect(hosts.caseHost.querySelector('[data-feed-action="open"]')).not.toBeNull();
		expect([...region().querySelectorAll('.hfl-ell')].map(el => el.textContent)).toEqual([':hmm: が保留になりました', '#147 にモデレーターから質問', '絵文字の審査 1件', '担当未定のイシュー 2件']);
		expect(hosts.header.querySelector('[aria-label="アクションが必要です"]')).toBeNull();
		label(region(), '折りたたむ').click();
		await flush();
		expect(hosts.caseHost.querySelector('[data-feed-action="open"]')).toBeNull();
		expect(region().getAttribute('aria-hidden')).toBe('true');
		// 通知のベルと見分けられる「!」（円と縦線と点）
		expect(hosts.header.querySelector('[aria-label="アクションが必要です"] path')?.getAttribute('d')).toBe(HATAFEED_ICONS.alertCircle);
		hosts.header.querySelector<HTMLButtonElement>('[aria-label="アクションが必要です"]')!.click();
		await flush();
		expect(region().getAttribute('aria-hidden')).toBe('false');
		// 確認（保留の絵文字）→ 絵文字タブでその申請のシートを開く
		region().querySelectorAll<HTMLButtonElement>('button')[1].click();
		await flush();
		expect(state.tab).toBe('emoji');
		expect(hosts.overlay.querySelector('[data-open="true"] [aria-label="絵文字の操作"]')?.textContent).toContain(':hmm:');
		region().querySelectorAll<HTMLButtonElement>('button')[2].click();
		expect(events).toContainEqual(['issue', 'i147']);
		region().querySelectorAll<HTMLButtonElement>('button')[3].click();
		expect(events).toContainEqual(['review']);
	});

	test('アクションが無いときは、入れ物は2タブだけ・「!」も出さない', async () => {
		const { hosts } = await mount();
		expect(hosts.caseHost.querySelector('[role="region"]')).toBeNull();
		expect(hosts.header.querySelector('button')).toBeNull();
	});

	test('やれることは4つを2×2。作成・一覧へ・ロードマップ・ベータ', async () => {
		const { target, events } = await mount();
		const tiles = [...target.querySelectorAll<HTMLButtonElement>('section[aria-labelledby$="-can"] button')];
		expect(tiles.map(el => el.querySelector('[class*="canLabel"]')?.textContent)).toEqual(['イシューを作成', 'イシューを見る', 'ロードマップを確認', 'ベータ機能を試用']);
		for (const tile of tiles) tile.click();
		await flush();
		expect(events.filter(([name]) => name !== 'unread')).toEqual([['create', 'issue'], ['panel', 'roadmap'], ['panel', 'beta']]);
		expect(scroll).toHaveBeenCalled();
	});

	test('やったこと：自分のイシューと新しい返信。無いときは Nothing here yet', async () => {
		const some = await mount({ mine: [row(148), row(140, { status: 'resolved' })], notifications: [notif('n1', 'newComment', { feedbackId: 'i148', issue: { number: 148, title: 'x' } }), notif('n2', 'newComment', { feedbackId: 'i148', issue: { number: 148, title: 'x' } })] });
		const did = some.target.querySelector<HTMLElement>('section[aria-labelledby$="-did"]')!;
		expect(did.textContent).toContain('新しい返信 2');
		expect(did.querySelectorAll('[class*="mineRow"]')).toHaveLength(2);
		did.querySelector<HTMLButtonElement>('[class*="mineRow"]')!.click();
		expect(some.events).toContainEqual(['issue', 'i148']);
		cleanup?.(); cleanup = undefined;
		const none = await mount();
		expect(none.target.querySelector('section[aria-labelledby$="-did"] [role="status"]')?.textContent).toBe('Nothing here yet');
	});

	test('やったこと：イシューの列と同じ <> で行き来。読み終えてから入れ替える', async () => {
		const mine = Array.from({ length: 12 }, (_, index) => row(200 - index));
		const { target } = await mount({ mine });
		const did = target.querySelector<HTMLElement>('section[aria-labelledby$="-did"]')!;
		const rows = () => [...did.querySelectorAll('[class*="mineTitle"]')].map(el => el.textContent);
		const page = () => did.querySelector('nav [role="status"]')?.textContent;
		expect(rows()).toEqual(['題名200', '題名199', '題名198', '題名197', '題名196']);
		expect([page(), label(did, '前のページ').disabled, label(did, '次のページ').disabled]).toEqual(['1 / 3', true, false]);
		expect([...did.querySelectorAll('[role="radio"]')].map(el => [el.textContent, el.getAttribute('aria-checked')])).toEqual([['5件', 'true'], ['10件', 'false'], ['20件', 'false']]);
		// 「＞」だけの前の入口は無い
		expect(label(did, '自分のイシューをすべて表示')).toBeUndefined();
		label(did, '次のページ').click();
		await flush();
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ createdById: 'me', includeClosed: true, sort: 'updated', offset: 5, limit: 6 });
		expect(rows()).toEqual(['題名195', '題名194', '題名193', '題名192', '題名191']);
		label(did, '次のページ').click();
		await flush();
		expect([page(), rows().length, label(did, '次のページ').disabled]).toEqual(['3 / 3', 2, true]);
		label(did, '前のページ').click();
		await flush();
		expect(page()).toBe('2 / 3');
		did.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1].click();
		await flush();
		expect([page(), rows().length]).toEqual(['1 / 2', 10]);
		// イシューの列の送りとは別（陽性対照）
		expect(target.querySelector('nav[aria-label="ページ"] [role="status"]')?.textContent).toBe('1 / 3');
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ offset: 0, limit: 11 });
		// 最初の5件に戻すときは、読み込み済みのものを使う
		const before = calls('hata/feedback/issues').length;
		did.querySelectorAll<HTMLButtonElement>('[role="radio"]')[0].click();
		await flush();
		expect([rows().length, calls('hata/feedback/issues').length]).toEqual([5, before]);
	});

	test('やったこと：読めなければ今のページのまま知らせる。5件以下なら送りを出さない', async () => {
		const { target } = await mount({ mine: Array.from({ length: 8 }, (_, index) => row(200 - index)) });
		const did = target.querySelector<HTMLElement>('section[aria-labelledby$="-did"]')!;
		failMine = true;
		label(did, '次のページ').click();
		await flush();
		expect(did.querySelector('nav [role="status"]')?.textContent).toBe('1 / 2');
		expect(did.querySelectorAll('[class*="mineRow"]').length).toBe(5);
		expect(notify).toHaveBeenCalledWith('読み込めませんでした');
		failMine = false;
		label(did, '次のページ').click();
		await flush();
		expect(did.querySelectorAll('[class*="mineRow"]').length).toBe(3);
		cleanup?.(); cleanup = undefined;
		const few = await mount({ mine: Array.from({ length: 5 }, (_, index) => row(200 - index)) });
		expect(few.target.querySelector('section[aria-labelledby$="-did"] nav')).toBeNull();
	});

	test('やったこと：読み直しで減ったら、最後のページへ', async () => {
		const data = { mine: Array.from({ length: 11 }, (_, index) => row(200 - index)) };
		const { target, reload } = await mount(data);
		const did = target.querySelector<HTMLElement>('section[aria-labelledby$="-did"]')!;
		label(did, '次のページ').click();
		await flush();
		label(did, '次のページ').click();
		await flush();
		expect(did.querySelector('nav [role="status"]')?.textContent).toBe('3 / 3');
		respond({ mine: data.mine.slice(0, 7) });
		await reload();
		expect(did.querySelector('nav [role="status"]')?.textContent).toBe('2 / 2');
		expect(did.querySelectorAll('[class*="mineRow"]').length).toBe(2);
	});

	test('絵文字タブのやったことも <> で行き来。絞り込みを変えると1ページ目', async () => {
		const { target } = await mount({ tab: 'emoji', own: [...Array.from({ length: 7 }, (_, index) => emoji(`p${index}`, 'pending')), ...Array.from({ length: 6 }, (_, index) => emoji(`r${index}`, 'rejected'))] });
		const did = target.querySelector<HTMLElement>('section[aria-labelledby$="-did"]')!;
		const rows = () => did.querySelectorAll('[class*="rowMeta"]').length;
		const page = () => did.querySelector('nav [role="status"]')?.textContent;
		expect([rows(), page()]).toEqual([5, '1 / 3']);
		expect(did.textContent).not.toContain('さらに表示');
		label(did, '次のページ').click();
		await flush();
		label(did, '次のページ').click();
		await flush();
		expect([rows(), page()]).toEqual([3, '3 / 3']);
		// 表示件数を変えると1ページ目
		did.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1].click();
		await flush();
		expect([rows(), page()]).toEqual([10, '1 / 2']);
		did.querySelectorAll<HTMLButtonElement>('[role="radio"]')[0].click();
		await flush();
		label(did, '次のページ').click();
		await flush();
		expect(page()).toBe('2 / 3');
		label(did, '確認待ち').click();
		await flush();
		expect([rows(), page()]).toEqual([5, '1 / 2']);
		did.querySelectorAll<HTMLButtonElement>('[role="radio"]')[2].click();
		await flush();
		expect([rows(), page()]).toEqual([7, '1 / 1']);
	});

	test('イシュー：表示件数とページ送り。絞り込みを変えると1ページ目に戻る', async () => {
		const { target, hosts } = await mount();
		expect(calls('hata/feedback/issues').some(params => params.limit === 6 && params.offset === 0)).toBe(true);
		const page = () => target.querySelector('nav[aria-label="ページ"] [role="status"]')?.textContent;
		expect(page()).toBe('1 / 3');
		expect(label(target, '前のページ').disabled).toBe(true);
		label(target, '次のページ').click();
		await flush();
		expect(page()).toBe('2 / 3');
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ offset: 5, limit: 6 });
		[...target.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="表示件数"] button')][1].click();
		await flush();
		expect(page()).toBe('1 / 2');
		label(target, '対応中 ').click();
		await flush();
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ statuses: ['inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'monitoring'], offset: 0 });
		// カテゴリと並べ替えは下のシート
		const sheets = () => [...hosts.overlay.querySelectorAll<HTMLElement>('[data-open="true"] > section')].map(el => el.getAttribute('aria-label'));
		expect(sheets()).toEqual([]);
		label(target, 'カテゴリ').click();
		await flush();
		expect(sheets()).toEqual(['カテゴリ']);
		// 利用者にはセキュリティを出さない
		expect(hosts.overlay.querySelector('[aria-label="カテゴリ"]')?.textContent).not.toContain('categorySecurity');
		label(hosts.overlay, 'categoryBug').click();
		await flush();
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ category: 'bug' });
		hosts.overlay.querySelector<HTMLElement>('[data-open="true"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await flush();
		expect(sheets()).toEqual([]);
		label(target, '並べ替え').click();
		await flush();
		expect(sheets()).toEqual(['並べ替え']);
		label(hosts.overlay, 'いいねの多い順').click();
		await flush();
		expect(sheets()).toEqual([]);
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ sort: 'agreements' });
	});

	test('絵文字タブ：利用者は申請枠つきの申請と、申請した絵文字を見る', async () => {
		const { target, events } = await mount({ tab: 'emoji', own: [emoji('a', 'pending'), emoji('b', 'approved', { currentEmoji: { id: 'e', name: 'b2', imageUrl: 'https://example.invalid/b2.webp' }, resolvedAt: '2026-11-20T03:00:00.000Z' }), emoji('c', 'rejected')] });
		const tiles = [...target.querySelectorAll<HTMLButtonElement>('section[aria-labelledby$="-can"] button')];
		expect(tiles.map(el => el.querySelector('[class*="canEn"]')?.textContent)).toEqual(['EMOJI REQUEST', 'MY EMOJI']);
		expect(tiles[0].querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('今週の申請枠 3件のうち1件を使用');
		expect(tiles[0].textContent).toContain('あと2件');
		tiles[0].click();
		expect(events).toContainEqual(['create', 'emoji']);
		expect([...target.querySelectorAll('[role="tab"]')].map(el => el.getAttribute('aria-label'))).toEqual(['すべて 3件', '確認待ち 1件', '登録済み 1件']);
		expect([...target.querySelectorAll('[class*="rowMeta"]')].map(el => el.textContent)).toEqual(['確認待ち', '登録済み11/20 登録', 'リジェクト']);
		// 陽性対照：申請が無い人には、タブを出さず Nothing here yet
		cleanup?.(); cleanup = undefined;
		const none = await mount({ tab: 'emoji' });
		expect(none.target.querySelector('[role="tab"]')).toBeNull();
		expect(none.target.querySelector('[role="status"]')?.textContent).toBe('Nothing here yet');
		// 利用者には、審査の件数を読みにいかない
		expect(calls('hata/feedback/emoji-reviews')).toEqual([]);
	});

	test('絵文字タブ：カスタム絵文字の管理の権限がある人は、絵文字を追加とポータル（申請枠は出さない）', async () => {
		const { target, events, hosts, state } = await mount({ tab: 'emoji', canManage: true });
		const tiles = () => [...target.querySelectorAll<HTMLButtonElement>('section[aria-labelledby$="-can"] button')];
		expect(tiles().map(el => [el.querySelector('[class*="canEn"]')?.textContent, el.querySelector('[class*="canLabel"]')?.textContent])).toEqual([['ADD EMOJI', '絵文字を追加'], ['CUSTOM EMOJI', 'カスタム絵文字ポータル']]);
		expect(tiles()[0].textContent).not.toContain('あと');
		tiles()[0].click();
		expect(events).toContainEqual(['create', 'emoji']);
		expect(calls('v2/admin/emoji/list')).toEqual([]);
		const before = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: unknown) => endpoint === 'v2/admin/emoji/list' ? { emojis: [], count: 0, allCount: 0, allPages: 0 } : before(endpoint, params));
		tiles()[1].click();
		await flush();
		expect(state.panel).toBe('portal');
		const portal = [...hosts.overlay.querySelectorAll('h1')].find(el => el.textContent === 'Emoji Portal');
		expect(portal).not.toBeUndefined();
		// お知らせは、カスタム絵文字／リモートのタブの入れ物に出す
		const notice = surface.register.mock.calls.at(-1)![0] as HTMLElement;
		expect(notice.hasAttribute('data-panel-notice')).toBe(true);
		expect([...notice.closest('[data-notice-outline]')!.querySelectorAll('[role="tab"]')].map(el => el.getAttribute('aria-label'))).toEqual(['カスタム絵文字', 'リモート']);
		expect(calls('v2/admin/emoji/list').filter(params => (params.query as { hostType: string }).hostType === 'local').length).toBe(1);
		label(hosts.overlay, '絵文字へ戻る').click();
		await flush();
		expect(state.panel).toBeNull();
	});

	test('絵文字タブ：権限もあるモデレーターは、追加・ポータル・審査・審査履歴', async () => {
		const { target } = await mount({ tab: 'emoji', isStaff: true, canManage: true });
		expect([...target.querySelectorAll('section[aria-labelledby$="-can"] [class*="canEn"]')].map(el => el.textContent)).toEqual(['ADD EMOJI', 'CUSTOM EMOJI', 'REVIEW', 'REVIEW LOG']);
	});

	test('絵文字タブ：モデレーターは審査と審査履歴（申請枠は出さない）', async () => {
		const { target, events } = await mount({ tab: 'emoji', isStaff: true });
		const tiles = [...target.querySelectorAll<HTMLButtonElement>('section[aria-labelledby$="-can"] button')];
		expect(tiles.map(el => el.querySelector('[class*="canEn"]')?.textContent)).toEqual(['EMOJI REQUEST', 'REVIEW', 'REVIEW LOG']);
		expect(tiles[0].textContent).not.toContain('あと');
		expect(tiles[2].textContent).toContain('今週 承認 12・保留 3・リジェクト 2');
		tiles[1].click();
		tiles[2].click();
		await flush();
		expect(events).toContainEqual(['review']);
		expect(events).toContainEqual(['panel', 'review']);
	});

	test('絵文字の審査は横から滑り込む面。種類のタブは選んだものが伸び、戻るで閉じる', async () => {
		const { hosts, state, events } = await mount({ tab: 'emoji', isStaff: true });
		const panel = () => hosts.overlay.querySelector<HTMLElement>('section[aria-label="絵文字の審査"]')!;
		expect(panel().dataset.open).toBe('false');
		state.panel = 'review';
		await flush();
		expect(panel().dataset.open).toBe('true');
		expect(panel().querySelector('h1')?.textContent).toContain('絵文字の審査');
		const tabs = () => [...panel().querySelectorAll<HTMLButtonElement>('[role="tablist"][aria-label="申請の種類"] [role="tab"]')];
		expect(tabs().map(el => [el.getAttribute('aria-label'), el.getAttribute('aria-selected')])).toEqual([['新しい絵文字 1件', 'true'], ['更新・取り下げ 0件', 'false'], ['審査一覧', 'false']]);
		expect(panel().textContent).toContain(':tea_time:');
		tabs()[2].click();
		await flush();
		expect(events).toContainEqual(['reviewKind', 'log']);
		expect(panel().textContent).toContain('該当する審査はありません');
		panel().querySelector<HTMLButtonElement>('[data-panel-back]')!.click();
		await flush();
		expect(events).toContainEqual(['panel', null]);
	});

	test('申請の「…」：状態ごとの操作だけを出す', async () => {
		const { target, hosts, events } = await mount({ tab: 'emoji', own: [emoji('a', 'pending'), emoji('b', 'approved', { currentEmoji: { id: 'e', name: 'b', imageUrl: 'x' } }), emoji('c', 'rejected', { resolvedComment: '理由' }), emoji('e', 'held', { canResubmit: true }), emoji('d', 'approved', { currentEmoji: { id: 'f', name: 'd', imageUrl: 'x' }, latestChange: { kind: 'updateImage', status: 'pending' } })] });
		const actions = async (name: string) => {
			label(target, `:${name}: の操作`).click();
			await flush();
			return [...hosts.overlay.querySelectorAll('[class*="action_"], [class*="actions"] > *')].map(el => el.textContent).filter((text, index, all) => all.indexOf(text) === index);
		};
		expect(await actions('a')).toEqual(['申請を取り消す']);
		expect(await actions('b')).toEqual(['画像を更新', '取り下げを申請']);
		expect(await actions('c')).toEqual(['利用できる操作はありません']);
		expect(hosts.overlay.textContent).toContain('理由');
		expect(await actions('d')).toEqual(['変更の履歴']);
		// 変更の履歴は、シートの中で開く
		label(hosts.overlay, '変更の履歴').click();
		await flush();
		expect(hosts.overlay.textContent).toContain('表情を明るく');
		expect(calls('hata/feedback/emoji-change-requests').at(-1)).toMatchObject({ originalRequestId: 'd' });
		// 修正して再申請は、できるときだけ
		expect(await actions('e')).toEqual(['申請を取り消す', '修正して再申請（申請枠は無消費）']);
		label(hosts.overlay, '修正して再申請').click();
		expect(events).toContainEqual(['resubmit', 'e']);
		await actions('b');
		label(hosts.overlay, '画像を更新').click();
		expect(events).toContainEqual(['change', 'b', 'updateImage']);
	});

	test('詳細は横から滑り込む面。開いているあいだは知らせもその中。閉じる動きのあいだは中身を残す', async () => {
		const { hosts, state, events } = await mount();
		const panel = () => hosts.overlay.querySelector<HTMLElement>('section[aria-label="イシューの中身"]')!;
		expect(panel().dataset.open).toBe('false');
		expect(panel().hasAttribute('inert')).toBe(true);
		state.issueId = 'i148';
		await flush();
		expect(panel().dataset.open).toBe('true');
		expect(panel().hasAttribute('inert')).toBe(false);
		expect(panel().textContent).toContain('#148');
		expect(panel().querySelector('h3')?.textContent).toBe('題名148');
		expect(surface.register).toHaveBeenCalledTimes(1);
		// タブの入れ物が無い面では、面の上に出す（今までどおり）
		expect((surface.register.mock.calls[0][0] as HTMLElement).hasAttribute('data-panel-notice')).toBe(false);
		// コメントの入力欄は書いた行数に合わせて伸びる（値の決め方は use-growing-textarea.test.ts）
		const textarea = panel().querySelector('textarea')!;
		Object.defineProperties(textarea, { offsetHeight: { configurable: true, get: () => 56 }, clientHeight: { configurable: true, get: () => 56 }, scrollHeight: { configurable: true, get: () => 96 } });
		textarea.value = '1行目';
		textarea.dispatchEvent(new Event('input'));
		await flush();
		expect(textarea.style.height).toBe('96px');
		const writeText = vi.fn(async () => {});
		Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } });
		expect(panel().querySelector('h3')?.classList.contains('_selectable')).toBe(true);
		expect([...panel().querySelectorAll('._selectable')].map(el => el.textContent)).toEqual(expect.arrayContaining(['題名148', '本文', 'コメント本文']));
		expect(panel().querySelector('button[aria-label="copyBody"]')).toBeNull();
		label(panel(), 'その他の操作').click();
		const menuItems = menu.open.mock.calls[0][0] as { text?: string; action?: () => void }[];
		expect(menuItems.map(item => item.text).filter(Boolean)).toEqual(['copyTitle', 'copyBody', '状態', '優先度', '固定', '受付を終了']);
		menuItems.find(item => item.text === 'copyBody')!.action!();
		await flush();
		expect(writeText).toHaveBeenLastCalledWith('本文');
		expect(notify).toHaveBeenLastCalledWith('copied:{"label":"body"}');
		panel().querySelector<HTMLButtonElement>('button[aria-label="コメントの操作"]')!.click();
		const commentItems = menu.open.mock.calls[1][0] as { text?: string; action?: () => void }[];
		commentItems.find(item => item.text === 'copyContent')!.action!();
		await flush();
		expect(writeText).toHaveBeenLastCalledWith('コメント本文');
		expect(notify).toHaveBeenLastCalledWith('copied:{"label":"comment"}');
		label(panel(), '戻る').click();
		await flush();
		expect(events).toContainEqual(['closeIssue']);
		expect(panel().dataset.open).toBe('false');
		expect(panel().querySelector('h3')?.textContent).toBe('題名148');
		expect(surface.release).toHaveBeenCalledTimes(1);
		const end = new Event('transitionend', { bubbles: true });
		Object.defineProperty(end, 'propertyName', { value: 'transform' });
		panel().dispatchEvent(end);
		await flush();
		expect(panel().querySelector('h3')).toBeNull();
	});

	// 2026-11-24：イシューの管理（段階5）。詳細の「…」から、そのイシューを選んで開く
	test('モデレーターは詳細の「…」から管理を開ける。管理からイシューの画面へ戻ると、下の詳細が見える', async () => {
		const { hosts, state, events } = await mount({ isStaff: true });
		state.issueId = 'i148';
		await flush();
		const detail = hosts.overlay.querySelector<HTMLElement>('section[aria-label="イシューの中身"]')!;
		label(detail, 'その他の操作').click();
		const items = menu.open.mock.calls[0][0] as { text?: string; action?: () => void }[];
		items.find(item => item.text === '管理画面で開く')!.action!();
		await flush();
		expect(events).toContainEqual(['openManage', 'i148']);
		const panel = hosts.overlay.querySelector<HTMLElement>('section[aria-label="イシューの管理"][data-open]')!;
		expect(panel.dataset.open).toBe('true');
		expect(panel.querySelector('h1')?.textContent).toBe('Manageイシューの管理');
		const inner = panel.querySelector<HTMLElement>('section[role="dialog"]')!;
		expect(inner.querySelector('h2')?.textContent).toBe('題名148');
		label(inner, '#148 をイシューの画面で開く').click();
		await flush();
		expect(events.at(-1)).toEqual(['closeManage']);
		expect([panel.dataset.open, detail.dataset.open]).toEqual(['false', 'true']);
	});

	test('見えていないあいだは、シェルの面に何も残さない', async () => {
		const { hosts, state } = await mount({ isStaff: true });
		expect(hosts.caseHost.childElementCount).toBeGreaterThan(0);
		expect(hosts.overlay.childElementCount).toBeGreaterThan(0);
		state.active = false;
		await flush();
		expect([hosts.header.childElementCount, hosts.caseHost.childElementCount, hosts.overlay.childElementCount]).toEqual([0, 0, 0]);
	});
});
