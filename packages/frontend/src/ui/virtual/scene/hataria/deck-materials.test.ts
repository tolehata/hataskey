/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, onTestFinished, test, vi } from 'vitest';
import { deckMaps, deckMaterial, startDeckPatterns } from './deck-materials.js';
import { deckPatterns } from './deck-patterns.js';

test('作り終えた図柄だけを転送し、受取後・準備中断時のワーカーをそれぞれ一度止める', () => {
	let active: Worker;
	const terminate = vi.fn();
	vi.stubGlobal('Worker', class {
		constructor() {
			active = this as unknown as Worker;
		}
		terminate = terminate;
	});
	onTestFinished(() => { vi.unstubAllGlobals(); });
	const job = startDeckPatterns();
	const metal = deckPatterns.metal();
	active!.onmessage!(new MessageEvent('message', { data: { key: 'metal', pattern: metal } }));
	const ready = job!.take();
	expect(Object.keys(ready)).toEqual(['metal']);
	const maps = deckMaps('metal', ready);
	expect(maps.normalMap.image.data).toBe(metal.normals);
	expect(maps.map.image.data).toBe(metal.pigments);
	expect(active!.onmessage).toBeNull();
	job!.dispose();
	expect(terminate).toHaveBeenCalledTimes(1);
	const aborted = startDeckPatterns();
	aborted!.dispose();
	expect(terminate).toHaveBeenCalledTimes(2);
	expect(active!.onmessage).toBeNull();
	for (const map of Object.values(maps)) map.dispose();
});

test('ワーカーを起動できないときも同じ凹凸と粗さを使い、2枚の画像で描ける', () => {
	vi.stubGlobal('Worker', class {
		constructor() { throw new Error('unavailable'); }
	});
	onTestFinished(() => { vi.unstubAllGlobals(); });
	expect(startDeckPatterns()).toBeNull();
	const maps = deckMaps('metal', null);
	const metal = deckPatterns.metal();
	expect(maps.normalMap.image.data.every((value, i) => value === metal.normals[i])).toBe(true);
	const material = deckMaterial(maps, { roughness: 0.52 });
	expect(material.roughness).toBe(0.52);
	expect(material.roughnessNode).toBeTruthy();
	expect(material.roughnessMap).toBeNull();
	material.dispose();
	for (const map of Object.values(maps)) map.dispose();
});
