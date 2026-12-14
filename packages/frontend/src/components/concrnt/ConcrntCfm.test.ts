/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import ConcrntCfm from './ConcrntCfm.vue';

const pref = vi.hoisted(() => ({ nsfw: 'respect', disableShowingAnimatedImages: false, dataSaver: {} as { media?: boolean } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: pref } }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); Object.assign(pref, { nsfw: 'respect', disableShowingAnimatedImages: false, dataSaver: {} }); });

function mount(props: { body: string; emojis?: Record<string, { imageURL?: string; animURL?: string }>; oneline?: boolean }): HTMLElement {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntCfm, { emojis: {}, ...props }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	return target;
}

describe('ConcrntCfm', () => {
	test('太字は <b> で描く', () => {
		const el = mount({ body: '前 **太字** 後' });
		expect(el.querySelector('b')?.textContent).toBe('太字');
		expect(el.textContent).toContain('前 ');
		expect(el.textContent).not.toContain('**');
	});

	test('画像は畳んで出し、押すとメディアプロキシで読む', async () => {
		const el = mount({ body: '![空](https://cdn.example/sky.png)' });
		expect(el.querySelector('img')).toBeNull();
		const fold = el.querySelector<HTMLButtonElement>('button[data-concrnt-cfm-image]');
		expect(fold).not.toBeNull();
		fold!.click();
		await nextTick();
		const img = el.querySelector('img');
		expect(img?.getAttribute('src')).toBe(`https://proxy.example/image?url=${encodeURIComponent('https://cdn.example/sky.png')}`);
		expect(img?.getAttribute('alt')).toBe('空');
	});

	test('動く画像を止める設定・データセーバーのときは、本文の画像を静止画で読む', () => {
		pref.nsfw = 'ignore';
		for (const patch of [{ disableShowingAnimatedImages: true }, { dataSaver: { media: true } }]) {
			Object.assign(pref, { disableShowingAnimatedImages: false, dataSaver: {} }, patch);
			const el = mount({ body: '![空](https://cdn.example/sky.png)' });
			expect(el.querySelector('img')?.getAttribute('src'), JSON.stringify(patch)).toBe(`https://proxy.example/static?url=${encodeURIComponent(`https://proxy.example/image?url=${encodeURIComponent('https://cdn.example/sky.png')}`)}`);
		}
	});

	test('センシティブを気にしない設定なら画像を畳まない', () => {
		pref.nsfw = 'ignore';
		const el = mount({ body: '![空](https://cdn.example/sky.png)' });
		expect(el.querySelector('img')).not.toBeNull();
	});

	test('安全でない画像の URL は描かない', () => {
		const el = mount({ body: '![空](http://cdn.example/sky.png)' });
		expect(el.querySelector('img')).toBeNull();
		expect(el.querySelector('button[data-concrnt-cfm-image]')).toBeNull();
	});

	test('ネタバレは押すまで中身を出さない', async () => {
		const el = mount({ body: '答えは ||秘密|| です' });
		expect(el.textContent).not.toContain('秘密');
		el.querySelector<HTMLButtonElement>('button[data-concrnt-cfm-spoiler]')!.click();
		await nextTick();
		expect(el.textContent).toContain('秘密');
	});

	test('畳み（details）は押して開く', () => {
		const el = mount({ body: '<details>\n<summary>要約</summary>\n中身\n</details>' });
		const details = el.querySelector('details');
		expect(details).not.toBeNull();
		expect(details!.open).toBe(false);
		expect(details!.querySelector('summary')?.textContent).toBe('要約');
	});

	test('URL は安全なものだけをリンクにする', () => {
		const el = mount({ body: '[見て](https://a.example/) と http://b.example/' });
		const links = [...el.querySelectorAll('a')];
		expect(links.map(a => a.getAttribute('href'))).toEqual(['https://a.example/']);
		expect(links[0].getAttribute('rel')).toContain('noopener');
		expect(el.textContent).toContain('http://b.example/');
	});

	test('絵文字は投稿の絵文字の分だけをメディアプロキシで絵にする', () => {
		const el = mount({ body: ':neko: :inu: :bad:', emojis: { neko: { imageURL: 'https://cdn.example/neko.png' }, bad: { imageURL: 'javascript:alert(1)' } } });
		const imgs = [...el.querySelectorAll('img')];
		expect(imgs.map(img => img.getAttribute('src'))).toEqual([`https://proxy.example/emoji?url=${encodeURIComponent('https://cdn.example/neko.png')}`]);
		expect(el.textContent).toContain(':inu:');
		expect(el.textContent).toContain(':bad:');
	});

	test('メンション・タグ・タイムラインは字だけ', () => {
		const el = mount({ body: '#写真 @abc #a@b.example' });
		expect(el.querySelector('a')).toBeNull();
		expect(el.textContent).toContain('#写真');
		expect(el.textContent).toContain('@abc');
		expect(el.textContent).toContain('#a@b.example');
	});

	test('生の HTML は字のまま', () => {
		const el = mount({ body: '<img src=x onerror=alert(1)>' });
		expect(el.querySelector('img')).toBeNull();
		expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
	});

	test('1 行の形では行を空白でつなぎ、画像は絵にしない', () => {
		const el = mount({ body: '一行目\n![空](https://cdn.example/sky.png)\n三行目', oneline: true });
		expect(el.querySelector('div')).toBeNull();
		expect(el.querySelector('img')).toBeNull();
		expect(el.textContent).toContain('一行目');
		expect(el.textContent).toContain('三行目');
	});
});
