/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 本番では言語データがビルド時に埋め込まれるが、テストでは frontend-shared/js/locale.ts が
// /assets/locales/*.json を取りに行って失敗し、i18n の言語が空（null）のままになる。
// 読み込んだときに i18n.ts を読む部品がテストで落ちないよう、言語データをここで1回だけ作り、
// test/vitest-setup.ts から各テストファイルへ渡す。
// 言語は Hataskey の基準の日本語（ja-JP）。独自機能のテストは日本語の画面を前提に書かれているため。
// 英語などを確かめるテストは updateI18n（src/i18n.ts）で切り替える。
import locales from '../../../locales/index.js';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
	export interface ProvidedContext {
		hataTestLocale: Record<string, unknown>;
	}
}

export default function setup(project: TestProject): void {
	project.provide('hataTestLocale', locales['ja-JP']);
}
