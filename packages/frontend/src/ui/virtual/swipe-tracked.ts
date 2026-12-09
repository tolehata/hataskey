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

type ListenerArgs = [type: string, fn: EventListenerOrEventListenerObject, options: boolean | AddEventListenerOptions | undefined];
type GlobalTarget = {
	addEventListener(type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
	removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void;
};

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
		return {
			swipe,
			/** 付けた受け手を外す（2 回呼んでもよい） */
			detach() {
				for (const [type, fn, options] of added.splice(0)) target.removeEventListener(type, fn, options);
			},
		};
	} finally {
		if (own) Object.defineProperty(target, 'addEventListener', own);
		else delete (target as Partial<GlobalTarget>).addEventListener;
	}
}
