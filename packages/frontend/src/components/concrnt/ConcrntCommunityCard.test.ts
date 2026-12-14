/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 探す（設計書 6.10）のコミュニティのカード。

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import type { ConcrntCommunityHit } from '@/utility/concrnt/explore.js';
import { versatileLang } from '@/utility/intl-const.js';

vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { disableShowingAnimatedImages: false, dataSaver: {} }, r: {} } }));

import ConcrntCommunityCard from './ConcrntCommunityCard.vue';

const hit = (patch: Partial<ConcrntCommunityHit> = {}): ConcrntCommunityHit => ({
	cckv: 'cckv://hoshizora.example/concrnt.world/communities/stars', name: '夜空と星', description: '星景・天体写真・月の満ち欠け。',
	banner: 'https://cdn.example/stars.png', sourceServer: 'hoshizora.example', postCount30d: 1280,
	activityHistory: { posts: [2, 2, 3, 1, 4, 6, 5, 3, 7, 8, 6, 9] }, topAuthors: ['con1a', 'con1b', 'con1c', 'con1d', 'con1e', 'con1f', 'con1g'],
	...patch,
});

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

async function mountCard(initial: { hit: ConcrntCommunityHit; inList: boolean; addOpen: boolean; authorAvatars?: Record<string, string | undefined> }) {
	const props = reactive({ ...initial });
	const open = vi.fn();
	const toggleAdd = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntCommunityCard, { ...props, onOpen: open, onToggleAdd: toggleAdd }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await nextTick();
	return { props, target, open, toggleAdd, add: () => target.querySelector<HTMLButtonElement>('[data-concrnt-add]')! };
}

describe('コミュニティのカード', () => {
	test('名前・説明・配っているサーバー・30 日の投稿数（表示の言語の数の書き方）', async () => {
		const { target } = await mountCard({ hit: hit(), inList: false, addOpen: false });
		expect(target.textContent).toContain('夜空と星');
		expect(target.textContent).toContain('星景・天体写真・月の満ち欠け。');
		expect(target.textContent).toContain('hoshizora.example');
		expect(target.textContent).toContain(new Intl.NumberFormat(versatileLang).format(1280));
	});

	test('リストに入っていなければ ti-plus、入っていれば ti-list-check、板を開いている間は ti-x', async () => {
		const { props, add } = await mountCard({ hit: hit(), inList: false, addOpen: false });
		expect(add().innerHTML).toContain('ti-plus');
		expect(add().getAttribute('aria-expanded')).toBe('false');
		props.inList = true;
		await nextTick();
		expect(add().innerHTML).toContain('ti-list-check');
		expect(add().hasAttribute('data-on')).toBe(true);
		props.addOpen = true;
		await nextTick();
		expect(add().innerHTML).toContain('ti-x');
		expect(add().innerHTML).not.toContain('ti-list-check');
		expect(add().getAttribute('aria-expanded')).toBe('true');
	});

	test('＋ を押すと toggleAdd だけ（カードは開かない）。カードを押すと open', async () => {
		const { target, open, toggleAdd, add } = await mountCard({ hit: hit(), inList: false, addOpen: false });
		add().click();
		expect(toggleAdd).toHaveBeenCalledTimes(1);
		expect(open).not.toHaveBeenCalled();
		target.querySelector<HTMLElement>('[data-concrnt-community-open]')!.click();
		expect(open).toHaveBeenCalledTimes(1);
	});

	test('フォロー中の投稿者は 5 つまで。アイコンはメディアプロキシを通す', async () => {
		const { target } = await mountCard({ hit: hit(), inList: false, addOpen: false, authorAvatars: { con1a: 'https://cdn.example/a.png' } });
		expect(target.querySelectorAll('[data-concrnt-author]')).toHaveLength(5);
		const img = target.querySelector<HTMLImageElement>('[data-concrnt-author] img')!;
		expect(img.getAttribute('src')).toBe(`https://proxy.example/avatar?url=${encodeURIComponent('https://cdn.example/a.png')}`);
	});

	test('バナーの URL は safeConcrntMediaUrl を通ったものだけ（プロキシを通して描く）', async () => {
		const { props, target } = await mountCard({ hit: hit(), inList: false, addOpen: false });
		const banner = () => target.querySelector<HTMLImageElement>('[data-concrnt-banner]');
		expect(banner()?.getAttribute('src')).toBe(`https://proxy.example/preview?url=${encodeURIComponent('https://cdn.example/stars.png')}`);
		props.hit = hit({ banner: 'http://insecure.example/stars.png', icon: undefined });
		await nextTick();
		expect(banner()).toBeNull();
		expect(target.innerHTML).not.toContain('insecure.example');
	});

	test('30 日の投稿の推移は塗りの無い細い線（光らせない）', async () => {
		const { target } = await mountCard({ hit: hit(), inList: false, addOpen: false });
		const line = target.querySelector('svg[data-concrnt-spark] polyline')!;
		expect(line.getAttribute('fill')).toBe('none');
		expect(target.querySelector('svg[data-concrnt-spark] [filter], svg[data-concrnt-spark] polygon')).toBeNull();
	});
});
