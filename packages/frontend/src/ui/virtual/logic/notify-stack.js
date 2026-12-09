/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 空間に浮かぶ通知の重なり方（仕様 7.15）。
// 新しい通知は浮かんで重なり（一度に 3 枚まで、残りは「ほか N 件」）、6 秒ほどで鐘に吸い込まれる。
// 鐘は未読の数を持ち、開くと 0 に戻る。浮かぶ板を出さない設定でも、鐘は数える。
// 一覧の行の未読の点は、鐘を開いても残り、行を押すか「すべて既読にする」で消える。

export class NotifyStack {
	constructor({ max = 3, lifeMs = 6000 } = {}) {
		this.max = max;
		this.lifeMs = lifeMs;
		this.items = [];
		this.live = [];
		this.unread = 0;
		this.unreadIds = new Set();
		this.floatingEnabled = true;
	}

	push(n) {
		this.items.unshift(n);
		this.unread++;
		this.unreadIds.add(n.id);
		if (this.floatingEnabled) this.live.unshift({ n, age: 0 });
	}

	update(dtMs) {
		for (const l of this.live) l.age += dtMs;
		this.live = this.live.filter(l => l.age < this.lifeMs);
	}

	dismiss(id) {
		this.live = this.live.filter(l => l.n.id !== id);
	}

	/** 浮かんでいるものを、読んだことにせずに鐘へしまう（ページを移ったとき） */
	tuck() {
		this.live = [];
	}

	openBell() {
		this.unread = 0;
		this.live = [];
	}

	/** 前から届いていた通知を、浮かべずに鐘へ入れる（unread の付いたものだけ数える） */
	seed(list) {
		const sorted = [...list].sort((a, b) => b.at - a.at);
		this.items = sorted.concat(this.items);
		for (const n of sorted) if (n.unread) { this.unread++; this.unreadIds.add(n.id); }
	}

	/** 一覧の行に未読の点を付けるか */
	isUnread(id) {
		return this.unreadIds.has(id);
	}

	markRead(id) {
		this.unreadIds.delete(id);
	}

	markAllRead() {
		this.unreadIds.clear();
		this.unread = 0;
	}

	/** いま浮かんでいるもの（新しい順、最大 3 枚） */
	get floating() {
		return this.live.slice(0, this.max).map(l => l.n);
	}

	/** 浮かびきれずに束ねたものの数 */
	get overflow() {
		return Math.max(0, this.live.length - this.max);
	}

	/** 鐘の一覧（新しい順） */
	get all() {
		return this.items.slice();
	}
}

const NOTE_TYPES = new Set(['reaction', 'reply', 'quote', 'mention', 'renote', 'pollEnded']);

/** 押したときにつながる先：投稿のカード／プロフィールのカード／ガラスの Hatask／いつもの画面 */
export function linkFor(n) {
	if (NOTE_TYPES.has(n.type)) return 'note';
	if (n.type === 'follow' || n.type === 'receiveFollowRequest' || n.type === 'followRequestAccepted') return 'profile';
	if (n.type === 'hatask') return 'hatask';
	return 'screen';
}
