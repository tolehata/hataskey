/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: ピル型のタブの並びで、選んだタブのピルを前のタブから新しいタブへ滑らせる（部品は components/HataSlidingPill.vue）。
// ピルは並びの中に 1 つだけ置き、選んだタブ（ふだんは aria-current="page"、isActive で変えられる）の位置と幅へ動かす。
// 新しいタブの字は幅が開きながら出るので、動いている間も毎フレーム選んだタブの今の位置を測り、終わりにぴったり重ねる。
// 位置はふだん getBoundingClientRect で小数まで測り、変形している所（Hataskey UI V の 3D の板の中など）では、変形の前の offsetLeft などで測る。

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';

/** ピルが滑る長さ。字の幅が開く・閉じる動き（CSS）も同じ長さと曲線にそろえる */
export const HATA_SLIDING_PILL_MS = 320;
/** 落ち着いた ease（始めはゆっくり、終わりはさらにゆっくり。1 を越えて跳ねない） */
export const HATA_SLIDING_PILL_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

/** CSS の cubic-bezier(x1, y1, x2, y2) と同じ曲線を返す */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
	const curve = (a: number, b: number, s: number) => 3 * a * (1 - s) * (1 - s) * s + 3 * b * (1 - s) * s * s + s * s * s;
	const slope = (a: number, b: number, s: number) => 3 * a * (1 - s) * (1 - s) + 6 * (b - a) * (1 - s) * s + 3 * (1 - b) * s * s;
	return t => {
		if (t <= 0) return 0;
		if (t >= 1) return 1;
		// x(s) = t となる s を求める（ニュートン法、だめなら二分法）
		let s = t;
		for (let i = 0; i < 8; i++) {
			const error = curve(x1, x2, s) - t;
			if (Math.abs(error) < 1e-6) return curve(y1, y2, s);
			const d = slope(x1, x2, s);
			if (Math.abs(d) < 1e-6) break;
			s -= error / d;
		}
		let low = 0;
		let high = 1;
		s = t;
		for (let i = 0; i < 30; i++) {
			const x = curve(x1, x2, s);
			if (Math.abs(x - t) < 1e-6) break;
			if (x < t) low = s;
			else high = s;
			s = (low + high) / 2;
		}
		return curve(y1, y2, s);
	};
}

export const hataSlidingPillEase = cubicBezier(0.2, 0, 0, 1);

/** 端末（OS）の設定で動きを減らしているか（prefers-reduced-motion。その時の値を読む） */
export function hataPrefersReducedMotion(): boolean {
	return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
}

type Box = { x: number; y: number; w: number; h: number };

const round = (value: number) => Math.round(value * 100) / 100;
const lerp = (from: number, to: number, p: number) => from + (to - from) * p;

