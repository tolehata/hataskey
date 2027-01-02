/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes リデザイン段階6.5。シェル（上の見出し・タブの入れ物・下のナビ）の判定だけを置く。
// 見た目の正本はキャンバス「HataGoes ホーム リデザイン」（Main / Mobile / HataskPC / HataskHome / NotificationsMobile）。

import type { HatagoesLocation } from '@/utility/hatagoes-navigation.js';

/** 開いたときの「Welcome, ◯◯」を出しておく長さ。キャンバスと同じ。 */
export const HATA_SHELL_WELCOME_MS = 1700;
/** 閉じるときに画面を薄くしてから出ていく長さ（`.hg-exit` の 0.6 秒）。 */
export const HATA_SHELL_EXIT_MS = 600;

/**
 * 見出しの形。
 * - home: HataGoes の画面（ホーム・Apps・通知・設定など）。PC は × と、Hatask・Hatady・HataFeed の切り替え（Hatask 統合の段階①a でロゴは外した）
 * - hatask: Hatask の中。PC は段階①b からホームと同じ見出しで、中身がパネルになる（← とホームの帯）。スマホは見出しの下に Hatask の画面タブ
 * - hatafeed: HataFeed の中。PC はキャンバス HataFeedPC の融合型の見出し（× ・プロジェクト ・他のアプリ｜HataFeed の画面タブ ・＋ ・検索 ・通知 ・設定）、
 *   スマホはキャンバス HataFeedMobile の見出し（× ・HataFeed ・検索 ・設定）と、その下の2タブの入れ物（hatafeed-redesign/REDESIGN-PLAN.md）
 * - hatady: Hatady の中（2026-11-26 段階8〜）。PC はキャンバス HatadyPC の融合型の見出し（× ・他のアプリ｜Hatady の画面タブ ・＋ ・横断検索 ・通知 ・設定）。
 *   タイムライン・コレクション・管理ではナビのカプセルが2段になる（2段目の中身は Hatady の画面が差し込む）
 *   スマホ（2026-11-27 段階8g）はキャンバス HatadyMobile の見出し（× ・Hatady のロゴ・横断検索・「…」か設定・じぶん）と、その下の2段目（3タブ・通知・＋。Hatady の画面が差し込む）
 * - legacy: 旧い2段の見出し。段階8g からどのアプリも使わない（撤去は段階9）
 */
export type HataShellMode = 'home' | 'hatask' | 'hatafeed' | 'hatady' | 'legacy';

// 旗鯖fork(2026-11-27 段階8g): narrow は今は見出しの形を変えない（呼び出し側はそのまま渡してよい）
export function hataShellMode(where: HatagoesLocation, _narrow = false): HataShellMode {
	if (where.view !== 'app') return 'home';
	if (where.app === 'hatask') return 'hatask';
	if (where.app === 'hatafeed') return 'hatafeed';
	return 'hatady';
}

/** 見出しの下（スマホ）の入れ物で出すもの。welcome の間と閉じる確認の間はタブを出さない。 */
export type HataShellCaseMode = 'welcome' | 'tabs' | 'confirm';

/** Hatask 統合の Apps の画面で出すアプリの種類（キャンバス MergedMobile の Hatask App / Hataskey App）。 */
export type HataShellAppsKind = 'hatask' | 'hataskey';

/** Apps の画面の Hatask App の並び（キャンバスどおり）。ここに無い画面はその後ろ。 */
const HATA_SHELL_HATASK_APPS = ['hatask.recap', 'hatask.todo', 'hatask.cal', 'hatask.mood', 'hatask.meal', 'hatask.today', 'hatask.garden', 'hatask.recipe', 'hatask.ranking', 'hatask.omikuji', 'hatask.appearance'];

export function hataShellAppsRank(screenId: string): number {
	const index = HATA_SHELL_HATASK_APPS.indexOf(screenId);
	return index < 0 ? HATA_SHELL_HATASK_APPS.length : index;
}

/** 「Welcome, ◯◯」の名前。名前が無ければ ID、どちらも無ければ Welcome だけ。 */
export function hataShellWelcome(name: string | null | undefined): string {
	const trimmed = name?.trim();
	return trimmed ? `Welcome, ${trimmed}` : 'Welcome';
}
