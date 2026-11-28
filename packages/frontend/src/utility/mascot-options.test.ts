/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): 新しい項目の正規化。無い・不正 → 今と同じ動きの既定値。

import { describe, expect, test } from 'vitest';
import { DECO_LIMITS, DEFAULT_BUBBLE_STYLE, DEFAULT_DECO_PLACEMENT, MAX_MASCOT_PUPILS, copyPupil, eyePupils, isLegacyBubble, isPupilEye, normalizeBubbleStyle, normalizeEye, normalizePostFormDeco, pupilGaze } from './mascot-options.js';
import type { MascotPupil, MascotPupilEye } from './mascot-options.js';
import { normalizeMascotBubbleShape } from './mascot-bubble.js';

describe('bubble style', () => {
	test('the default is the look the mascot has today', () => {
		expect(DEFAULT_BUBBLE_STYLE).toEqual({ borderWidth: 1, borderColor: null, bgColor: null, shadow: true, enter: 'none', exit: 'none', speed: 'normal' });
	});

	test.each([undefined, null, 'x', 3, []])('reads %s as the default', value => {
		expect(normalizeBubbleStyle(value)).toEqual(DEFAULT_BUBBLE_STYLE);
	});

	test('clamps and drops what it does not understand', () => {
		expect(normalizeBubbleStyle({ borderWidth: 9, borderColor: 'red', bgColor: '#FFF', shadow: false, enter: 'zoom', exit: 'float', speed: 'warp' }))
			.toEqual({ borderWidth: 4, borderColor: null, bgColor: '#FFF', shadow: false, enter: 'none', exit: 'float', speed: 'normal' });
	});

	test('returns a fresh object so editing it never changes the default', () => {
		const style = normalizeBubbleStyle(null);
		style.borderWidth = 3;
		expect(DEFAULT_BUBBLE_STYLE.borderWidth).toBe(1);
	});
});

describe('bubble shape', () => {
	test.each(['round', 'oval', 'square', 'cloud', 'burst', 'wavy'])('keeps %s', shape => {
		expect(normalizeMascotBubbleShape(shape)).toBe(shape);
	});

	test.each(['star', undefined, null, 1])('reads %s as round', value => {
		expect(normalizeMascotBubbleShape(value)).toBe('round');
	});

	test('only the default round bubble keeps the CSS drawing used today', () => {
		expect(isLegacyBubble('round', DEFAULT_BUBBLE_STYLE)).toBe(true);
		expect(isLegacyBubble('round', { ...DEFAULT_BUBBLE_STYLE, borderColor: '#000', bgColor: '#fff', enter: 'pop' })).toBe(true);
		expect(isLegacyBubble('round', { ...DEFAULT_BUBBLE_STYLE, borderWidth: 2 })).toBe(false);
		expect(isLegacyBubble('cloud', DEFAULT_BUBBLE_STYLE)).toBe(false);
	});
});

describe('eye', () => {
	test.each([undefined, null, {}, { order: 'back' }, { url: '', driveFileId: '' }])('has no eye without an image: %s', value => {
		expect(normalizeEye(value)).toBeNull();
	});

	test('fills the defaults and clamps the range', () => {
		expect(normalizeEye({ url: '/files/eye.png', rangeX: 1, rangeY: -1 })).toEqual({
			url: '/files/eye.png', driveFileId: null, order: 'front', rangeX: 0.15, rangeY: 0, cx: 0.5, cy: 0.44, smooth: 0.5,
		});
	});

	test('keeps a valid eye as it is', () => {
		const eye = { url: null, driveFileId: 'f', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.4, cy: 0.45, smooth: 0.8 };
		expect(normalizeEye(eye)).toEqual(eye);
	});
});

describe('post form decoration', () => {
	test('places it above the post button by default', () => {
		expect(DEFAULT_DECO_PLACEMENT).toEqual({
			pc: { x: -2, y: 8, size: 84, layer: 'front', flip: false },
			sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false },
		});
		expect(DECO_LIMITS).toEqual({
			pc: { x: [-32, 520], y: [-20, 70], size: [40, 160] },
			sp: { x: [-16, 260], y: [-20, 50], size: [32, 100] },
		});
	});

	test.each([undefined, null, { enter: 'pop' }])('has no decoration without an image: %s', value => {
		expect(normalizePostFormDeco(value)).toBeNull();
	});

	test('fills missing placements and clamps them to each device', () => {
		expect(normalizePostFormDeco({ driveFileId: 'f', pc: { size: 1, x: 9999, layer: 'back' } })).toEqual({
			url: null, driveFileId: 'f', enter: 'peek',
			pc: { x: 520, y: 8, size: 40, layer: 'front', flip: false },
			sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false },
		});
	});

	test('reads an unknown motion as no motion', () => {
		expect(normalizePostFormDeco({ url: '/files/d.png', enter: 'zoom' })?.enter).toBe('none');
	});

	test('the placements it returns are not the shared defaults', () => {
		const deco = normalizePostFormDeco({ url: '/files/d.png' })!;
		deco.pc.x = 100;
		expect(DEFAULT_DECO_PLACEMENT.pc.x).toBe(-2);
	});
});

