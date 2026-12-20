/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// CTL から開く「探す」（設計書 6.10）。検索サービス（Task 12 の関数）は切り離して試す。

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { ConcrntCommunityHit, ConcrntSearchFilter } from '@/utility/concrnt/explore.js';
import type { ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';

const calls = vi.hoisted(() => ({
	consent: true,
	search: vi.fn(),
	mainnet: vi.fn(),
	run: vi.fn(),
	popupMenu: vi.fn(),
	sorts: new Map<string, unknown>(),
	openUser: vi.fn(),
	client: {
		getKnownServers: vi.fn(), getServerCommunities: vi.fn(), getMessage: vi.fn(), getUserProfile: vi.fn(),
		addListItem: vi.fn(), removeListItem: vi.fn(), getLists: vi.fn(),
	},
}));
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => calls.consent }));
vi.mock('@/utility/concrnt/explore.js', async importOriginal => ({
	...await importOriginal<object>(),
	searchConcrnt: calls.search,
	isConcrntMainnet: calls.mainnet,
}));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	calls.run.mockImplementation((action: (c: typeof calls.client) => Promise<unknown>) => action(calls.client));
	return {
		concrntState: reactive({ status: 'connected', initialized: true, busy: false, error: null, connection: { ccid: 'con1me', ckid: 'cck1me', domain: 'me.example' }, settings: { profile: 'main', enabled: true }, profiles: [], revision: 0, operations: [] }),
		initializeConcrnt: vi.fn(async () => {}),
		runConcrntAction: calls.run,
		loadConcrntListSelection: vi.fn(async () => null),
		saveConcrntListSelection: vi.fn(async () => {}),
		loadConcrntExploreSort: vi.fn(async () => calls.sorts.get('sort') ?? null),
		saveConcrntExploreSort: vi.fn(async (value: unknown) => { calls.sorts.set('sort', value); }),
	};
});
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { disableShowingAnimatedImages: false, dataSaver: {} }, r: { 'simpleUi.deckMode': { value: false } } } }));
vi.mock('@/os.js', () => ({ popupMenu: calls.popupMenu, popup: vi.fn(() => ({ dispose: vi.fn() })), toast: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: calls.openUser }, useRouter: () => ({ pushByPath: calls.openUser }) }));
vi.mock('@/components/concrnt/ConcrntNote.vue', async () => {
	const { defineComponent, h, inject } = await import('vue');
	const { concrntPostListKey } = await import('@/utility/concrnt/composer.js');
	// 返信・引用の送り先の既定にどのリストを受けたか（undefined は「受けていない」＝共有の選び）。
	return { default: defineComponent({ props: ['message', 'visualMode'], emits: ['update'], setup: p => {
		const postList = inject(concrntPostListKey, null);
		return () => h('article', { 'data-note': p.message.uri, 'data-post-list': postList ? postList.value ?? 'undefined' : 'none' }, p.message.body);
	} }) };
});
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['to', 'link', 'primary', 'rounded'], setup: (p, { slots }) => () => h(p.to ? 'a' : 'button', { href: p.to, 'data-mk-button': '' }, slots.default?.()) }) };
});

import ConcrntExplore from './ConcrntExplore.vue';
import { concrntListState, concrntPinState } from '@/utility/concrnt/composer.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._concrnt._explore;
const SCHEMA_COMMUNITY = 'https://schema.concrnt.world/t/community.json';
const STARS = 'cckv://hoshizora.example/concrnt.world/communities/stars';
const PHOTO = 'cckv://ariake.example/concrnt.world/communities/photo';

const community = (cckv: string, name: string, patch: Partial<ConcrntCommunityHit> = {}): ConcrntCommunityHit => ({ cckv, name, description: `${name}の説明`, sourceServer: 'ariake.example', postCount30d: 12, ...patch });
const communities = (n: number, from = 0) => Array.from({ length: n }, (_, i) => community(`cckv://ariake.example/concrnt.world/communities/c${from + i}`, `コミュニティ${from + i}`));
const list = (uri: string, name: string, timelines: string[] = []): ConcrntList => ({ uri, name, timelines, communities: timelines, pinned: true, excludeSelf: false, defaultPostHome: true, defaultPostTimelines: [] });
const pin = (uri: string): ConcrntPinnedList => ({ uri, defaultPostHome: true, defaultPostTimelines: [] });

