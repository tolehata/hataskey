/* SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export function createMascotMinimizeMotion() {
	let running: { element: HTMLElement; finish: () => void } | null = null;
	let capturedOpacity = 1;

	function cancel() {
		running?.finish();
	}

	function capture(source: HTMLImageElement | null, opacity = 1): DOMRect | undefined {
		const rect = (running?.element ?? source)?.getBoundingClientRect();
		const currentOpacity = running ? Number.parseFloat(window.getComputedStyle(running.element).opacity) : opacity;
		capturedOpacity = Number.isFinite(currentOpacity) ? currentOpacity : opacity;
		cancel();
		return rect;
	}

	function play(from: DOMRect | undefined, image: HTMLImageElement, hide: HTMLElement, flip: boolean, opacity = 1) {
		cancel();
		const to = image.getBoundingClientRect();
		if (!from || from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0 || typeof image.animate !== 'function') return;

		const element = window.document.createElement('div');
		element.setAttribute('data-mascot-transition', '');
		element.setAttribute('aria-hidden', 'true');
		Object.assign(element.style, {
			position: 'fixed', left: `${to.left}px`, top: `${to.top}px`,
			width: `${to.width}px`, height: `${to.height}px`, zIndex: '2101',
			pointerEvents: 'none', transformOrigin: '0 0',
		});
		const movingImage = window.document.createElement('img');
		movingImage.src = image.src;
		movingImage.alt = '';
		Object.assign(movingImage.style, {
			display: 'block', width: '100%', height: '100%', objectFit: 'contain',
			transform: flip ? 'scaleX(-1)' : '',
		});
		element.append(movingImage);
		window.document.body.append(element);
		const visibility = hide.style.visibility;
		hide.style.visibility = 'hidden';
		let animation: Animation | undefined;
		const current = { element, finish: () => {
			if (running !== current) return;
			running = null;
			hide.style.visibility = visibility;
			element.remove();
			animation?.cancel();
		} };
		running = current;
		try {
			// Animate the frame dimensions instead of stretching its bitmap: contain
			// preserves the drawing's proportions even when the button is square.
			animation = element.animate([
				{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, width: `${from.width}px`, height: `${from.height}px`, opacity: capturedOpacity },
				{ transform: 'translate(0, 0)', width: `${to.width}px`, height: `${to.height}px`, opacity },
			], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' });
			void animation.finished.then(current.finish, current.finish);
		} catch {
			current.finish();
		}
	}

	return { capture, play, cancel };
}
