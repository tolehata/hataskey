/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const requestIdleCallback: typeof globalThis.requestIdleCallback = globalThis.requestIdleCallback ?? ((callback) => {
	const start = performance.now();
	const timeoutId = window.setTimeout(() => {
		callback({
			didTimeout: false, // polyfill でタイムアウト発火することはない
			timeRemaining() {
				const diff = performance.now() - start;
				return Math.max(0, 50 - diff); // <https://www.w3.org/TR/requestidlecallback/#idle-periods>
			},
		});
	});
	return timeoutId;
});
const cancelIdleCallback: typeof globalThis.cancelIdleCallback = globalThis.cancelIdleCallback ?? ((timeoutId) => {
	window.clearTimeout(timeoutId);
});

export class IdlingRenderScheduler {
	#renderers: Set<FrameRequestCallback>;
	#rafId: number;
	#ricId: number | null;

	constructor() {
		this.#renderers = new Set();
		this.#rafId = 0;
		this.#ricId = null;
	}

	#schedule(deadline: IdleDeadline): void {
		if (deadline.timeRemaining()) {
			this.#rafId = requestAnimationFrame((time) => {
				for (const renderer of this.#renderers) {
					renderer(time);
				}
			});
		}
		this.#ricId = requestIdleCallback((arg) => this.#schedule(arg));
	}

	add(renderer: FrameRequestCallback): void {
		this.#renderers.add(renderer);
		// 旗鯖fork: 描く物がある間だけ輪を回す
		this.#ricId ??= requestIdleCallback((deadline) => this.#schedule(deadline));
	}

	delete(renderer: FrameRequestCallback): void {
		this.#renderers.delete(renderer);
		if (this.#renderers.size === 0) this.dispose(); // 旗鯖fork: 描く物が無くなったら輪を止める
	}

	dispose(): void {
		this.#renderers.clear();
		cancelAnimationFrame(this.#rafId);
		if (this.#ricId != null) cancelIdleCallback(this.#ricId);
		this.#ricId = null;
	}
}

export const defaultIdlingRenderScheduler = new IdlingRenderScheduler();