const cleanups: Array<() => void> = [];

async function flush() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick(); } }

type Props = { initialTarget?: 'communities' | 'users' | 'posts'; initialFilters?: ConcrntSearchFilter[]; filterLabels?: Record<string, string>; addTo?: string };

async function mountExplore(props: Props = {}, exposed?: { value: unknown }) {
	const close = vi.fn();
	const openCommunity = vi.fn();
	const editLists = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntExplore, { ...props, onClose: close, onOpenCommunity: openCommunity, onEditLists: editLists, ref: (value: unknown) => { if (exposed) exposed.value = value; } }) });
	app.directive('tooltip', {});
	app.directive('appear', {});
	app.component('MkLoading', { render: () => h('p', { 'data-loading': '' }) });
	app.mount(target);
	const unmount = () => { app.unmount(); target.remove(); };
	cleanups.push(unmount);
	await flush();
	const input = () => target.querySelector<HTMLInputElement>('input[type="search"]')!;
	const type = async (value: string) => { input().value = value; input().dispatchEvent(new Event('input')); await nextTick(); };
	const radios = () => [...target.querySelectorAll<HTMLButtonElement>('[role="radiogroup"] [role="radio"]')];
	const cards = () => [...target.querySelectorAll<HTMLElement>('[data-concrnt-community]')];
	const more = () => target.querySelector<HTMLButtonElement>('[data-concrnt-explore-more]');
	return { target, close, openCommunity, editLists, input, type, radios, cards, more, unmount };
}

/** 対象の選び（search.vue と同じく popupMenu）で、label の項目を選ぶ。 */
async function chooseTarget(target: HTMLElement, label: string) {
	target.querySelector<HTMLButtonElement>('[data-concrnt-explore-target]')!.click();
	const items = calls.popupMenu.mock.calls.at(-1)![0] as Array<{ text: string; action: () => void }>;
	items.find(item => item.text === label)!.action();
	await flush();
}

beforeEach(() => {
	calls.consent = true;
	calls.sorts.clear();
	calls.search.mockReset().mockResolvedValue({ hits: communities(3), estimatedTotalHits: 3 });
	calls.mainnet.mockReset().mockResolvedValue(true);
	calls.popupMenu.mockReset();
	calls.openUser.mockReset();
	calls.run.mockClear();
	for (const fn of Object.values(calls.client)) fn.mockReset();
	calls.client.getLists.mockResolvedValue([]);
	calls.client.getUserProfile.mockResolvedValue({ ccid: 'x', id: 'main', name: '', visibility: 'unknown' });
	concrntListState.items = [];
	concrntPinState.items = [];
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.useRealTimers();
});

