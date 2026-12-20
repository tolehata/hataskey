/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレの投稿の詳細のページと、元の文書と署名の窓（設計書 6.5）。

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import ConcrntMessagePage from './concrnt-message.vue';
import ConcrntDocumentDialog from '@/components/concrnt/ConcrntDocumentDialog.vue';
import { concrntMessagePath, concrntMessageUriOf, openConcrntMessage } from '@/utility/concrnt/composer.js';
import { concrntDistributionChips } from '@/utility/concrnt/detail.js';
import type { ConcrntMessage, ConcrntPage, ConcrntReactionEntry, ConcrntSignedDocument } from '@/utility/concrnt/types.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';

const calls = vi.hoisted(() => ({
	consent: true,
	getMessage: vi.fn(),
	associations: vi.fn(),
	timelineInfo: vi.fn(),
	signed: vi.fn(),
	initialize: vi.fn(async () => {}),
	run: vi.fn(),
	push: vi.fn(),
	copy: vi.fn(),
	toast: vi.fn(),
	open: vi.fn(),
}));
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => calls.consent }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	const client = { getMessage: calls.getMessage, getAssociations: calls.associations, getTimelineInfo: calls.timelineInfo, getSignedDocument: calls.signed };
	calls.run.mockImplementation((action: (c: unknown) => Promise<unknown>) => action(client));
	return {
		concrntState: reactive({ status: 'connected', initialized: true, busy: false, error: null, connection: { ccid: 'con1me', ckid: 'cck1me', domain: 'me.example' }, settings: { profile: 'main', enabled: true }, revision: 0, profiles: [] }),
		initializeConcrnt: calls.initialize,
		runConcrntAction: calls.run,
		loadConcrntListSelection: vi.fn(),
		saveConcrntListSelection: vi.fn(),
	};
});
// 接続世代のキャッシュは試しの間で持ち越さない。読みはどれも runConcrntAction を通す（同意の関所を試すため）。
vi.mock('@/utility/concrnt/message-cache.js', () => ({
	fetchConcrntMessage: (uri: string) => calls.run((client: { getMessage: (u: string) => Promise<unknown> }) => client.getMessage(uri)),
	storeConcrntMessage: vi.fn(),
}));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { nsfw: 'respect', alwaysShowCw: false, dataSaver: { media: false }, enableInfiniteScroll: false }, r: { 'simpleUi.deckMode': { value: false } } } }));
vi.mock('@/os.js', () => ({ popupMenu: vi.fn(), toast: calls.toast, popup: vi.fn(() => ({ dispose: vi.fn() })) }));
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
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['to', 'link', 'primary', 'rounded', 'small', 'disabled'], setup: (p, { slots }) => () => h(p.to ? 'a' : 'button', { href: p.to, 'data-mk-button': '' }, slots.default?.()) }) };
});
vi.mock('@/components/MkModalWindow.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['close', 'closed', 'click', 'esc'], setup: (_, { slots, expose }) => { expose({ close: () => {} }); return () => h('div', { 'data-window': '' }, [h('header', slots.header?.()), slots.default?.(), h('footer', slots.footer?.())]); } }) };
});

const author = 'con1fuyu';
const post = (id: string): string => `cckv://${author}/concrnt.world/profiles/main/posts/${id}`;
const REPLY = 'https://schema.concrnt.world/a/reply.json';
const REROUTE = 'https://schema.concrnt.world/a/reroute.json';
const copy = i18n.ts._hata._concrnt._messagePage;
const documentCopy = i18n.ts._hata._concrnt._document;
const proxy = (url: string, type = 'image'): string => `https://proxy.example/${type}?url=${encodeURIComponent(url)}`;

function message(id: string, patch: Partial<ConcrntMessage> = {}): ConcrntMessage {
	return {
		uri: post(id), key: post(id), schema: 'https://schema.concrnt.world/m/markdown.json', kind: 'markdown',
		author, authorName: 'ふゆ', authorProfile: 'main', createdAt: '2026-12-13T00:00:00Z', body: id, emojis: {}, media: [],
		distributes: [], visibility: 'unknown', reactions: [], associationCounts: {}, webUrl: `https://concrnt.world/post/${id}`, ...patch,
	};
}

function page<T>(items: T[], next: string | null = null): ConcrntPage<T> {
	return { items, next, unavailable: 0 };
}

