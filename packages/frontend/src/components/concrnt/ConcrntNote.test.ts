/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue';
import ConcrntNote from './ConcrntNote.vue';
import type * as mfm from 'mfm-js';
import type { ConcrntMessage } from '@/utility/concrnt/types.js';
import type { ConcrntExternalPost } from '@/utility/concrnt/external.js';
import { storeConcrntMessage } from '@/utility/concrnt/message-cache.js';
import { CONCRNT_DETAIL_PAGE } from '@/utility/concrnt/detail.js';
import * as os from '@/os.js';
import { concrntPostListKey } from '@/utility/concrnt/composer.js';
import { i18n } from '@/i18n.js';

const calls = vi.hoisted(() => ({
	mediaLists: [] as { url: string; isSensitive: boolean }[][],
	previews: [] as string[],
	mfm: [] as Record<string, unknown>[],
	resolve: vi.fn(),
	push: vi.fn(),
	postForm: vi.fn(),
}));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: calls.push } }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ status: 'connected', connection: { ccid: 'con1example', ckid: 'cck1example', domain: 'social.example' }, settings: { profile: 'main', enabled: true }, operations: [] }),
		runConcrntAction: (action: (client: unknown) => Promise<unknown>) => action({ domain: 'social.example' }),
	};
});
vi.mock('@/utility/concrnt/composer.js', async importOriginal => ({ ...await importOriginal<object>(), openConcrntPostForm: calls.postForm }));
vi.mock('@/utility/concrnt/external.js', () => ({ resolveConcrntExternal: calls.resolve }));
vi.mock('@/os.js', () => ({ popup: vi.fn(() => ({ dispose: vi.fn() })), popupMenu: vi.fn(), confirm: vi.fn(), alert: vi.fn(), toast: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { alwaysShowCw: false, nsfw: 'respect' } } }));
vi.mock('@/utility/url-preview.js', async () => {
	const { computed } = await import('vue');
	return { isEnabledUrlPreview: computed(() => true) };
});
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`, getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}` }));
vi.mock('@/components/MkMediaList.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['mediaList'], setup: p => () => { calls.mediaLists.push(p.mediaList); return h('div', { 'data-media': p.mediaList.length }); } }) };
});
vi.mock('@/components/MkUrlPreview.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['url', 'compact', 'detail'], setup: p => () => { calls.previews.push(p.url); return h('div', { 'data-url-preview': p.url }); } }) };
});
vi.mock('@@/js/config.js', async importOriginal => ({ ...await importOriginal<object>(), ui: 'simple' }));

/** Hataskey の Mfm の代わり。渡った props を控え、字だけを出す。 */
const MfmStub = defineComponent({
	props: ['text', 'plain', 'isNote', 'author', 'emojiUrls', 'parsedNodes', 'enableEmojiMenu', 'enableEmojiMenuReaction', 'nyaize'],
	setup: p => () => { calls.mfm.push({ ...p }); return h('span', { 'data-mfm': '' }, p.text); },
});

const base: ConcrntMessage = {
	uri: 'cckv://con1author/concrnt.world/profiles/main/posts/one', key: 'one', schema: 'https://schema.concrnt.world/m/markdown.json', kind: 'markdown',
	author: 'con1author', authorName: '旗茶', authorProfile: 'main', createdAt: '2026-12-13T00:00:00Z',
	body: '', emojis: {}, media: [], distributes: [], visibility: 'unknown', reactions: [], associationCounts: {}, webUrl: 'https://concrnt.world/post/one',
};

const cleanups: (() => void)[] = [];
const proxy = (url: string, type = 'image'): string => `https://proxy.example/${type}?url=${encodeURIComponent(url)}`;

async function flush(): Promise<void> {
	for (let tick = 0; tick < 10; tick++) { await Promise.resolve(); await nextTick(); }
}

async function mount(message: Partial<ConcrntMessage>, props: Record<string, unknown> = {}): Promise<HTMLElement> {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntNote, { message: { ...base, ...message }, visualMode: 'hataskey-normal', ...props }) });
	app.component('Mfm', MfmStub);
	app.component('MkTime', { render: () => h('time') });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await flush();
	return target;
}

