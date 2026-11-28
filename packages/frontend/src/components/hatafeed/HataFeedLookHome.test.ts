/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

vi.mock('@/i.js', () => ({ $i: { id: 'me', username: 'me', name: '旗茶' } }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', () => {
	const shared = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	const sharedx = new Proxy<Record<string, (params: Record<string, unknown>) => string>>({}, { get: (_target, key) => (params: Record<string, unknown>) => `${String(key)}:${JSON.stringify(params)}` });
	return { i18n: {
		ts: { _hata: { _hatafeed: { _shared: shared, _emojiChangeCommon: shared, _notificationGroup: shared } } },
		tsx: { _hata: { _hatafeed: { _shared: sharedx, _notificationGroup: sharedx } } },
	} };
});

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));

import HataFeedLookHome from './HataFeedLookHome.vue';

const notif = (id: string, type: string, extra: Record<string, unknown> = {}) => ({ id, createdAt: '2026-11-24T03:00:00.000Z', type, message: '', isRead: false, actor: { id: 'k', name: 'こまち', username: 'komachi' }, feedbackId: null, emojiRequestId: null, ...extra });

function respond(notifications: unknown[]) {
	api.call.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		switch (endpoint) {
			case 'hata/feedback/notifications': return { notifications, unreadCount: notifications.filter(item => !(item as { isRead: boolean }).isRead).length };
			case 'hata/feedback/notifications/read': return {};
			case 'hata/feedback/issues/status-counts': return params.createdById ? { total: 11, resolved: 7, open: 4 } : { total: 6 };
			case 'hata/feedback/issues': return params.assignment ? [{ id: 'u1', number: 148, pinned: false }, { id: 'u2', number: 144, pinned: false }] : [{ id: 'i148', number: 148, title: '下書きが消えることがある', status: 'open', category: 'bug', createdAt: '2026-11-24T01:00:00.000Z', commentsCount: 3, agreementsCount: 12, pinned: false, closed: false }];
			case 'hata/feedback/emoji-requests': return [{ id: 'e1', status: 'approved' }, { id: 'e2', status: 'rejected' }];
			default: return {};
		}
	});
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; api.call.mockReset(); });

async function mount(options: { isStaff?: boolean; canManage?: boolean; notifications?: unknown[]; arrangement?: 'wide' | 'compact' | 'single' } = {}) {
	respond(options.notifications ?? []);
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const events: [string, ...unknown[]][] = [];
	const on = (name: string) => (...args: unknown[]) => { events.push([name, ...args]); };
	const app = createApp(defineComponent({ render: () => h(HataFeedLookHome, {
		projectId: 'p1', isStaff: options.isStaff ?? false, canManage: options.canManage ?? false, active: true,
		ownEmojiRequests: [{ id: 'h1', name: 'hmm', status: 'held', resolvedComment: '線の太さをそろえてほしい', imageUrl: 'https://example.invalid/hmm.webp' }] as never,
		emojiRequests: options.isStaff ? [{ id: 'p1', name: 'tea_time', status: 'pending' }] as never : [],
		emojiChangeRequests: [], arrangement: options.arrangement,
		onIssue: on('issue'), onNavigate: on('navigate'), onCreate: on('create'), onOwnEmoji: on('ownEmoji'), onPortal: on('portal'), onReview: on('review'), onUnassigned: on('unassigned'), onNotifications: on('notifications'), onUnread: on('unread'),
	}) }));
	app.component('MkTime', { props: ['time', 'mode'], render: () => h('time') });
	app.component('MkUserName', { props: ['user'], setup: props => () => h('span', { 'data-user': (props.user as { name: string }).name }, (props.user as { name: string }).name) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); }
	return { target, events };
}

