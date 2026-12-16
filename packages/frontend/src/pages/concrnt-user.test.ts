/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレのプロフィールのページ（設計書 6.4）。

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import ConcrntUserPage from './concrnt-user.vue';
import type { ConcrntMessage, ConcrntPage, ConcrntProfileDetail } from '@/utility/concrnt/types.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';

const calls = vi.hoisted(() => ({
	consent: true,
	detail: vi.fn(),
	userProfile: vi.fn(),
	timeline: vi.fn(),
	initialize: vi.fn(async () => {}),
	run: vi.fn(),
	popupMenu: vi.fn(),
	toast: vi.fn(),
	copy: vi.fn(),
	push: vi.fn(),
	open: vi.fn(),
	followsYou: vi.fn(),
	prefs: { nsfw: 'respect', alwaysShowCw: false, dataSaver: { media: false }, enableInfiniteScroll: false } as Record<string, unknown>,
}));
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => calls.consent }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	const client = { getProfileDetail: calls.detail, getUserProfile: calls.userProfile, getUserTimeline: calls.timeline, getFollowsYou: calls.followsYou };
	calls.run.mockImplementation((action: (c: unknown) => Promise<unknown>) => action(client));
	return {
		concrntState: reactive({ status: 'connected', initialized: true, busy: false, error: null, connection: { ccid: 'con1me', ckid: 'cck1me', domain: 'me.example' }, settings: { profile: 'main', enabled: true }, revision: 0 }),
		initializeConcrnt: calls.initialize,
		runConcrntAction: calls.run,
	};
});
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: calls.prefs, r: { 'simpleUi.deckMode': { value: false } } } }));
vi.mock('@/os.js', () => ({ popupMenu: calls.popupMenu, toast: calls.toast, popup: vi.fn(() => ({ dispose: vi.fn() })) }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: calls.copy }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: calls.push }, useRouter: () => ({ pushByPath: calls.push }) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/concrnt/ConcrntNote.vue', async () => {
	const { defineComponent, h, inject } = await import('vue');
	const { concrntPostListKey } = await import('@/utility/concrnt/composer.js');
	// 返信・引用の送り先の既定にどのリストを受けたか（undefined は「受けていない」＝共有の選び）。
	return { default: defineComponent({ props: ['message', 'visualMode'], emits: ['update'], setup: p => {
		const postList = inject(concrntPostListKey, null);
		return () => h('article', { 'data-note': p.message.uri, 'data-post-list': postList ? postList.value ?? 'undefined' : 'none' }, p.message.body);
	} }) };
});
vi.mock('@/components/concrnt/ConcrntCfm.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['body', 'emojis'], setup: p => () => h('div', { 'data-cfm': '' }, p.body) }) };
});
vi.mock('@/components/HataSlidingPill.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['selected', 'activeClass'], setup: () => () => h('span') }) };
});
vi.mock('@/components/MkContainer.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_, { slots }) => () => h('section', { 'data-container': '' }, [h('header', [slots.icon?.(), slots.header?.()]), slots.default?.()]) }) };
});
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['to', 'link', 'primary', 'rounded'], setup: (p, { slots }) => () => h(p.to ? 'a' : 'button', { href: p.to, 'data-mk-button': '' }, slots.default?.()) }) };
});

const ccid = 'con1fuyu';
const proxy = (url: string, type = 'image'): string => `https://proxy.example/${type}?url=${encodeURIComponent(url)}`;

function detail(patch: Partial<ConcrntProfileDetail> = {}): ConcrntProfileDetail {
	return {
		ccid, id: 'main', uri: `cckv://${ccid}/concrnt.world/profiles/main`, name: 'ふゆ', visibility: 'unknown',
		avatarUrl: 'https://cdn.example/face.png', bannerUrl: 'https://cdn.example/banner.png', description: '海と空の写真',
		links: [{ title: 'photo.example', url: 'https://photo.example/' }], followingCount: 1200, followersCount: 98,
		startedAt: '2025-04-02T03:00:00.000Z', alias: 'fuyu.example', domain: 'ariake.example',
		profiles: [{ id: 'main', name: 'ふゆ' }, { id: 'photo', name: 'ふゆ｜写真' }], webUrl: `https://concrnt.world/${ccid}`,
		...patch,
	};
}

function message(id: string, patch: Partial<ConcrntMessage> = {}): ConcrntMessage {
	return {
		uri: `cckv://${ccid}/concrnt.world/profiles/main/posts/${id}`, schema: 'https://schema.concrnt.world/m/markdown.json', kind: 'markdown',
		author: ccid, authorName: 'ふゆ', authorProfile: 'main', createdAt: '2026-12-13T00:00:00Z', body: id, emojis: {}, media: [],
		distributes: [], visibility: 'unknown', reactions: [], associationCounts: {}, webUrl: `https://concrnt.world/post/${id}`, ...patch,
	};
}