/** 親が投稿を差し替える（リアクションのあとの update・TL の入れ替え）形で描く。 */
async function mountReplaceable(message: Partial<ConcrntMessage>): Promise<{ el: HTMLElement; replace: (patch: Partial<ConcrntMessage>) => Promise<void> }> {
	const state = reactive({ message: { ...base, ...message } as ConcrntMessage });
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntNote, { message: state.message, visualMode: 'hataskey-normal' }) });
	app.component('Mfm', MfmStub);
	app.component('MkTime', { render: () => h('time') });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await flush();
	return {
		el: target,
		replace: async patch => {
			// 同じ投稿の新しい形（参照はすべて新しくする）。
			state.message = JSON.parse(JSON.stringify({ ...state.message, ...patch }));
			await flush();
		},
	};
}

function clickShowMore(el: HTMLElement): void {
	[...el.querySelectorAll('button')].find(b => b.textContent?.includes('もっと見る'))!.click();
}

function findFn(nodes: mfm.MfmNode[], name: string): boolean {
	return nodes.some(node => (node.type === 'fn' && node.props.name === name) || (node.children ? findFn(node.children, name) : false));
}

function findType(nodes: mfm.MfmNode[], type: string): boolean {
	return nodes.some(node => node.type === type || (node.children ? findType(node.children, type) : false));
}

beforeEach(() => {
	calls.mediaLists.length = 0;
	calls.previews.length = 0;
	calls.mfm.length = 0;
	calls.resolve.mockReset();
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.unstubAllGlobals(); });

describe('ConcrntNote: MFM の投稿', () => {
	test('本文は Hataskey の Mfm に渡り、絵文字は安全な URL のものだけになる', async () => {
		await mount({
			kind: 'mfm', schema: 'https://schema.concrnt.world/m/mfm.json', body: '$[tada :neko:] :inu: :bad:',
			emojis: { neko: { imageURL: 'https://cdn.example/neko.png' }, inu: { animURL: 'https://cdn.example/inu.gif' }, bad: { imageURL: 'javascript:alert(1)' }, none: {} },
		});
		const props = calls.mfm.at(-1)!;
		expect(props.text).toBe('$[tada :neko:] :inu: :bad:');
		expect(props.emojiUrls).toEqual({ neko: 'https://cdn.example/neko.png', inu: 'https://cdn.example/inu.gif' });
		// よその絵文字として読ませる（Hataskey の同じ名前の絵文字を出さない）。
		expect((props.author as { host?: string | null }).host).toBeTruthy();
	});

	test('clickable は動きを持たせず字だけにし、メンションも Hataskey の人に結び付けない', async () => {
		await mount({ kind: 'mfm', body: '$[clickable.ev=go 押して] @alice@example.com' });
		const props = calls.mfm.at(-1)!;
		expect(props.enableEmojiMenu).toBeFalsy();
		expect(props.enableEmojiMenuReaction).toBeFalsy();
		const nodes = props.parsedNodes as mfm.MfmNode[];
		expect(findFn(nodes, 'clickable')).toBe(false);
		expect(findType(nodes, 'mention')).toBe(false);
		expect(JSON.stringify(nodes)).toContain('押して');
		expect(JSON.stringify(nodes)).toContain('@alice@example.com');
	});

	test('flag の字は CW の注釈になり、押すまで本文を隠す', async () => {
		const el = await mount({ kind: 'mfm', body: '犯人は執事', flag: 'ネタバレ' });
		expect(el.textContent).toContain('ネタバレ');
		expect(el.textContent).toContain('もっと見る');
		expect(el.textContent).not.toContain('犯人は執事');
		const button = [...el.querySelectorAll('button')].find(b => b.textContent?.includes('もっと見る'))!;
		button.click();
		await flush();
		expect(el.textContent).toContain('犯人は執事');
	});

	test('開いた CW は、同じ投稿が差し替わっても開いたまま', async () => {
		const { el, replace } = await mountReplaceable({ kind: 'mfm', body: '犯人は執事', flag: 'ネタバレ' });
		clickShowMore(el);
		await flush();
		expect(el.textContent).toContain('犯人は執事');
		await replace({ reactions: [{ imageUrl: 'https://cdn.example/like.png', shortcode: 'like', count: 1, ownAssociationUris: [] }] });
		expect(el.textContent).toContain('犯人は執事');
	});

	test('flag が sensitive なら本文は出し、画像をすべてセンシティブにする', async () => {
		const el = await mount({
			kind: 'mfm', body: '見てね', flag: 'sensitive',
			media: [{ url: 'https://cdn.example/a.png', type: 'image/png' }, { url: 'https://cdn.example/b.png', type: 'image/png', flag: 'warn' }],
		});
		expect(el.textContent).toContain('見てね');
		expect(el.textContent).not.toContain('もっと見る');
		const files = calls.mediaLists.at(-1)!;
		expect(files.map(file => file.isSensitive)).toEqual([true, true]);
	});
});

