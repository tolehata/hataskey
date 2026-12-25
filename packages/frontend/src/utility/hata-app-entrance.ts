/* SPDX-License-Identifier: AGPL-3.0-only */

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
