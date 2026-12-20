/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 一緒に火を囲む人の決まりごと（仕様 7.13）。
// 席の割り当て（埋まる順・満員）と、手を振るの間隔。ひとこと（記録・ワードミュート）は 2026-12-04 に廃止した。

export class PresenceRoom {
	constructor({ seats = 6 } = {}) {
		this.seats = Array(seats).fill(null);
	}

	/** 同席者の一覧を反映する。残った人の席を動かさず、名前、画像、ミュートも更新する。 */
	syncMembers(others) {
		for (const user of this.seats) {
			if (user && !others.some(p => p.id === user.id)) this.leave(user.id);
		}
		for (const user of others) {
			const seat = this.join(user);
			if (seat != null) this.seats[seat] = { ...user };
		}
	}

	/** 空いている一番前の席に座らせる。満員なら null（別の火に入る） */
	join(user) {
		const already = this.seatOf(user.id);
		if (already != null) return already;
		const i = this.seats.indexOf(null);
		if (i < 0) return null;
		this.seats[i] = user;
		return i;
	}

	leave(userId) {
		const i = this.seatOf(userId);
		if (i == null) return null;
		this.seats[i] = null;
		return i;
	}

	seatOf(userId) {
		const i = this.seats.findIndex(s => s?.id === userId);
		return i < 0 ? null : i;
	}

	get members() {
		return this.seats.flatMap((user, seat) => (user ? [{ user, seat }] : []));
	}

	/** この火を囲んでいる人数（自分を入れて） */
	get count() {
		return this.members.length + 1;
	}
}

/** 続けて押しても、決まった間隔に 1 回だけ通す */
export class Throttle {
	constructor(gapMs) {
		this.gapMs = gapMs;
		this.last = -Infinity;
	}

	tryAt(nowMs) {
		if (nowMs - this.last < this.gapMs) return false;
		this.last = nowMs;
		return true;
	}

	remainingAt(nowMs) {
		return Math.max(0, this.gapMs - (nowMs - this.last));
	}
}
