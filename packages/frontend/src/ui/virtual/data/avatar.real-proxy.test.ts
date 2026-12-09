/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物の getProxiedImageUrl（media-proxy.ts → MediaProxy）を通して、作られる住所を確かめる。
// fallback=1 が付くと、サーバーは読めない絵にも代わりの絵を 200 で返し、error が起きず作った顔に戻れない。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { loadAvatarImage } from './avatar.js';

vi.mock('@/instance.js', () => ({ instance: { mediaProxy: 'https://media.example' } }));
vi.mock('@@/js/config.js', async importOriginal => ({ ...await importOriginal<typeof import('@@/js/config.js')>(), url: 'https://local.example' }));

class FakeImage {
	static all: FakeImage[] = [];
	public crossOrigin: string | null = null;
	public src = '';
	constructor() {
		FakeImage.all.push(this);
	}
	public addEventListener() {}
}

beforeEach(() => {
	FakeImage.all = [];
	vi.stubGlobal('Image', FakeImage);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe('loadAvatarImage の住所（本物のプロキシ）', () => {
	test('同じオリジンの /proxy で origin=1 が付き、fallback は付かない', () => {
		void loadAvatarImage({ avatarUrl: 'https://remote.example/a.png' });
		const u = new URL(FakeImage.all[0]!.src);
		expect(u.origin).toBe('https://local.example');
		expect(u.pathname).toBe('/proxy/image.webp');
		expect(u.searchParams.get('origin')).toBe('1');
		expect(u.searchParams.get('avatar')).toBe('1');
		expect(u.searchParams.get('url')).toBe('https://remote.example/a.png');
		expect(u.searchParams.has('fallback')).toBe(false);
	});
});
