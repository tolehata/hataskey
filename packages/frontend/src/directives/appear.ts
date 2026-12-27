/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { throttle } from 'throttle-debounce';
import type { Directive } from 'vue';
import type { Awaitable } from '@/types/misc.js';
import { getScrollContainer } from '@@/js/scroll.js';

type Watching = {
	observer: IntersectionObserver;
	/** 旗鯖fork: v-appear:ahead で、最初のスクロールのあとに手前から見張るようになったか */
	ahead: boolean;
	stopWaiting: (() => void) | null;
};

const watchings = new WeakMap<HTMLElement, Watching>();

/** 旗鯖fork: 引数 ahead を付けると、最初にスクロールされたあとは 1 画面ぶん手前で呼ぶ。付けなければ今までどおり */
export const appearDirective = {
	mounted(src, binding) {
		const fn = binding.value;
		if (fn == null) return;

		const check = throttle<IntersectionObserverCallback>(1000, (entries) => {
			if (entries.some(entry => entry.isIntersecting)) {
				fn();
			}
		});

		// 旗鯖fork: スクロールする親を探すと style の計算が要るので、置いた直後ではなく、配置が済んだ後に来る最初の知らせの中で探す
		let prepared = binding.arg !== 'ahead';
		const prepareAhead = () => {
			prepared = true;
			const root = getScrollContainer(src);
			const scroller = root ?? window;
			const onFirstScroll = () => {
				watching.stopWaiting = null;
				watching.observer.disconnect();
				watching.observer = new IntersectionObserver(check, { root, rootMargin: '0px 0px 100% 0px' });
				watching.observer.observe(src);
				watching.ahead = true;
			};
			scroller.addEventListener('scroll', onFirstScroll, { passive: true, once: true });
			watching.stopWaiting = () => scroller.removeEventListener('scroll', onFirstScroll);
		};

		const observer = new IntersectionObserver((entries, self) => {
			if (!prepared) prepareAhead();
			check(entries, self);
		});
		const watching: Watching = { observer, ahead: false, stopWaiting: null };
		watchings.set(src, watching);
		observer.observe(src);
	},

	beforeUnmount(src) {
		const watching = watchings.get(src);
		if (watching) {
			watching.stopWaiting?.();
			watching.observer.disconnect();
			watchings.delete(src);
		}
	},
} as Directive<HTMLElement, (() => Awaitable<void>) | null | undefined>;

/**
 * 旗鯖fork: 手前から見張っている要素を、もう一度調べる。
 * 続きを足しても余白の中に残っていると、交差の知らせが来ないため。ahead でなければ何もしない
 */
export function recheckAppear(src: HTMLElement): void {
	const watching = watchings.get(src);
	if (!watching?.ahead) return;
	watching.observer.unobserve(src);
	watching.observer.observe(src);
}
