/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork(マスコットのパワーアップ): 目の追従。
 *   - eyeTarget / eyeStep は計算だけ(DOM に触らない)
 *   - createEyeTracker はポインター(デスクトップ: 動かすたび)/タップ(モバイル: 押した所を一定時間)を受け取る
 *   - 「動きを減らす」やアニメーション OFF のときは呼び出し側が mode を 'off' にする(目は正面)
 */

import { ref, watch } from 'vue';
import type { Ref, WatchSource } from 'vue';
import { pupilGaze } from '@/utility/mascot-options.js';
import type { MascotLegacyEye, MascotPupil } from '@/utility/mascot-options.js';

type Point = { x: number; y: number };

/** この距離(px)より遠いポインターには、可動域いっぱいまで目を向ける。 */
export const EYE_REACH_PX = 260;

/**
 * 目の中心からポインターへの向きを、可動域(楕円、px)に収めた瞳のずれ(px)。
 * ポインターが無ければ正面(0,0)。立ち絵を左右反転しているときは左右を反転する。
 */
export function eyeTarget(pointer: Point | null, center: Point, range: Point, flip: boolean, reach = EYE_REACH_PX): Point {
	if (!pointer || reach <= 0) return { x: 0, y: 0 };
	let vx = (pointer.x - center.x) / reach;
	let vy = (pointer.y - center.y) / reach;
	const length = Math.hypot(vx, vy);
	if (length > 1) { vx /= length; vy /= length; }
	if (flip) vx = -vx;
	return { x: vx * range.x + 0, y: vy * range.y + 0 };
}

/** 経過時間で目標へ寄せる(フレーム数で寄せると端末の描画の速さで動きが変わる)。smooth 0(すぐ)〜1(ゆったり)。 */
export function eyeStep(current: Point, target: Point, dtMs: number, smooth: number): Point {
	if (dtMs <= 0) return { x: current.x, y: current.y };
	const k = 1 - Math.exp(-dtMs / (20 + Math.min(1, Math.max(0, smooth)) * 380));
	return { x: current.x + (target.x - current.x) * k, y: current.y + (target.y - current.y) * k };
}

export type EyeTrackerMode = 'pointer' | 'tap' | 'off';

export function createEyeTracker(options: { mode: () => EyeTrackerMode; returnMs: () => number }): { pointer: Ref<Point | null>; dispose(): void } {
	const pointer = ref<Point | null>(null);
	let returnTimer: number | null = null;
	const clearReturn = () => {
		if (returnTimer != null) { window.clearTimeout(returnTimer); returnTimer = null; }
	};

	const onMove = (ev: PointerEvent) => {
		if (options.mode() !== 'pointer') return;
		pointer.value = { x: ev.clientX, y: ev.clientY };
	};
	const onDown = (ev: PointerEvent) => {
		const mode = options.mode();
		if (mode === 'off') return;
		pointer.value = { x: ev.clientX, y: ev.clientY };
		if (mode !== 'tap') return;
		clearReturn();
		returnTimer = window.setTimeout(() => { returnTimer = null; pointer.value = null; }, Math.max(1, options.returnMs()));
	};
	const onLeave = () => { if (options.mode() === 'pointer') pointer.value = null; };

	window.addEventListener('pointermove', onMove, { passive: true });
	window.addEventListener('pointerdown', onDown, { passive: true });
	window.document.documentElement.addEventListener('mouseleave', onLeave);

	return {
		pointer,
		dispose() {
			clearReturn();
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.document.documentElement.removeEventListener('mouseleave', onLeave);
			pointer.value = null;
		},
	};
}

/** 瞳1つぶんの動かし方。cx/cy は目線の基準(立ち絵の枠に対する割合)、可動域は立ち絵の幅に対する割合。 */
export type EyeFollowConfig = { cx: number; cy: number; rangeX: number; rangeY: number; smooth: number };

/** 今までの1枚重ねの瞳の動かし方(中心は cx/cy)。 */
export function legacyEyeFollowConfig(eye: MascotLegacyEye): EyeFollowConfig {
	return { cx: eye.cx, cy: eye.cy, rangeX: eye.rangeX, rangeY: eye.rangeY, smooth: eye.smooth };
}

/** 瞳1つの動かし方(目線の基準は gx/gy、無ければ瞳の中心)。 */
export function pupilFollowConfig(pupil: MascotPupil): EyeFollowConfig {
	const gaze = pupilGaze(pupil);
	return { cx: gaze.cx, cy: gaze.cy, rangeX: pupil.rangeX, rangeY: pupil.rangeY, smooth: pupil.smooth };
}

/**
 * 瞳ごとのずれ(px)を毎フレーム寄せる。フローティングと設定のプレビューで共通。
 * 旗鯖fork(マスコットの瞳を増やす): 瞳ごとに中心・可動域・なめらかさが違うので、ずれも瞳ごとに出す(configs と同じ並び)。
 * 寄り切ったら止まり(止まっている間は計算しない)、ポインターや watch に渡した値が変わると再開する。
 * active() が false の間は正面(0,0)。コンポーネントの setup の中で呼ぶ(watch を使うため)。
 */
export function createEyeFollower(options: {
	active: () => boolean;
	configs: () => EyeFollowConfig[];
	image: () => HTMLElement | null;
	flip: () => boolean;
	mode: () => EyeTrackerMode;
	returnMs: () => number;
	restartOn?: WatchSource[];
}): { offsets: Ref<Point[]>; dispose(): void } {
	const tracker = createEyeTracker({ mode: () => options.active() ? options.mode() : 'off', returnMs: options.returnMs });
	const offsets = ref<Point[]>([]);
	let frame = 0;
	let last = 0;
	let disposed = false;

	function tick(now: number) {
		frame = 0;
		const configs = options.configs();
		const image = options.image();
		if (!options.active() || configs.length === 0 || !image) { offsets.value = configs.map(() => ({ x: 0, y: 0 })); last = 0; return; }
		const dt = last ? Math.min(100, Math.max(0, now - last)) : 16;
		last = now;
		const rect = image.getBoundingClientRect();
		const flip = options.flip();
		// 可動域は立ち絵の幅に対する割合(ずらす箱は拡大前の座標なので clientWidth を使う)
		const width = image.clientWidth;
		let moving = false;
		const next = configs.map((config, i) => {
			// 反転中は立ち絵ごと鏡に映るので、目の中心も左右を入れ替える
			const center = { x: rect.left + rect.width * (flip ? 1 - config.cx : config.cx), y: rect.top + rect.height * config.cy };
			const target = eyeTarget(tracker.pointer.value, center, { x: config.rangeX * width, y: config.rangeY * width }, flip);
			const stepped = eyeStep(offsets.value[i] ?? { x: 0, y: 0 }, target, dt, config.smooth);
			if (Math.abs(stepped.x - target.x) > 0.01 || Math.abs(stepped.y - target.y) > 0.01) moving = true;
			return stepped;
		});
		offsets.value = next;
		if (moving) frame = window.requestAnimationFrame(tick);
		else last = 0;
	}

	function kick() {
		if (frame || disposed) return;
		last = 0;
		frame = window.requestAnimationFrame(tick);
	}

	const stop = watch([tracker.pointer, () => options.active(), () => options.configs(), ...(options.restartOn ?? [])], kick);

	return {
		offsets,
		dispose() {
			disposed = true;
			stop();
			tracker.dispose();
			if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
		},
	};
}
