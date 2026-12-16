/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI のタイムラインのタブの切り替え。Misskey UI（MkSwiper.vue）と同じ感触にそろえる。
// - 横にスワイプしている間は、TL が指についてくる（drag）。指を離して替わらなければ、元の位置へ戻す（release）。
// - タブが替わったら、前の TL は今の位置から外へ、次の TL はその隣から内へ、並んだまま一緒に滑らせる（Transition の JS フック）。
// - 動かすのは transform だけ。clip-path なども一緒に動かすと、ブラウザのメインの処理に乗り、ノートの描画と重なってコマが落ちる
//   （すりガラスのぼかしも切れてちらつく）。列からはみ出た分は、外側の枠（simple.vue の .timelineStage）が隠す。

type Direction = 1 | -1;

type Options = {
	motion: () => boolean;
	/** 次の TL が来る向き。1 なら右から入り、前の TL は左へ出る */
	direction: () => Direction;
	/** TL をスクロールさせている入れ物 */
	scroller: () => HTMLElement | null;
	duration?: number;
	requestFrame?: (callback: FrameRequestCallback) => number;
	cancelFrame?: (handle: number) => void;
};

type Moving = {
	element: HTMLElement;
	done: () => void;
	/** 動き出す前の横のずれ（px） */
	from: number;
	width: number;
	animation: Animation | null;
};
type Leaving = Moving & { visualTop: number };

/** MkSwiper の切り替えと同じ長さ・曲がり方。出だしと終わりがゆるく、ちかちかしない */
export const TIMELINE_SWITCH_DURATION = 300;
export const TIMELINE_SWITCH_EASING = 'cubic-bezier(0.65, 0.05, 0.36, 1)';
/** 並んで滑る前の TL と次の TL の間（px） */
export const TIMELINE_SWITCH_GAP = 24;
const SPRING_BACK_DURATION = 200;

/** 動いている途中の要素の、今の横のずれ（transform の translateX）を読む */
export function readTranslateX(element: HTMLElement): number {
	const transform = window.getComputedStyle(element).transform;
	if (!transform || transform === 'none') return 0;
	const matrix = /matrix(3d)?\(([^)]+)\)/.exec(transform);
	if (!matrix) {
		const translate = /translateX\(([-\d.]+)px\)/.exec(transform);
		return translate ? Number.parseFloat(translate[1]) : 0;
	}
	const values = matrix[2].split(',').map(value => Number.parseFloat(value));
	return (matrix[1] ? values[12] : values[4]) || 0;
}