/** 返信の鎖：main → p1 → p2 → … → p{depth}（p{depth} は返信でない）。 */
function chain(depth: number): Map<string, ConcrntMessage> {
	const messages = new Map<string, ConcrntMessage>();
	messages.set(post('main'), message('main', { kind: 'reply', targetUri: post('p1') }));
	for (let index = 1; index <= depth; index++) {
		messages.set(post(`p${index}`), message(`p${index}`, index < depth ? { kind: 'reply', targetUri: post(`p${index + 1}`) } : {}));
	}
	return messages;
}

const cleanups: (() => void)[] = [];

async function flush(): Promise<void> {
	for (let tick = 0; tick < 30; tick++) { await Promise.resolve(); await nextTick(); }
}

async function mountComponent(component: unknown, props: Record<string, unknown>): Promise<HTMLElement> {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(component as never, props) });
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

const mount = (uri = post('main')): Promise<HTMLElement> => mountComponent(ConcrntMessagePage, { uri });
const notes = (el: HTMLElement, selector: string): (string | null)[] => [...el.querySelectorAll(`${selector} [data-note]`)].map(note => note.getAttribute('data-note'));

let messages: Map<string, ConcrntMessage>;

beforeEach(() => {
	calls.consent = true;
	for (const fn of [calls.getMessage, calls.associations, calls.timelineInfo, calls.signed, calls.initialize, calls.push, calls.copy, calls.toast, calls.open]) fn.mockClear();
	calls.run.mockClear();
	messages = chain(1);
	calls.getMessage.mockImplementation(async (uri: string) => {
		const found = messages.get(uri);
		if (!found) throw new Error('missing');
		return found;
	});
	calls.associations.mockImplementation(async (_uri: string, kind: string) => kind === 'reaction' ? page<ConcrntReactionEntry>([]) : page<ConcrntMessage>([]));
	calls.timelineInfo.mockRejectedValue(new Error('offline'));
	vi.spyOn(window, 'open').mockImplementation(((...args: unknown[]) => { calls.open(...args); return null; }) as typeof window.open);
});

afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.restoreAllMocks(); });

describe('道すじ', () => {
	test('openConcrntMessage は URI を 1 段に符号化して、詳細のページへ進む', async () => {
		const uri = post('a b/c');
		await openConcrntMessage(uri);
		expect(calls.push).toHaveBeenCalledExactlyOnceWith(`/concrnt/messages/${encodeURIComponent(uri)}`);
		expect(concrntMessagePath(uri)).toBe(`/concrnt/messages/${encodeURIComponent(uri)}`);
		const router = { pushByPath: vi.fn() };
		await openConcrntMessage(post('x'), router);
		expect(router.pushByPath).toHaveBeenCalledWith(`/concrnt/messages/${encodeURIComponent(post('x'))}`);
	});

	test('道すじの URI は cckv・ccfs で、持ち主が CCID の形のものだけ受け入れる', () => {
		expect(concrntMessageUriOf(post('a'))).toBe(post('a'));
		expect(concrntMessageUriOf(`ccfs://${author}/abc`)).toBe(`ccfs://${author}/abc`);
		for (const bad of [
			'https://evil.example/post', 'javascript:alert(1)', 'cckv://evil.example/posts/a', 'cckv://user@con1x/a', 'cckv://con1x:80/a',
			'cckv://con1x/a?b', 'cckv://con1x/a#b', 'cckv://con1x/../keys', 'cckv://con1x/a b', 'cckv://con1x/a\\b', `cckv://${'a'.repeat(101)}/x`,
			`cckv://con1x/${'a'.repeat(1000)}`, '', 42, undefined,
		]) expect(concrntMessageUriOf(bad), String(bad)).toBeUndefined();
	});
});

