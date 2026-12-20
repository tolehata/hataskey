/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 扉の段取り（フロアの設計 5.2・5.3・5.4・5.5）。three も DOM も使わない。
// 閉まる（奥のすりガラスから 150ms ずつずらして 1 枚 750ms）→ 上がる（最短 1400ms、針は行き先の手前まで）
// → 読み込みが済むまで針が手前で揺れて待つ → 針が着く（300ms）→ かごが 2px 沈んで止まる（300ms）→ 開く（手前のブロンズから）。
// 読み込めなければ元の階へ針を戻して開く。ロールが外れたら 1F へ下ろす（上がる途中なら引き返す）。
// 動きを減らす設定では扉を閉めず、読み込みが済んだら 300ms で景色を入れ替える（真ん中で着く）。
// update は大きな dt（裏に回っていたタブ）を小さく刻まず、各段の残り時間で順に進め、越えた段のイベントを順に返す。

export const ELEVATOR_TIMING = Object.freeze({ stagger: 150, each: 750, rideMin: 1400, needleFinish: 300, settleMs: 300, settlePx: 2, slowNoteMs: 8000, fade: 300 });

// UI V は読み込みを閉扉と重ねる。4 枚でも片道 465ms、針の仕上げと沈み込みを含めて 1.4 秒。
export const FLOOR_RIDE_TIMING = Object.freeze({
	...ELEVATOR_TIMING, stagger: 45, each: 330, rideMin: 250, needleFinish: 120, settleMs: 100,
});

/** 待つ間の針の位置（行き先までの割合）と揺れ幅：1→2 なら 1.875 を中心に ±0.06（1.815〜1.935） */
const WAIT_K = 0.875;
const SWAY_K = 0.06;
const SWAY_HZ = 0.35;

const clamp01 = x => (x <= 0 ? 0 : x >= 1 ? 1 : x);
/** ゆっくり始まり、すべって、そっと止まる */
const smooth = x => {
	const k = clamp01(x);
	return k * k * (3 - 2 * k);
};

/**
 * @param {{ floor?: 1|2|3, layers?: number, reduceMotion?: boolean, timing?: Readonly<Record<keyof typeof ELEVATOR_TIMING, number>>, closed?: boolean }} [opts]
 */
