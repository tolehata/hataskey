/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HATA_TOP_TAB_DURATION, HATA_TOP_TAB_EASING } from './hata-top-tab-motion.js';
import {
	HATA_NAVBAR_SINK, hataNavbarGesture, hataNavbarGestureFrames, hataNavbarIconRole, playHataNavbarIconMotion,
} from './hata-navbar-icon-motion.js';
import type { HataNavbarGesture } from './hata-navbar-icon-motion.js';

const preferences = vi.hoisted(() => ({ prefer: { s: { animation: true } } }));
vi.mock('@/preferences.js', () => preferences);

const ALL_GESTURES: HataNavbarGesture[] = [
	'home', 'globe', 'rocket', 'flame', 'book', 'sparkle', 'bell', 'search', 'list', 'antenna', 'channel',
	'menu', 'pencil', 'gear', 'apps', 'selector', 'none',
];

// transform の中の移動・回転・拡大を読み、上限を超えていないかを見る
function checkLimits(frame: Keyframe, maxRotate: number) {
	const transform = String(frame.transform ?? '');
	for (const [, values] of transform.matchAll(/translate[XY]?\(([^)]*)\)/g)) {
		for (const value of values.split(',')) expect(Math.abs(parseFloat(value))).toBeLessThanOrEqual(2);
	}
	for (const [, value] of transform.matchAll(/rotate\(([-\d.]+)deg\)/g)) expect(Math.abs(Number(value))).toBeLessThanOrEqual(maxRotate);
	for (const [, values] of transform.matchAll(/scale[XY]?\(([^)]*)\)/g)) {
		for (const value of values.split(',')) {
			expect(Number(value)).toBeGreaterThanOrEqual(.9);
			expect(Number(value)).toBeLessThanOrEqual(1.1);
		}
	}
	expect(transform).not.toMatch(/rotate[XYZ]\(|perspective/);
}

function isIdentity(frame: Keyframe) {
	const transform = String(frame.transform ?? 'none');
	return transform === 'none' || /^(?:(?:translate[XY]?\(0(?:px)?(?:, ?0(?:px)?)?\)|rotate\(0(?:deg)?\)|scale[XY]?\(1\))\s*)+$/.test(transform);
}

type Recorded = { element: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> };
let recorded: Recorded[] = [];
let reducedMotion = false;

beforeEach(() => {
	recorded = [];
	reducedMotion = false;
	preferences.prefer.s.animation = true;
	window.matchMedia = vi.fn(() => ({ matches: reducedMotion })) as unknown as typeof window.matchMedia;
	Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
		const entry = { element: this, frames, options, cancel: vi.fn() };
		recorded.push(entry);
		return { cancel: entry.cancel, finished: Promise.resolve() } as unknown as Animation;
	});
	Element.prototype.getAnimations = vi.fn(function (this: Element) {
		return recorded.filter(entry => entry.element === this) as unknown as Animation[];
	});
});
afterEach(() => { window.document.body.replaceChildren(); });

function press(inner: string, id: string, active: boolean | null) {
	const button = window.document.createElement('button');
	button.innerHTML = inner;
	window.document.body.append(button);
	button.addEventListener('click', event => playHataNavbarIconMotion(event, id, active));
	button.click();
	return button;
}