describe('配った TL のチップ', () => {
	test('ホーム・リスト・コミュニティ・ActivityPub・Bluesky を見分け、分かった名前を添える', () => {
		const homeTl = `cckv://${author}/concrnt.world/profiles/main/home-timeline`;
		const listTl = 'cckv://con1me/concrnt.world/profiles/main/lists/friends';
		const community = 'cckv://con1c/concrnt.world/t/photo';
		const ap = 'cckv://con1bridge/ap/outbox';
		const bsky = 'cckv://con1bridge/atproto/feed';
		const unknown = 'cckv://con1x/other';
		const chips = concrntDistributionChips([homeTl, listTl, community, ap, bsky, unknown, homeTl], {
			[homeTl]: { name: 'ふゆのホーム', schema: 'https://schema.concrnt.world/t/user.json' },
			[community]: { name: '写真部', schema: 'https://schema.concrnt.world/t/community.json' },
			[ap]: { name: 'AP bridge', schema: 'https://schema.concrnt.world/ap/inbox.json' },
			[bsky]: { name: 'feed', schema: 'https://schema.concrnt.world/atproto/timeline.json' },
		}, [{ uri: listTl, name: '友達' }]);
		expect(chips).toEqual([
			{ uri: homeTl, kind: 'home', name: 'ふゆのホーム' },
			{ uri: listTl, kind: 'list', name: '友達' },
			{ uri: community, kind: 'community', name: '写真部' },
			{ uri: ap, kind: 'activitypub' },
			{ uri: bsky, kind: 'bluesky' },
			{ uri: unknown, kind: 'timeline' },
		]);
	});

	test('上限を超えた TL は出さない', () => {
		expect(concrntDistributionChips(Array.from({ length: 30 }, (_, index) => `cckv://con1x/t/${index}`))).toHaveLength(12);
	});
});