export function createElevator({ floor = 1, layers = 4, reduceMotion = false, timing = ELEVATOR_TIMING, closed = false } = {}) {
	const T = timing;
	const L = Math.max(1, Math.round(layers));
	const doorDur = (L - 1) * T.stagger + T.each; // 閉まる・開くそれぞれの長さ

	// 内側の段：idle・closing・travel・waiting・finish・settle・opening・back（針を元の階へ戻す）・still（動きを減らす設定の待ち）・fade・boot
	let stage = closed ? 'boot' : 'idle';
	let t = 0; // 今の段に入ってからの ms
	let elapsed = 0; // 移動を始めてからの ms（「読み込んでいます…」を出すかどうか）
	let cur = floor; // いまいる階（着いたら変わる）
	let from = floor;
	let to = floor;
	let isLoaded = false;
	let didFail = false;
	let turnBack = false; // 上がる途中でロールが外れた：着かずに元の階で開く
	let roleGone = false; // 2F に着いたあとで外れた：開き終わったら 1F へ下ろす
	let needleFrom = floor; // finish・back の針の出どころ
	let lamp = closed ? null : floor;
	const queue = [];

	const needleAt = k => from + (to - from) * k;
	const swayNeedle = () => needleAt(WAIT_K + SWAY_K * Math.sin(2 * Math.PI * SWAY_HZ * t / 1000));

	function begin(dest) {
		from = cur;
		to = dest;
		isLoaded = false;
		didFail = false;
		turnBack = false;
		roleGone = false;
		elapsed = 0;
		t = 0;
		stage = reduceMotion ? 'still' : 'closing';
		queue.push({ type: 'start', to: dest });
	}

	function enter(next) {
		stage = next;
		t = 0;
	}

	/** 引き返す（読み込めなかった・上がる途中でロールが外れた）。閉まっている途中なら閉まり切ってから開く */
	function retreat() {
		if (stage === 'travel' || stage === 'waiting') {
			needleFrom = needleNow();
			enter('back');
		} else if (stage === 'still') {
			enter('idle');
			lamp = cur;
			queue.push({ type: 'opened', floor: cur });
			if (roleGone && cur === 2) begin(1);
		}
	}

	function needleNow() {
		switch (stage) {
			case 'travel': return needleAt(WAIT_K * smooth(t / T.rideMin));
			case 'waiting': return swayNeedle();
			case 'finish': return needleFrom + (to - needleFrom) * smooth(t / T.needleFinish);
			case 'back': return needleFrom + (from - needleFrom) * smooth(t / T.needleFinish);
			default: return cur;
		}
	}

	/** 段の終わりまでの残り ms（終わりのない段は Infinity） */
	function remaining() {
		switch (stage) {
			case 'closing': return doorDur - t;
			case 'travel': return T.rideMin - t;
			case 'finish': case 'back': return T.needleFinish - t;
			case 'settle': return T.settleMs - t;
			case 'opening': return doorDur - t;
			case 'fade': return T.fade - t;
			default: return Infinity;
		}
	}

	/** 段の終わりに次の段へ移る（イベントもここで出す） */
	function finishStage() {
		switch (stage) {
			case 'closing':
				if (didFail || turnBack) enter('opening');
				else enter('travel');
				lamp = didFail || turnBack ? lamp : null;
				break;
			case 'travel':
				if (isLoaded) {
					needleFrom = needleAt(WAIT_K);
					enter('finish');
				} else enter('waiting');
				break;
			case 'finish':
				cur = to;
				lamp = to;
				queue.push({ type: 'arrived', floor: to });
				enter('settle');
				break;
			case 'back':
				lamp = from;
				enter('opening');
				break;
			case 'settle':
				enter('opening');
				break;
			case 'opening':
				enter('idle');
				lamp = cur;
				queue.push({ type: 'opened', floor: cur });
				// 2F に着く途中でロールが外れていたら、開き終わってから 1F へ下ろす
				if (roleGone && cur === 2) begin(1);
				roleGone = false;
				break;
			case 'fade':
				enter('idle');
				lamp = cur;
				queue.push({ type: 'opened', floor: cur });
				if (roleGone && cur === 2) begin(1);
				roleGone = false;
				break;
		}
	}

	/** 終わりのない段で、待っていた知らせ（読み込めた・失敗）が来ていれば次へ移る */
	function react() {
		if (stage === 'waiting') {
			if (isLoaded) {
				needleFrom = swayNeedle();
				enter('finish');
			}
		} else if (stage === 'still' && isLoaded) enter('fade');
	}

	function advance(dtMs) {
		let dt = dtMs;
		for (let guard = 0; guard < 32; guard++) {
			react();
			const left = remaining();
			if (left === Infinity) {
				t += dt;
				if (stage !== 'idle' && stage !== 'boot') elapsed += dt;
				return;
			}
			if (dt < left) {
				const before = t;
				t += dt;
				elapsed += dt;
				// 動きを減らす設定の入れ替えは、真ん中で着く
				if (stage === 'fade' && before < T.fade / 2 && t >= T.fade / 2) arriveInFade();
				return;
			}
			if (stage === 'fade' && t < T.fade / 2) arriveInFade();
			dt -= left;
			elapsed += left;
			t += left;
			finishStage();
		}
	}

	function arriveInFade() {
		cur = to;
		lamp = to;
		queue.push({ type: 'arrived', floor: to });
	}

	/** 扉の開き具合（0＝開いて 1＝閉じて）。閉まるは 0 番（奥）から、開くは最後（手前）から */
	function layerValues() {
		const out = new Array(L);
		for (let i = 0; i < L; i++) {
			switch (stage) {
				case 'closing': out[i] = smooth((t - i * T.stagger) / T.each); break;
				case 'opening': out[i] = 1 - smooth((t - (L - 1 - i) * T.stagger) / T.each); break;
				case 'travel': case 'waiting': case 'finish': case 'back': case 'settle': case 'boot': out[i] = 1; break;
				default: out[i] = 0;
			}
		}
		return out;
	}

	function lintelValue() {
		switch (stage) {
			case 'closing': return smooth(t / doorDur);
			case 'opening': return 1 - smooth(t / doorDur);
			case 'travel': case 'waiting': case 'finish': case 'back': case 'settle': case 'boot': return 1;
			default: return 0;
		}
	}

	const PHASE = { idle: 'idle', closing: 'closing', travel: 'riding', waiting: 'waiting', finish: 'riding', back: 'riding', settle: 'arriving', opening: 'opening', still: 'riding', fade: 'fading', boot: 'waiting' };

	return {
		// 乗車中は現在の段を最後まで進める。次の begin が新しい設定を使う。
		setReduceMotion(reduced) { reduceMotion = reduced; },
		request(dest, { upperRole = false, force = false } = {}) {
			if (stage !== 'idle') return { ok: false, reason: 'busy' };
			if (dest === cur) return { ok: false, reason: 'same' };
			if (dest !== 1 && dest !== 2 && dest !== 3) return { ok: false, reason: 'locked' };
			if (!force && dest === 2 && !upperRole) return { ok: false, reason: 'locked' };
			begin(dest);
			return { ok: true };
		},
		/** 行き先の階の読み込みが済んだ */
		loaded() {
			if (stage === 'idle' || stage === 'boot') return;
			isLoaded = true;
		},
		/** 行き先の階を読み込めなかった：元の階で扉を開ける */
		failed() {
			if (!['closing', 'travel', 'waiting', 'still'].includes(stage) || didFail || turnBack) return;
			didFail = true;
			queue.push({ type: 'failed', from, to });
			retreat();
		},
		/** 2F に入るロールが外れた */
		roleLost() {
			const enteringStudy = to === 2 && from !== 2;
			// 2F から屋上への移動に失敗しても、権限を失った書斎には留まらない。
			if (stage !== 'idle' && cur === 2 && to === 3) {
				roleGone = true;
				return;
			}
			if (stage === 'idle') {
				if (cur !== 2) return;
				queue.push({ type: 'roleLost' });
				begin(1);
				return;
			}
			if (['closing', 'travel', 'waiting', 'still'].includes(stage) && enteringStudy) {
				if (turnBack || didFail) return;
				turnBack = true;
				queue.push({ type: 'roleLost' });
				retreat();
				return;
			}
			if ((stage === 'finish' || stage === 'settle' || stage === 'opening' || stage === 'fade' || stage === 'boot') && (stage === 'boot' ? cur === 2 : to === 2)) {
				if (roleGone) return;
				roleGone = true;
				queue.push({ type: 'roleLost' });
			}
		},
		/** 動きを最後まで飛ばす。読み込みが済んでいなければ「針が手前で待つ」ところまで */
		skip() {
			if (stage === 'idle' || stage === 'boot') return;
			if (stage === 'closing' || stage === 'travel' || stage === 'waiting') {
				if (!isLoaded && !didFail && !turnBack) {
					if (stage !== 'waiting') enter('waiting');
					return;
				}
			}
			if (stage === 'still') return;
			// 残りの段を一気に越える（イベントは順に出る）
			for (let guard = 0; guard < 16 && stage !== 'idle'; guard++) {
				react();
				if (stage === 'waiting' || stage === 'still') break;
				if (stage === 'fade' && t < T.fade / 2) arriveInFade();
				t = Math.max(t, t + remaining());
				finishStage();
			}
		},
		/** 起動の扉を開ける（closed: true で作ったとき） */
		open() {
			if (stage !== 'boot') return;
			lamp = cur;
			enter('opening');
		},
		/** @returns {Array<{ type: string, [k: string]: unknown }>} */
		update(dtMs) {
			const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
			advance(dt);
			return queue.splice(0);
		},
		get blocksInput() {
			return stage !== 'idle';
		},
		get state() {
			const moving = stage === 'travel' || stage === 'waiting';
			return {
				phase: PHASE[stage],
				floor: cur,
				from,
				to,
				layers: layerValues(),
				lintel: lintelValue(),
				needle: needleNow(),
				settle: stage === 'settle' ? T.settlePx * Math.sin(Math.PI * clamp01(t / T.settleMs)) : 0,
				lamp,
				slowNote: !reduceMotion && moving && !isLoaded && elapsed > T.slowNoteMs,
				fade: stage === 'fade' ? Math.sin(Math.PI * clamp01(t / T.fade)) : 0,
			};
		},
	};
}