describe('HataFeed home (new design)', () => {
	test('対応が必要は1段に2枚見せて、あと◯件で全部見せる。押すとそれぞれの行き先へ', async () => {
		const { target, events } = await mount({ isStaff: true, notifications: [
			notif('n1', 'commentQuestion', { feedbackId: 'i147', issue: { number: 147, title: 'カレンダーを週で見たい' } }),
			notif('n2', 'newComment', { feedbackId: 'i148', issue: { number: 148, title: '下書きが消えることがある' } }),
			notif('n3', 'newComment', { feedbackId: 'i148', issue: { number: 148, title: '下書きが消えることがある' } }),
		] });
		const todo = target.querySelector<HTMLElement>('section[aria-labelledby$="-todo"]')!;
		const titles = () => [...todo.querySelectorAll('b')].map(el => el.textContent);
		expect(titles()).toEqual(['モデレーターから質問', ':hmm: が保留になりました', '#148 に新しい返信 2件', '絵文字の審査 1件', '担当未定のイシュー 2件']);
		const rows = () => [...todo.querySelectorAll<HTMLElement>('[data-hidden]')].map(el => el.dataset.hidden);
		expect(rows()).toEqual(['false', 'false', 'true', 'true', 'true']);
		const more = [...todo.querySelectorAll('button')].find(el => el.textContent?.includes('あと3件'))!;
		expect(more.getAttribute('aria-expanded')).toBe('false');
		more.click();
		await nextTick();
		expect(rows()).toEqual(['false', 'false', 'false', 'false', 'false']);
		expect(todo.querySelector('button[aria-expanded="true"]')?.textContent).toContain('折りたたむ');
		expect(todo.querySelector('img')?.getAttribute('src')).toBe('https://example.invalid/hmm.webp');
		for (const button of [...todo.querySelectorAll<HTMLButtonElement>('button')].filter(el => ['回答', '確認', '審査'].includes(el.textContent ?? ''))) button.click();
		expect(events.filter(([name]) => !['unread'].includes(name))).toEqual([['issue', 'i147'], ['ownEmoji', 'h1'], ['issue', 'i148'], ['review'], ['unassigned']]);
	});

	test('やれることは6つ。それぞれの画面・作成へ', async () => {
		const { target, events } = await mount();
		const can = target.querySelector<HTMLElement>('section[aria-labelledby$="-can"]')!;
		const tiles = [...can.querySelectorAll<HTMLButtonElement>('button')];
		expect(tiles.map(el => el.querySelector('b')?.textContent)).toEqual(['イシューを作成', 'イシューを見る', '絵文字申請', '申請した絵文字を見る', 'ロードマップを確認', 'ベータ機能を試用']);
		expect(tiles.map(el => el.querySelector('span[class*="canEn"]')?.textContent)).toEqual(['NEW ISSUE', 'ISSUES', 'EMOJI REQUEST', 'MY EMOJI', 'ROADMAP', 'BETA']);
		for (const tile of tiles) tile.click();
		expect(events.filter(([name]) => name !== 'unread')).toEqual([['create', 'issue'], ['navigate', 'issues'], ['create', 'emoji'], ['ownEmoji', null], ['navigate', 'roadmap'], ['navigate', 'beta']]);
	});

	test('カスタム絵文字の管理の権限がある人のやれることは、絵文字を追加とポータル', async () => {
		const { target, events } = await mount({ canManage: true });
		const tiles = [...target.querySelectorAll<HTMLButtonElement>('section[aria-labelledby$="-can"] button')];
		expect(tiles.map(el => el.querySelector('b')?.textContent)).toEqual(['イシューを作成', 'イシューを見る', '絵文字を追加', 'カスタム絵文字ポータル', 'ロードマップを確認', 'ベータ機能を試用']);
		expect(tiles.map(el => el.querySelector('span[class*="canEn"]')?.textContent)).toEqual(['NEW ISSUE', 'ISSUES', 'ADD EMOJI', 'CUSTOM EMOJI', 'ROADMAP', 'BETA']);
		tiles[2].click();
		tiles[3].click();
		expect(events.filter(([name]) => name !== 'unread')).toEqual([['create', 'emoji'], ['portal']]);
	});

	test('軌跡は絵文字とイシューの件数と、読み上げの帯。イシューの見出しに未完了の件数', async () => {
		const { target } = await mount();
		const trail = target.querySelector<HTMLElement>('section[aria-labelledby$="-trail"]')!;
		expect([...trail.querySelectorAll('dd b')].map(el => el.textContent)).toEqual(['2', '1', '1', '11', '7', '4']);
		expect([...trail.querySelectorAll('[role="img"][aria-label]')].map(el => el.getAttribute('aria-label'))).toEqual(['申請 2件のうち、承認 1件・リジェクト 1件', '作成 11件のうち、解決済み 7件・未解決 4件']);
		const issues = target.querySelector<HTMLElement>('section[aria-labelledby$="-issues"]')!;
		expect(issues.querySelector('h2')?.textContent).toBe('イシュー6');
		expect(issues.querySelector('[aria-label="コメント"]')?.parentElement?.textContent).toBe('3');
	});

	test('アクティビティは通知。未読の件数と印、すべて既読で消える。名前は MkUserName', async () => {
		const { target, events } = await mount({ notifications: [
			notif('n1', 'newComment', { feedbackId: 'i148', issue: { number: 148, title: '下書きが消えることがある' }, commentText: 'わたしも iPhone で同じことがありました' }),
			notif('n2', 'issueStatusChanged', { feedbackId: 'i145', issue: { number: 145, title: '通知の既読' }, message: 'イシュー「通知の既読」の状態が「対応中」に変更されました。', isRead: true, actor: null }),
		] });
		const activity = target.querySelector<HTMLElement>('section[aria-labelledby$="-activity"]')!;
		expect(activity.querySelector('h2')?.textContent).toBe('アクティビティ1');
		expect(activity.querySelector('[data-user="こまち"]')).not.toBeNull();
		expect(activity.textContent).toContain(' が #148 にコメント');
		expect(activity.textContent).toContain('わたしも iPhone で同じことがありました');
		expect(activity.textContent).toContain('#145 の状態が「対応中」に変更');
		expect(activity.querySelectorAll('[aria-label="未読"]')).toHaveLength(1);
		activity.querySelector<HTMLButtonElement>('[aria-label="すべて既読にする"]')!.click();
		for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); }
		expect(activity.querySelectorAll('[aria-label="未読"]')).toHaveLength(0);
		expect(activity.querySelector('h2')?.textContent).toBe('アクティビティ');
		expect(events.at(-1)).toEqual(['unread', 0]);
		activity.querySelector<HTMLButtonElement>('[aria-label="通知をすべて表示"]')!.click();
		expect(events.at(-1)).toEqual(['notifications']);
	});

	// デッキの窓（キャンバス HataFeedDeck）：左＝やれること → 軌跡 → アクティビティ、右＝対応が必要 → イシュー。全体を1つにスクロールする
	test('デッキの窓は2列。対応が必要は1段に1枚で2件、アクティビティは8件まで、タイルの矢印は出さない', async () => {
		const notifications = [
			notif('q1', 'commentQuestion', { feedbackId: 'i147', issue: { number: 147, title: 'カレンダーを週で見たい' } }),
			...Array.from({ length: 11 }, (_, index) => notif(`s${index}`, 'issueStatusChanged', { feedbackId: `j${index}`, issue: { number: index + 1, title: '通知の既読' }, isRead: true, actor: null })),
		];
		const order = (column: Element) => [...column.querySelectorAll('section')].map(el => el.getAttribute('aria-labelledby')!.replace(/^.*-/u, ''));
		const wide = await mount({ isStaff: true, notifications });
		// 陽性対照：PC は アクティビティを全部（12件）出し、タイルに矢印がある
		expect(wide.target.querySelectorAll('section[aria-labelledby$="-activity"] .hfl-row')).toHaveLength(12);
		expect(wide.target.querySelectorAll('.hfl-can-go')).toHaveLength(6);
		expect(order(wide.target)).toEqual(['todo', 'can', 'trail', 'issues', 'activity']);
		expect(wide.target.querySelector<HTMLElement>('[style*="--hfl-todo-per"]')!.style.getPropertyValue('--hfl-todo-rows')).toBe('1');
		cleanup?.();
		const { target } = await mount({ isStaff: true, notifications, arrangement: 'compact' });
		const root = target.querySelector<HTMLElement>('[data-arrangement]')!;
		expect(root.dataset.arrangement).toBe('compact');
		const columns = [...root.firstElementChild!.children];
		// 利用者の裁定（2026-11-26）：2列ではアクティビティを右の広い列へ（折りたたみスマホで右の下が大きく空いていた）
		expect(columns.map(order)).toEqual([['can', 'trail'], ['todo', 'issues', 'activity']]);
		expect(target.querySelectorAll('section[aria-labelledby$="-activity"] .hfl-row')).toHaveLength(8);
		expect(target.querySelectorAll('.hfl-can-go')).toHaveLength(0);
		const list = target.querySelector<HTMLElement>('[style*="--hfl-todo-per"]')!;
		const rows = () => [...list.querySelectorAll<HTMLElement>('[data-hidden]')].map(el => el.dataset.hidden);
		expect([list.style.getPropertyValue('--hfl-todo-per'), list.style.getPropertyValue('--hfl-todo-rows')]).toEqual(['1', '2']);
		expect(rows()).toEqual(['false', 'false', 'true', 'true']);
		[...target.querySelectorAll('button')].find(el => el.textContent?.startsWith('あと2件'))!.click();
		await nextTick();
		expect(rows()).toEqual(['false', 'false', 'false', 'false']);
		expect(list.style.getPropertyValue('--hfl-todo-rows')).toBe('4');
	});

	test('1列（さらに狭い窓）は今までどおり、アクティビティは左の列（並べたときは最後）', async () => {
		const { target } = await mount({ isStaff: true, arrangement: 'single' });
		const root = target.querySelector<HTMLElement>('[data-arrangement]')!;
		const order = (column: Element) => [...column.querySelectorAll('section')].map(el => el.getAttribute('aria-labelledby')!.replace(/^.*-/u, ''));
		expect([...root.firstElementChild!.children].map(order)).toEqual([['can', 'trail', 'activity'], ['todo', 'issues']]);
		// アクティビティは1つだけ（陽性対照：2列のときは右の列にだけある）
		expect(target.querySelectorAll('section[aria-labelledby$="-activity"]')).toHaveLength(1);
	});

	// 利用者の指示（2026-11-25）：左の列の下の端を、右のアクティビティとそろえる。低い窓では伸びず、押しつぶしもしない
	test('高い窓では、やれること・軌跡・イシューが伸びて下の端がそろう', () => {
		const style = (file: string) => { const source = readFileSync(resolve(process.cwd(), 'src/components/hatafeed', file), 'utf8'); return source.slice(source.indexOf('<style module>')); };
		const rule = (css: string, selector: string) => css.slice(css.indexOf(`\n${selector} {`)).split('}')[0];
		const home = style('HataFeedLookHome.vue'), can = style('HataFeedHomeCan.vue'), trail = style('HataFeedHomeTrail.vue');
		for (const [css, selector] of [[home, '.middle'], [home, '.stack > section'], [can, '.grid'], [trail, '.trail'], [trail, '.box']]) expect(rule(css, selector), selector).toMatch(/flex: 1 0 auto;/u);
		expect(rule(home, '.stack > section:first-child')).toContain('flex-grow: 2;');
		expect(rule(can, '.grid')).toContain('grid-auto-rows: minmax(92px, 1fr);');
		expect(rule(can, '.can')).toMatch(/height: 0;\s+min-height: 100%;/u);
		// 狭い窓（デッキ）は今までどおり（全体を1つにスクロール）
		expect(rule(can, ".grid[data-compact='true']")).toContain('flex: none; grid-auto-rows: 96px;');
	});

	test('何も無いとき：対応が必要はお知らせだけ（絵文字の保留も無い人）', async () => {
		respond([]);
		const { target } = await mount({ notifications: [] });
		// ownEmojiRequests に保留が1件あるので、1件だけ出る（あと◯件は出さない）
		const todo = target.querySelector<HTMLElement>('section[aria-labelledby$="-todo"]')!;
		expect([...todo.querySelectorAll('b')].map(el => el.textContent)).toEqual([':hmm: が保留になりました']);
		expect([...todo.querySelectorAll('button')].some(el => el.textContent?.startsWith('あと'))).toBe(false);
	});
});