describe('コンカレの投稿の詳細のページ', () => {
	test('同意が無い間は何も読まず、つなぐ案内を出す', async () => {
		calls.consent = false;
		const el = await mount();
		expect(calls.initialize).not.toHaveBeenCalled();
		expect(calls.run).not.toHaveBeenCalled();
		expect(calls.getMessage).not.toHaveBeenCalled();
		expect(calls.associations).not.toHaveBeenCalled();
		expect(el.querySelector('a[href="/settings/link/hata?focusSetting=ccProfile"]')).not.toBeNull();
	});

	test('形の正しくない URI は読みに行かず、場所が正しくないと出す', async () => {
		for (const bad of ['https://evil.example/post', 'cckv://evil.example/x', 'cckv://con1x/../keys']) {
			const el = await mount(bad);
			expect(el.querySelector('[role="alert"]')?.textContent).toContain(copy.invalidUri);
		}
		expect(calls.run).not.toHaveBeenCalled();
		expect(calls.getMessage).not.toHaveBeenCalled();
	});

	test('投稿が読めないときは失敗を出し、もう一度読める', async () => {
		calls.getMessage.mockRejectedValueOnce(new Error('gone'));
		const el = await mount();
		expect(el.querySelector('[role="alert"]')?.textContent).toContain(copy.failed);
		(el.querySelector('[data-retry]') as HTMLElement).click();
		await flush();
		expect(notes(el, '[data-main]')).toEqual([post('main')]);
	});

	test('返信先を 2 件までさかのぼり、それより上は「さらに読む」で読む', async () => {
		messages = chain(10);
		const el = await mount();
		expect(notes(el, '[data-main]')).toEqual([post('main')]);
		expect(notes(el, '[data-ancestors]')).toEqual([post('p2'), post('p1')]);
		// ページの中のカードからの返信・引用は、ホームだけを既定にする（裁定 29）。
		expect([...el.querySelectorAll('[data-note]')].map(note => note.getAttribute('data-post-list'))).toEqual(['', '', '']);
		const more = el.querySelector<HTMLButtonElement>('[data-read-more]');
		expect(more?.textContent).toContain(copy.readMore);
		more!.click();
		await flush();
		// 5 件ずつ足す（古い順に上から並べる）。
		expect(notes(el, '[data-ancestors]')).toEqual(['p7', 'p6', 'p5', 'p4', 'p3', 'p2', 'p1'].map(post));
		el.querySelector<HTMLButtonElement>('[data-read-more]')!.click();
		await flush();
		expect(notes(el, '[data-ancestors]')).toEqual(['p10', 'p9', 'p8', 'p7', 'p6', 'p5', 'p4', 'p3', 'p2', 'p1'].map(post));
		// いちばん上は返信でないので、もうさかのぼらない。
		expect(el.querySelector('[data-read-more]')).toBeNull();
	});

	test('返信先が 2 件以下なら「さらに読む」を出さない。返信でない投稿はさかのぼらない', async () => {
		messages = chain(2);
		let el = await mount();
		expect(notes(el, '[data-ancestors]')).toEqual([post('p2'), post('p1')]);
		expect(el.querySelector('[data-read-more]')).toBeNull();
		messages = new Map([[post('main'), message('main')]]);
		el = await mount();
		expect(el.querySelector('[data-ancestors]')).toBeNull();
		expect(calls.getMessage).toHaveBeenLastCalledWith(post('main'));
	});

	test('返信先をページの中では 20 件までにし、それより上はその投稿のページを開く', async () => {
		messages = chain(40);
		const el = await mount();
		for (let round = 0; round < 10 && el.querySelectorAll('[data-ancestors] [data-note]').length < 20; round++) {
			el.querySelector<HTMLButtonElement>('[data-read-more]')!.click();
			await flush();
		}
		expect(el.querySelectorAll('[data-ancestors] [data-note]')).toHaveLength(20);
		const reads = calls.getMessage.mock.calls.length;
		el.querySelector<HTMLButtonElement>('[data-read-more]')!.click();
		await flush();
		expect(calls.getMessage.mock.calls.length).toBe(reads);
		expect(calls.push).toHaveBeenCalledWith(`/concrnt/messages/${encodeURIComponent(post('p21'))}`);
	});

	test('返信先の読みが終わらなくても、本文を先に出す', async () => {
		let resolve!: (value: ConcrntMessage) => void;
		calls.getMessage.mockImplementation(async (uri: string) => uri === post('main') ? messages.get(uri)! : new Promise<ConcrntMessage>(r => { resolve = r; }));
		const el = await mount();
		expect(notes(el, '[data-main]')).toEqual([post('main')]);
		expect(el.querySelectorAll('[data-ancestors] [data-note]')).toHaveLength(0);
		resolve(message('p1'));
		await flush();
		expect(notes(el, '[data-ancestors]')).toEqual([post('p1')]);
	});

	test('返信先が読めなければ、その旨を出して本文は残す', async () => {
		calls.getMessage.mockImplementation(async (uri: string) => {
			if (uri === post('main')) return messages.get(uri)!;
			throw new Error('gone');
		});
		const el = await mount();
		expect(notes(el, '[data-main]')).toEqual([post('main')]);
		expect(el.textContent).toContain(copy.ancestorFailed);
	});

	test('タブは返信・リルート・リアクションで、件数を表示の言語の書き方で添える', async () => {
		messages.set(post('main'), message('main', {
			associationCounts: { [REPLY]: 1200, [REROUTE]: 1 },
			reactions: [{ imageUrl: 'https://emoji.example/a.png', shortcode: 'a', count: 10, ownAssociationUris: [] }, { imageUrl: 'https://emoji.example/b.png', shortcode: 'b', count: 1, ownAssociationUris: [] }],
		}));
		const el = await mount();
		const tabs = [...el.querySelectorAll('[role="tab"]')];
		const format = (value: number): string => new Intl.NumberFormat(versatileLang).format(value);
		expect(tabs.map(tab => tab.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
			`${copy.replies} ${format(1200)}`, `${copy.reroutes} ${format(1)}`, `${copy.reactions} ${format(11)}`,
		]);
		expect(tabs[0].getAttribute('aria-selected')).toBe('true');
	});

	test('返信のタブを先に読み、タブを替えるとその関連を読む。続きは cursor で読む', async () => {
		calls.associations.mockImplementation(async (_uri: string, kind: string, cursor?: string) => {
			if (kind === 'reply') return cursor ? page([message('r3')]) : page([message('r1'), message('r2')], 'c1');
			if (kind === 'reroute') return page([message('q1')]);
			return page<ConcrntReactionEntry>([]);
		});
		const el = await mount();
		expect(calls.associations).toHaveBeenCalledWith(post('main'), 'reply', undefined);
		expect(notes(el, '[data-tab-items]')).toEqual([post('r1'), post('r2')]);
		el.querySelector<HTMLButtonElement>('[data-tab-more]')!.click();
		await flush();
		expect(calls.associations).toHaveBeenCalledWith(post('main'), 'reply', 'c1');
		expect(notes(el, '[data-tab-items]')).toEqual([post('r1'), post('r2'), post('r3')]);
		el.querySelector<HTMLButtonElement>('[role="tab"][data-tab="reroute"]')!.click();
		await flush();
		expect(calls.associations).toHaveBeenCalledWith(post('main'), 'reroute', undefined);
		expect(notes(el, '[data-tab-items]')).toEqual([post('q1')]);
	});

	test('リアクションのタブは、だれがどの絵文字で反応したかを出す（絵はメディアプロキシ）', async () => {
		calls.associations.mockImplementation(async (_uri: string, kind: string) => kind === 'reaction'
			? page<ConcrntReactionEntry>([{ uri: 'ccfs://con1a/r1', ccid: 'con1a', profile: 'main', name: 'みなと', avatarUrl: 'https://cdn.example/a.png', imageUrl: 'https://emoji.example/star.png', shortcode: 'star', createdAt: '2026-12-13T00:00:00Z' }])
			: page<ConcrntMessage>([]));
		const el = await mount();
		el.querySelector<HTMLButtonElement>('[role="tab"][data-tab="reaction"]')!.click();
		await flush();
		expect(calls.associations).toHaveBeenCalledWith(post('main'), 'reaction', undefined);
		const row = el.querySelector('[data-reaction-row]');
		expect(row?.textContent).toContain('みなと');
		const images = [...row!.querySelectorAll('img')].map(img => img.getAttribute('src'));
		expect(images).toContain(proxy('https://emoji.example/star.png', 'emoji'));
		expect(images.every(src => src?.startsWith('https://proxy.example/'))).toBe(true);
	});

	test('配った TL のチップを出し、TL の文書が読めたら名前を出す', async () => {
		const homeTl = `cckv://${author}/concrnt.world/profiles/main/home-timeline`;
		const community = 'cckv://con1c/concrnt.world/t/photo';
		messages.set(post('main'), message('main', { distributes: [homeTl, community] }));
		calls.timelineInfo.mockImplementation(async (uri: string) => uri === community
			? { uri, name: '写真部', restricted: false, schema: 'https://schema.concrnt.world/t/community.json' }
			: { uri, name: 'ふゆのホーム', restricted: false, schema: 'https://schema.concrnt.world/t/user.json' });
		const el = await mount();
		const chips = [...el.querySelectorAll('[data-chip]')];
		expect(chips.map(chip => [chip.getAttribute('data-chip'), chip.textContent?.trim(), chip.querySelector('i')?.className])).toEqual([
			['home', 'ふゆのホーム', 'ti ti-home'],
			['community', '写真部', 'ti ti-users'],
		]);
	});

	test('TL の文書が読めなくても、種類の名前でチップを出す', async () => {
		const homeTl = `cckv://${author}/concrnt.world/profiles/main/home-timeline`;
		messages.set(post('main'), message('main', { distributes: [homeTl, 'cckv://con1c/x'] }));
		const el = await mount();
		expect([...el.querySelectorAll('[data-chip]')].map(chip => chip.textContent?.trim())).toEqual([copy.home, copy.timeline]);
	});

	test('URI が替わったら読み直す', async () => {
		messages.set(post('other'), message('other'));
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const { ref } = await import('vue');
		const uri = ref(post('main'));
		const app = createApp({ render: () => h(ConcrntMessagePage, { uri: uri.value }) });
		app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }));
		app.component('MkStickyContainer', defineComponent({ setup: (_, { slots }) => () => h('div', [slots.header?.(), slots.default?.()]) }));
		app.component('MkLoading', { render: () => h('p') });
		app.component('MkTime', { render: () => h('time') });
		app.mount(target);
		cleanups.push(() => { app.unmount(); target.remove(); });
		await flush();
		uri.value = post('other');
		await flush();
		expect(notes(target, '[data-main]')).toEqual([post('other')]);
		expect(target.querySelector('[data-ancestors]')).toBeNull();
	});
});

