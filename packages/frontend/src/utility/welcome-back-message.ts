/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';

/**
 * 戻ってきたときのあいさつ（起動の歓迎のトースト）。「おかえりなさい」「またお会いしましたね」「気分はどうでしょう」から、乱数で 1 つを選ぶ。
 * random は 0 以上 1 未満を返す関数（試しで決めるため）。範囲の外や数でない値でも、どれか 1 つの言い方にする
 */
export function welcomeBackMessage(name: string, random: () => number = Math.random): string {
	const lines = [i18n.tsx.welcomeBackWithName, i18n.tsx._hata._welcomeBack.again, i18n.tsx._hata._welcomeBack.mood];
	const r = random();
	const k = Number.isFinite(r) ? Math.min(lines.length - 1, Math.max(0, Math.floor(r * lines.length))) : 0;
	return lines[k]({ name });
}
