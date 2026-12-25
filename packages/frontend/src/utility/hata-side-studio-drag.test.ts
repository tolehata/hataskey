/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { canPlaceHataSideNode, findStudioDrop, findStudioSpot, moveHataSideNode } from './hata-side-studio-drag.js';
import type { StudioDragSource, StudioDropContainer, StudioRect } from './hata-side-studio-drag.js';
import type { HataSideNode } from './hata-side-studio.js';

const rect = (left: number, top: number, width: number, height: number): StudioRect => ({ left, top, right: left + width, bottom: top + height });
const item = (left: number, top: number, width: number, height: number, group = false) => ({ rect: rect(left, top, width, height), group });
const button: StudioDragSource = { type: 'button', large: false, containerId: 'root' };
const large: StudioDragSource = { type: 'widget', large: true, containerId: 'root' };
const group: StudioDragSource = { type: 'group', large: false, containerId: 'root' };
const column = (id = 'root'): StudioDropContainer => ({ id, columns: 1, width: 200, items: [item(0, 0, 200, 40), item(0, 50, 200, 40), item(0, 100, 200, 40)] });
const node = (id: string) => ({ type: 'button', id }) as HataSideNode;
const box = (id: string, ...ids: string[]) => ({ type: 'group', id, children: ids.map(node) }) as HataSideNode;
const shape = (nodes: HataSideNode[]) => nodes.map(n => n.type === 'group' ? [n.id, ...n.children.map(c => c.id)] : n.id);

describe('入れる所を決める', () => {
	test('1 列では、いちばん近い項目の中心より上なら前、下なら後ろ', () => {
		expect(findStudioDrop({ x: 190, y: 55 }, button, column(), [])).toEqual({ containerId: 'root', index: 1 });
		expect(findStudioDrop({ x: 10, y: 85 }, button, column(), [])).toEqual({ containerId: 'root', index: 2 });
		expect(findStudioDrop({ x: 10, y: -30 }, button, column(), [])).toEqual({ containerId: 'root', index: 0 });
		expect(findStudioDrop({ x: 10, y: 900 }, button, column(), [])).toEqual({ containerId: 'root', index: 3 });
	});

	test('複数列では左右で前後を決め、行いっぱいの項目とメイソンリーは上下で決める', () => {
		const grid: StudioDropContainer = { id: 'root', columns: 2, width: 200, items: [item(0, 0, 95, 40), item(105, 0, 95, 40), item(0, 50, 200, 40)] };
		expect(findStudioDrop({ x: 110, y: 38 }, button, grid, [])).toEqual({ containerId: 'root', index: 1 });
		expect(findStudioDrop({ x: 190, y: 2 }, button, grid, [])).toEqual({ containerId: 'root', index: 2 });
		expect(findStudioDrop({ x: 190, y: 55 }, button, grid, [])).toEqual({ containerId: 'root', index: 2 });
		expect(findStudioDrop({ x: 190, y: 2 }, button, { ...grid, masonry: true }, [])).toEqual({ containerId: 'root', index: 1 });
	});

	const frames = [{ frame: rect(0, 0, 200, 100), container: { id: 'g', columns: 2, width: 200, items: [] } satisfies StudioDropContainer }];
	const outer: StudioDropContainer = { id: 'root', columns: 1, width: 200, items: [item(0, 0, 200, 100, true), item(0, 110, 200, 40)] };

	test('グループの中に入れ、上下の端の 12px では外側に入れる', () => {
		expect(findStudioDrop({ x: 100, y: 50 }, button, outer, frames)).toEqual({ containerId: 'g', index: 0 });
		expect(findStudioDrop({ x: 100, y: 8 }, button, outer, frames)).toEqual({ containerId: 'root', index: 0 });
		expect(findStudioDrop({ x: 100, y: 95 }, button, outer, frames)).toEqual({ containerId: 'root', index: 1 });
	});

	test('グループはグループの中に入れず、「大」は複数列に入れない', () => {
		expect(findStudioDrop({ x: 100, y: 60 }, group, outer, frames)).toEqual({ containerId: 'root', index: 1 });
		expect(findStudioDrop({ x: 100, y: 50 }, large, outer, frames)).toEqual({ containerId: 'g', blocked: true });
	});
});

test('置ける決まり', () => {
	expect(canPlaceHataSideNode(large, { id: 'collapsed', columns: 1 })).toBe(false);
	expect(canPlaceHataSideNode(button, { id: 'collapsed', columns: 1 })).toBe(true);
	expect(canPlaceHataSideNode(group, { id: 'g', columns: 1 })).toBe(false);
	expect(canPlaceHataSideNode(large, { id: 'g', columns: 1 })).toBe(true);
	expect(canPlaceHataSideNode(large, { id: 'g', columns: 3 })).toBe(false);
	// 以前の保存で複数列に「大」が入っていても、その中の並べ替えはできる
	expect(canPlaceHataSideNode({ ...large, containerId: 'g' }, { id: 'g', columns: 3 })).toBe(true);
});

describe('並びを変える', () => {
	const nodes = () => [node('a'), box('g', 'b', 'c'), box('h'), node('d')];

	test('外から中、中から外、別のグループ、同じ所の中へ移す', () => {
		const source = nodes();
		expect(shape(moveHataSideNode(source, 'a', { containerId: 'g', index: 1 }))).toEqual([['g', 'b', 'a', 'c'], ['h'], 'd']);
		expect(shape(moveHataSideNode(source, 'b', { containerId: 'root', index: 0 }))).toEqual(['b', 'a', ['g', 'c'], ['h'], 'd']);
		expect(shape(moveHataSideNode(source, 'c', { containerId: 'h', index: 0 }))).toEqual(['a', ['g', 'b'], ['h', 'c'], 'd']);
		expect(shape(moveHataSideNode(source, 'b', { containerId: 'g', index: 1 }))).toEqual(['a', ['g', 'c', 'b'], ['h'], 'd']);
		expect(shape(moveHataSideNode(source, 'g', { containerId: 'root', index: 3 }))).toEqual(['a', ['h'], 'd', ['g', 'b', 'c']]);
		expect(shape(source)).toEqual(shape(nodes()));
	});

	test('入れ先が無いとき・グループをグループに入れるときも、項目を失わない', () => {
		expect(shape(moveHataSideNode(nodes(), 'a', { containerId: 'none', index: 0 }))).toEqual(shape(nodes()));
		expect(shape(moveHataSideNode(nodes(), 'g', { containerId: 'h', index: 0 }))).toEqual(shape(nodes()));
		expect(shape(moveHataSideNode(nodes(), 'none', { containerId: 'root', index: 0 }))).toEqual(shape(nodes()));
	});

	test('今の場所へ移すと、並びは変わらない', () => {
		for (const id of ['a', 'b', 'c', 'd', 'g', 'h']) {
			const spot = findStudioSpot(nodes(), id);
			expect(shape(moveHataSideNode(nodes(), id, spot!))).toEqual(shape(nodes()));
		}
	});
});