function page(items: ConcrntMessage[], next: string | null = null): ConcrntPage<ConcrntMessage> {
	return { items, next, unavailable: 0 };
}

const cleanups: (() => void)[] = [];

async function flush(): Promise<void> {
	for (let tick = 0; tick < 20; tick++) { await Promise.resolve(); await nextTick(); }
}

async function mount(props: { ccid: string; profile?: string } = { ccid }): Promise<HTMLElement> {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntUserPage, props) });
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }));
	app.component('MkStickyContainer', defineComponent({ setup: (_, { slots }) => () => h('div', [slots.header?.(), slots.default?.()]) }));
	app.component('MkLoading', { render: () => h('p', { 'data-loading': '' }) });
	app.component('MkTime', { render: () => h('time') });
	app.component('MkA', defineComponent({ props: { to: { type: String, required: true } }, setup: (p, { slots }) => () => h('a', { href: p.to }, slots.default?.()) }));
	app.directive('tooltip', {});
	app.directive('appear', {});
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await flush();
	return target;
}

beforeEach(() => {
	calls.consent = true;
	Object.assign(calls.prefs, { nsfw: 'respect', alwaysShowCw: false, dataSaver: { media: false }, enableInfiniteScroll: false });
	calls.followsYou.mockReset();
	calls.followsYou.mockResolvedValue(true);
	for (const fn of [calls.detail, calls.userProfile, calls.timeline, calls.initialize, calls.popupMenu, calls.toast, calls.copy, calls.push, calls.open]) fn.mockClear();
	calls.run.mockClear();
	calls.detail.mockResolvedValue(detail());
	calls.userProfile.mockResolvedValue({ ccid, id: 'main', uri: '', name: 'ふゆ', avatarUrl: 'https://cdn.example/main-face.png', visibility: 'unknown' });
	calls.timeline.mockImplementation(async (_ccid: string, _profile: string, kind: string) => kind === 'media'
		? page([message('m1', { media: [{ url: 'https://cdn.example/1.png', type: 'image/png' }, { url: 'https://cdn.example/2.png', type: 'image/png' }] }), message('m2', { media: [{ url: 'https://cdn.example/3.png', type: 'image/png', flag: 'nsfw' }] })])
		: kind === 'activity' ? page([message('act')]) : page([message('p1'), message('p2'), message('p3')], 'cursor-1'));
	vi.spyOn(window, 'open').mockImplementation(((...args: unknown[]) => { calls.open(...args); return null; }) as typeof window.open);
});

afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.restoreAllMocks(); });