describe('ConcrntNote: 画像の型と URL のカード', () => {
	test('画像の型の本文は CFM で描く', async () => {
		const el = await mount({ kind: 'media', schema: 'https://schema.concrnt.world/m/media.json', body: '**太字** ![図](https://cdn.example/inline.png)', media: [{ url: 'https://cdn.example/a.png', type: 'image/png' }] });
		expect(el.querySelector('[data-concrnt-cfm]')).not.toBeNull();
		expect(el.querySelector('b')?.textContent).toBe('太字');
		expect(el.textContent).not.toContain('**');
		// 本文の画像は CFM の中で畳み、添付だけを画像の並びに渡す。
		expect(el.querySelector('button[data-concrnt-cfm-image]')).not.toBeNull();
		expect(calls.mediaLists.at(-1)!.map(file => file.url)).toEqual([proxy('https://cdn.example/a.png')]);
	});

	test('本文の最初の URL に URL のカードを 1 つ出す', async () => {
		const el = await mount({ kind: 'markdown', body: '読んで https://a.example/one と https://b.example/two' });
		expect(el.querySelectorAll('[data-url-preview]').length).toBe(1);
		expect(calls.previews.at(-1)).toBe('https://a.example/one');
	});

	test('MFM の本文でも最初の URL に出す', async () => {
		await mount({ kind: 'mfm', body: '$[x2 見て] https://a.example/mfm https://b.example/' });
		expect(calls.previews).toEqual(['https://a.example/mfm']);
	});

	test('CFM のネタバレ・畳みの中の URL にはカードを出さない', async () => {
		const spoiler = await mount({ kind: 'media', body: '|| https://spoiler.example/ ||' });
		expect(spoiler.querySelector('[data-url-preview]')).toBeNull();
		const details = await mount({ kind: 'media', body: '<details>\n<summary>中</summary>\nhttps://details.example/\n</details>\nhttps://outside.example/' });
		expect(details.querySelectorAll('[data-url-preview]').length).toBe(1);
		expect(calls.previews.at(-1)).toBe('https://outside.example/');
	});

	test('本文から分けた画像の URL には URL のカードを出さない', async () => {
		const el = await mount({ kind: 'markdown', body: '![図](https://cdn.example/inline.png)' });
		expect(el.querySelector('[data-url-preview]')).toBeNull();
		const cfm = await mount({ kind: 'media', body: '![図](https://cdn.example/inline.png)' });
		expect(cfm.querySelector('[data-url-preview]')).toBeNull();
	});

	test('安全でない URL には出さない', async () => {
		const el = await mount({ kind: 'mfm', body: 'http://a.example/ https://localhost/' });
		expect(el.querySelector('[data-url-preview]')).toBeNull();
	});

	test('リルートの中で開いた CW は、リルートが同じ URI で差し替わっても開いたまま', async () => {
		const original = 'cckv://con1other/concrnt.world/profiles/main/posts/original';
		storeConcrntMessage({ ...base, uri: original, key: 'original', author: 'con1other', kind: 'mfm', body: '犯人は執事', flag: 'ネタバレ' });
		const { el, replace } = await mountReplaceable({ kind: 'reroute', targetUri: original });
		clickShowMore(el);
		await flush();
		expect(el.textContent).toContain('犯人は執事');
		await replace({ reactions: [{ imageUrl: 'https://cdn.example/like.png', shortcode: 'like', count: 1, ownAssociationUris: [] }] });
		expect(el.textContent).toContain('犯人は執事');
	});

	test('引用・リルート先として埋め込むときは URL のカードを出さない', async () => {
		const el = await mount({ kind: 'markdown', body: 'https://a.example/one' }, { embedded: true });
		expect(el.querySelector('[data-url-preview]')).toBeNull();
	});
});

