/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, provide, ref } from 'vue';

const loaders = vi.hoisted(() => ({ issues: vi.fn(), reading: vi.fn(), notices: vi.fn(), unread: vi.fn() }));
const account = vi.hoisted(() => ({ value: { id: 'me', loggedInDays: 129 } as Record<string, unknown> | null }));
vi.mock('@/utility/hatagoes-home.js', () => ({
	HATAGOES_HOME_PATHS: { issues: '/hatafeed?tab=issues', reading: '/hatady?tab=collection' },
	loadHatagoesIssues: loaders.issues, loadHatagoesReading: loaders.reading, loadHatagoesPlanner: vi.fn(), loadHatagoesFlower: vi.fn(),
}));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: vi.fn(), loadHatagoesJournalV3: vi.fn() }));
vi.mock('@/utility/hata-home-notices.js', () => ({ loadHataHomeNotices: loaders.notices, loadHataHomeUnread: loaders.unread, hataNoticeAge: () => '3分' }));
vi.mock('@/utility/hata-carousel.js', () => ({ loadHataCarousel: vi.fn() }));
vi.mock('@/i.js', () => ({ get $i() { return account.value; } }));
vi.mock('@/components/HyBookCover.vue', () => ({ default: { render: () => h('i', { 'data-cover': '' }) } }));
const remote = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: remote.api }));
import HataskHomeExtra from './HataskHomeExtra.vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';

function shellHost() {
	return { active: ref(true), register: vi.fn(() => () => {}), changed: vi.fn(), home: { navigate: vi.fn(), create: vi.fn(), notifications: vi.fn() } };
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });
beforeEach(() => {
	for (const load of Object.values(loaders)) load.mockReset();
	account.value = { id: 'me', loggedInDays: 129 };
	loaders.issues.mockResolvedValue({ rows: [{ id: 'i8', title: '下書きが消えることがある', detail: '#8 · 受付中 · 不具合', status: 'open', path: '/hatafeed/8' }] });
	loaders.reading.mockResolvedValue({ rows: [{ id: 'b1', title: '雪国', author: '川端康成', coverColorIndex: 2, currentPage: 112, totalPages: 208, progress: 54, path: '/hatady?tab=collection&hgId=b1' }] });
	loaders.notices.mockResolvedValue([{ id: 'n1', brand: 'hatask', name: 'みなと', what: 'がリアクション', snippet: '初霜がおりてた。', initial: 'み', avatarUrl: null, createdAt: '2026-11-17T00:00:00Z', path: '/notes/abc' }, { id: 'n2', brand: 'hatask', name: 'Hatask', what: '', snippet: 'ススキが咲きました。', initial: 'H', avatarUrl: null, createdAt: '2026-11-17T00:00:00Z', path: null }]);
	loaders.unread.mockResolvedValue(3);
	remote.api.mockReset();
	remote.api.mockImplementation(async (endpoint: string) => {
		if (endpoint === 'hata/login-ranking') return { rank: 1, totalUsers: 20 };
		if (endpoint === 'hatask/support/show') return { isSupporter: true };
		if (endpoint === 'hata/hatagoes/carousel/show') return { apps: [], support: { visible: true, community: [{ label: 'Discord', url: 'https://discord.gg/abc' }, { label: 'お知らせ', url: 'https://example.org/news' }], showStatus: true, benefitsButton: true } };
		throw new Error(`unexpected ${endpoint}`);
	});
});

async function flush() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(kind: string, host: ReturnType<typeof shellHost> | null, active = true) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ setup: () => { if (host) provide(HATA_GOES_HOST, host as never); return () => h(HataskHomeExtra, { kind, active } as never); } });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();
	return target;
}

const button = (root: Element, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === label || el.getAttribute('aria-label') === label)!;

