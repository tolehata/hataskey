/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI の上のナビバーのタブを切り替えたときの動き。
// - 選んだタブの下に敷くピル（indicator）は 1 つだけにし、前のタブから次のタブへ滑らせる。
// - タブの名前は、幅を 0 から伸ばして出し、0 まで縮めて消す（Vue の Transition の JS フック）。
// 名前の幅が動いている間もピルが追いつくよう、ピルは毎フレーム行き先の今の位置を測り直す。
// - 画面を左右にスワイプしている間は、指の進み具合のぶんだけ、ピルを隣のタブへ寄せる（drag）。
//   指を離してタブが替われば、寄せた所からそのまま隣へ滑り、替わらなければ元のタブへ戻る。

export type HataTopTabRect = { x: number; y: number; width: number; height: number };

/** ほかの動き（timelineEnter・新着の帯）と同じ cubic-bezier(.22,1,.36,1) */
export const HATA_TOP_TAB_EASING = 'cubic-bezier(.22,1,.36,1)';
export const HATA_TOP_TAB_DURATION = 320;

/** CSS の cubic-bezier() と同じ曲線を、進み具合 x（0〜1）から y を返す関数にする */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
	const curve = (a1: number, a2: number, t: number) => (((1 - 3 * a2 + 3 * a1) * t + (3 * a2 - 6 * a1)) * t + 3 * a1) * t;
	const slope = (a1: number, a2: number, t: number) => (3 * (1 - 3 * a2 + 3 * a1) * t + 2 * (3 * a2 - 6 * a1)) * t + 3 * a1;
	return (x: number) => {
		if (x <= 0) return 0;
		if (x >= 1) return 1;
		let t = x;
		for (let i = 0; i < 8; i++) {
			const error = curve(x1, x2, t) - x;
			if (Math.abs(error) < 1e-6) return curve(y1, y2, t);
			const d = slope(x1, x2, t);
			if (Math.abs(d) < 1e-6) break;
			t -= error / d;
		}
		// Newton が収まらないときは二分法
		let low = 0, high = 1;
		t = x;
		for (let i = 0; i < 30; i++) {
			const value = curve(x1, x2, t);
			if (Math.abs(value - x) < 1e-6) break;
			if (value < x) low = t; else high = t;
			t = (low + high) / 2;
		}
		return curve(y1, y2, t);
	};
}

export const hataTopTabEase = cubicBezier(0.22, 1, 0.36, 1);

export function lerpTopTabRect(from: HataTopTabRect, to: HataTopTabRect, progress: number): HataTopTabRect {
	const mix = (a: number, b: number) => a + (b - a) * progress;
	return { x: mix(from.x, to.x), y: mix(from.y, to.y), width: mix(from.width, to.width), height: mix(from.height, to.height) };
}

/** 入れ物（position の付いた親）の中での位置。transform（押したときの弾み・ナビバーの出入り）に左右されない offset で測る */
export function measureTopTab(element: HTMLElement | null): HataTopTabRect | null {
	if (!element?.isConnected) return null;
	const width = element.offsetWidth, height = element.offsetHeight;
	if (width <= 0 || height <= 0) return null;
	return { x: element.offsetLeft, y: element.offsetTop, width, height };
}

type IndicatorOptions = {
	indicator: () => HTMLElement | null;
	motion: () => boolean;
	duration?: number;
	now?: () => number;
	requestFrame?: (callback: FrameRequestCallback) => number;
	cancelFrame?: (handle: number) => void;
};

