/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの種類と輪の項目の名前（画面に出す字）。移した logic/page-ring.js の PAGE_KINDS[kind].name と pageName は日本語の直書きなので（R32）、
// 画面の字は locales の _hata._uiV.kinds（種類の名前）・_hata._uiV.pageName（名前の組み方）から引く。日本語は page-ring.js と同じ。
// タイムラインの種類の名前は、タイムラインのページのタブ（data/timeline-tabs.ts）と同じ本物の _timelines の字。

import type { VRingEntry } from '../world-types.js';
import { i18n } from '@/i18n.js';

/** 引ける字だけを返す（ない鍵は空。page-ring.js の PAGE_KINDS[kind]?.name ?? '' と同じ） */
function pick(table: object, key: string): string {
	const value = Object.hasOwn(table, key) ? (table as Record<string, unknown>)[key] : undefined;
	return typeof value === 'string' ? value : '';
}

/** ページの種類の名前（焚き火・お気に入り・タイムラインなど） */
export function kindName(kind: string): string {
	return pick(i18n.ts._hata._uiV.kinds, kind);
}

/** タイムラインの種類の名前（輪の tl。基本の 6 つとトレンド） */
export function timelineName(tl: string): string {
	return pick(i18n.ts._timelines, tl);
}

/**
 * 輪の項目の名前（page-ring.js の pageName と同じ組み方）。タイムラインは種類を、2 枚目からのページは番号を添える。
 * 写しのないアプリの臨時のページは、本物のボタンの名前
 */
export function pageLabel(entry: Pick<VRingEntry, 'uid' | 'kind' | 'tl' | 'temp' | 'name'>): string {
	if (entry.kind === 'app') return entry.name ?? '';
	const name = kindName(entry.kind);
	if (entry.kind === 'timeline') return i18n.tsx._hata._uiV.pageName.timeline({ name, tl: timelineName(entry.tl ?? 'local') });
	// 臨時のページの番号（tmp-N）は名前に添えない
	const m = entry.temp ? null : /-(\d)$/.exec(entry.uid);
	return m ? i18n.tsx._hata._uiV.pageName.numbered({ name, n: m[1] }) : name;
}
