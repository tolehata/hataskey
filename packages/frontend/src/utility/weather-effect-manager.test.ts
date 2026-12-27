/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getWeatherEffectManager } from './weather-effect-manager.js';

const made = vi.hoisted(() => ({ effects: [] as { kind: string; log: string[] }[], fail: false }));

vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/utility/weather-effect-tip-seen.js', () => ({ hasShownWeatherTip: () => true, markWeatherTipShown: vi.fn() }));
vi.mock('@/utility/weather-effect-create.js', () => ({
	createWeatherEffect: (kind: string) => {
		if (made.fail) throw new Error('no canvas');
		const log: string[] = [];
		made.effects.push({ kind, log });
		return {
			render: () => log.push('render'),
			fadeIn: () => log.push('fadeIn'),
			fadeOut: (done?: () => void) => { log.push('fadeOut'); done?.(); },
			stop: () => log.push('stop'),
		};
	},
}));

const weatherEffectManager = getWeatherEffectManager();
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
	vi.useFakeTimers();
	made.effects = [];
	made.fail = false;
	weatherEffectManager.setEnabled(true);
});
afterEach(() => {
	weatherEffectManager.setEnabled(false);
	vi.useRealTimers();
});

test('演出の本体を読んでから出す', async () => {
	weatherEffectManager.setWeather('snow');
	await settle();
	expect(made.effects).toEqual([{ kind: 'snow', log: ['render', 'fadeIn'] }]);
	weatherEffectManager.setWeather('snow');
	await settle();
	expect(made.effects).toHaveLength(1);
});

test('読んでいる間に替わった天気・切った天気は出さない', async () => {
	weatherEffectManager.setWeather('snow');
	weatherEffectManager.setWeather('rain');
	await settle();
	expect(made.effects.map(effect => effect.kind)).toEqual(['rain']);
	made.effects = [];
	weatherEffectManager.setWeather('sunny');
	weatherEffectManager.setEnabled(false);
	await settle();
	expect(made.effects).toEqual([]);
});

test('雪→消す→雪と続いても、1 つだけ出す', async () => {
	weatherEffectManager.setWeather('snow');
	weatherEffectManager.setWeather(null);
	weatherEffectManager.setWeather('snow');
	await settle();
	expect(made.effects).toHaveLength(1);
});

test('出せなかった天気は、次に同じ天気が来たときにもう一度試す', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	made.fail = true;
	weatherEffectManager.setWeather('windy');
	await settle();
	expect(made.effects).toEqual([]);
	made.fail = false;
	weatherEffectManager.setWeather('windy');
	await settle();
	expect(made.effects.map(effect => effect.kind)).toEqual(['windy']);
});
