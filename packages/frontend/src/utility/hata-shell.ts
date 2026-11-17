/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes リデザイン段階6.5。シェル（上の見出し・タブの入れ物・下のナビ）の判定だけを置く。
// 見た目の正本はキャンバス「HataGoes ホーム リデザイン」（Main / Mobile / HataskPC / HataskHome / NotificationsMobile）。

import type { HatagoesApp } from '@/utility/hatagoes-catalog.js';
import type { HatagoesLocation } from '@/utility/hatagoes-navigation.js';

/** 開いたときの「Welcome, ◯◯」を出しておく長さ。キャンバスと同じ。 */
export const HATA_SHELL_WELCOME_MS = 1700;
/** 閉じるときに画面を薄くしてから出ていく長さ（`.hg-exit` の 0.6 秒）。 */
export const HATA_SHELL_EXIT_MS = 600;

/**
 * 見出しの形。
 * - home: HataGoes の画面（ホーム・通知・設定など）。PC は × ・ロゴ・アプリのタブ
 * - hatask: Hatask の中。PC は もどる・ロゴ・Hatask の画面タブと、横にほかの行き先の入れ物
 * - legacy: Hatady・HataFeed。利用者の裁定（2026-11-17）でモックができるまで今の2段のまま
 */
export type HataShellMode = 'home' | 'hatask' | 'legacy';

export function hataShellMode(where: HatagoesLocation): HataShellMode {
	if (where.view !== 'app') return 'home';
	return where.app === 'hatask' ? 'hatask' : 'legacy';
}

/** Hatask を開いているときに、画面タブの横の入れ物に入れる行き先（いま開いているアプリを除く）。 */
export type HataShellDestination = { id: 'home' | HatagoesApp; label: string };

export function hataShellOtherDestinations(apps: readonly { id: HatagoesApp; label: string }[], current: HatagoesApp): HataShellDestination[] {
	return [{ id: 'home', label: 'ホーム' }, ...apps.filter(app => app.id !== current).map(app => ({ id: app.id, label: app.label }))];
}

/** 見出しの下（スマホ）の入れ物で出すもの。welcome の間と閉じる確認の間はタブを出さない。 */
export type HataShellCaseMode = 'welcome' | 'tabs' | 'confirm';

/** 「Welcome, ◯◯」の名前。名前が無ければ ID、どちらも無ければ Welcome だけ。 */
export function hataShellWelcome(name: string | null | undefined): string {
	const trimmed = name?.trim();
	return trimmed ? `Welcome, ${trimmed}` : 'Welcome';
}