describe('探す：はじめはコミュニティ', () => {
	test('検索語が無いと「新着」「フォロー中が活発」「全体で活発」が出て、新着で聞く', async () => {
		const { radios, cards } = await mountExplore();
		expect(radios().map(radio => radio.textContent?.trim())).toEqual([copy.sortNew, copy.sortFollowee, copy.sortActive]);
		expect(radios()[0].getAttribute('aria-checked')).toBe('true');
		expect(calls.search).toHaveBeenCalledTimes(1);
		expect(calls.search.mock.calls[0][0]).toBe('communities');
		expect(calls.search.mock.calls[0][1]).toMatchObject({ q: '', sort: 'createdAt:desc', limit: 20, offset: 0 });
		expect(cards()).toHaveLength(3);
	});

	test('「フォロー中が活発」を選ぶと followee と自分の CCID。選んだ並びは次に開いたときも残る（端末の中に覚える）', async () => {
		const first = await mountExplore();
		first.radios()[1].click();
		await flush();
		expect(calls.search.mock.calls.at(-1)![1]).toMatchObject({ sort: 'followee', ccid: 'con1me' });
		first.unmount();
		calls.search.mockClear();
		const second = await mountExplore();
		expect(second.radios()[1].getAttribute('aria-checked')).toBe('true');
		expect(calls.search.mock.calls[0][1]).toMatchObject({ sort: 'followee', ccid: 'con1me' });
	});

	test('「フォロー中が活発」以外では CCID を渡さない', async () => {
		const { radios } = await mountExplore();
		radios()[2].click();
		await flush();
		expect(calls.search.mock.calls.at(-1)![1]).toMatchObject({ sort: 'activityScore:desc' });
		expect(calls.search.mock.calls.at(-1)![1].ccid).toBeUndefined();
	});

	test('ユーザーには「フォロー中が活発」を出さない', async () => {
		calls.search.mockResolvedValue({ hits: [{ ccid: 'con1fuyu', username: 'ふゆ', description: '海の写真', sourceServer: 'ariake.example' }], estimatedTotalHits: 1 });
		const { target, radios } = await mountExplore();
		await chooseTarget(target, copy.users);
		expect(radios().map(radio => radio.textContent?.trim())).toEqual([copy.sortNew, copy.sortActive]);
		expect(calls.search.mock.calls.at(-1)![0]).toBe('users');
		const user = target.querySelector<HTMLElement>('[data-concrnt-user]')!;
		expect(user.textContent).toContain('ふゆ');
		user.click();
		await flush();
		expect(calls.openUser).toHaveBeenCalledWith('/concrnt/users/con1fuyu');
	});

	test('カプセルの下に、検索サービスに問い合わせることと、CCID を送るのは「フォロー中が活発」だけだという一言', async () => {
		const { target } = await mountExplore();
		const notice = target.querySelector('[data-concrnt-explore-notice]')!;
		expect(notice.textContent).toBe(copy.notice);
		expect(copy.notice).toContain('crawler.concrnt.net');
		expect(copy.notice).toContain('CCID');
		// 送るものは検索語・並び方・件数・位置（searchConcrnt が付ける q・sort・limit・offset）。
		expect(copy.notice).toContain('検索語・並び順・件数・位置');
		// 「オプション」は置かない（コンカレの検索に期間・サーバー指定は無い）。
		expect(target.querySelector('[role="search"]')!.querySelectorAll('button')).toHaveLength(2);
	});
});

describe('探す：検索語', () => {
	test('打つと 300ms 待ってから 1 回だけ問い合わせる（関連度順）', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const { type } = await mountExplore();
		calls.search.mockClear();
		await type('写');
		await type('写真');
		vi.advanceTimersByTime(299);
		await flush();
		expect(calls.search).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		await flush();
		expect(calls.search).toHaveBeenCalledTimes(1);
		expect(calls.search.mock.calls[0][1]).toMatchObject({ q: '写真', sort: 'relevance', limit: 20, offset: 0 });
	});

	test('「もっと見る」で 20 件ずつ足し、100 件で止まる（検索サービスの 1 回の上限があるので位置で続きを読む）', async () => {
		calls.search.mockImplementation(async (_tab: string, opts: { offset: number; limit: number }) => ({ hits: communities(opts.limit, opts.offset), estimatedTotalHits: 500 }));
		const { cards, more } = await mountExplore();
		expect(cards()).toHaveLength(20);
		for (let round = 1; round < 5; round++) {
			more()!.click();
			await flush();
			expect(calls.search.mock.calls.at(-1)![1]).toMatchObject({ limit: 20, offset: round * 20 });
			expect(cards()).toHaveLength((round + 1) * 20);
		}
		expect(more()).toBeNull();
		expect(calls.search).toHaveBeenCalledTimes(5);
	});

	test('「フォロー中が活発」は検索語を送らないので、検索語があるときは並びに出さず、選んでいた並びは関連度に戻す（覚えた並びは書き換えない）', async () => {
		calls.sorts.set('sort', { communities: 'followee' });
		const { target, type, radios } = await mountExplore();
		expect(radios()[1].getAttribute('aria-checked')).toBe('true');
		expect(calls.search.mock.calls.at(-1)![1]).toMatchObject({ sort: 'followee', ccid: 'con1me' });
		await type('星');
		target.querySelector<HTMLButtonElement>('[data-concrnt-explore-submit]')!.click();
		await flush();
		expect(calls.search.mock.calls.at(-1)![1]).toMatchObject({ q: '星', sort: 'relevance' });
		expect(calls.search.mock.calls.at(-1)![1]).not.toHaveProperty('ccid');
		target.querySelector<HTMLButtonElement>('[data-concrnt-explore-sort]')!.click();
		const items = calls.popupMenu.mock.calls.at(-1)![0] as Array<{ text: string }>;
		expect(items.map(item => item.text)).toEqual([copy.sortRelevance, copy.sortNew, copy.sortActive]);
		expect(calls.sorts.get('sort')).toEqual({ communities: 'followee' });
	});

	test('検索語があると件数（表示の言語の数の書き方）と並びの選び', async () => {
		calls.search.mockResolvedValue({ hits: communities(3), estimatedTotalHits: 1234 });
		const { target, type } = await mountExplore();
		await type('星');
		target.querySelector<HTMLButtonElement>('[data-concrnt-explore-submit]')!.click();
		await flush();
		expect(target.querySelector('[data-concrnt-explore-count]')!.textContent).toContain(new Intl.NumberFormat('ja-JP').format(1234));
		target.querySelector<HTMLButtonElement>('[data-concrnt-explore-sort]')!.click();
		const items = calls.popupMenu.mock.calls.at(-1)![0] as Array<{ text: string; action: () => void }>;
		expect(items.map(item => item.text)).toEqual([copy.sortRelevance, copy.sortNew, copy.sortActive]);
		items[1].action();
		await flush();
		expect(calls.search.mock.calls.at(-1)![1]).toMatchObject({ q: '星', sort: 'createdAt:desc' });
	});
});

