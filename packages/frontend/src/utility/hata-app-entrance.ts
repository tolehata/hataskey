/* SPDX-License-Identifier: AGPL-3.0-only */
import { watch } from 'vue';
import { prefer } from '@/preferences.js';

/** The login preview's soft entrance, applied to individual app surfaces. */
export function hataAppEntranceEffect(bounds: Pick<DOMRect, 'left' | 'width'>, rect: Pick<DOMRect, 'left' | 'width'>, index: number) {
	const offset = bounds.width > 0 ? (rect.left + rect.width / 2 - bounds.left - bounds.width / 2) / bounds.width : 0;
	const x = Math.abs(offset) > .12 ? Math.sign(offset) * 24 : 0;
	const y = x ? 6 : index === 0 ? -14 : 18;
	return {
		frames: [{ opacity: 0, transform: `translate(${x}px,${y}px)` }, { opacity: 1, transform: 'none' }] as Keyframe[],
		options: { duration: 560, delay: 60 + Math.min(index, 10) * 45, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' } as KeyframeAnimationOptions,
	};
}

/** One entrance per tab visit; API refreshes and cached-pane activation keep the final state. */
export function createHataAppEntrance(container: HTMLElement) {
	const document = container.ownerDocument;
	const view = document.defaultView ?? window;
	const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
	const selector = '[data-hata-app-entrance], [data-hatafeed-home-panel]';
	const animations = new Set<Animation>();
	let disposed = false;
	let key: string | null = null;
	let ready = false;
	let active = false;
	let entered = false;
	const contentObserver = new view.MutationObserver(() => play());

	function finish() {
		for (const animation of animations) animation.cancel();
		animations.clear();
	}

	function play() {
		if (disposed || entered || key == null || !active || !ready || document.hidden || !container.isConnected) return;
		if (!prefer.r.animation.value || reduced.matches) { entered = true; contentObserver.disconnect(); finish(); return; }
		const bounds = container.getBoundingClientRect();
		if (!bounds.width) return;
		const candidates = Array.from(container.querySelectorAll<HTMLElement>(selector))
			.filter(node => !node.closest('[hidden], [inert], [aria-hidden="true"]') && !node.parentElement?.closest(selector));
		if (!candidates.length) {
			// An async child can commit after the parent's readiness update. Stop
			// observing as soon as that visit has real surfaces; later API changes
			// must not start another entrance.
			contentObserver.observe(container, { childList: true, subtree: true });
			return;
		}
		contentObserver.disconnect();
		// Measure the entire batch before starting any effect. Never animate the
		// page wrapper or a marked surface containing a fixed-position dialog.
		const targets = candidates
			.map(node => {
				const style = view.getComputedStyle(node);
				return { node, rect: node.getBoundingClientRect(), position: style.position, transform: style.transform, opacity: style.opacity };
			})
			.filter(({ node, rect, position }) => rect.width > 0 && position !== 'fixed' && position !== 'sticky' && !node.querySelector('[role="dialog"]'))
			.filter(({ rect }) => !(rect.height > 0 && (rect.bottom <= 0 || rect.top >= view.innerHeight)))
			.sort((a, b) => Math.abs(a.rect.top - b.rect.top) > 2 ? a.rect.top - b.rect.top : a.rect.left - b.rect.left)
			.slice(0, 24);
		entered = true;
		targets.forEach(({ node, rect, transform: currentTransform, opacity: currentOpacity }, index) => {
			if (typeof node.animate !== 'function') return;
			const effect = hataAppEntranceEffect(bounds, rect, index);
			const transform = currentTransform && currentTransform !== 'none' ? currentTransform : '';
			const opacity = currentOpacity === '' ? 1 : Number(currentOpacity);
			try {
				const animation = node.animate(effect.frames.map(frame => ({
					...frame,
					opacity: Number(frame.opacity) * opacity,
					transform: frame.transform === 'none' ? transform || 'none' : `${frame.transform}${transform ? ` ${transform}` : ''}`,
				})), effect.options);
				animations.add(animation);
				void animation.finished.then(() => { animations.delete(animation); animation.cancel(); }, () => { animations.delete(animation); });
			} catch { /* The static surface remains fully usable without Web Animations. */ }
		});
	}

	function preferenceChanged() {
		if (!prefer.r.animation.value || reduced.matches || document.hidden) {
			if (!document.hidden && active && ready && key != null) entered = true;
			contentObserver.disconnect();
			finish();
		} else play();
	}

	function interrupt() { if (key != null) entered = true; contentObserver.disconnect(); finish(); }

	const stopPreference = watch(prefer.r.animation, preferenceChanged, { flush: 'sync' });
	reduced.addEventListener('change', preferenceChanged);
	document.addEventListener('visibilitychange', preferenceChanged);
	view.addEventListener('resize', interrupt);
	for (const type of ['pointerdown', 'keydown', 'focusin', 'scroll']) container.addEventListener(type, interrupt, { capture: true, passive: true });

	return {
		update(nextKey: string | null, nextReady: boolean, nextActive: boolean) {
			if (disposed) return;
			if (key !== nextKey) { contentObserver.disconnect(); finish(); entered = false; key = nextKey; }
			ready = nextReady;
			active = nextActive;
			if (!active || !ready || key == null) { contentObserver.disconnect(); finish(); } else play();
		},
		cancel() {
			if (disposed) return;
			disposed = true;
			contentObserver.disconnect();
			finish();
			stopPreference();
			reduced.removeEventListener('change', preferenceChanged);
			document.removeEventListener('visibilitychange', preferenceChanged);
			view.removeEventListener('resize', interrupt);
			for (const type of ['pointerdown', 'keydown', 'focusin', 'scroll']) container.removeEventListener(type, interrupt, true);
		},
	};
}