export function createHataTimelineSwitchMotion(options: Options) {
	const duration = options.duration ?? TIMELINE_SWITCH_DURATION;
	const requestFrame = options.requestFrame ?? ((callback: FrameRequestCallback) => window.requestAnimationFrame(callback));
	const cancelFrame = options.cancelFrame ?? ((handle: number) => window.cancelAnimationFrame(handle));
	let leaving: Leaving[] = [];
	let entering: (Moving & { started: boolean }) | null = null;
	/** 指についてきている TL と、元の位置へ戻っている途中の TL */
	let dragged: { element: HTMLElement; offset: number } | null = null;
	let returning: { element: HTMLElement; animation: Animation } | null = null;
	let startFrame: number | null = null;
	let captured: { scrollTop: number } | null = null;

	const canAnimate = (element: unknown): element is HTMLElement =>
		options.motion() && element instanceof HTMLElement && typeof element.animate === 'function';
	const isHidden = (element: HTMLElement) => window.getComputedStyle(element).display === 'none';

	function mark() {
		const scroller = options.scroller();
		if (scroller) scroller.dataset.timelineSwitching = 'true';
	}

	function unmarkIfIdle() {
		if (leaving.length > 0 || entering || dragged || returning) return;
		const scroller = options.scroller();
		if (scroller) delete scroller.dataset.timelineSwitching;
	}

	function clearStyles(element: HTMLElement) {
		for (const name of ['position', 'top', 'left', 'width', 'margin', 'transform', 'will-change', 'pointer-events']) element.style.removeProperty(name);
	}

	function slide(element: HTMLElement, from: number, to: number, length: number, easing: string, onFinish: () => void): Animation | null {
		let animation: Animation;
		try {
			animation = element.animate([
				{ transform: `translateX(${from}px)` },
				{ transform: `translateX(${to}px)` },
			], { duration: length, easing, fill: 'forwards' });
		} catch {
			onFinish();
			return null;
		}
		// 途中で止めた（cancel した）動きの finished は reject されるので、片付けは止めた側が行う
		animation.finished.then(onFinish, () => {});
		return animation;
	}

	/** 指で引いた分・戻っている途中の分のずれを受け取り、その TL から手を離す */
	function takeOffset(element: HTMLElement): number {
		if (dragged?.element === element) {
			const offset = dragged.offset;
			dragged = null;
			return offset;
		}
		if (returning?.element === element) {
			const offset = readTranslateX(element);
			returning.animation.cancel();
			returning = null;
			return offset;
		}
		return 0;
	}

	/** 前の TL を、見えていた高さのまま浮かせる。固定の投稿欄の出入りで枠の位置が変わっても、ずれない */
	function pin(item: Leaving) {
		const stageTop = item.element.parentElement?.getBoundingClientRect().top ?? 0;
		item.element.style.top = `${item.visualTop - stageTop}px`;
	}

	function finishLeaving(item: Leaving) {
		leaving = leaving.filter(other => other !== item);
		// 先に隠して（外して）から片付ける。逆にすると、元の位置に一瞬だけ戻って見える
		item.done();
		item.animation?.cancel();
		clearStyles(item.element);
		unmarkIfIdle();
	}

	function start() {
		startFrame = null;
		const direction = options.direction();
		for (const item of leaving) {
			if (item.animation) continue;
			pin(item);
			item.animation = slide(item.element, item.from, -direction * (item.width + TIMELINE_SWITCH_GAP), duration, TIMELINE_SWITCH_EASING, () => finishLeaving(item));
		}
		const next = entering;
		if (!next || next.started) return;
		next.started = true;
		next.animation = slide(next.element, next.from, 0, duration, TIMELINE_SWITCH_EASING, () => {
			if (entering !== next) return;
			entering = null;
			clearStyles(next.element);
			next.animation?.cancel();
			next.done();
			unmarkIfIdle();
		});
	}

	/** 前と次の両方がそろう次の描画の直前に、一緒に動かし始める */
	function scheduleStart() {
		startFrame ??= requestFrame(start);
	}

	/** タブが替わった瞬間（画面が書き換わる前）に呼び、見えていたスクロールの位置を控える */
	function prepare() {
		const scroller = options.scroller();
		if (!scroller || !options.motion()) return;
		const current = { scrollTop: scroller.scrollTop };
		captured = current;
		requestFrame(() => { if (captured === current) captured = null; });
	}

	function onLeave(element: Element, done: () => void) {
		// 隠れている TL（CTL を見ている間の通常の TL）は、動かさずに外す
		if (!canAnimate(element) || isHidden(element)) { done(); return; }
		let from = takeOffset(element);
		if (entering?.element === element) {
			// 入ってくる途中で、また別のタブへ替えた
			const interrupted = entering;
			entering = null;
			if (!interrupted.started) {
				// まだ見せていない TL は、滑らせずにそのまま外す
				done();
				clearStyles(element);
				unmarkIfIdle();
				return;
			}
			from = readTranslateX(element);
			interrupted.animation?.cancel();
		}
		const scroller = options.scroller();
		const width = element.offsetWidth || scroller?.clientWidth || 0;
		const scrollTop = captured?.scrollTop ?? scroller?.scrollTop ?? 0;
		const stageTop = element.parentElement?.getBoundingClientRect().top ?? 0;
		const item: Leaving = { element, done, from, width, animation: null, visualTop: stageTop + (scroller?.scrollTop ?? 0) - scrollTop };
		mark();
		// 前の TL は見えていた位置のまま浮かせ、次の TL のためにスクロールを先頭へ戻す
		element.style.position = 'absolute';
		element.style.left = '0';
		element.style.width = '100%';
		element.style.margin = '0';
		element.style.pointerEvents = 'none';
		element.style.willChange = 'transform';
		element.style.transform = `translateX(${from}px)`;
		if (scroller) scroller.scrollTop = 0;
		pin(item);
		leaving.push(item);
		scheduleStart();
	}

	function onEnter(element: Element, done: () => void) {
		if (!canAnimate(element) || isHidden(element)) { done(); return; }
		const direction = options.direction();
		const returned = leaving.find(item => item.element === element);
		let from: number;
		if (returned) {
			// 出ていく途中の TL へ戻った（CTL は同じ入れ物を使い回す）。今の位置から引き返す
			from = readTranslateX(element);
			leaving = leaving.filter(item => item !== returned);
			returned.animation?.cancel();
			clearStyles(element);
		} else {
			const previous = leaving.at(-1);
			const width = element.offsetWidth || previous?.width || options.scroller()?.clientWidth || 0;
			// 前の TL の隣に並べる。指で引いた分だけ、次の TL も近くから入る
			from = (previous?.from ?? 0) + direction * (width + TIMELINE_SWITCH_GAP);
		}
		mark();
		element.style.willChange = 'transform';
		element.style.transform = `translateX(${from}px)`;
		entering = { element, done, from, width: element.offsetWidth, animation: null, started: false };
		scheduleStart();
	}

	/** 指についてこさせる */
	function drag(element: unknown, offset: number) {
		if (!canAnimate(element) || leaving.length > 0 || entering) return;
		if (dragged?.element !== element) {
			takeOffset(element);
			mark();
			element.style.willChange = 'transform';
		}
		dragged = { element, offset };
		element.style.transform = `translateX(${offset}px)`;
	}

	/** 指を離した。同じ回にタブが替わって onLeave が受け取っていなければ、次の描画で元の位置へ戻し始める */
	function release() {
		const item = dragged;
		if (!item) return;
		requestFrame(() => {
			if (dragged !== item) return;
			dragged = null;
			const finish = () => {
				if (returning?.element !== item.element) return;
				clearStyles(item.element);
				returning.animation.cancel();
				returning = null;
				unmarkIfIdle();
			};
			const animation = item.offset === 0 ? null : slide(item.element, item.offset, 0, SPRING_BACK_DURATION, 'ease-out', finish);
			if (animation) {
				returning = { element: item.element, animation };
			} else {
				clearStyles(item.element);
				unmarkIfIdle();
			}
		});
	}

	/** 指で引いた分を、ほかの動き（ハイライトの出入り）へ引き渡す */
	function handOver(): number {
		const element = dragged?.element ?? returning?.element;
		if (!element) return 0;
		const offset = takeOffset(element);
		clearStyles(element);
		unmarkIfIdle();
		return offset;
	}

	/** 画面を離れるときに、動きを止めて片付ける */
	function dispose() {
		if (startFrame != null) cancelFrame(startFrame);
		startFrame = null;
		handOver();
		for (const item of [...leaving]) finishLeaving(item);
		if (entering) {
			const item = entering;
			entering = null;
			item.animation?.cancel();
			clearStyles(item.element);
			item.done();
		}
		unmarkIfIdle();
	}

	return { prepare, onLeave, onEnter, drag, release, handOver, dispose };
}