describe('探す：投稿', () => {
	test('検索語が無いと説明だけで、検索サービスに聞かない', async () => {
		const { target } = await mountExplore();
		calls.search.mockClear();
		await chooseTarget(target, copy.posts);
		expect(calls.search).not.toHaveBeenCalled();
		expect(target.textContent).toContain(copy.postsLeadTitle);
		expect(target.querySelector('[role="radiogroup"]')).toBeNull();
	});

	test('in: の札があると投稿から始まり、カプセルに札が出て、札の ×（ti-x）で外れる', async () => {
		calls.search.mockResolvedValue({ hits: [{ cckv: 'cckv://con1a/concrnt.world/profiles/main/posts/1', author: 'con1a', schema: 'x', createdAt: '2026-12-13T00:00:00Z' }], estimatedTotalHits: 1 });
		calls.client.getMessage.mockImplementation(async (uri: string) => ({ uri, body: '星の写真', author: 'con1a' }));
		const { target } = await mountExplore({ initialFilters: [{ kind: 'in', value: STARS }], filterLabels: { [STARS]: '夜空と星' } });
		expect(calls.search.mock.calls[0][0]).toBe('posts');
		expect(calls.search.mock.calls[0][1].q).toBe(`in:${STARS}`);
		const chip = target.querySelector<HTMLElement>('[role="search"] [data-concrnt-filter]')!;
		expect(chip.textContent).toContain('夜空と星');
		// 投稿の中身は検索の結果ではなく、元の文書を取って描く。
		expect(calls.client.getMessage).toHaveBeenCalledWith('cckv://con1a/concrnt.world/profiles/main/posts/1');
		expect(target.querySelector('[data-note]')!.textContent).toBe('星の写真');
		// 結果のカードからの返信・引用は、見えていない共有の選びではなくホームだけを既定にする（裁定 29）。
		expect(target.querySelector('[data-note]')!.getAttribute('data-post-list')).toBe('');
		calls.search.mockClear();
		const remove = chip.querySelector<HTMLButtonElement>('button')!;
		expect(remove.innerHTML).toContain('ti-x');
		remove.click();
		await flush();
		expect(target.querySelector('[data-concrnt-filter]')).toBeNull();
		expect(calls.search).not.toHaveBeenCalled();
		expect(target.textContent).toContain(copy.postsLeadTitle);
	});

	test('1 ページ目の投稿を読み直している途中で「もっと見る」を押しても、1 ページ目の 20 件は全部出る', async () => {
		const post = (n: number) => ({ cckv: `cckv://con1a/p/${n}`, author: 'con1a', schema: 'x', createdAt: '2026-12-13T00:00:00Z' });
		calls.search.mockImplementation(async (_tab: string, opts: { offset: number; limit: number }) => ({ hits: Array.from({ length: opts.limit }, (_, i) => post(opts.offset + i)), estimatedTotalHits: 100 }));
		// 1 ページ目の読みは止めておき、もっと見るのあとで放す。
		const held: Array<() => void> = [];
		calls.client.getMessage.mockImplementation((uri: string) => {
			const n = Number(uri.split('/').at(-1));
			const message = { uri, body: `投稿${n}`, author: 'con1a' };
			if (n < 20) return new Promise(resolve => held.push(() => resolve(message)));
			return Promise.resolve(message);
		});
		const { target, more } = await mountExplore({ initialFilters: [{ kind: 'author', value: 'con1a' }] });
		expect(held).toHaveLength(4);
		more()!.click();
		await flush();
		expect(calls.search.mock.calls.at(-1)![1]).toMatchObject({ offset: 20 });
		while (held.length) { held.splice(0).forEach(release => release()); await flush(); }
		await flush();
		const shown = [...target.querySelectorAll<HTMLElement>('[data-note]')].map(note => note.dataset.note);
		expect(shown).toHaveLength(40);
		// 並びは検索の答えの順のまま。
		expect(shown).toEqual(Array.from({ length: 40 }, (_, i) => `cckv://con1a/p/${i}`));
		expect(target.querySelector('[data-concrnt-explore-unavailable]')).toBeNull();
	});

	test('検索語を替えた直後に、前の検索の投稿の読みが着いても出さない', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		calls.search.mockImplementation(async (_tab: string, opts: { q: string }) => ({ hits: [{ cckv: `cckv://con1a/p/${opts.q.includes('猫') ? 'cat' : 'old'}`, author: 'con1a', schema: 'x', createdAt: '2026-12-13T00:00:00Z' }], estimatedTotalHits: 1 }));
		let releaseOld: (() => void) | null = null;
		calls.client.getMessage.mockImplementation((uri: string) => {
			const message = { uri, body: uri, author: 'con1a' };
			if (uri.endsWith('old')) return new Promise(resolve => { releaseOld = () => resolve(message); });
			return Promise.resolve(message);
		});
		const { target, type } = await mountExplore({ initialFilters: [{ kind: 'author', value: 'con1a' }] });
		expect(releaseOld).not.toBeNull();
		await type('猫');
		vi.advanceTimersByTime(300);
		await flush();
		releaseOld!();
		await flush();
		const shown = [...target.querySelectorAll<HTMLElement>('[data-note]')].map(note => note.dataset.note);
		expect(shown).toEqual(['cckv://con1a/p/cat']);
	});

	// 旗鯖fork: 消えた投稿（resolve が 404）は数えずに黙って飛ばす（V1）。
	test('消えた投稿（404）は「読めなかった」に数えない', async () => {
		const { ConcrntProtocolError } = await import('@/utility/concrnt/protocol.js');
		calls.search.mockResolvedValue({ hits: [1, 2].map(n => ({ cckv: `cckv://con1a/p/${n}`, author: 'con1a', schema: 'x', createdAt: '2026-12-13T00:00:00Z' })), estimatedTotalHits: 2 });
		calls.client.getMessage.mockImplementation(async (uri: string) => { if (uri.endsWith('2')) throw new ConcrntProtocolError('network', 404); return { uri, body: 'ok' }; });
		const { target } = await mountExplore({ initialFilters: [{ kind: 'author', value: 'con1a' }] });
		expect(target.querySelectorAll('[data-note]')).toHaveLength(1);
		expect(target.querySelector('[data-concrnt-explore-unavailable]')).toBeNull();
	});

	test('読めなかった投稿は数だけ知らせる', async () => {
		calls.search.mockResolvedValue({ hits: [1, 2].map(n => ({ cckv: `cckv://con1a/p/${n}`, author: 'con1a', schema: 'x', createdAt: '2026-12-13T00:00:00Z' })), estimatedTotalHits: 2 });
		calls.client.getMessage.mockImplementation(async (uri: string) => { if (uri.endsWith('2')) throw new Error('gone'); return { uri, body: 'ok' }; });
		const { target } = await mountExplore({ initialFilters: [{ kind: 'author', value: 'con1a' }] });
		expect(target.querySelectorAll('[data-note]')).toHaveLength(1);
		expect(target.querySelector('[data-concrnt-explore-unavailable]')).not.toBeNull();
	});
});

