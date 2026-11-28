/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey 14.0 のリリースフィルム。時刻の土台は継ぎ目なくループし、光らせない。
import { describe, expect, test } from 'vitest';
import { FILM_DURATION, filmState, sceneAt, wrapTime } from './timeline.js';
import { skyAt } from './palette.js';
import type { FilmState } from './timeline.js';
import type { Rgb, Sky } from './palette.js';

const END = FILM_DURATION - 1e-6;
const keys = Object.keys(filmState(0)) as (keyof FilmState)[];
const flatSky = (sky: Sky) => [...sky.top, ...sky.bottom, ...sky.haze, sky.night, sky.uiDark, sky.aurora];
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('film timeline', () => {
	test('filmState is identical at 0 and 30', () => {
		const start = filmState(0), end = filmState(END);
		for (const key of keys) expect(Math.abs(start[key] - end[key]), key).toBeLessThan(1e-3);
	});

	test('filmState velocity is continuous across the seam', () => {
		const h = 1e-3;
		const after = filmState(h), start = filmState(0), end = filmState(END), before = filmState(END - h);
		for (const key of keys) expect(Math.abs((after[key] - start[key]) - (end[key] - before[key])), key).toBeLessThan(5e-3);
	});

	test('cards are at rest around the seam', () => {
		for (const t of [29.3, 29.6, 0, 0.5, 0.9]) {
			const s = filmState(t);
			expect(s.hataskIn, `hataskIn@${t}`).toBe(1);
			expect(s.todoDone, `todoDone@${t}`).toBe(0);
			expect(s.dissolve, `dissolve@${t}`).toBe(0);
			expect(s.loginIn, `loginIn@${t}`).toBe(0);
			expect(s.reveal, `reveal@${t}`).toBe(1);
			expect(s.app, `app@${t}`).toBe(0);
		}
	});

	test('scenes run in the agreed order', () => {
		expect(sceneAt(0)).toBe('hatask');
		expect(sceneAt(6.1)).toBe('feed');
		expect(sceneAt(11.1)).toBe('dady');
		expect(sceneAt(16.1)).toBe('compose');
		expect(sceneAt(20.6)).toBe('logout');
		expect(sceneAt(24.1)).toBe('login');
		expect(sceneAt(28.1)).toBe('back');
		expect(sceneAt(31)).toBe('hatask');
		expect(wrapTime(-1)).toBeCloseTo(29);
	});

	test('story beats land in their scenes', () => {
		expect(filmState(3).todoDone).toBe(1);
		expect(filmState(8.5).app).toBeCloseTo(1);
		expect(filmState(13.5).app).toBeCloseTo(2);
		expect(filmState(19).arrowMorph).toBe(1);
		expect(filmState(23).dissolve).toBeGreaterThan(0.9);
		expect(filmState(26.5).heroIn).toBe(1);
	});

	test('the pointer visits each control just before it is pressed and hides around the seam', () => {
		// 0 休み → 1 HataFeed のタブ → 2 Hatady のタブ → 3 Hatady の＋ → 4 投稿 → 5 「↑」 → 6 サイドメニュー → 7 アカウント → 8 ログアウト → 9 ログイン
		const stops: [number, number][] = [[5.9, 1], [10.9, 2], [13.6, 3], [15.9, 4], [18.7, 5], [20.5, 6], [21.25, 7], [21.85, 8], [27.95, 9]];
		for (const [t, stop] of stops) {
			expect(filmState(t).cursorPath, `cursorPath@${t}`).toBeCloseTo(stop);
			expect(filmState(t).cursorAlpha, `cursorAlpha@${t}`).toBe(1);
			expect(filmState(t).tap, `tap@${t}`).toBeGreaterThan(0.3);
		}
		for (const t of [29.3, 0, 2, 24.5]) expect(filmState(t).cursorAlpha, `hidden@${t}`).toBe(0);
		expect(filmState(3).tap).toBe(0);
	});

	test('on phones Hatask closes to the main screen before the note is posted, and comes back before the seam', () => {
		expect(filmState(15.2).closeTap).toBeGreaterThan(0.3);
		expect(filmState(3).closeTap).toBe(0);
		expect(filmState(15.1).mainUi).toBe(0);
		expect(filmState(15.9).mainUi).toBe(1);
		expect(filmState(21.5).mainUi).toBe(1);
		for (const t of [29.3, 0, 5]) expect(filmState(t).mainUi, `mainUi@${t}`).toBe(0);
	});

	test('the record picker and the account menu open after their controls are pressed', () => {
		expect(filmState(13.5).dadyPick).toBe(0);
		expect(filmState(14.3).dadyPick).toBe(1);
		expect(filmState(15.6).dadyPick).toBe(0);
		expect(filmState(21.1).accountMenu).toBe(0);
		expect(filmState(21.5).accountMenu).toBe(1);
		expect(filmState(21.5).menuOpen).toBe(1);
	});
});

describe('film sky', () => {
	test('sky is a closed loop', () => {
		const h = 1e-3;
		const start = flatSky(skyAt(0)), end = flatSky(skyAt(END));
		const after = flatSky(skyAt(h)), before = flatSky(skyAt(END - h));
		start.forEach((value, i) => {
			expect(Math.abs(value - end[i]), `value ${i}`).toBeLessThan(1e-3);
			expect(Math.abs((after[i] - value) - (end[i] - before[i])), `velocity ${i}`).toBeLessThan(5e-3);
		});
	});

	test('day to night to dawn', () => {
		expect(skyAt(2).night).toBeLessThan(0.1);
		expect(skyAt(24.5).night).toBeGreaterThan(0.9);
		expect(skyAt(26.5).aurora).toBeGreaterThan(0.9);
		expect(skyAt(29).night).toBeLessThan(0.4);
	});

	test('no flash: the sky never brightens or darkens by more than 10% within a third of a second', () => {
		let worst = 0;
		for (let t = 0; t < FILM_DURATION; t += 1 / 60) {
			const a = skyAt(t), b = skyAt(t + 1 / 3);
			worst = Math.max(worst, Math.abs(luma(a.top) - luma(b.top)), Math.abs(luma(a.bottom) - luma(b.bottom)));
		}
		expect(worst).toBeLessThanOrEqual(0.10);
	});
});
