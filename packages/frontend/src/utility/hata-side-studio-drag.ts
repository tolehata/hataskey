/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataSideStudio のプレビューの中で項目・グループを移動するときの計算。
// DOM は読まない（測った位置を受け取る）。画面側は components/hata-side-studio/studio-drag.ts。

import type { HataSideNode } from '@/utility/hata-side-studio.js';

export type StudioRect = { left: number; top: number; right: number; bottom: number };
export type StudioPoint = { x: number; y: number };

/** 入れ物。id はグループの id か、いちばん外側の 'root'、縮小メニューの 'collapsed' */
export type StudioDropContainer = {
	id: string;
	columns: 1 | 2 | 3;
	/** メイソンリーは縦に流れるので、複数列でも上下で前後を決める */
	masonry?: boolean;
	width: number;
	/** 動かしている項目を除いた、今の並び */
	items: { rect: StudioRect; group: boolean }[];
};
export type StudioDragSource = {
	type: HataSideNode['type'];
	large: boolean;
	/** つかんだときの入れ物 */
	containerId: string;
};
export type StudioSpot = { containerId: string; index: number };
export type StudioDrop = StudioSpot & { blocked?: false } | { containerId: string; blocked: true };

/** グループの上下の端のうち、外側に入れる帯の高さ */
const GROUP_EDGE = 12;

export function insideStudioRect(rect: StudioRect, { x, y }: StudioPoint): boolean {
	return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/** 縮小メニューはボタンだけ、グループはいちばん外側だけ、「大」は 1 列の入れ物だけ。元の入れ物の中の並べ替えは止めない */
export function canPlaceHataSideNode(source: StudioDragSource, container: { id: string; columns: 1 | 2 | 3 }): boolean {
	if (container.id === 'collapsed') return source.type === 'button';
	if (source.type === 'group') return container.id === 'root';
	return source.containerId === container.id || !source.large || container.columns === 1;
}

/** 指の位置から、入れる所を決める。いちばん近い項目の中心の前か後ろに入れる */
export function findStudioDrop(point: StudioPoint, source: StudioDragSource, top: StudioDropContainer, groups: { frame: StudioRect; container: StudioDropContainer }[]): StudioDrop {
	const { x, y } = point;
	let container = top;
	if (source.type !== 'group') {
		for (const { frame, container: inner } of groups) {
			const edge = Math.min(GROUP_EDGE, (frame.bottom - frame.top) / 4);
			if (insideStudioRect(frame, point) && y > frame.top + edge && y < frame.bottom - edge) {
				container = inner;
				break;
			}
		}
	}
	if (!canPlaceHataSideNode(source, container)) return { containerId: container.id, blocked: true };
	const { items } = container;
	if (items.length === 0 || y > Math.max(...items.map(item => item.rect.bottom))) return { containerId: container.id, index: items.length };

	let nearest = 0;
	let best = Infinity;
	items.forEach(({ rect }, index) => {
		const dx = Math.max(rect.left - x, 0, x - rect.right);
		const dy = Math.max(rect.top - y, 0, y - rect.bottom);
		const distance = dx * dx + dy * dy;
		if (distance < best) {
			best = distance;
			nearest = index;
		}
	});
	const { rect, group } = items[nearest];
	// 横に並ぶ項目だけ左右で決める。行いっぱいの項目（「大」・ウィジェット・グループ）は上下
	const sideways = container.columns > 1 && !container.masonry && !group && rect.right - rect.left < container.width * 0.7 && y >= rect.top && y <= rect.bottom;
	const after = sideways ? x > (rect.left + rect.right) / 2 : y > (rect.top + rect.bottom) / 2;
	return { containerId: container.id, index: nearest + (after ? 1 : 0) };
}

/** 項目の今の場所。index はその入れ物の中の順番 */
export function findStudioSpot(nodes: readonly HataSideNode[], id: string, topId = 'root'): StudioSpot | null {
	const index = nodes.findIndex(node => node.id === id);
	if (index >= 0) return { containerId: topId, index };
	for (const node of nodes) {
		if (node.type !== 'group') continue;
		const childIndex = node.children.findIndex(child => child.id === id);
		if (childIndex >= 0) return { containerId: node.id, index: childIndex };
	}
	return null;
}

/** 移したあとの並びを返す（元の配列は変えない）。spot.index は、動かす項目を除いた並びでの位置 */
export function moveHataSideNode<T extends HataSideNode>(nodes: readonly T[], id: string, spot: StudioSpot): T[] {
	const from = findStudioSpot(nodes, id);
	if (from == null) return [...nodes];
	const isTop = spot.containerId === 'root' || spot.containerId === 'collapsed';
	const target = isTop ? null : nodes.find(node => node.type === 'group' && node.id === spot.containerId);
	const parent = from.containerId === 'root' ? null : nodes.find(node => node.id === from.containerId);
	const moving = parent?.type === 'group' ? parent.children[from.index] : nodes[from.index];
	// 入れ先が無い・グループをグループに入れるときは、何もしない（項目を失わない）
	if (!isTop && (target == null || moving.type === 'group')) return [...nodes];

	const next = nodes.filter(node => node.id !== id).map(node => {
		if (node.type !== 'group' || (node !== parent && node !== target)) return node;
		const children = node.children.filter(child => child.id !== id);
		if (node === target && moving.type !== 'group') children.splice(spot.index, 0, moving);
		return { ...node, children };
	});
	if (isTop) next.splice(spot.index, 0, moving as T);
	return next;
}