describe('cards the merged PC home adds from outside the Hatask page (Hatask integration step 1b)', () => {
	test('shows nothing and loads nothing outside the shell', async () => {
		for (const kind of ['feed', 'notices', 'reading', 'login']) {
			const root = await mount(kind, null);
			expect(root.querySelector('[data-home-extra]')).toBeNull();
			cleanup?.();
		}
		expect(loaders.issues).not.toHaveBeenCalled();
		expect(loaders.notices).not.toHaveBeenCalled();
	});

	test('HataFeed lists the issues, opens one, and creates an issue or an emoji request through the shell', async () => {
		const host = shellHost();
		const root = await mount('feed', host);
		expect(root.querySelector('[data-home-extra="feed"] h2')?.textContent).toBe('HataFeed1');
		button(root, '#8受付中不具合下書きが消えることがある').click();
		expect(host.home.navigate).toHaveBeenCalledWith('/hatafeed/8');
		button(root, 'ALL').click();
		expect(host.home.navigate).toHaveBeenLastCalledWith('/hatafeed?tab=issues');
		button(root, 'HataFeedに出す').click();
		await nextTick();
		button(root, '絵文字申請').click();
		expect(host.home.create).toHaveBeenCalledWith('hatafeed', 'emoji');
	});

	// 段階⑥（キャンバス MergedPC）：＋に「申請の状況」（審査待ちの数）と、管理者・モデレーターの「申請を確認（管理）」
	test.each([true, false])('HataFeed ＋ shows my pending emoji requests and the review entry only for staff (staff=%s)', async staff => {
		const base = remote.api.getMockImplementation()!;
		remote.api.mockImplementation(async (endpoint: string, params: unknown) => {
			if (endpoint === 'hata/feedback/available') return { isStaff: staff };
			if (endpoint === 'hata/feedback/emoji-requests') return [{ status: 'pending' }, { status: 'approved' }, { status: 'pending' }];
			return base(endpoint, params);
		});
		const host = shellHost();
		const root = await mount('feed', host);
		expect(remote.api).not.toHaveBeenCalledWith('hata/feedback/available', {}); // 開くまで読まない
		button(root, 'HataFeedに出す').click();
		await flush();
		expect(remote.api).toHaveBeenCalledWith('hata/feedback/emoji-requests', { mine: true, limit: 20 });
		expect(button(root, '申請の状況2')).toBeDefined();
		const review = [...root.querySelectorAll('button')].find(el => el.textContent?.includes('申請を確認（管理）'));
		expect(review != null).toBe(staff);
		if (staff) {
			review!.click();
			expect(host.home.create).toHaveBeenCalledWith('hatafeed', 'review');
			button(root, 'HataFeedに出す').click();
			await flush();
		}
		// 申請の状況は、HataFeed の絵文字（自分の申請）で見る
		button(root, '申請の状況2').click();
		expect(host.home.create).toHaveBeenLastCalledWith('hatafeed', 'ownEmoji');
	});

	test('HataFeed shows the dog when nothing is reported', async () => {
		loaders.issues.mockResolvedValue({ rows: [] });
		const root = await mount('feed', shellHost());
		expect(root.querySelector('[data-home-empty]')?.textContent?.trim()).toBe('Nothing reported');
	});

	test('HataFeed hides itself for people who cannot use it', async () => {
		loaders.issues.mockResolvedValue({ rows: [], unavailable: true });
		const root = await mount('feed', shellHost());
		expect(root.querySelector('[data-home-extra]')).toBeNull();
	});

	test('notifications open their target, or the notifications page when they have none', async () => {
		const host = shellHost();
		const root = await mount('notices', host);
		expect(root.querySelector('h2')?.textContent).toBe('Notifications3');
		button(root, 'みみなとがリアクション初霜がおりてた。3分').click();
		expect(host.home.navigate).toHaveBeenCalledWith('/notes/abc');
		const plain = [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ススキが咲きました。'))!;
		plain.click();
		expect(host.home.notifications).toHaveBeenCalledOnce();
	});

	test('reloads only when the home becomes visible again', async () => {
		const host = shellHost();
		const active = ref(false);
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => { provide(HATA_GOES_HOST, host as never); return () => h(HataskHomeExtra, { kind: 'notices', active: active.value } as never); } });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await flush();
		expect(loaders.notices).not.toHaveBeenCalled();
		active.value = true;
		await flush();
		expect(loaders.notices).toHaveBeenCalledOnce();
	});

	test('Hatady shows the book being read and records through the shell', async () => {
		const host = shellHost();
		const root = await mount('reading', host);
		expect(root.textContent).toContain('雪国');
		expect(root.textContent).toContain('P.112 / 208');
		expect(root.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('54%まで読んだ');
		button(root, 'Hatadyに記録する').click();
		expect(host.home.create).toHaveBeenCalledWith('hatady', 'activity');
	});

	// 段階④：Server Support の欄。中身はコントロールパネル「Apps のカルーセル」、支援中かどうかは支援情報の API。
	test('the support column shows the community links, the supporter badge and the benefits button', async () => {
		const host = shellHost();
		const root = await mount('support', host);
		const card = root.querySelector<HTMLElement>('[data-home-extra="support"]')!;
		expect(card.querySelector('h2')?.textContent).toBe('Server Support');
		expect(card.textContent).toContain('支援中');
		const links = [...card.querySelectorAll<HTMLAnchorElement>('a')];
		expect(links.map(link => [link.getAttribute('aria-label'), link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')])).toEqual([
			['Discord', 'https://discord.gg/abc', '_blank', 'noopener noreferrer'],
			['お知らせ', 'https://example.org/news', '_blank', 'noopener noreferrer'],
		]);
		expect(card.querySelector('a .ti-brand-discord')).not.toBeNull();
		button(card, '支援特典').click();
		expect(host.home.navigate).toHaveBeenCalledWith('/hatask?tab=support');
	});

	test('the support column stays hidden until it is turned on, and asks nothing about the supporter then', async () => {
		remote.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'hata/hatagoes/carousel/show') return { apps: [], support: { visible: false, community: [], showStatus: true, benefitsButton: true } };
			throw new Error(`unexpected ${endpoint}`);
		});
		const root = await mount('support', shellHost());
		expect(root.querySelector('[data-home-extra]')).toBeNull();
		expect(remote.api.mock.calls.map(([endpoint]) => endpoint)).toEqual(['hata/hatagoes/carousel/show']);
	});

	test('login days show the way to the next achievement and open the achievements', async () => {
		const host = shellHost();
		const root = await mount('login', host);
		const card = root.querySelector<HTMLButtonElement>('[data-home-extra="login"]')!;
		expect(card.getAttribute('aria-label')).toBe('ログイン日数 129日');
		expect(card.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('次の実績まであと71日');
		// 段階④：サーバー内の順位（既存の hata/login-ranking）
		expect(card.textContent).toContain('日ログイン ・ サーバー内1位');
		card.click();
		expect(host.home.navigate).toHaveBeenCalledWith('/my/achievements');
		cleanup?.();
		account.value = { id: 'me' };
		expect((await mount('login', host)).querySelector('[data-home-extra]')).toBeNull();
	});

	// 2026-12-13 前からあったこと：細い列（ホームの幅 1100px 前後）で、HataFeed の件数の丸が「ALL」に重なっていた。
	// 見出しの字と件数は、見出しの中の 1 行の入れ物に入れ、入りきらないときは件数が引っ込む（字は切らない。字も入らなければ「…」で切る）
	test('HataFeed and Notifications keep the count in a line of its own inside the heading', async () => {
		for (const [kind, words, count] of [['feed', 'HataFeed', '1'], ['notices', 'Notifications', '3']]) {
			const root = await mount(kind, shellHost());
			const heading = root.querySelector(`[data-home-extra="${kind}"] h2`)!;
			const badge = heading.querySelector('[data-season-count]')!;
			expect(heading.textContent).toBe(`${words}${count}`);
			expect(badge.textContent).toBe(count);
			expect(badge.parentElement).not.toBe(heading);
			expect(badge.parentElement!.parentElement).toBe(heading);
			expect([...badge.parentElement!.children].map(el => el.textContent)).toEqual([words, count]);
			cleanup?.();
			cleanup = undefined;
		}
	});

	test('the count steps aside before the heading runs into ALL, and narrow columns tighten the buttons', async () => {
		const source = (await import('node:fs')).readFileSync((await import('node:path')).resolve(process.cwd(), 'src/components/hatask/HataskHomeExtra.vue'), 'utf8');
		const style = source.slice(source.indexOf('<style'));
		const rule = (selector: string, from = style) => {
			const start = from.indexOf(`\n${selector} {`);
			expect(start, selector).toBeGreaterThan(-1);
			return from.slice(start, from.indexOf('}', start));
		};
		expect(rule('.titleLine')).toMatch(/flex-wrap: wrap;/);
		expect(rule('.titleLine')).toMatch(/height: 20px;/);
		expect(rule('.titleLine')).toMatch(/overflow: hidden;/);
		// 季節の模様（h2::before）が先に縮む。入れ物は縮まず、見出しの幅を超えない
		expect(rule('.titleLine')).toMatch(/flex: none;/);
		expect(rule('.titleLine')).toMatch(/max-width: 100%;/);
		expect(rule('.titleText')).toMatch(/line-height: 20px;/);
		expect(rule('.titleText')).toMatch(/text-overflow: ellipsis;/);
		expect(rule('.circ')).toMatch(/flex: none;/);
		expect(rule('.all')).toMatch(/flex: none;/);
		expect(rule('.iconButton')).toMatch(/flex: none;/);
		const narrowAt = style.indexOf('@container htn (min-width: 960px) and (max-width: 1239px) {');
		expect(narrowAt).toBeGreaterThan(-1);
		const narrow = style.slice(narrowAt, style.indexOf('\n}', narrowAt));
		expect(narrow).toContain('.head { gap: 4px; }');
		expect(narrow).toContain('.all { padding: 0 6px; }');
	});
});