describe('上下のナビバーのアイコンの動き', () => {
	it('ナビバーのボタンの鍵からアイコンの仕草を選ぶ', () => {
		expect(hataNavbarGesture('home')).toBe('home');
		expect(hataNavbarGesture('local')).toBe('globe');
		// 上のタブの「グローバル」の id は mixed
		expect(hataNavbarGesture('mixed')).toBe('globe');
		expect(hataNavbarGesture('timeline:concrnt')).toBe('rocket');
		expect(hataNavbarGesture('timeline:external-local')).toBe('globe');
		expect(hataNavbarGesture('social')).toBe('rocket');
		expect(hataNavbarGesture('timeline:external-home')).toBe('rocket');
		expect(hataNavbarGesture('highlights')).toBe('sparkle');
		expect(hataNavbarGesture('notifications')).toBe('bell');
		expect(hataNavbarGesture('search')).toBe('search');
		expect(hataNavbarGesture('list')).toBe('list');
		expect(hataNavbarGesture('antenna')).toBe('antenna');
		expect(hataNavbarGesture('channel')).toBe('channel');
		expect(hataNavbarGesture('layout')).toBe('menu');
		expect(hataNavbarGesture('post')).toBe('pencil');
		expect(hataNavbarGesture('settings')).toBe('gear');
		expect(hataNavbarGesture('hatagoes')).toBe('none');
		expect(hataNavbarGesture('unknown-id')).toBe('none');
	});

	it('押す前に選んでいたかで役を決める', () => {
		expect(hataNavbarIconRole(false)).toBe('select');
		expect(hataNavbarIconRole(true)).toBe('reselect');
		expect(hataNavbarIconRole(null)).toBe('action');
	});

	it('沈む動きと、どの仕草も量の上限を超えず、変形なしで始まって終わる', () => {
		for (const frame of HATA_NAVBAR_SINK) checkLimits(frame, 15);
		expect(isIdentity(HATA_NAVBAR_SINK[0])).toBe(true);
		expect(isIdentity(HATA_NAVBAR_SINK[HATA_NAVBAR_SINK.length - 1])).toBe(true);
		for (const gesture of ALL_GESTURES) {
			const motion = hataNavbarGestureFrames(gesture);
			if (gesture === 'none') { expect(motion).toBeNull(); continue; }
			expect(motion, gesture).not.toBeNull();
			for (const frame of motion!.frames) checkLimits(frame, gesture === 'globe' ? 30 : 15);
			expect(isIdentity(motion!.frames[0]), gesture).toBe(true);
			expect(isIdentity(motion!.frames[motion!.frames.length - 1]), gesture).toBe(true);
			expect(motion!.duration).toBe(gesture === 'bell' ? 480 : HATA_TOP_TAB_DURATION);
		}
	});

	it('沈みの底は丸がほぼ届くころ（0.32 秒の 4〜5 割）に来て、区切りごとに曲線を持つ', () => {
		const bottom = HATA_NAVBAR_SINK.find(frame => frame.transform === 'scale(.9)');
		expect(bottom?.offset).toBeGreaterThanOrEqual(.4);
		expect(bottom?.offset).toBeLessThanOrEqual(.5);
		expect(HATA_NAVBAR_SINK[0].easing).toBe(HATA_TOP_TAB_EASING);
		for (const gesture of ALL_GESTURES) {
			const motion = hataNavbarGestureFrames(gesture);
			if (motion) for (const frame of motion.frames.slice(0, -1)) expect(frame.easing, gesture).toBeTruthy();
		}
	});

	it('大きくなる仕草は、沈みと打ち消し合わないよう、戻りの途中で山を迎える', () => {
		for (const gesture of ['menu', 'apps', 'selector', 'antenna', 'sparkle'] as const) {
			const peak = hataNavbarGestureFrames(gesture)!.frames.find(frame => /scale[XY]?\(1\.\d+/.test(String(frame.transform)));
			expect(peak?.offset, gesture).toBeGreaterThanOrEqual(.6);
		}
	});

	it('選ぶ前のボタンは沈む動きに仕草を重ね、押し直しは沈むだけ', () => {
		press('<i class="ti ti-home"></i>', 'home', false);
		expect(recorded).toHaveLength(2);
		expect(recorded[0].frames).toBe(HATA_NAVBAR_SINK);
		// 全体は等速にし、曲線は区切りごとに持たせる（全体に強い ease-out を掛けると、沈みも仕草も最初の数フレームに詰まって見えない）
		expect(recorded[0].options).toMatchObject({ duration: HATA_TOP_TAB_DURATION, easing: 'linear' });
		expect(recorded[1].frames).toBe(hataNavbarGestureFrames('home')!.frames);
		expect(recorded[1].options).toMatchObject({ composite: 'add', easing: 'linear' });
		recorded = [];
		press('<i class="ti ti-home"></i>', 'home', true);
		expect(recorded).toHaveLength(1);
		expect(recorded[0].frames).toBe(HATA_NAVBAR_SINK);
	});

	it('選ぶボタンでないもの（null）も、沈む動きに仕草を重ねる', () => {
		press('<i class="ti ti-pencil"></i>', 'post', null);
		expect(recorded).toHaveLength(2);
		expect(recorded[1].frames).toBe(hataNavbarGestureFrames('pencil')!.frames);
	});

	it('Hatask・HataFeed の絵は外側を沈ませるだけ', () => {
		const button = press('<svg><g data-part="x"></g></svg>', 'hatagoes', false);
		expect(recorded).toHaveLength(1);
		expect(recorded[0].element).toBe(button.querySelector('svg'));
	});

	it('仕草のない鍵は沈むだけ', () => {
		press('<i class="ti ti-planet"></i>', 'unknown-id', false);
		expect(recorded).toHaveLength(1);
	});

	it('前の動きを取り消してから始める', () => {
		const button = press('<i class="ti ti-bell"></i>', 'notifications', false);
		const first = [...recorded];
		button.click();
		for (const entry of first) expect(entry.cancel).toHaveBeenCalled();
	});

	it('アニメーションを切っているとき・動きを減らす設定のときは動かさない', () => {
		preferences.prefer.s.animation = false;
		press('<i class="ti ti-home"></i>', 'home', false);
		expect(recorded).toHaveLength(0);
		preferences.prefer.s.animation = true;
		reducedMotion = true;
		press('<i class="ti ti-home"></i>', 'home', false);
		expect(recorded).toHaveLength(0);
	});

	it('composite を受け付けない環境でも、沈む動きは残り例外を出さない', () => {
		const original = Element.prototype.animate;
		Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
			if (options.composite) throw new TypeError('composite unsupported');
			return original.call(this, frames, options);
		});
		expect(() => press('<i class="ti ti-home"></i>', 'home', false)).not.toThrow();
		expect(recorded).toHaveLength(1);
	});
});
