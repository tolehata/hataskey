/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの種類から本物の道筋への対応（設計 6.5.1）。
// 住所は、アドレスバーに出す形（本物の HataGoes の外枠を開いたときの住所。utility/hatagoes-navigation.ts の hatagoesAddress）で持つ。
// Hatask の種類・Hatady・HataFeed の板は、その住所が指す HataGoes のペイン（アプリと、ペインの中の道筋）を描く。
// 板の外へ出る道（別のアプリ・アプリの外）は、ここで住所に直して VActions.openRoute へ渡す。

import type { HatagoesApp } from '@/utility/hatagoes-catalog.js';
import {
	hatagoesAddress,
	hatagoesAppForPath,
	hatagoesInternalPath,
	hatagoesPaneKey,
	hatagoesUrl,
	readHatagoesLocation,
} from '@/utility/hatagoes-navigation.js';

/** アプリの板の種類ごとの住所。焚き火・書斎・タイムライン・お気に入り・臨時のページは持たない */
export const PAGE_PATHS: Readonly<Record<string, string>> = Object.freeze({
	home: '/hatask',
	cal: '/hatask?tab=cal',
	todo: '/hatask?tab=todo',
	mood: '/hatask?tab=mood',
	meal: '/hatask?tab=meal',
	flowers: '/hatask?tab=garden',
	hatady: '/hatask?view=%2Fhatady',
	hatafeed: '/hatask?view=%2Fhatafeed',
	notifications: '/my/notifications',
});

/**
 * その道筋が、どの種類のアプリの板の住所か（PAGE_PATHS の逆引き）。ルーターの中の道筋（/hatagoes）・ペインの中の道筋・別の書き方
 * （/hatask?tab=home など）も、アドレスバーの住所に直してから引く。板の住所そのものでなければ null（中の 1 件・アプリの外など）
 */
export function pageKindOf(path: string): string | null {
	const address = hatagoesAddress(hatagoesInternalPath(path) ?? path);
	for (const kind of Object.keys(PAGE_PATHS)) if (PAGE_PATHS[kind] === address) return kind;
	return null;
}

/** HataGoes のペインで描くもの（HatagoesPane の app・path） */
export type PaneTarget = { app: HatagoesApp; path: string };

/**
 * その種類の板に描くペイン。HataGoes のペインでない種類（通知など）と、住所のない種類は null。
 * ホームは Hatask のペインの /hatask（本物の外枠の PC のホームに出している Hatask の小窓と同じ）。
 */
export function paneTarget(kind: string): PaneTarget | null {
	if (!Object.hasOwn(PAGE_PATHS, kind)) return null;
	const inner = hatagoesInternalPath(PAGE_PATHS[kind]);
	if (inner == null) return null;
	const place = readHatagoesLocation(inner);
	if (place.view === 'home') return { app: 'hatask', path: '/hatask' };
	return place.view === 'app' ? { app: place.app, path: place.path } : null;
}

/** ペインの中の道筋を、アドレスバーの住所に直す（本物の外枠の navigate と同じ読み替え）。アプリの外の道筋はそのまま */
export function appAddress(path: string): string {
	return hatagoesAppForPath(path) ? hatagoesAddress(hatagoesUrl(path)) : path;
}

/** 外枠の共通の画面（Apps・設定など）の住所 */
export function shellAddress(view: string): string {
	return hatagoesAddress(hatagoesUrl(view));
}

/**
 * ペインが知らせた行き先（navigate）が、板の外へ出るものなら、その住所。
 * 同じアプリの同じペインの中で移るだけなら null（ペインはもう自分で移っている。本物の外枠の navigateFromPane と同じ見極め）。
 */
export function leaveAddress(path: string, pane: PaneTarget): string | null {
	if (hatagoesAppForPath(path) === pane.app && hatagoesPaneKey(path) === hatagoesPaneKey(pane.path)) return null;
	return appAddress(path);
}
