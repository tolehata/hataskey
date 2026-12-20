/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// なぞりの受け手を、片付けのときに外せるように付ける（world.js が使う）。
// world/swipe.js の attachSwipe は外す口を持たない（移したファイルの中身は変えない決まり）。そこで、付ける間だけ
// 大域の addEventListener を包んで、付けた受け手を控えておく。包むのは attachSwipe を呼ぶ間だけで、終わったら元どおりにする。
// 元どおりとは、前に自分の持ち物（own）の addEventListener がなければ消すこと。ブラウザでは addEventListener は
// EventTarget.prototype にあり、window の持ち物にはない。持ち物を残すと、あとから prototype を包む仕組み
// （@sentry/vue など）が window に付く受け手を包めなくなる。前に持ち物があれば（試しの環境など）、その形のまま戻す。

import { attachSwipe } from './world/swipe.js';
import { blocksTimelineTabGesture, createTimelineTabGestures } from '@/utility/timeline-tab-gestures.js';

type ListenerArgs = [type: string, fn: EventListenerOrEventListenerObject, options: boolean | AddEventListenerOptions | undefined];
type GlobalTarget = {
	addEventListener(type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
	removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void;
};

// ページの中の横スクロールは通常 UI と同じ判定。UI V の手前のパネルやモーダルにも渡す。
const WHEEL_IGNORE = '[data-swipe-ignore], [data-modal-content], [data-modal-backdrop], [role="dialog"]:not(.swipe-tip), [role="menu"], .cap.open, .lc-cap.open, .nc-picker, .add-scrim, .sm-scrim';

function wheelBelongsToPanel(event: WheelEvent): boolean {
	const path = event.composedPath();
	if (path.some(node => node instanceof Element && node.matches(WHEEL_IGNORE))) return true;
	// window からは Shadow DOM 内の入力欄や横スクロール領域がホストに見える。
	if (path[0] !== event.target && blocksTimelineTabGesture(path[0], null)) return true;
	return Array.from(window.document.querySelectorAll('[aria-modal="true"]')).some(el => el.getClientRects().length > 0);
}

export function attachSwipeTracked(opts: Parameters<typeof attachSwipe>[0]) {
	const target = globalThis as unknown as GlobalTarget;
	const added: ListenerArgs[] = [];
	const own = Object.getOwnPropertyDescriptor(target, 'addEventListener');
	const real = target.addEventListener;
	Object.defineProperty(target, 'addEventListener', {
		configurable: true,
		enumerable: false,
		writable: true,
		value(type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
			if (fn) added.push([type, fn, options]);
			return real.call(target, type, fn, options);
		},
	});
	try {
		const swipe = attachSwipe(opts);
		// トラックパッドは通常 UI と同じ距離で一度だけ送る。輪のつなぎ目・動きを減らす設定は矢印キーと同じ。
		const trackpad = createTimelineTabGestures({
			root: () => window.document.documentElement,
			enabled: () => !swipe.swiping && !opts.blocked?.(),
			canMove: () => opts.pager.pageCount !== 1,
			move: direction => {
				opts.pager.step(direction);
				opts.onPage?.(opts.pager.targetPage);
			},
		});
		addEventListener('wheel', event => {
			if (event.defaultPrevented || event.buttons || event.altKey || event.shiftKey) return;
			if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.4 || wheelBelongsToPanel(event)) return;
			trackpad.wheel(event);
		}, { passive: false });
		return {
			swipe,
			/** 付けた受け手を外す（2 回呼んでもよい） */
			detach() {
				trackpad.destroy();
				for (const [type, fn, options] of added.splice(0)) target.removeEventListener(type, fn, options);
			},
		};
	} finally {
		if (own) Object.defineProperty(target, 'addEventListener', own);
		else delete (target as Partial<GlobalTarget>).addEventListener;
	}
}