describe('ConcrntNote: AP・Bluesky の投稿', () => {
	const ap: Partial<ConcrntMessage> = { kind: 'ap', schema: 'https://schema.concrnt.world/ap/note.json', body: '', external: { origin: 'ap', noteUrl: 'https://misskey.example/notes/abc' } };
	const post: ConcrntExternalPost = {
		origin: 'ap', url: 'https://misskey.example/notes/abc', authorName: 'みすきー', authorHandle: '@mi@misskey.example',
		text: '外の本文', sensitive: false, media: [{ url: 'https://cdn.example/x.png', type: 'image/png' }],
	};

	test('中身を取って描き、出どころの印と書き手を出す', async () => {
		calls.resolve.mockResolvedValue(post);
		const el = await mount(ap);
		expect(calls.resolve).toHaveBeenCalledWith(expect.anything(), ap.external);
		expect(el.querySelector('[data-concrnt-external]')).not.toBeNull();
		expect(el.querySelector('.ti-world')).not.toBeNull();
		expect(el.textContent).toContain('外の本文');
		expect(el.textContent).toContain('みすきー');
		expect(el.textContent).toContain('@mi@misskey.example');
		expect(calls.mediaLists.at(-1)!.map(file => file.url)).toEqual([proxy('https://cdn.example/x.png')]);
	});

	test('MFM の元があれば Mfm で描く', async () => {
		calls.resolve.mockResolvedValue({ ...post, mfm: '$[spin 回る]' });
		await mount(ap);
		expect(calls.mfm.at(-1)!.text).toBe('$[spin 回る]');
	});

	test('summary があれば本文と画像を畳む', async () => {
		calls.resolve.mockResolvedValue({ ...post, summary: '食べ物の写真' });
		const el = await mount(ap);
		expect(el.textContent).toContain('食べ物の写真');
		expect(el.textContent).toContain('もっと見る');
		expect(el.textContent).not.toContain('外の本文');
		expect(el.querySelector('[data-media]')).toBeNull();
		[...el.querySelectorAll('button')].find(b => b.textContent?.includes('もっと見る'))!.click();
		await flush();
		expect(el.textContent).toContain('外の本文');
	});

	test('開いた summary は、同じ投稿が差し替わっても開いたままで、読み込み中に戻らない', async () => {
		calls.resolve.mockResolvedValue({ ...post, summary: '食べ物の写真' });
		const { el, replace } = await mountReplaceable(ap);
		clickShowMore(el);
		await flush();
		expect(el.textContent).toContain('外の本文');
		const replacing = replace({ reactions: [{ imageUrl: 'https://cdn.example/like.png', shortcode: 'like', count: 1, ownAssociationUris: [] }] });
		await nextTick();
		expect(el.textContent).not.toContain('元の投稿を読み込んでいます');
		expect(el.textContent).toContain('外の本文');
		await replacing;
		expect(el.textContent).toContain('外の本文');
	});

	test('取れた URL が安全でなく、元の URL も作れないときは、元へのリンクを出さない', async () => {
		calls.resolve.mockResolvedValue({ ...post, origin: 'bluesky', url: 'javascript:alert(1)' });
		const el = await mount({ kind: 'atproto', body: '', external: { origin: 'bluesky', did: 'did:plc:abc', atUri: 'at://did:plc:abc/app.bsky.graph.list/xyz' } });
		expect(el.textContent).toContain('外の本文');
		expect(el.querySelector('a[href=""]')).toBeNull();
		expect([...el.querySelectorAll('a')].some(a => a.textContent?.includes('元の投稿を開く'))).toBe(false);
	});

	test('センシティブな投稿の画像はすべてセンシティブにする', async () => {
		calls.resolve.mockResolvedValue({ ...post, sensitive: true });
		await mount(ap);
		expect(calls.mediaLists.at(-1)!.every(file => file.isSensitive)).toBe(true);
	});

	test('取れなければ「元の投稿を読めませんでした」と元へのリンクを出す', async () => {
		calls.resolve.mockResolvedValue(null);
		const el = await mount(ap);
		expect(el.textContent).toContain('元の投稿を読み込めませんでした');
		expect(el.querySelector('a[href="https://misskey.example/notes/abc"]')).not.toBeNull();
	});

	test('Bluesky は ti-brand-bluesky の印を出し、取れなければ bsky.app へのリンクを出す', async () => {
		calls.resolve.mockRejectedValue(new Error('offline'));
		const el = await mount({ kind: 'atproto', body: '', external: { origin: 'bluesky', did: 'did:plc:abc', atUri: 'at://did:plc:abc/app.bsky.feed.post/xyz' } });
		expect(el.querySelector('.ti-brand-bluesky')).not.toBeNull();
		expect(el.textContent).toContain('元の投稿を読み込めませんでした');
		expect(el.querySelector('a[href="https://bsky.app/profile/did:plc:abc/post/xyz"]')).not.toBeNull();
	});
});

