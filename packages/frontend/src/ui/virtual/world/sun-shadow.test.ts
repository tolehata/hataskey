/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 日の光の影の細かさ（mapSize）を、起動のあとで替える手順。
// three r180（WebGPU）の ShadowNode は、影を描くたびに renderShadow で shadowMap.setSize(shadow.mapSize…) を呼び、
// 描き先の大きさが違えば描き先を作り直す（深さの絵も Textures.updateRenderTarget が合わせる）。
// そのため mapSize を書き換えて needsUpdate を立てれば、次の描き直しで細かさが替わる。
// WebGL 流の「shadow.map を dispose して null にする」は、WebGPU では ShadowNode が自分の shadowMap を持ち続けるので要らず、
// 却って描き先を二重に壊すので、やらない。
// ただし mapSize と needsUpdate だけでは足りない（実機の WebGPU で、毎コマ「Destroyed texture」で景色が止まった）：
// three の NodeMaterialObserver.needsRefresh は、同じ組み方を共有する物のうち 1 コマに 1 つ目の物しか bindings を更新しないので、
// 2 つ目以降の bind group が壊れた古いテクスチャを指したまま残る。refreshShadowReceivers が、ジオメトリの drawRange.count を
// 同じ絵になる別の値に替えて、全部の物の bindings を更新させる。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { applySunShadowSize, refreshShadowReceivers } from './sun-shadow.js';

/** 偽の光：three の DirectionalLight の影のうち、手順が触る所だけ */
function fakeLight(size = 1024) {
	const map = { dispose: vi.fn() };
	const shadow = {
		mapSize: { x: size, y: size, set(x: number, y: number) { this.x = x; this.y = y; } },
		needsUpdate: false,
		map,
	};
	return { shadow, map };
}

describe('日の光の影の細かさを起動のあとで替える', () => {
	test('細かさを替えると mapSize が替わり、描き直しの印が立つ', () => {
		const { shadow } = fakeLight(1024);
		expect(applySunShadowSize({ shadow }, 2048)).toBe(true);
		expect([shadow.mapSize.x, shadow.mapSize.y]).toEqual([2048, 2048]);
		expect(shadow.needsUpdate).toBe(true);
	});

	test('three の影の描き先（shadow.map）は壊さず、持ったままにする（大きさの合わせ直しは three が描くときにする）', () => {
		const { shadow, map } = fakeLight(2048);
		applySunShadowSize({ shadow }, 512);
		expect(shadow.map).toBe(map);
		expect(map.dispose).not.toHaveBeenCalled();
	});

	test('同じ細かさなら何もしない（描き直しの印も立てない）', () => {
		const { shadow } = fakeLight(1024);
		expect(applySunShadowSize({ shadow }, 1024)).toBe(false);
		expect(shadow.needsUpdate).toBe(false);
	});

	test('光がない・細かさが正の数でないときは何もしない', () => {
		const { shadow } = fakeLight(1024);
		for (const bad of [0, -512, Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(applySunShadowSize({ shadow }, bad)).toBe(false);
		}
		expect(shadow.mapSize.x).toBe(1024);
		expect(shadow.needsUpdate).toBe(false);
		expect(applySunShadowSize(null, 2048)).toBe(false);
		expect(applySunShadowSize(undefined, 2048)).toBe(false);
	});

	test('影を受ける物の bindings を更新させる：全部描く範囲の drawRange.count だけを、毎回それまでのどれとも違う大きな値に替える', () => {
		type G = { drawRange: { start: number; count: number }; index?: unknown; attributes?: { position?: unknown } };
		const make = (start: number, count: number, extra: Partial<G> = {}): G => ({ drawRange: { start, count }, attributes: { position: {} }, ...extra });
		const full = make(0, Infinity);
		const big = make(0, 0x7fffffff);
		const partial = make(0, 36);
		const offset = make(6, Infinity);
		const noData = make(0, Infinity, { attributes: {} });
		const noRange = {} as G;
		const objects = [{ geometry: full }, { geometry: full }, { geometry: big }, { geometry: partial }, { geometry: offset }, { geometry: noData }, { geometry: noRange }, {}];
		const root = { traverse: (cb: (o: { geometry?: G }) => void) => objects.forEach(cb) };
		// 同じジオメトリは 1 つと数え、部分だけ描く物・drawRange のない物・頂点のない物には触れない
		expect(refreshShadowReceivers(root)).toBe(2);
		expect(partial.drawRange.count).toBe(36);
		expect(offset.drawRange).toEqual({ start: 6, count: Infinity });
		expect(noData.drawRange.count).toBe(Infinity);
		// 何回呼んでも、毎回それまでのどれとも違う値で、全部描く大きさのまま（2 回で元に戻ると、描かれなかった物が気づけない）
		const seen = new Set<number>([Infinity, 0x7fffffff, full.drawRange.count, big.drawRange.count]);
		expect(seen.size).toBe(4);
		for (let i = 0; i < 20; i++) {
			refreshShadowReceivers(root);
			for (const g of [full, big]) {
				expect(seen.has(g.drawRange.count), `call ${i}`).toBe(false);
				expect(g.drawRange.count).toBeGreaterThanOrEqual(0x40000000);
				seen.add(g.drawRange.count);
			}
		}
	});

	test('world.js は applyQuality の中で、日の光の影の細かさを替え、替わったら影を受ける物を更新させる（段階を替えたときも効く）', () => {
		// Source contract only; 景色は GPU なしでは動かせないので、呼び出しがあることを確かめる
		const text = readFileSync(resolve(process.cwd(), 'src/ui/virtual/world.js'), 'utf8');
		const body = text.slice(text.indexOf('function applyQuality(next)'));
		expect(body.slice(0, body.indexOf('\n\t\t}\n'))).toContain('if (applySunShadowSize(sky.shadowLight, quality.sunShadow)) refreshShadowReceivers(scene);');
	});
});
