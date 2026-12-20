/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Component } from 'vue';
import type { SettingDef, SettingHelp, SettingRunContext } from '../types.js';
import { i18n } from '@/i18n.js';

/** 選択肢の値を、保存先の型と比べる */
export function setting<T>(def: Omit<SettingDef<T>, 'options'> & { options?: readonly { value: NoInfer<T>; label: string; group?: string }[] }): SettingDef {
	return def;
}

/** 検索で当てる言葉。訳は「/」で区切る */
export function words(text: string, ...more: string[]): string[] {
	return [...text.split('/'), ...more];
}

export function panel(load: () => Promise<{ default: Component }>): () => Promise<Component> {
	return () => load().then(module => module.default);
}

/** 終わるまでの間に、もう一度始めない */
export function once(run: (context: SettingRunContext) => Promise<void>): (context?: SettingRunContext) => Promise<void> {
	let running: Promise<void> | null = null;
	return (context = {}) => running ??= run(context).finally(() => { running = null; });
}

/** 「？」の説明（設計書 4.4）。一言は _help._sentence の訳、見本は項目と同じ鍵（pages/settings-hub/help/samples.ts） */
export function helpOf(key: keyof typeof i18n.ts._hata._settingsHub._help._sentence, labels?: readonly [string, string]): SettingHelp {
	return { sentence: i18n.ts._hata._settingsHub._help._sentence[key], sample: key, ...(labels != null ? { labels } : {}) };
}