describe('探す：つながらないとき・mainnet でないとき', () => {
	test('null なら「検索サービスにつながりません」とサーバーごとの一覧。選ぶとそのサーバーのコミュニティ', async () => {
		calls.search.mockResolvedValue(null);
		calls.client.getKnownServers.mockResolvedValue([{ domain: 'me.example', offline: false }, { domain: 'ariake.example', nickname: '有明', offline: false }, { domain: 'down.example', offline: true }]);
		calls.client.getServerCommunities.mockResolvedValue([{ uri: PHOTO, name: '写真部', description: '撮った写真', banner: 'https://cdn.example/photo.png' }]);
		const { target, cards } = await mountExplore();
		expect(target.querySelector('[data-concrnt-explore-down]')!.textContent).toContain(copy.down);
		expect(calls.client.getKnownServers).not.toHaveBeenCalled();
		target.querySelector<HTMLButtonElement>('[data-concrnt-explore-servers]')!.click();
		await flush();
		expect(calls.client.getKnownServers).toHaveBeenCalledTimes(1);
		const servers = [...target.querySelectorAll<HTMLButtonElement>('[data-concrnt-server]')];
		expect(servers.map(server => server.dataset.domain)).toEqual(['me.example', 'ariake.example', 'down.example']);
		expect(servers[2].disabled).toBe(true);
		servers[1].click();
		await flush();
		expect(calls.client.getServerCommunities).toHaveBeenCalledWith('ariake.example');
		expect(cards().map(card => card.textContent)).toEqual([expect.stringContaining('写真部')]);
		expect(calls.client.getKnownServers).toHaveBeenCalledTimes(1);
	});

	test('mainnet でなければ、はじめからサーバーごとの一覧で、検索サービスに聞かない', async () => {
		calls.mainnet.mockResolvedValue(false);
		calls.client.getKnownServers.mockResolvedValue([{ domain: 'me.example', offline: false }]);
		const { target } = await mountExplore();
		expect(calls.search).not.toHaveBeenCalled();
		expect(calls.client.getKnownServers).toHaveBeenCalledTimes(1);
		expect(target.querySelectorAll('[data-concrnt-server]')).toHaveLength(1);
		expect(target.querySelector('[data-concrnt-explore-notice]')).toBeNull();
		// 理由（mainnet でない）は言い切らない。覚えが無いだけのこともあるので。
		expect(copy.serversLead).toBeTruthy();
		expect(target.textContent).toContain(copy.serversLead);
	});
});

