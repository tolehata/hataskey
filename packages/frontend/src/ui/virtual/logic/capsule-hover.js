/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から湧く投稿（カプセル）にポインタを乗せたときの、開く・閉じるの見極めと、広げたカードの置き場所、リアクションの付け外し。
// three も DOM も使わない。カプセルは動いているので、止まったポインタの下に流れてきただけでは開かない。
// ポインタを動かして乗せ、140ms とどまったら開く。離れたら 260ms 待って閉じる（その間に戻れば開いたまま）。

/** すぐ付けられるリアクション（本物ではいつもの絵文字の選び方から選べる） */
export const QUICK_REACTIONS = Object.freeze(['👍', '❤️', '😆', '🎉', '🔥', '🙏']);

/**
 * @param {{ openMs?: number, closeMs?: number }} [opts]
 */
export function createHoverIntent({ openMs = 140, closeMs = 260 } = {}) {
	let inside = false;
	let open = false;
	let moveAt = null;
	let leaveAt = null;
	return {
		get open() { return open; },
		/** ポインタがカプセルの上に入った（動いて入ったのか、カプセルが流れてきたのかは、まだ分からない） */
		enter() {
			inside = true;
			leaveAt = null;
		},
		/** カプセルの上でポインタを動かした（ここから数える） */
		move(now) {
			if (inside && moveAt == null) moveAt = now;
		},
		leave(now) {
			inside = false;
			moveAt = null;
			if (open) leaveAt = now;
		},
		/** キーボードで選んだ：すぐ開く */
		focus() {
			if (open) return null;
			open = true;
			leaveAt = null;
			return 'open';
		},
		/** 外から閉じる（Esc・ほかのカプセルを開いた・ページを移った） */
		close() {
			if (!open) return null;
			open = false;
			moveAt = null;
			leaveAt = null;
			return 'close';
		},
		/** @returns {'open' | 'close' | null} このときに変わったら、その向き */
		update(now) {
			if (!open && inside && moveAt != null && now - moveAt >= openMs) {
				open = true;
				return 'open';
			}
			if (open && !inside && leaveAt != null && now - leaveAt >= closeMs) {
				open = false;
				leaveAt = null;
				return 'close';
			}
			return null;
		},
	};
}

/**
 * 中心が (x, y) で大きさ w×h のカードを、画面の端から margin の内側に収めるためのずらし。
 * 画面より大きいときは、左と上をそろえる
 */
export function keepInView({ x, y, w, h }, view, margin = 8) {
	const axis = (c, size, full) => {
		if (size > full - margin * 2) return margin + size / 2 - c;
		if (c - size / 2 < margin) return margin - (c - size / 2);
		if (c + size / 2 > full - margin) return full - margin - (c + size / 2);
		return 0;
	};
	return { dx: axis(x, w, view.w), dy: axis(y, h, view.h) };
}

/** リアクションは 1 人 1 つ（Misskey と同じ）。同じものを押せば外し、別のものを押せば付け替える。元の数は変えない */
export function toggleReaction(reactions, mine, emoji) {
	const next = { ...reactions };
	if (mine) {
		next[mine] = (next[mine] ?? 1) - 1;
		if (next[mine] <= 0) delete next[mine];
	}
	if (mine === emoji) return { reactions: next, mine: null };
	next[emoji] = (next[emoji] ?? 0) + 1;
	return { reactions: next, mine: emoji };
}

/** 広げる・すぼめる度合いを、なめらかに寄せる（時定数 90ms。着いたらぴったり止める） */
export function easeZoom(cur, target, dtMs, tauMs = 90) {
	const v = target + (cur - target) * Math.exp(-dtMs / tauMs);
	return Math.abs(v - target) < 0.002 ? target : v;
}