describe('ConcrntNote: 画像はメディアプロキシを通す', () => {
	const hostOf = (value: string | null): string | null => { try { return new URL(value ?? '').host; } catch { return null; } };
	const imgSrcs = (el: HTMLElement): string[] => [...el.querySelectorAll('img')].map(img => img.getAttribute('src') ?? '');
	const expectProxied = (srcs: string[]): void => {
		expect(srcs.length).toBeGreaterThan(0);
		for (const src of srcs) expect(hostOf(src)).toBe('proxy.example');
	};

	test('書き手のアイコン・絵文字・リアクション・添付・本文の画像は、元の URL を img にも MkMediaList にも渡さない', async () => {
		const el = await mount({
			authorAvatarUrl: 'https://cdn.example/face.png', body: '本文 :neko: ![図](https://cdn.example/inline.png)', emojis: { neko: { imageURL: 'https://cdn.example/neko.png' } },
			media: [{ url: 'https://cdn.example/a.png', type: 'image/png', thumbnailUrl: 'https://cdn.example/a-thumb.png' }],
			reactions: [{ imageUrl: 'https://cdn.example/like.png', shortcode: 'like', count: 1, ownAssociationUris: [] }],
		});
		const srcs = imgSrcs(el);
		expect(srcs).toContain(proxy('https://cdn.example/face.png', 'avatar'));
		expect(srcs).toContain(proxy('https://cdn.example/neko.png', 'emoji'));
		expect(srcs).toContain(proxy('https://cdn.example/like.png', 'emoji'));
		expectProxied(srcs);
		const files = calls.mediaLists.at(-1)!;
		expect(files.map(file => file.url)).toEqual([proxy('https://cdn.example/a.png'), proxy('https://cdn.example/inline.png')]);
		for (const file of files as unknown as { url: string; thumbnailUrl: string }[]) {
			expect(hostOf(file.url)).toBe('proxy.example');
			expect(hostOf(file.thumbnailUrl)).toBe('proxy.example');
		}
		expect((files[0] as unknown as { thumbnailUrl: string }).thumbnailUrl).toBe(proxy('https://cdn.example/a-thumb.png', 'preview'));
		expect(el.innerHTML).not.toMatch(/background-image/);
	});

	test('javascript:・data:・http: のアイコンは描かず、人の形の代わりを出す', async () => {
		for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AA', 'http://cdn.example/face.png']) {
			const el = await mount({ authorAvatarUrl: bad });
			expect(el.querySelector('img')).toBeNull();
			expect(el.querySelector('.ti-user')).not.toBeNull();
		}
	});

	test('AP の書き手のアイコンと画像、リルート・引用の中のカードもプロキシを通す', async () => {
		calls.resolve.mockResolvedValue({
			origin: 'ap', url: 'https://misskey.example/notes/abc', authorName: 'みすきー', authorHandle: '@mi@misskey.example', authorAvatarUrl: 'https://cdn.example/ap-face.png',
			text: '外の本文', sensitive: false, media: [{ url: 'https://cdn.example/x.png', type: 'image/png', thumbnailUrl: 'https://cdn.example/x-thumb.png' }],
		});
		const ap = await mount({ kind: 'ap', schema: 'https://schema.concrnt.world/ap/note.json', body: '', external: { origin: 'ap', noteUrl: 'https://misskey.example/notes/abc' } });
		expect(imgSrcs(ap)).toEqual([proxy('https://cdn.example/ap-face.png', 'avatar')]);
		expect((calls.mediaLists.at(-1)![0] as unknown as { url: string }).url).toBe(proxy('https://cdn.example/x.png'));

		const original = 'cckv://con1other/concrnt.world/profiles/main/posts/original';
		storeConcrntMessage({ ...base, uri: original, key: 'original', author: 'con1other', authorAvatarUrl: 'https://cdn.example/other.png', body: '元の投稿 :neko:', emojis: { neko: { imageURL: 'https://cdn.example/neko.png' } } });
		const reroute = await mount({ kind: 'reroute', targetUri: original, authorAvatarUrl: 'https://cdn.example/me.png' });
		expect(imgSrcs(reroute)).toContain(proxy('https://cdn.example/other.png', 'avatar'));
		expectProxied(imgSrcs(reroute));
		const quote = await mount({ body: `引用 https://concrnt.world/post/${encodeURIComponent(original)}`, authorAvatarUrl: 'https://cdn.example/me.png' });
		expect(imgSrcs(quote)).toContain(proxy('https://cdn.example/other.png', 'avatar'));
		expectProxied(imgSrcs(quote));
	});

	test('安全でない絵文字・リアクションは src の無い壊れた絵として残さない', async () => {
		const el = await mount({
			body: '本文 :bad:', emojis: { bad: { imageURL: 'http://cdn.example/bad.png' } },
			reactions: [{ imageUrl: 'http://cdn.example/like.png', shortcode: 'like', count: 1, ownAssociationUris: [] }],
		});
		expect(el.querySelectorAll('img')).toHaveLength(0);
	});
});