describe('探す：同意が無い間', () => {
	test('何も問い合わせず、つなぐ案内を出す', async () => {
		calls.consent = false;
		const { target } = await mountExplore();
		expect(calls.search).not.toHaveBeenCalled();
		expect(calls.mainnet).not.toHaveBeenCalled();
		expect(calls.run).not.toHaveBeenCalled();
		expect(target.textContent).toContain(i18n.ts._hata._concrnt._timeline.linkLead);
		expect(target.querySelector('a[href="/settings/link/hata?focusSetting=ccProfile"]')).not.toBeNull();
		expect(target.querySelector('[role="search"]')).toBeNull();
	});
});

describe('探す：閉じる', () => {
	test('Esc で閉じる。日本語の変換中（isComposing）の Esc では閉じない', async () => {
		const { close } = await mountExplore();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
		expect(close).not.toHaveBeenCalled();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(close).toHaveBeenCalledTimes(1);
	});

	test('ほかの部品が先に受けた Esc では閉じない', async () => {
		const { close } = await mountExplore();
		const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		event.preventDefault();
		window.document.dispatchEvent(event);
		expect(close).not.toHaveBeenCalled();
	});
});

describe('探す：リストに足す', () => {
	beforeEach(() => {
		calls.search.mockResolvedValue({ hits: [community(PHOTO, '写真部'), community(STARS, '夜空と星')], estimatedTotalHits: 2 });
		concrntListState.items = [list('cckv://con1me/l/photo', '写真部', [PHOTO]), list('cckv://con1me/l/friends', '友だち'), list('cckv://con1me/l/unpinned', 'ピンなし')];
		concrntPinState.items = [pin('cckv://con1me/l/photo'), pin('cckv://con1me/l/friends')];
		calls.client.addListItem.mockResolvedValue({ status: 'complete' });
		calls.client.removeListItem.mockResolvedValue({ status: 'complete' });
		calls.client.getLists.mockImplementation(async () => concrntListState.items);
	});

	test('どれかのリストに入っていれば ti-list-check。＋ を押すと「『名前』をリストに足す」の板が開き、ピン留めしたリストにだけ印', async () => {
		const { target, cards } = await mountExplore();
		expect(cards()[0].querySelector('[data-concrnt-add]')!.innerHTML).toContain('ti-list-check');
		const add = cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!;
		expect(add.innerHTML).toContain('ti-plus');
		add.click();
		await flush();
		const popover = target.querySelector<HTMLElement>('[data-concrnt-add-popover]')!;
		expect(popover.textContent).toContain(i18n.tsx._hata._concrnt._explore.addTitle({ name: '夜空と星' }));
		const rows = [...popover.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
		expect(rows.map(row => row.textContent?.trim())).toEqual(['写真部', '友だち']);
		expect(rows.map(row => row.getAttribute('aria-checked'))).toEqual(['false', 'false']);
		expect(cards()[1].querySelector('[data-concrnt-add]')!.innerHTML).toContain('ti-x');
		rows[1].click();
		await flush();
		expect(calls.client.addListItem).toHaveBeenCalledWith('cckv://con1me/l/friends', STARS, SCHEMA_COMMUNITY);
	});

	test('ピン留めしていないリストにだけ入っていても、板に並べて外せる（入っていないピン無しのリストは並べない）', async () => {
		concrntListState.items = [list('cckv://con1me/l/friends', '友だち'), list('cckv://con1me/l/unpinned', 'ピンなし', [STARS]), list('cckv://con1me/l/other', 'ほかのピンなし')];
		concrntPinState.items = [pin('cckv://con1me/l/friends')];
		const { target, cards } = await mountExplore();
		const add = cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!;
		expect(add.innerHTML).toContain('ti-list-check');
		add.click();
		await flush();
		const popover = target.querySelector<HTMLElement>('[data-concrnt-add-popover]')!;
		const rows = [...popover.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
		expect(rows.map(row => row.textContent?.trim())).toEqual(['友だち', 'ピンなし']);
		expect(rows.map(row => row.getAttribute('aria-checked'))).toEqual(['false', 'true']);
		rows[1].click();
		await flush();
		expect(calls.client.removeListItem).toHaveBeenCalledWith('cckv://con1me/l/unpinned', STARS);
	});

	test('入っているリストを押すと外す。「リストを編集」で editLists', async () => {
		const { target, cards, editLists } = await mountExplore();
		cards()[0].querySelector<HTMLButtonElement>('[data-concrnt-add]')!.click();
		await flush();
		const popover = target.querySelector<HTMLElement>('[data-concrnt-add-popover]')!;
		const [photo] = [...popover.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
		expect(photo.getAttribute('aria-checked')).toBe('true');
		photo.click();
		await flush();
		expect(calls.client.removeListItem).toHaveBeenCalledWith('cckv://con1me/l/photo', PHOTO);
		popover.querySelector<HTMLButtonElement>('[data-concrnt-edit-lists]')!.click();
		expect(editLists).toHaveBeenCalledTimes(1);
	});

	test('足す・外すの結果が complete でない（failed・unknown）ときは、板にその訳を出す', async () => {
		const { target, cards } = await mountExplore();
		cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!.click();
		await flush();
		const popover = () => target.querySelector<HTMLElement>('[data-concrnt-add-popover]')!;
		calls.client.addListItem.mockResolvedValueOnce({ status: 'failed', error: '送れませんでした' });
		popover().querySelectorAll<HTMLButtonElement>('[role="checkbox"]')[1].click();
		await flush();
		expect(popover().querySelector('[role="alert"]')?.textContent).toBe('送れませんでした');
		calls.client.addListItem.mockResolvedValueOnce({ status: 'unknown' });
		popover().querySelectorAll<HTMLButtonElement>('[role="checkbox"]')[1].click();
		await flush();
		expect(popover().querySelector('[role="alert"]')?.textContent).toBe(i18n.ts._hata._concrnt._explore.saveFailed);
	});

	test('足す先のリスト（addTo）への足し外しが complete でないときも、知らせる', async () => {
		const os = await import('@/os.js');
		vi.mocked(os.toast).mockClear();
		const { cards } = await mountExplore({ addTo: 'cckv://con1me/l/friends' });
		calls.client.addListItem.mockResolvedValueOnce({ status: 'unknown', error: '結果が分かりません' });
		cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!.click();
		await flush();
		expect(os.toast).toHaveBeenCalledWith('結果が分かりません');
	});

	test('板が開いている間の Esc は板だけを閉じる（探すは閉じない）', async () => {
		const { target, cards, close } = await mountExplore();
		cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!.click();
		await flush();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await flush();
		expect(target.querySelector('[data-concrnt-add-popover]')).toBeNull();
		expect(close).not.toHaveBeenCalled();
	});

	test('足す先のリスト（addTo）があると、＋ はそのリストへの足し外しになる（板は開かない）', async () => {
		const { target, cards } = await mountExplore({ addTo: 'cckv://con1me/l/friends' });
		const add = cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!;
		// 写真部は別のリストに入っているが、足す先には入っていない。
		expect(cards()[0].querySelector('[data-concrnt-add]')!.innerHTML).toContain('ti-plus');
		add.click();
		await flush();
		expect(target.querySelector('[data-concrnt-add-popover]')).toBeNull();
		expect(calls.client.addListItem).toHaveBeenCalledWith('cckv://con1me/l/friends', STARS, SCHEMA_COMMUNITY);
	});

	test('足す先のリスト（addTo）があると、カードは押せない形（ボタンの役なし）で、押しても開かない。＋ だけが動く', async () => {
		const { cards, openCommunity } = await mountExplore({ addTo: 'cckv://con1me/l/friends' });
		const body = cards()[1].querySelector<HTMLElement>('[data-concrnt-community-open]')!;
		expect(body.tagName).not.toBe('BUTTON');
		expect(body.getAttribute('role')).toBeNull();
		expect(body.hasAttribute('aria-label')).toBe(false);
		body.click();
		await flush();
		expect(openCommunity).not.toHaveBeenCalled();
		expect(cards()[1].querySelectorAll('button')).toHaveLength(1);
		cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!.click();
		await flush();
		expect(calls.client.addListItem).toHaveBeenCalledWith('cckv://con1me/l/friends', STARS, SCHEMA_COMMUNITY);
	});

	test('escape() は「リストに足す」の板が開いていればそれだけを閉じて true、無ければ false（リストの窓が Esc で呼ぶ）', async () => {
		const exposed: { value: unknown } = { value: null };
		const { target, cards, close } = await mountExplore({}, exposed);
		const api = exposed.value as { escape: () => boolean };
		expect(api.escape()).toBe(false);
		cards()[1].querySelector<HTMLButtonElement>('[data-concrnt-add]')!.click();
		await flush();
		expect(target.querySelector('[data-concrnt-add-popover]')).not.toBeNull();
		expect(api.escape()).toBe(true);
		await flush();
		expect(target.querySelector('[data-concrnt-add-popover]')).toBeNull();
		expect(close).not.toHaveBeenCalled();
	});

	test('カードを押すとそのコミュニティを開く（openCommunity）', async () => {
		const { cards, openCommunity } = await mountExplore();
		cards()[1].querySelector<HTMLElement>('[data-concrnt-community-open]')!.click();
		expect(openCommunity).toHaveBeenCalledWith(STARS, expect.objectContaining({ name: '夜空と星' }));
	});
});
