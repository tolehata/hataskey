/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI のタイムラインのタブを替えたとき、前の TL と次の TL を重ねて同時に横へ滑らせる（Transition の JS フック）。
// - 前の TL は、見えていた位置のまま浮かせて（position:absolute）残し、スクロールは次の TL のために先頭へ戻す。
// - 次の TL は横に控えさせ、読み込み中の表示が消えるまで（長くても maxWait まで）待ってから、両方を一緒に滑らせる。
// - 動きは TL の列の中だけに見せる（clip-path）。PC の広い画面でも、列の外の余白を TL が横切らない。

import { HATA_TOP_TAB_DURATION, HATA_TOP_TAB_EASING } from '@/utility/hata-top-tab-motion.js';

type Direction = 1 | -1;

type Options = {
	motion: () => boolean;
	/** 次の TL が来る向き。1 なら右から入り、前の TL は左へ出る */
	direction: () => Direction;
	/** TL をスクロールさせている入れ物（前の TL を浮かせる基準） */
	scroller: () => HTMLElement | null;
	/** 次の TL の中身が見せられる状態か（読み込み中の表示が消えたか） */
	isReady?: (element: HTMLElement) => boolean;
	duration?: number;
	maxWait?: number;
	now?: () => number;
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

/** 列の外にはみ出た分を隠す。offset だけ横にずれた要素の、元の列に重なる所だけを見せる */
export function timelineSwitchClip(offset: number): string {
	return `inset(0px ${Math.max(0, offset)}px 0px ${Math.max(0, -offset)}px)`;
}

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
	const duration = options.duration ?? HATA_TOP_TAB_DURATION;
	const maxWait = options.maxWait ?? 450;
	const now = options.now ?? (() => performance.now());
	const requestFrame = options.requestFrame ?? ((callback: FrameRequestCallback) => window.requestAnimationFrame(callback));
	const cancelFrame = options.cancelFrame ?? ((handle: number) => window.cancelAnimationFrame(handle));
	const isReady = options.isReady ?? (() => true);
	let leaving: Moving[] = [];
	let entering: (Moving & { started: boolean; waitingSince: number }) | null = null;
	let waitFrame: number | null = null;
	let direction: Direction = 1;

	const canAnimate = (element: Element): element is HTMLElement =>
		options.motion() && element instanceof HTMLElement && typeof element.animate === 'function';

	function settleScroller() {
		if (leaving.length > 0 || entering) return;
		const scroller = options.scroller();
		if (scroller) delete scroller.dataset.timelineSwitching;
	}

	function clearStyles(element: HTMLElement) {
		for (const name of ['position', 'top', 'left', 'width', 'margin', 'transform', 'clip-path', 'pointer-events', 'z-index']) element.style.removeProperty(name);
	}

	function stopWaiting() {
		if (waitFrame != null) cancelFrame(waitFrame);
		waitFrame = null;
	}

	function animate(item: Moving, to: number, onFinish: () => void) {
		try {
			item.animation = item.element.animate([
				{ transform: `translateX(${item.from}px)`, clipPath: timelineSwitchClip(item.from) },
				{ transform: `translateX(${to}px)`, clipPath: timelineSwitchClip(to) },
			], { duration, easing: HATA_TOP_TAB_EASING, fill: 'forwards' });
		} catch {
			onFinish();
			return;
		}
		const animation = item.animation;
		animation.finished.then(() => { if (item.animation === animation) onFinish(); }, () => {});
	}

	function finishLeaving(item: Moving) {
		leaving = leaving.filter(other => other !== item);
		item.done();
		settleScroller();
	}

	/** 待っている前の TL と、控えている次の TL を、一緒に滑らせる */
	function start() {
		stopWaiting();
		for (const item of leaving) {
			if (item.animation) continue;
			animate(item, -direction * item.width, () => finishLeaving(item));
		}
		const next = entering;
		if (!next || next.started) return;
		next.started = true;
		animate(next, 0, () => {
			if (entering !== next) return;
			entering = null;
			next.animation?.cancel();
			clearStyles(next.element);
			next.done();
			settleScroller();
		});
	}

	function waitUntilReady() {
		stopWaiting();
		const check = () => {
			waitFrame = null;
			const next = entering;
			if (!next || next.started) return;
			if (isReady(next.element) || now() - next.waitingSince >= maxWait) { start(); return; }
			waitFrame = requestFrame(check);
		};
		// 次の TL が「読み込み中」を描くのは、差し込まれた次の描画から。1 フレーム置いてから見る
		waitFrame = requestFrame(check);
	}

	function onLeave(element: Element, done: () => void) {
		if (!canAnimate(element)) { done(); return; }
		direction = options.direction();
		let from = 0;
		if (entering?.element === element) {
			// 入ってくる途中で、また別のタブへ替えた
			const interrupted = entering;
			entering = null;
			stopWaiting();
			if (!interrupted.started) {
				// まだ見せていない TL は、滑らせずにそのまま外す
				clearStyles(element);
				done();
				settleScroller();
				return;
			}
			from = readTranslateX(element);
			interrupted.animation?.cancel();
			interrupted.animation = null;
		}
		const scroller = options.scroller();
		const scrollTop = scroller?.scrollTop ?? 0;
		const width = element.offsetWidth || scroller?.clientWidth || 0;
		const top = element.offsetTop - scrollTop;
		const left = element.offsetLeft;
		// 前の TL は見えていた位置のまま浮かせ、次の TL のためにスクロールを先頭へ戻す
		element.style.position = 'absolute';
		element.style.top = `${top}px`;
		element.style.left = `${left}px`;
		element.style.width = `${width}px`;
		element.style.margin = '0';
		element.style.pointerEvents = 'none';
		element.style.transform = `translateX(${from}px)`;
		element.style.clipPath = timelineSwitchClip(from);
		if (scroller) {
			scroller.dataset.timelineSwitching = 'true';
			scroller.scrollTop = 0;
		}
		leaving.push({ element, done, from, width, animation: null });
		// 次の TL が来ない（同じ入れ物のまま消えた）ときも、前の TL だけは滑らせて外す
		requestFrame(() => { if (!entering) start(); });
	}

	function onEnter(element: Element, done: () => void) {
		if (!canAnimate(element)) { done(); return; }
		direction = options.direction();
		const scroller = options.scroller();
		const width = element.offsetWidth || leaving.at(-1)?.width || scroller?.clientWidth || 0;
		const from = direction * width;
		element.style.transform = `translateX(${from}px)`;
		element.style.clipPath = timelineSwitchClip(from);
		if (scroller) scroller.dataset.timelineSwitching = 'true';
		entering = { element, done, from, width, animation: null, started: false, waitingSince: now() };
		waitUntilReady();
	}

	/** 画面を離れるときに、動きを止めて片付ける */
	function dispose() {
		stopWaiting();
		for (const item of leaving) { item.animation?.cancel(); item.done(); }
		leaving = [];
		if (entering) {
			entering.animation?.cancel();
			clearStyles(entering.element);
			entering.done();
			entering = null;
		}
		settleScroller();
	}

	return { onLeave, onEnter, dispose };
}