describe('元の文書と署名の窓', () => {
	const signed = (patch: Partial<ConcrntSignedDocument> = {}): ConcrntSignedDocument => ({
		json: JSON.stringify({ document: { body: '<script>alert(1)</script><img src=x onerror=alert(1)>' } }, null, 2),
		valid: true, status: 'valid', signer: 'subkey', keyId: 'cck1key', author, schema: 'https://schema.concrnt.world/m/reply.json', ...patch,
	});
	const openWindow = (): Promise<HTMLElement> => mountComponent(ConcrntDocumentDialog, { uri: post('main'), webUrl: 'https://concrnt.world/post/main' });

	test('同意が無い間は何も読まない', async () => {
		calls.consent = false;
		const el = await openWindow();
		expect(calls.run).not.toHaveBeenCalled();
		expect(calls.signed).not.toHaveBeenCalled();
		expect(el.querySelector('a[href="/settings/link/hata?focusSetting=ccProfile"]')).not.toBeNull();
	});

	test('署名の結果と鍵を出し、元の JSON は字として出す（HTML として描かない）', async () => {
		calls.signed.mockResolvedValue(signed());
		const el = await openWindow();
		expect(calls.signed).toHaveBeenCalledWith(post('main'));
		const text = el.textContent ?? '';
		expect(text).toContain(documentCopy.valid);
		expect(text).toContain(documentCopy.subkey);
		expect(text).toContain('cck1key');
		expect(text).toContain(documentCopy.linked);
		expect(text).toContain(author);
		const pre = el.querySelector('pre');
		expect(pre?.textContent).toBe(signed().json);
		expect(pre?.querySelector('script, img')).toBeNull();
		expect(el.querySelector('script')).toBeNull();
	});

	test('正しくない・確かめられない・主鍵を書き分ける', async () => {
		calls.signed.mockResolvedValueOnce(signed({ valid: false, status: 'invalid' }));
		expect((await openWindow()).textContent).toContain(documentCopy.invalid);
		calls.signed.mockResolvedValueOnce(signed({ valid: false, status: 'unverifiable' }));
		expect((await openWindow()).textContent).toContain(documentCopy.unverifiable);
		calls.signed.mockResolvedValueOnce(signed({ signer: 'master', keyId: undefined }));
		const master = await openWindow();
		expect(master.textContent).toContain(documentCopy.master);
		expect(master.textContent).not.toContain(documentCopy.linked);
		calls.signed.mockResolvedValueOnce(signed({ signer: 'unknown', valid: false, status: 'invalid', keyId: undefined }));
		expect((await openWindow()).textContent).toContain(documentCopy.unknownKey);
	});

	test('URI と文書が合わないときは、その理由を出す', async () => {
		calls.signed.mockResolvedValue(signed({ valid: false, status: 'invalid', signer: 'master', keyId: undefined, uriMismatch: true }));
		const el = await openWindow();
		expect(el.textContent).toContain(documentCopy.invalid);
		expect(el.querySelector('[data-uri-mismatch]')?.textContent).toContain(documentCopy.uriMismatch);
		calls.signed.mockResolvedValue(signed());
		expect((await openWindow()).querySelector('[data-uri-mismatch]')).toBeNull();
	});

	test('元の JSON は 200,000 字で切って一言を添え、コピーは全文のまま', async () => {
		const json = `{"body":"${'あ'.repeat(250_000)}"}`;
		calls.signed.mockResolvedValue(signed({ json }));
		const el = await openWindow();
		expect(el.querySelector('pre')?.textContent).toHaveLength(200_000);
		expect(el.querySelector('[data-truncated]')?.textContent).toContain(documentCopy.truncated);
		el.querySelector<HTMLElement>('[data-copy-json]')!.click();
		expect(calls.copy).toHaveBeenLastCalledWith(json);
		calls.signed.mockResolvedValue(signed());
		expect((await openWindow()).querySelector('[data-truncated]')).toBeNull();
	});

	test('JSON・URI をコピーでき、コンカレで開ける', async () => {
		calls.signed.mockResolvedValue(signed());
		const el = await openWindow();
		el.querySelector<HTMLElement>('[data-copy-json]')!.click();
		expect(calls.copy).toHaveBeenLastCalledWith(signed().json);
		el.querySelector<HTMLElement>('[data-copy-uri]')!.click();
		expect(calls.copy).toHaveBeenLastCalledWith(post('main'));
		el.querySelector<HTMLElement>('[data-open-concrnt]')!.click();
		expect(calls.open).toHaveBeenCalledWith('https://concrnt.world/post/main', '_blank', 'noopener,noreferrer');
	});

	test('読めないときは失敗を出す', async () => {
		calls.signed.mockRejectedValue(new Error('gone'));
		const el = await openWindow();
		expect(el.querySelector('[role="alert"]')?.textContent).toContain(documentCopy.failed);
	});
});
