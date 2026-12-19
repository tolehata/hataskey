/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Hatask のページが KeepAlive から戻ったとき、settings をサーバーから読み直す。
 * 新しい設定画面で変えた値は、以前の窓のように changed で届かないため、
 * 読み直さないと、Hatask が次に settings をまるごと書くときに古い値で戻してしまう。
 * Hatask が書いている途中や、読んでいる間に書いたときは、自分の書いた値のほうが新しいので当てない
 */
export function hataskSettingsRefresher(o: {
	read: () => Promise<unknown>;
	apply: (value: Record<string, unknown>) => void;
	/** 最初の読み込みが済み、書いてよい状態か */
	canRefresh: () => boolean;
}): { refresh(): Promise<void>; track<T>(writing: Promise<T>): Promise<T> } {
	let writes = 0;
	let inFlight = 0;
	return {
		async refresh() {
			if (!o.canRefresh() || inFlight > 0) return;
			const before = writes;
			let value: unknown;
			try {
				value = await o.read();
			} catch {
				return;
			}
			if (writes !== before || inFlight > 0 || !o.canRefresh()) return;
			if (value == null || typeof value !== 'object' || Array.isArray(value)) return;
			o.apply(value as Record<string, unknown>);
		},
		async track(writing) {
			writes++;
			inFlight++;
			try {
				return await writing;
			} finally {
				inFlight--;
			}
		},
	};
}