export function createHataSlidingPill(options: {
	/** タブを並べた入れ物（position: relative。ピルとタブだけを子に持つ） */
	container: () => HTMLElement | null;
	/** 入れ物の子のピル（position: absolute; left: 0; top: 0） */
	indicator: () => HTMLElement | null;
	/** 動かしてよいか（アプリのアニメーションの設定と OS の設定） */
	motion: () => boolean;
	/** 選んだタブか。省くと aria-current="page" のタブ */
	isActive?: (item: HTMLElement) => boolean;
}) {
	const ready = ref(false);
	const isActive = (item: HTMLElement) => options.isActive ? options.isActive(item) : item.getAttribute('aria-current') === 'page';
	let current: Box | null = null;
	let frame = 0;
	let observer: ResizeObserver | null = null;

	const items = () => {
		const container = options.container();
		const indicator = options.indicator();
		return container ? [...container.children].filter((child): child is HTMLElement => child !== indicator && child instanceof HTMLElement) : [];
	};

	/** 入れ物の中でのタブの位置と大きさを測る関数を返す */
	function geometry(container: HTMLElement): (item: HTMLElement) => Box {
		// offset* は整数に丸めた値なので、変形していない（見えている大きさが offset* と 1px 未満の差の）ときは、
		// getBoundingClientRect で小数まで合わせる。3D の板の中などで変形しているときは、変形の前の offset* を使う
		const outer = container.getBoundingClientRect();
		const flat = Math.abs(outer.width - container.offsetWidth) < 1 && Math.abs(outer.height - container.offsetHeight) < 1;
		return item => {
			const layout = { x: item.offsetLeft, y: item.offsetTop, w: item.offsetWidth, h: item.offsetHeight };
			if (!flat) return layout;
			const rect = item.getBoundingClientRect();
			if (Math.abs(rect.width - layout.w) >= 1 || Math.abs(rect.height - layout.h) >= 1) return layout;
			return {
				x: rect.left - outer.left - container.clientLeft + container.scrollLeft,
				y: rect.top - outer.top - container.clientTop + container.scrollTop,
				w: rect.width,
				h: rect.height,
			};
		};
	}

	/** 選んだタブの、入れ物の中での位置と大きさ。隠れていて大きさが無いときは null */
	function measure(): Box | null {
		const container = options.container();
		const active = items().find(isActive);
		if (!container || !active || active.offsetWidth <= 0 || active.offsetHeight <= 0) return null;
		return geometry(container)(active);
	}

	function apply(box: Box) {
		const indicator = options.indicator();
		const container = options.container();
		if (!indicator || !container) return;
		current = { x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h) };
		indicator.style.transform = `translate(${current.x}px, ${current.y}px)`;
		indicator.style.width = `${current.w}px`;
		indicator.style.height = `${current.h}px`;
		// ピルがどれだけ重なっているか（0〜1）。字と絵の色を、ピルが通るのに合わせて塗りの上の色へ変える。
		// タブもピルと同じ測り方（小数まで）で測る。整数の offset* と比べると、止まっても 0.997 のように 1 に届かない
		const boxOf = geometry(container);
		for (const item of items()) {
			const tab = boxOf(item);
			const overlap = Math.min(current.x + current.w, tab.x + tab.w) - Math.max(current.x, tab.x);
			const cover = tab.w > 0 ? Math.min(1, Math.max(0, overlap / tab.w)) : 0;
			item.style.setProperty('--hata-pill-cover', String(Math.round(cover * 1000) / 1000));
		}
		ready.value = true;
	}

	function stop() {
		if (frame) cancelAnimationFrame(frame);
		frame = 0;
	}

	// 狭い画面で名前が開いても、選んだボタンの端が隠れないようにする。
	// ページ本体やサイドメニューのスクロール位置には触れない。
	function reveal(box: Box) {
		const row = options.container();
		if (!row || !row.clientWidth || row.scrollWidth <= row.clientWidth) return;
		const left = box.x - 4;
		const right = box.x + box.w + 4;
		if (left < row.scrollLeft || box.w + 8 > row.clientWidth) row.scrollLeft = Math.max(0, left);
		else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
	}

	/** 選んだタブへピルを合わせる。animate のときは今の位置から滑らせる */
	function sync(animate: boolean) {
		const target = measure();
		if (!target) return;
		observe();
		const from = current;
		stop();
		if (!animate || !from || !options.motion()) {
			reveal(target);
			apply(target);
			return;
		}
		const start = performance.now();
		const step = () => {
			const t = Math.min(1, Math.max(0, (performance.now() - start) / HATA_SLIDING_PILL_MS));
			const live = measure() ?? target;
			reveal(live);
			if (t >= 1) {
				frame = 0;
				apply(live);
				return;
			}
			const p = hataSlidingPillEase(t);
			apply({ x: lerp(from.x, live.x, p), y: lerp(from.y, live.y, p), w: lerp(from.w, live.w, p), h: lerp(from.h, live.h, p) });
			frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
	}

	/** 入れ物とタブの大きさが変わったら（字の読み込み・画面の幅・字が開ききる前の残り）、止まっている間だけ合わせ直す */
	function observe() {
		if (typeof ResizeObserver === 'undefined') return;
		const container = options.container();
		if (!container) return;
		observer ??= new ResizeObserver(() => {
			if (!frame) sync(false);
		});
		observer.observe(container);
		for (const item of items()) observer.observe(item);
	}

	function start() {
		observe();
		sync(false);
	}

	function dispose() {
		stop();
		observer?.disconnect();
		observer = null;
	}

	return { ready, sync, start, dispose };
}

/** Vue の部品で使う形。選んでいるものが変わったら、描き換えたあとにピルを滑らせる */
export function useHataSlidingPill(options: {
	container: Readonly<Ref<HTMLElement | null>>;
	indicator: Readonly<Ref<HTMLElement | null>>;
	selected: () => unknown;
	motion: () => boolean;
	isActive?: (item: HTMLElement) => boolean;
}) {
	const pill = createHataSlidingPill({ container: () => options.container.value, indicator: () => options.indicator.value, motion: options.motion, isActive: options.isActive });
	onMounted(pill.start);
	watch(options.selected, () => pill.sync(true), { flush: 'post' });
	onBeforeUnmount(pill.dispose);
	return { ready: pill.ready };
}