// 旗鯖fork(マスコットの瞳を増やす): 瞳ごとに位置・大きさ・可動域を持つ新しい形。今の1枚重ねの形はそのまま読む。
describe('pupils', () => {
	const pupil = (extra: Partial<MascotPupil> = {}): MascotPupil => ({ url: '/files/p.png', driveFileId: 'p', x: 0.4, y: 0.45, size: 0.12, flip: false, order: 'front', rangeX: 0.03, rangeY: 0.02, smooth: 0.4, gx: null, gy: null, ...extra });

	test('the legacy single layer eye keeps its old shape', () => {
		const eye = { url: null, driveFileId: 'f', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.4, cy: 0.45, smooth: 0.8 };
		expect(normalizeEye(eye)).toEqual(eye);
		expect(isPupilEye(normalizeEye(eye))).toBe(false);
	});

	test('a pupils eye keeps each pupil and clamps its values', () => {
		expect(normalizeEye({ pupils: [pupil(), pupil({ x: 2, y: -1, size: 5, flip: true, order: 'back', rangeX: 1, rangeY: -1, smooth: 3, gx: 0.5, gy: 0.4 })] })).toEqual({
			pupils: [pupil(), pupil({ x: 1, y: 0, size: 1, flip: true, order: 'back', rangeX: 0.15, rangeY: 0, smooth: 1, gx: 0.5, gy: 0.4 })],
		});
	});

	test('fills defaults for a new pupil and drops pupils without an image', () => {
		expect(normalizeEye({ pupils: [{ url: '/files/p.png' }, { x: 0.3 }, null] })).toEqual({
			pupils: [{ url: '/files/p.png', driveFileId: null, x: 0.42, y: 0.44, size: 0.14, flip: false, order: 'front', rangeX: 0.035, rangeY: 0.03, smooth: 0.5, gx: null, gy: null }],
		});
	});

	test(`keeps at most ${MAX_MASCOT_PUPILS} pupils, and no pupils means no eye`, () => {
		expect(MAX_MASCOT_PUPILS).toBe(4);
		expect((normalizeEye({ pupils: Array.from({ length: 6 }, () => pupil()) }) as MascotPupilEye).pupils).toHaveLength(4);
		expect(normalizeEye({ pupils: [] })).toBeNull();
		expect(normalizeEye({ pupils: [{ x: 0.3 }] })).toBeNull();
	});

	test('a legacy eye becomes one full size pupil at the center that looks from the old center', () => {
		const eye = normalizeEye({ url: '/files/eye.png', driveFileId: 'e', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.48, cy: 0.4, smooth: 0.7 });
		expect(eyePupils(eye)).toEqual([{ url: '/files/eye.png', driveFileId: 'e', x: 0.5, y: 0.5, size: 1, flip: false, order: 'back', rangeX: 0.05, rangeY: 0.04, smooth: 0.7, gx: 0.48, gy: 0.4 }]);
		expect(eyePupils(null)).toEqual([]);
	});

	test('a pupil looks from the old center when it has one, otherwise from its own center', () => {
		expect(pupilGaze(pupil({ gx: 0.5, gy: 0.4 }))).toEqual({ cx: 0.5, cy: 0.4 });
		expect(pupilGaze(pupil())).toEqual({ cx: 0.4, cy: 0.45 });
	});

	// 旗鯖fork(マスコットの瞳の編集を落ち着かせる): 重なるとつかめないので、瞳1つ分(最低 0.08)ずらして隣に並べる
	test('a plain copy sits next to the original with the same look', () => {
		expect(copyPupil(pupil({ gx: 0.5, gy: 0.4 }), false)).toEqual(pupil({ x: 0.52 }));
		expect(copyPupil(pupil({ size: 0.04 }), false).x).toBe(0.48);
		expect(copyPupil(pupil({ x: 0.97 }), false).x).toBe(1);
	});

	test('a mirrored copy sits on the other side of the center and flips', () => {
		expect(copyPupil(pupil({ gx: 0.5, gy: 0.4 }), true)).toEqual(pupil({ x: 0.6, flip: true }));
		expect(copyPupil(pupil({ flip: true }), true).flip).toBe(false);
		// 真ん中にある瞳を反転コピーしても重ならないよう、瞳1つ分ずらす
		expect(copyPupil(pupil({ x: 0.5 }), true).x).toBe(0.62);
		expect(copyPupil(pupil({ x: 0.46 }), true).x).toBe(0.58);
	});
});
