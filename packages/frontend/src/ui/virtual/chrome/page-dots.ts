/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの点の名前と絵を、ページの輪から組む（モック main.js の dotNames / dotIcons / tempIcon の写し）。
// 点の並びは dotOrder（左端が焚き火の左どなり）。焚き火のページ（2F は書斎、3F は空中庭園）の点と臨時のページの点は丸ではなく絵にする。
// 点の名前は page-names.ts の pageLabel（移した page-ring.js の pageName は日本語の直書きなので、画面には出さない。R32）。

import { dotOrder } from '../logic/page-ring.js';
import { anchorIcon, anchorName } from './floor-display.js';
import { pageLabel } from './page-names.js';
import type { VFloor, VRingEntry } from '../world-types.js';

/** 並べる画面の縮小の絵に添える、ページの種類の絵（Tabler。モック main.js の KIND_ICONS） */
export const KIND_ICONS: Record<string, string> = { fire: 'campfire', study: 'books', home: 'home', cal: 'calendar', todo: 'checkbox', mood: 'mood-smile', meal: 'tools-kitchen-2', flowers: 'plant-2', favorites: 'star', timeline: 'messages', hatady: 'book', hatafeed: 'message-circle', notifications: 'bell' };
/** 写しのないアプリ（臨時のページ）の点の絵（Tabler。モック main.js の FEATURE_ICONS） */
export const FEATURE_ICONS: Record<string, string> = { apps: 'apps', hataskapps: 'layout-grid', earthquake: 'activity', ranking: 'chart-bar', recipe: 'chef-hat', review: 'shield-check', analyze: 'chart-dots', studio: 'layout-sidebar', whatsnew: 'sparkles', profile: 'user' };

/** 焚き火（2F は書斎、3F は空中庭園）のページの輪の番号（いつも先頭） */
const ANCHOR_PAGE = 0;

/** 臨時のページの点の絵 */
export function tempIcon(e: VRingEntry): string {
	return e.kind === 'app' ? FEATURE_ICONS[e.app ?? ''] ?? 'app-window' : KIND_ICONS[e.kind] ?? 'file';
}

/** 点の名前（左から） */
export function dotNames(ring: readonly VRingEntry[], floor?: VFloor): string[] {
	// 輪が届く前（空）は点がない
	if (ring.length === 0) return [];
	return dotOrder(ring.length).map(i => i === ANCHOR_PAGE && floor === 3 ? anchorName(floor) : pageLabel(ring[i]));
}

/** 絵にする点（点の番号 → Tabler の絵の名前） */
export function dotIcons(ring: readonly VRingEntry[], floor: VFloor): Record<number, string> {
	if (ring.length === 0) return {};
	const order = dotOrder(ring.length);
	const icons: Record<number, string> = { [order.indexOf(ANCHOR_PAGE)]: anchorIcon(floor) };
	ring.forEach((e, i) => { if (e.temp) icons[order.indexOf(i)] = tempIcon(e); });
	return icons;
}