// 旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本は preview を渡す。API は読まず、既読も見本の中だけ
describe('HataFeed home sample (preview)', () => {
	test('preview を渡すと API を読まずにそれを出し、すべて既読も通信しない', async () => {
		const { welcomeHataFeed } = await import('@/pages/welcome-peek/welcome-look-samples.js');
		const sample = welcomeHataFeed(new Date('2026-11-28T09:41:00+09:00'));
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const events: unknown[] = [];
		const app = createApp(defineComponent({ render: () => h(HataFeedLookHome, {
			projectId: null, isStaff: false, active: false, ownEmojiRequests: sample.ownEmojiRequests, emojiRequests: [], emojiChangeRequests: [], preview: sample.home,
			onUnread: (count: number) => events.push(count),
		}) }));
		app.component('MkTime', { props: ['time', 'mode'], render: () => h('time') });
		app.component('MkUserName', { props: ['user'], setup: props => () => h('span', (props.user as { name: string }).name) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); }
		expect(api.call).not.toHaveBeenCalled();
		const todo = target.querySelector<HTMLElement>('section[aria-labelledby$="-todo"]')!;
		expect([...todo.querySelectorAll('b')].map(el => el.textContent)).toEqual(['モデレーターから質問', ':hatakyu_heart: が保留になりました']);
		expect(target.querySelector('section[aria-labelledby$="-issues"]')?.textContent).toContain('予定をもっと見つけやすくしたい');
		expect(events).toEqual([2]);
		const readAll = [...target.querySelectorAll<HTMLButtonElement>('section[aria-labelledby$="-activity"] button')].find(item => /既読/.test(item.getAttribute('aria-label') ?? item.textContent ?? ''));
		expect(readAll).toBeDefined();
		readAll!.click();
		for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); }
		expect(api.call).not.toHaveBeenCalled();
		expect(events).toEqual([2, 0]);
	});
});