describe('ConcrntNote: プロフィールのページを開く', () => {
	test('書き手の名前を押すと、プロフィールのページへ進む（サブプロフィールはその名前も付ける）', async () => {
		calls.push.mockClear();
		const el = await mount({ authorProfile: 'photo' });
		const name = [...el.querySelectorAll('header button')].find(button => button.textContent === '旗茶') as HTMLButtonElement;
		name.click();
		await flush();
		expect(calls.push).toHaveBeenCalledExactlyOnceWith('/concrnt/users/con1author/photo');
	});

	test('リルートした人の名前からも開く。メインのプロフィールは名前を付けない', async () => {
		calls.push.mockClear();
		const el = await mount({ kind: 'reroute', targetUri: undefined });
		(el.querySelector('[class*="rerouteName"]') as HTMLButtonElement).click();
		await flush();
		expect(calls.push).toHaveBeenCalledExactlyOnceWith('/concrnt/users/con1author');
	});
});

describe('投稿のページへの入口', () => {
	const noteCopy = i18n.ts._hata._concrnt._note;
	const path = `/concrnt/messages/${encodeURIComponent(base.uri)}`;
	type MenuItem = { text?: string; action?: () => void };

	async function mountIn(detailUris: string[] | null): Promise<HTMLElement> {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(ConcrntNote, { message: base, visualMode: 'hataskey-normal' }) });
		app.component('Mfm', MfmStub);
		app.component('MkTime', { render: () => h('time') });
		if (detailUris) app.provide(CONCRNT_DETAIL_PAGE, { isCurrent: (uri: string) => detailUris.includes(uri) });
		app.mount(target);
		cleanups.push(() => { app.unmount(); target.remove(); });
		await flush();
		return target;
	}

	function menuItems(el: HTMLElement): MenuItem[] {
		vi.mocked(os.popupMenu).mockClear();
		el.querySelector<HTMLButtonElement>(`button[aria-label="${noteCopy.more}"]`)!.click();
		return vi.mocked(os.popupMenu).mock.calls[0]?.[0] as MenuItem[];
	}

	test('「…」のメニューに「投稿のページ」があり、押すとページへ進む', async () => {
		calls.push.mockClear();
		const el = await mountIn(null);
		const item = menuItems(el).find(entry => entry.text === noteCopy.postPage);
		expect(item).toBeDefined();
		item!.action!();
		await flush();
		expect(calls.push).toHaveBeenCalledExactlyOnceWith(path);
	});

	test('詳細のページの中のカードでは「投稿のページ」を出さない', async () => {
		const el = await mountIn([]);
		expect(menuItems(el).some(entry => entry.text === noteCopy.postPage)).toBe(false);
	});

	test('日時のボタンは「投稿のページを開く」と読み上げ、いま開いている投稿なら進まない', async () => {
		calls.push.mockClear();
		const current = await mountIn([base.uri]);
		const time = current.querySelector<HTMLButtonElement>(`button[aria-label="${noteCopy.openPage}"]`);
		expect(time).not.toBeNull();
		time!.click();
		await flush();
		expect(calls.push).not.toHaveBeenCalled();
		const other = await mountIn(['cckv://con1author/concrnt.world/profiles/main/posts/other']);
		other.querySelector<HTMLButtonElement>(`button[aria-label="${noteCopy.openPage}"]`)!.click();
		await flush();
		expect(calls.push).toHaveBeenCalledExactlyOnceWith(path);
	});