export function createHataTopTabIndicator(options: IndicatorOptions) {
	const duration = options.duration ?? HATA_TOP_TAB_DURATION;
	const now = options.now ?? (() => performance.now());
	const requestFrame = options.requestFrame ?? ((callback: FrameRequestCallback) => window.requestAnimationFrame(callback));
	const cancelFrame = options.cancelFrame ?? ((handle: number) => window.cancelAnimationFrame(handle));
	let target: HTMLElement | null = null;
	let current: HataTopTabRect | null = null;
	let from: HataTopTabRect | null = null;
	let startedAt = 0;
	let frame: number | null = null;
	let dragging = false;

	function paint(rect: HataTopTabRect | null) {
		const indicator = options.indicator();
		if (!indicator) return;
		indicator.dataset.visible = rect ? 'true' : 'false';
		if (!rect) return;
		indicator.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
		indicator.style.width = `${rect.width}px`;
		indicator.style.height = `${rect.height}px`;
	}

	function stopFrame() {
		if (frame != null) cancelFrame(frame);
		frame = null;
	}

	function step() {
		frame = null;
		const live = measureTopTab(target);
		if (!live || !from) { current = live; paint(live); return; }
		const progress = Math.min(1, Math.max(0, (now() - startedAt) / duration));
		current = progress >= 1 ? live : lerpTopTabRect(from, live, hataTopTabEase(progress));
		paint(current);
		if (progress < 1) frame = requestFrame(step);
	}

	/** 行き先のタブを変える。null なら（タブでない画面）ピルをその場で消す */
	function moveTo(element: HTMLElement | null) {
		if (element === target) { sync(); return; }
		dragging = false;
		target = element;
		const to = measureTopTab(element);
		if (!to) { stopFrame(); from = null; if (!element) current = null; paint(null); return; }
		// 初めて出すとき・消えていたとき・動きを切っているときは、行き先にそのまま置く
		const visible = options.indicator()?.dataset.visible === 'true';
		if (!current || !visible || !options.motion()) {
			stopFrame(); from = null; current = to; paint(to);
			return;
		}
		from = current;
		startedAt = now();
		stopFrame();
		step();
	}

	/**
	 * スワイプの間、ピルを隣のタブへ寄せる。progress は指の進み具合（0〜1）。
	 * toward が無い・測れない・動きを切っているときは何もしない（ピルは今のタブに置いたまま）
	 */
	function drag(toward: HTMLElement | null, progress: number) {
		const home = measureTopTab(target);
		const neighbor = toward === target ? null : measureTopTab(toward);
		if (!home || !neighbor || !options.motion()) return;
		stopFrame();
		from = null;
		dragging = true;
		current = lerpTopTabRect(home, neighbor, Math.min(1, Math.max(0, progress)));
		paint(current);
	}

	/** 指を離した。タブが替わらなかったときは、寄せた所から今のタブへ滑って戻る（替わったときは moveTo が同じ所から滑らせる） */
	function release() {
		if (!dragging) return;
		dragging = false;
		if (frame != null || !current || !measureTopTab(target)) return;
		from = current;
		startedAt = now();
		step();
	}

	/** 大きさが変わったとき（字の読み込み・幅の変化・ナビバーが出てきたとき）に今の行き先へ合わせ直す */
	function sync() {
		if (frame != null || dragging) return;
		const rect = measureTopTab(target);
		current = rect ?? current;
		paint(rect);
	}

	return { moveTo, sync, drag, release, dispose: stopFrame, target: () => target };
}

type RevealAnimationKeyframe = { width: string; marginInlineStart: string; opacity: number };

/** タブの名前・リストの操作を、幅ごと伸ばして出し、縮めて消す Transition の JS フック（:css="false" で使う） */
export function createHataTopTabRevealHooks(options: { motion: () => boolean; duration?: number }) {
	const duration = options.duration ?? HATA_TOP_TAB_DURATION;
	const running = new WeakMap<Element, Animation>();

	function play(element: Element, frames: [RevealAnimationKeyframe, RevealAnimationKeyframe], done: () => void) {
		running.get(element)?.cancel();
		running.delete(element);
		if (!options.motion() || !(element instanceof HTMLElement) || typeof element.animate !== 'function') { done(); return; }
		let animation: Animation;
		try {
			animation = element.animate(frames, { duration, easing: HATA_TOP_TAB_EASING });
		} catch {
			done();
			return;
		}
		running.set(element, animation);
		const finish = () => {
			if (running.get(element) === animation) running.delete(element);
			done();
		};
		animation.finished.then(finish, finish);
	}

	function shape(element: Element) {
		const html = element as HTMLElement;
		const style = window.getComputedStyle(html);
		const opacity = Number.parseFloat(style.opacity);
		return {
			width: html.offsetWidth,
			margin: Number.parseFloat(style.marginInlineStart || style.marginLeft) || 0,
			opacity: Number.isFinite(opacity) ? opacity : 1,
		};
	}

	return {
		onEnter(element: Element, done: () => void) {
			const { width, margin } = shape(element);
			play(element, [
				{ width: '0px', marginInlineStart: '0px', opacity: 0 },
				{ width: `${width}px`, marginInlineStart: `${margin}px`, opacity: 1 },
			], done);
		},
		onLeave(element: Element, done: () => void) {
			// 出ている途中で消すときは、今の幅（動いている途中の値）から縮める
			const { width, margin, opacity } = shape(element);
			play(element, [
				{ width: `${width}px`, marginInlineStart: `${margin}px`, opacity },
				{ width: '0px', marginInlineStart: '0px', opacity: 0 },
			], done);
		},
	};
}
