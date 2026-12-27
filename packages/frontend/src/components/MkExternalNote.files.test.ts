/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import MkExternalNote from './MkExternalNote.vue';

const received = vi.hoisted(() => ({ files: null as unknown[] | null }));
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
vi.mock('@/components/MkMediaList.vue', () => ({ default: { props: ['mediaList'], setup: (props: { mediaList: unknown[] }) => { received.files = props.mediaList; return () => null; } } }));
vi.mock('@/components/hataskey3/Hk3VisibilityRail.vue', () => ({ default: {} }));

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); received.files = null; });

function render(files: unknown[]) {
	const app = createApp({ render: () => h(MkExternalNote, {
		host: 'a.test', token: '', note: {
			id: 'n1', text: 'body', user: { id: 'u1', username: 'author', name: 'name', host: null },
			createdAt: '2026-11-18T00:00:00Z', visibility: 'public', reactions: {}, files,
		},
	}) });
	for (const name of ['Mfm', 'MkTime', 'MkA']) app.component(name, () => null);
	app.mount(window.document.createElement('div'));
	cleanups.push(() => app.unmount());
}

test('連携先のファイルは http(s) の URL を持つものだけを出し、残りの項目は変えない', async () => {
	render([
		{ id: 'https', type: 'image/png', name: 'a.png', url: 'https://a.test/a.png', thumbnailUrl: 'https://a.test/t.png' },
		{ id: 'http', type: 'application/zip', url: 'http://a.test/a.zip', thumbnailUrl: 'javascript:void(0)' },
		{ id: 'script', type: 'application/zip', url: 'javascript:void(0)' },
		{ id: 'tab', type: 'image/png', url: 'java\tscript:void(0)' },
		{ id: 'data', type: 'image/png', url: 'data:text/html,a' },
		{ id: 'relative', type: 'image/png', url: '/files/a' },
		{ id: 'object', type: 'image/png', url: { toString: () => 'javascript:void(0)' } },
		{ id: 'missing', type: 'image/png' },
		null,
	]);
	await nextTick();
	expect(received.files).toEqual([
		expect.objectContaining({ id: 'https', name: 'a.png', url: 'https://a.test/a.png', thumbnailUrl: 'https://a.test/t.png' }),
		expect.objectContaining({ id: 'http', name: 'unknown', url: 'http://a.test/a.zip', thumbnailUrl: null }),
	]);
});
