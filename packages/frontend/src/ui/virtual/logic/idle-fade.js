/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 常に出すボタン（戻る・鐘・音・メニュー・投稿・ページの点）の出し入れ（仕様 7.1）。three も DOM も使わない。
// 3 秒ほど操作がないと消え、画面に触れる・ポインタを動かすと戻る。メニューや板を開いている間は消さない。

export class IdleFade {
	constructor({ afterMs = 3000 } = {}) {
		this.afterMs = afterMs;
		this.quietMs = 0;
	}

	get visible() { return this.quietMs < this.afterMs; }

	/** 触れた・動かした */
	poke() { this.quietMs = 0; }

	/** hold: メニューや板を開いている。閉じたら、そこから数え直す */
	update(dtMs, { hold = false } = {}) {
		this.quietMs = hold ? 0 : this.quietMs + dtMs;
	}
}