describe('コンカレのプロフィールのページ', () => {
	test('同意が無い間は何も読まず、つなぐ案内を出す', async () => {
		calls.consent = false;
		const el = await mount();
		expect(calls.initialize).not.toHaveBeenCalled();
		expect(calls.run).not.toHaveBeenCalled();
		expect(calls.detail).not.toHaveBeenCalled();
		expect(calls.timeline).not.toHaveBeenCalled();
		expect(el.querySelector('a[href="/settings/external-account?service=concrnt"]')).not.toBeNull();
	});

	test('つないでいない間も読まず、案内を出す', async () => {
		const { concrntState } = await import('@/utility/concrnt/runtime.js');
		concrntState.status = 'paused';
		try {
			const el = await mount();
			expect(calls.detail).not.toHaveBeenCalled();
			expect(el.querySelector('a[href="/settings/external-account?service=concrnt"]')).not.toBeNull();
		} finally { concrntState.status = 'connected'; }
	});

	test('概要：名前・別名・サーバー・自己紹介・リンク・CCID・はじめた日・数を出す', async () => {
		const el = await mount();
		expect(calls.detail).toHaveBeenCalledWith(ccid, 'main');
		const text = el.textContent ?? '';
		expect(text).toContain('ふゆ');
		expect(text).toContain('@fuyu.example');
		expect(text).toContain('ariake.example');
		expect(el.querySelector('[data-cfm]')?.textContent).toBe('海と空の写真');
		const link = el.querySelector('a[href="https://photo.example/"]');
		expect(link?.getAttribute('rel')).toContain('noopener');
		expect(link?.getAttribute('rel')).toContain('noreferrer');
		expect(link?.getAttribute('target')).toBe('_blank');
		expect(text).toContain(new Intl.NumberFormat(versatileLang).format(1200));
		expect(text).toContain('98');
		expect(text).toContain(new Intl.DateTimeFormat(versatileLang, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date('2025-04-02T03:00:00.000Z')));
	});

	test('「フォローされています」はバナーの左上の角に、getFollowsYou が true のときだけ出す', async () => {
		const el = await mount();
		const badge = el.querySelector('.banner-container > .followed');
		expect(badge).not.toBeNull();
		expect(calls.followsYou).toHaveBeenCalledWith(ccid);
		calls.followsYou.mockResolvedValue(false);
		const other = await mount();
		expect(other.querySelector('.followed')).toBeNull();
	});

	test('「フォローされています」の読みが終わらなくても、プロフィールと本文は先に出し、来たら札を出す', async () => {
		let resolve!: (value: boolean) => void;
		calls.followsYou.mockImplementation(() => new Promise<boolean>(r => { resolve = r; }));
		const el = await mount();
		expect(el.querySelector('.banner-container')).not.toBeNull();
		expect(el.querySelector('[data-cfm]')).not.toBeNull();
		expect([...el.querySelectorAll('[data-recent] [data-note]')].map(note => note.textContent)).toEqual(['p1', 'p2']);
		expect(el.querySelector('.followed')).toBeNull();
		resolve(true);
		await flush();
		expect(el.querySelector('.banner-container > .followed')).not.toBeNull();
	});

	test('「フォローされています」の読みが失敗しても、ページは止めず札も出さない', async () => {
		calls.followsYou.mockRejectedValue(new Error('offline'));
		const el = await mount();
		expect(el.querySelector('.banner-container')).not.toBeNull();
		expect(el.querySelector('.followed')).toBeNull();
	});

	test('数が読めないときは、その欄を出さない（0 と出さない）', async () => {
		calls.detail.mockResolvedValue(detail({ followingCount: null, followersCount: null }));
		const el = await mount();
		expect(el.querySelector('.status')).toBeNull();
		calls.detail.mockResolvedValue(detail({ followingCount: null, followersCount: 0 }));
		const zero = await mount();
		expect(zero.querySelectorAll('.status > *').length).toBe(1);
	});

	test('絵はどれもメディアプロキシで読む（よそのホストを src に入れない）', async () => {
		const el = await mount();
		const srcs = [...el.querySelectorAll('img')].map(img => img.getAttribute('src') ?? '');
		expect(srcs).toContain(proxy('https://cdn.example/face.png', 'avatar'));
		expect(srcs.every(src => src.startsWith('https://proxy.example/'))).toBe(true);
		const banner = el.querySelector('.banner')?.getAttribute('style') ?? '';
		expect(banner).toContain('proxy.example');
		expect(banner).not.toContain('https://cdn.example');
	});

	test('CCID を写すボタンと、「…」のメニュー（写す・コンカレで開く）', async () => {
		const el = await mount();
		(el.querySelector('[data-copy-ccid]') as HTMLButtonElement).click();
		expect(calls.copy).toHaveBeenCalledWith(ccid);
		(el.querySelector('.actions [data-menu]') as HTMLButtonElement).click();
		const items = calls.popupMenu.mock.calls[0]?.[0] as { icon?: string; action?: () => void }[];
		items.find(item => item.icon === 'ti ti-copy')?.action?.();
		expect(calls.copy).toHaveBeenLastCalledWith(ccid);
		items.find(item => item.icon === 'ti ti-external-link')?.action?.();
		expect(calls.open).toHaveBeenCalledWith(`https://concrnt.world/${ccid}`, '_blank', 'noopener,noreferrer');
	});

	test('モデレーションのメモ・実績・メモの欄は無い', async () => {
		const el = await mount();
		expect(el.querySelector('textarea')).toBeNull();
		expect(el.querySelector('.moderationNote, .memo, .utageSuccessWrapper, .roles')).toBeNull();
	});

	test('プロフィールの切り替え：いまのものに印、ほかは道すじへ', async () => {
		const el = await mount();
		const chips = [...el.querySelectorAll('[data-profile-chip]')];
		expect(chips.map(chip => chip.getAttribute('href'))).toEqual([`/concrnt/users/${ccid}`, `/concrnt/users/${ccid}/photo`]);
		expect(chips[0]?.getAttribute('aria-current')).toBe('page');
	});

	test('サブプロフィールでは、メインのアイコンを小さく重ね、押すとメインへ', async () => {
		calls.detail.mockResolvedValue(detail({ id: 'photo', name: 'ふゆ｜写真' }));
		calls.followsYou.mockResolvedValue(false);
		const el = await mount({ ccid, profile: 'photo' });
		expect(calls.detail).toHaveBeenCalledWith(ccid, 'photo');
		expect(calls.userProfile).toHaveBeenCalledWith(ccid, 'main');
		const overlay = el.querySelector('[data-main-avatar]') as HTMLElement;
		expect(overlay.querySelector('img')?.getAttribute('src')).toBe(proxy('https://cdn.example/main-face.png', 'avatar'));
		overlay.click();
		expect(calls.push).toHaveBeenCalledWith(`/concrnt/users/${ccid}`);
	});

	test('メインのプロフィールでは重ねない', async () => {
		const el = await mount();
		expect(el.querySelector('[data-main-avatar]')).toBeNull();
		expect(calls.userProfile).not.toHaveBeenCalled();
	});

	test('概要の下：メディアの格子（センシティブは読まない）と最近の投稿 2 件', async () => {
		const el = await mount();
		const grid = el.querySelector('[data-media-grid]')!;
		const srcs = [...grid.querySelectorAll('img')].map(img => img.getAttribute('src'));
		expect(srcs).toEqual([proxy('https://cdn.example/1.png', 'preview'), proxy('https://cdn.example/2.png', 'preview')]);
		const covers = [...grid.querySelectorAll('[data-cover]')];
		expect(covers.map(cell => cell.getAttribute('data-cover'))).toEqual(['sensitive']);
		// 覆ったセルは、読み上げにも状態を出す。
		expect(covers[0].getAttribute('aria-label')).toBe(i18n.ts._hata._concrnt._userPage.openSensitivePost);
		expect([...el.querySelectorAll('[data-recent] [data-note]')].map(note => note.textContent)).toEqual(['p1', 'p2']);
	});

	describe('格子の覆い（ConcrntNote・ConcrntMediaList と同じ決まり）', () => {
		const mediaPage = (items: ConcrntMessage[]) => calls.timeline.mockImplementation(async (_c: string, _p: string, kind: string) => kind === 'media' ? page(items) : page([message('p1')]));
		const gridOf = async () => {
			const el = await mount();
			const grid = el.querySelector('[data-media-grid]')!;
			return { srcs: [...grid.querySelectorAll('img')].map(img => img.getAttribute('src')), covers: [...grid.querySelectorAll('[data-cover]')] };
		};

		test('CW の付いた投稿の絵は、nsfw が ignore でも覆う', async () => {
			calls.prefs.nsfw = 'ignore';
			mediaPage([message('cw', { flag: 'ネタバレ', media: [{ url: 'https://cdn.example/cw.png', type: 'image/png' }] }), message('ok', { media: [{ url: 'https://cdn.example/ok.png', type: 'image/png', flag: 'nsfw' }] })]);
			const { srcs, covers } = await gridOf();
			expect(srcs).toEqual([proxy('https://cdn.example/ok.png', 'preview')]);
			expect(covers.map(cell => cell.getAttribute('data-cover'))).toEqual(['cw']);
			expect(covers[0].getAttribute('aria-label')).toBe(i18n.ts._hata._concrnt._userPage.openCwPost);
		});

		test('「CW を常に開く」なら、CW の投稿の絵も出す', async () => {
			calls.prefs.alwaysShowCw = true;
			mediaPage([message('cw', { flag: 'ネタバレ', media: [{ url: 'https://cdn.example/cw.png', type: 'image/png' }] })]);
			const { srcs, covers } = await gridOf();
			expect(srcs).toEqual([proxy('https://cdn.example/cw.png', 'preview')]);
			expect(covers).toHaveLength(0);
		});

		test('nsfw が force なら、印の無い絵も覆う', async () => {
			calls.prefs.nsfw = 'force';
			mediaPage([message('plain', { media: [{ url: 'https://cdn.example/plain.png', type: 'image/png' }] })]);
			const { srcs, covers } = await gridOf();
			expect(srcs).toEqual([]);
			expect(covers.map(cell => cell.getAttribute('data-cover'))).toEqual(['hidden']);
			expect(covers[0].getAttribute('aria-label')).toBe(i18n.ts._hata._concrnt._userPage.openHiddenPost);
		});

		test('データセーバーの「メディア」なら、印の無い絵も覆う', async () => {
			calls.prefs.dataSaver = { media: true };
			mediaPage([message('plain', { media: [{ url: 'https://cdn.example/plain.png', type: 'image/png' }] })]);
			const { srcs, covers } = await gridOf();
			expect(srcs).toEqual([]);
			expect(covers.map(cell => cell.getAttribute('data-cover'))).toEqual(['hidden']);
		});

		test("flag が 'sensitive' の投稿は、絵をすべてセンシティブとして覆う（ignore なら出す）", async () => {
			mediaPage([message('s', { flag: 'sensitive', media: [{ url: 'https://cdn.example/a.png', type: 'image/png' }, { url: 'https://cdn.example/b.png', type: 'image/png' }] })]);
			const first = await gridOf();
			expect(first.srcs).toEqual([]);
			expect(first.covers.map(cell => cell.getAttribute('data-cover'))).toEqual(['sensitive', 'sensitive']);
			calls.prefs.nsfw = 'ignore';
			const second = await gridOf();
			expect(second.srcs).toEqual([proxy('https://cdn.example/a.png', 'preview'), proxy('https://cdn.example/b.png', 'preview')]);
		});
	});

	test('タブ：投稿・メディア・アクティビティを切り替え、続きを読む', async () => {
		const el = await mount();
		const tabs = [...el.querySelectorAll('[data-tab]')] as HTMLButtonElement[];
		expect(tabs.map(tab => tab.dataset.tab)).toEqual(['home', 'posts', 'media', 'activity']);
		tabs[1].click();
		await flush();
		expect([...el.querySelectorAll('[data-tab-notes] [data-note]')].map(note => note.textContent)).toEqual(['p1', 'p2', 'p3']);
		// ページの中のカードからの返信・引用は、ホームだけを既定にする（裁定 29）。
		expect([...el.querySelectorAll('[data-note]')].map(note => note.getAttribute('data-post-list'))).toEqual(expect.arrayContaining(['']));
		expect([...el.querySelectorAll('[data-note]')].every(note => note.getAttribute('data-post-list') === '')).toBe(true);
		calls.timeline.mockResolvedValueOnce(page([message('p4')]));
		(el.querySelector('[data-more]') as HTMLButtonElement).click();
		await flush();
		expect(calls.timeline).toHaveBeenLastCalledWith(ccid, 'main', 'posts', 'cursor-1');
		expect([...el.querySelectorAll('[data-tab-notes] [data-note]')].map(note => note.textContent)).toEqual(['p1', 'p2', 'p3', 'p4']);
		expect(el.querySelector('[data-more]')).toBeNull();
		tabs[3].click();
		await flush();
		expect(calls.timeline).toHaveBeenLastCalledWith(ccid, 'main', 'activity', undefined);
		expect([...el.querySelectorAll('[data-tab-notes] [data-note]')].map(note => note.textContent)).toEqual(['act']);
	});

	test('プロフィールが読めないときは、もう一度のボタンを出す', async () => {
		calls.detail.mockRejectedValueOnce(new Error('offline'));
		const el = await mount();
		const retry = el.querySelector('[data-retry]') as HTMLButtonElement;
		expect(retry).not.toBeNull();
		retry.click();
		await flush();
		expect(el.querySelector('.banner-container')).not.toBeNull();
	});
});

