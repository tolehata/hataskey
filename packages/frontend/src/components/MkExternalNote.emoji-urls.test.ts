/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import MkExternalNote from './MkExternalNote.vue';
import Mfm from './global/MkMfm.js';

vi.mock('@/os.js', () => ({}));
vi.mock('@@/js/config.js', () => ({ ui: 'default', host: 'flag.test' }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { _hata: { _externalTimeline: { _note: {} } } },
	tsx: { _hata: { _externalTimeline: { _note: {} } } },
} }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'en-US' }));
vi.mock('@/utility/external-api.js', () => ({
	getExternalEmojiUrlMap: async () => ({ wave: 'https://a.test/catalog-wave', catalog: 'https://a.test/catalog' }),
	getExternalAccount: () => ({ host: 'a.test', userId: 'viewer' }),
	addExternalRecentReaction: vi.fn(),
	lookupExternalEmojiUrl: () => undefined,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { advancedMfm: true, animatedMfm: true } } }));
vi.mock('@/components/global/MkCustomEmoji.vue', () => ({ default: (props: { url?: string; name: string }) => h('img', { src: props.url, alt: props.name }) }));
vi.mock('@/components/MkReactionIcon.vue', () => ({ default: (props: { emojiUrl?: string }) => h('img', { 'data-reaction': '', src: props.emojiUrl }) }));
vi.mock('@/components/global/MkUrl.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkTime.vue', () => ({ default: {} }));
vi.mock('@/components/MkLink.vue', () => ({ default: {} }));
vi.mock('@/components/MkMention.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkEmoji.vue', () => ({ default: {} }));
vi.mock('@/components/MkCode.vue', () => ({ default: {} }));
vi.mock('@/components/MkCodeInline.vue', () => ({ default: {} }));
vi.mock('@/components/MkGoogle.vue', () => ({ default: {} }));
vi.mock('@/components/MkSparkle.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkA.vue', () => ({ default: {} }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: {} }));
vi.mock('@/components/hataskey3/Hk3VisibilityRail.vue', () => ({ default: {} }));

const connected = 'a.test';
const remote = 'b.test';
const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

async function render(host: string | null, emojis: unknown, userEmojis: unknown) {
	const root = window.document.createElement('div');
	const app = createApp({ render: () => h(MkExternalNote, {
		host: connected, token: '', note: {
			id: 'n1', text: 'body :wave: :catalog:', cw: 'cw :wave: :catalog:',
			user: { id: 'u1', username: 'author', name: 'name :wave: :catalog:', host, emojis: userEmojis },
			emojis, createdAt: '2026-11-18T00:00:00Z', visibility: 'public',
			reactions: { ':wave@c.test:': 1 }, reactionEmojis: { 'wave@c.test': 'https://c.test/reaction' },
		},
	}) });
	for (const [name, component] of Object.entries({ Mfm, MkTime: () => null, MkA: () => h('a') })) app.component(name, component);
	app.mount(root);
	cleanups.push(() => app.unmount());
	await Promise.resolve();
	await nextTick();
	return root;
}

function sources(root: HTMLElement) {
	return Array.from(root.querySelectorAll('img[alt="wave"],img[alt="catalog"],img[data-reaction]'), img => img.getAttribute('src'));
}

test('name, CW, body and reaction use their respective dictionaries when all servers own the same name', async () => {
	const root = await render(remote, [{ name: 'wave', url: 'https://b.test/note' }], { wave: 'https://b.test/user' });
	expect(sources(root)).toEqual(['https://b.test/user', 'https://b.test/note', 'https://b.test/note', 'https://c.test/reaction']);
	expect(root.textContent).toContain('cw  :catalog:');
});

test('explicitly empty remote dictionaries keep shortcodes as text, including the CW', async () => {
	const root = await render(remote, {}, []);
	expect(sources(root)).toEqual(['https://c.test/reaction']);
	for (const field of ['body', 'cw', 'name']) expect(root.textContent).toContain(`${field} :wave: :catalog:`);
});

test('legacy missing dictionaries try the author host, and a connection-local note can use the connected catalog', async () => {
	const without = await render(remote, undefined, undefined);
	expect(sources(without)).toEqual([
		'https://b.test/emoji/wave.webp', 'https://b.test/emoji/catalog.webp',
		'https://b.test/emoji/wave.webp', 'https://b.test/emoji/catalog.webp',
		'https://b.test/emoji/wave.webp', 'https://b.test/emoji/catalog.webp', 'https://c.test/reaction',
	]);
	const local = await render(null, {}, {});
	expect(sources(local)).toEqual([
		'https://a.test/catalog-wave', 'https://a.test/catalog', 'https://a.test/catalog-wave', 'https://a.test/catalog',
		'https://a.test/catalog-wave', 'https://a.test/catalog', 'https://c.test/reaction',
	]);
});
