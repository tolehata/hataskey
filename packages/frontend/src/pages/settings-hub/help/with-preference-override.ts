/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefer } from '@/preferences.js';

export type PreferenceValues = Partial<typeof prefer.s>;

/**
 * 「？」の見本で、設定の値を替えて本物の部品を描く。prefer.s を同期で差し替えて render を呼び、すぐに戻す。
 * prefer.r と保存（commit）には触らないので、画面のほかの所は動かず、保存も同期も起きない。
 * 効くのは、render の中で読まれる値だけ（部品が作られて初めて描かれるときに読む値）。
 */
export function withPreferenceOverride<R>(overrides: PreferenceValues, render: () => R): R {
	const values = prefer.s as Record<string, unknown>;
	const saved = new Map<string, unknown>();
	for (const [key, value] of Object.entries(overrides)) {
		saved.set(key, values[key]);
		values[key] = value;
	}
	try {
		return render();
	} finally {
		for (const [key, value] of saved) values[key] = value;
	}
}