describe('プロフィールの 🔍（その人の投稿を探す）', () => {
	test('CTL の探すを出せる画面では、頭のカプセルに絵だけのボタン。押すと CTL に移り、author: の札付きで投稿を探す', async () => {
		const { concrntExploreHost, concrntExploreRequest } = await import('@/utility/concrnt/composer.js');
		concrntExploreHost.value = true;
		const target = await mount();
		const button = target.querySelector<HTMLButtonElement>('.actions [data-explore-author]')!;
		expect(button.innerHTML).toContain('ti-search');
		expect(button.getAttribute('aria-label')).toBe(i18n.ts._hata._concrnt._userPage.searchPosts);
		expect(button.textContent?.trim()).toBe('');
		button.click();
		await flush();
		expect(concrntExploreRequest.value).toEqual({ target: 'posts', filters: [{ kind: 'author', value: ccid }], labels: { [ccid]: 'ふゆ' } });
		expect(calls.push).toHaveBeenCalledWith('/');
		concrntExploreRequest.value = null;
	});

	test('探すを出せない画面（ほかの UI・デッキ）ではボタンを出さない', async () => {
		const { concrntExploreHost } = await import('@/utility/concrnt/composer.js');
		concrntExploreHost.value = false;
		const target = await mount();
		expect(target.querySelector('[data-explore-author]')).toBeNull();
	});
});

describe('プロフィールのページへの道すじ', () => {
	const routerSource = readFileSync(`${process.cwd()}/src/router.definition.ts`, 'utf8');

	test('/concrnt/users/:ccid/:profile? をログインの要るページとして足す', () => {
		expect(routerSource).toMatch(/path: '\/concrnt\/users\/:ccid\/:profile\?',\s*name: 'concrnt-user',\s*component: page\(\(\) => import\('@\/pages\/concrnt-user\.vue'\)\),\s*loginRequired: true,/);
	});
});
