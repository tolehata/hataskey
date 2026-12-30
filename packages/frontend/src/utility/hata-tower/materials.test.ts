/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { HataTowerShape } from 'misskey-bubble-game';
import { findShape } from './draw.js';
import { setTowerMaterials, usedMaterials } from './materials.js';
import { getSprite, loadSprite, preloadMaterials } from './sprites.js';

vi.mock('@/utility/hatakyu-asset-table.js', () => ({ HATAKYU_ASSET_BASE: '/hatakyu' }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string, type: unknown, mustOrigin: boolean, noFallback: boolean) => `/proxy?${mustOrigin}&${noFallback}&${url}` }));

const shape = (name: string) => ({ name, w: 1, h: 1, card: false, hasDeco: false, area: 1, outlines: [], parts: [] }) as unknown as HataTowerShape;
const image = (url: string) => ({ url, title: '丸', author: { id: 'a', username: 'a', name: null } });
const loaded: string[] = [];
let status = 200;

beforeEach(() => {
	loaded.length = 0;
	status = 200;
	vi.stubGlobal('Image', class {
		src = '';
		async decode() { loaded.push(this.src); }
	});
	// 無いファイルの返事にも代わりの画像が入っているので、読めてしまう
	vi.stubGlobal('fetch', async (url: string) => {
		loaded.push(url);
		return new Response('image', { status });
	});
	vi.stubGlobal('createImageBitmap', async () => ({ close: () => {} }));
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} } as never);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	setTowerMaterials(null);
});

test('素材の形は、選び直すと入れ替わる。ハタキュの形はそのまま使える', () => {
	setTowerMaterials({ shapes: [shape('m:1'), shape('waving')], images: { 'm:1': image('/files/1') } });
	expect(findShape('m:1')?.name).toBe('m:1');
	setTowerMaterials({ shapes: [shape('m:2')], images: { 'm:2': image('/files/2') } });
	expect(findShape('m:1')).toBeUndefined();
	expect(findShape('m:2')?.name).toBe('m:2');
	expect(findShape('waving')?.outlines.length).toBeGreaterThan(0);
});

test('自分のサーバーの絵はそのまま、別の場所の絵は画像に書き出せるようプロキシを通して読む', async () => {
	setTowerMaterials({ shapes: [shape('m:1'), shape('m:2')], images: { 'm:1': image(`${window.location.origin}/files/1`), 'm:2': image('https://cdn.invalid/2.webp') } });
	await Promise.all([loadSprite('m:1'), loadSprite('m:2'), loadSprite('waving')]);
	expect(loaded).toEqual([`${window.location.origin}/files/1`, '/proxy?true&true&https://cdn.invalid/2.webp', '/hatakyu/waving.png']);
	expect(getSprite('m:1')).not.toBeNull();
});

test('消えた絵は null のまま（無地の駒になる）。返事に入っている代わりの画像は使わない', async () => {
	status = 404;
	setTowerMaterials({ shapes: [shape('m:9')], images: { 'm:9': image('/files/9') } });
	expect(await loadSprite('m:9')).toBeNull();
	expect(getSprite('m:9')).toBeNull();
});

test('始めるときに全部の素材の絵を読んでおき、途中で消えても描ける', async () => {
	const names = Array.from({ length: 9 }, (_, i) => `m:p${i}`);
	setTowerMaterials({ shapes: [...names, 'waving'].map(shape), images: Object.fromEntries(names.map(name => [name, image(`/files/${name}`)])) });
	await preloadMaterials();
	expect(loaded).toHaveLength(9);
	status = 404;
	for (const name of names) expect(getSprite(name)).not.toBeNull();
});

test('使った素材は、ハタキュを除き、同じ素材を 1 つにまとめる', () => {
	setTowerMaterials({ shapes: [shape('m:1')], images: { 'm:1': image('/files/1') } });
	expect(usedMaterials(['m:1', 'waving', 'm:1', 'm:gone'])).toEqual([{ id: '1', ...image('/files/1') }]);
});
