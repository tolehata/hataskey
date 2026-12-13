/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { getHTMLElementOrNull } from '@/utility/get-dom-node-or-null.js';

type FocusTrapOptions = {
	// 旗鯖fork: Hataskey の部品は zIndex を渡さずに呼ぶので、省いたときは計算済みのスタイルから読む
	zIndex?: number;
	hasInteractionWithOtherFocusTrappedEls?: boolean;
};

const focusTrapElements = new Map<HTMLElement, number>();
const ignoreElements = [
	'script',
	'style',
];

function containsFocusTrappedElements(el: HTMLElement): boolean {
	return Array.from(focusTrapElements.keys()).some((focusTrapElement) => {
		return el.contains(focusTrapElement);
	});
}

function getZIndex(el: HTMLElement): number {
	const zIndex = parseInt(window.getComputedStyle(el).zIndex || '0', 10);
	if (isNaN(zIndex)) {
		return 0;
	}
	return zIndex;
}

function getHighestZIndexElement(): { el: HTMLElement; zIndex: number; } | null {
	let highestZIndexElement: HTMLElement | null = null;
	let highestZIndex = -Infinity;

	focusTrapElements.forEach((zIndex, el) => {
		if (zIndex > highestZIndex) {
			highestZIndex = zIndex;
			highestZIndexElement = el;
		}
	});

	return highestZIndexElement == null ? null : {
		el: highestZIndexElement,
		zIndex: highestZIndex,
	};
}

/** Teleported decorations must follow the modal boundary of their source. */
export function isOutsideActiveFocusTrap(element: HTMLElement): boolean {
	const active = getHighestZIndexElement();
	return active != null && !active.el.contains(element);
}

function releaseFocusTrap(el: HTMLElement, parent = false): void {
	// An embedded prompt must release only its own registration. Ancestors may
	// still be open dialogs, even though their siblings also need recalculating.
	if (!parent) focusTrapElements.delete(el);
	if (el.inert === true) {
		el.inert = false;
	}

	const parentEl = el.parentElement;
	if (parentEl != null && el !== window.document.body) {
		const highestZIndexElement = getHighestZIndexElement();

		parentEl.childNodes.forEach((siblingNode) => {
			const siblingEl = getHTMLElementOrNull(siblingNode);
			if (!siblingEl) return;
			// Only siblings along the active modal's ancestor path need blocking.
			// Below another dialog, clear the old child trap's inert state and let
			// that dialog's outer ancestor block it while a higher modal is open.
			siblingEl.inert = highestZIndexElement != null &&
				parentEl !== highestZIndexElement.el &&
				parentEl.contains(highestZIndexElement.el) &&
				siblingEl !== highestZIndexElement.el &&
				!siblingEl.contains(highestZIndexElement.el) &&
				!ignoreElements.includes(siblingEl.tagName.toLowerCase());
		});
		releaseFocusTrap(parentEl, true);
	}
}

function applyFocusTrap(el: HTMLElement, hasInteractionWithOtherFocusTrappedEls: boolean): void {
	if (el.inert === true) {
		el.inert = false;
	}

	if (el.parentElement != null && el !== window.document.body) {
		el.parentElement.childNodes.forEach((siblingNode) => {
			const siblingEl = getHTMLElementOrNull(siblingNode);
			if (!siblingEl) return;
			if (
				siblingEl !== el && (!hasInteractionWithOtherFocusTrappedEls || (!focusTrapElements.has(siblingEl) && !containsFocusTrappedElements(siblingEl))) &&
				!ignoreElements.includes(siblingEl.tagName.toLowerCase())
			) {
				siblingEl.inert = true;
			}
		});
		applyFocusTrap(el.parentElement, hasInteractionWithOtherFocusTrappedEls);
	}
}

// 旗鯖fork: 以前の呼び方（第 2 引数が hasInteractionWithOtherFocusTrappedEls の真偽値、または省略）も受ける
export function focusTrap(el: HTMLElement, options: FocusTrapOptions | boolean = {}): { release: () => void; } {
	const { zIndex: givenZIndex, hasInteractionWithOtherFocusTrappedEls = false } = typeof options === 'boolean' ? { hasInteractionWithOtherFocusTrappedEls: options } : options;
	const zIndex = givenZIndex ?? getZIndex(el);
	const highestZIndexElement = getHighestZIndexElement();

	if (highestZIndexElement != null && zIndex < highestZIndexElement.zIndex) {
		// Keep the lower layer registered so it can become active when the higher layer is released.
		focusTrapElements.set(el, zIndex);
		applyFocusTrap(highestZIndexElement.el, hasInteractionWithOtherFocusTrappedEls);
	} else {
		applyFocusTrap(el, hasInteractionWithOtherFocusTrappedEls);
		focusTrapElements.set(el, zIndex);
	}

	return {
		release: () => {
			releaseFocusTrap(el);
		},
	};
}