describe('返信・引用の送り先のリスト', () => {
	async function mountWith(provided: string | undefined) {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(ConcrntNote, { message: { ...base }, visualMode: 'hataskey-normal' }) });
		app.component('Mfm', MfmStub);
		app.component('MkTime', { render: () => h('time') });
		if (provided !== undefined) app.provide(concrntPostListKey, ref(provided));
		app.mount(target);
		cleanups.push(() => { app.unmount(); target.remove(); });
		await flush();
		return target;
	}

	test('デッキの列の中（列のリストがホーム）では、返信も引用も list: "" を渡す', async () => {
		calls.postForm.mockReset();
		const target = await mountWith('');
		target.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._concrnt._note.reply}"]`)!.click();
		target.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._concrnt._note.quote}"]`)!.click();
		expect(calls.postForm).toHaveBeenNthCalledWith(1, expect.objectContaining({ mode: 'reply', list: '' }));
		expect(calls.postForm).toHaveBeenNthCalledWith(2, expect.objectContaining({ mode: 'quote', list: '' }));
	});

	test('列のリストが Y なら list: Y。提供が無いナビバー・詳細・小窓では list を渡さない（共有の選び）', async () => {
		calls.postForm.mockReset();
		const column = await mountWith('cckv://c/l/y');
		column.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._concrnt._note.reply}"]`)!.click();
		expect(calls.postForm).toHaveBeenLastCalledWith(expect.objectContaining({ list: 'cckv://c/l/y' }));
		const navbar = await mountWith(undefined);
		navbar.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._concrnt._note.reply}"]`)!.click();
		navbar.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.ts._hata._concrnt._note.quote}"]`)!.click();
		expect(calls.postForm.mock.calls.slice(-2).every(([options]) => !('list' in options))).toBe(true);
	});
});
});
