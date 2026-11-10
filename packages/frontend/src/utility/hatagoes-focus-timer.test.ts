/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
	configureHatagoesFocusTimer, createHatagoesFocusTimer, HATAGOES_FOCUS_DURATION_MS, hatagoesFocusTimerKey,
	normalizeHatagoesFocusTimer, pauseHatagoesFocusTimer, readHatagoesFocusTimer,
	resetHatagoesFocusTimer, startHatagoesFocusTimer, writeHatagoesFocusTimer,
} from './hatagoes-focus-timer.js';
import { miLocalStorage } from '@/local-storage.js';

const now = new Date(2026, 10, 10, 12).getTime();
const minute = 60_000;
let saved: Map<string, string>;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	saved = new Map();
	vi.spyOn(miLocalStorage, 'getItem').mockImplementation(key => saved.get(key) ?? null);
	vi.spyOn(miLocalStorage, 'setItem').mockImplementation((key, value) => { saved.set(key, value); });
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('HataGoes focus timer clock', () => {
	test('starts with twenty-five minutes of focus or five minutes of break', () => {
		expect(createHatagoesFocusTimer()).toMatchObject({ mode: 'focus', status: 'idle', endsAt: null, remainingMs: 25 * minute });
		expect(createHatagoesFocusTimer('break')).toMatchObject({ mode: 'break', status: 'idle', endsAt: null, remainingMs: 5 * minute });
		expect(HATAGOES_FOCUS_DURATION_MS).toEqual({ focus: 25 * minute, break: 5 * minute });
	});

	test('uses elapsed wall-clock time despite missing ticks, without modifying its input', () => {
		const running = Object.freeze(startHatagoesFocusTimer(createHatagoesFocusTimer(), now));
		expect(running.endsAt).toBe(now + 25 * minute);
		expect(normalizeHatagoesFocusTimer(running, now + minute + 250).remainingMs).toBe(24 * minute - 250);
		expect(normalizeHatagoesFocusTimer(running, now + 20 * minute).remainingMs).toBe(5 * minute);
		expect(running.remainingMs).toBe(25 * minute);
		expect(startHatagoesFocusTimer(running, now + minute).endsAt).toBe(running.endsAt);
	});

	test('finishes at the exact deadline and after sleep without automatically starting a break', () => {
		const running = startHatagoesFocusTimer(createHatagoesFocusTimer(), now);
		expect(normalizeHatagoesFocusTimer(running, now + 25 * minute - 1)).toMatchObject({ status: 'running', remainingMs: 1 });
		for (const elapsed of [25 * minute, 12 * 60 * minute]) {
			expect(normalizeHatagoesFocusTimer(running, now + elapsed)).toMatchObject({ mode: 'focus', status: 'finished', endsAt: null, remainingMs: 0 });
		}
	});

	test('pauses the remaining time and resumes from a fresh deadline after a long gap', () => {
		const running = startHatagoesFocusTimer(createHatagoesFocusTimer(), now);
		const paused = pauseHatagoesFocusTimer(running, now + 7 * minute);
		expect(paused).toMatchObject({ mode: 'focus', status: 'paused', endsAt: null, remainingMs: 18 * minute });
		expect(normalizeHatagoesFocusTimer(paused, now + 2 * 60 * minute)).toEqual(paused);
		const resumed = startHatagoesFocusTimer(paused, now + 2 * 60 * minute);
		expect(resumed).toMatchObject({ mode: 'focus', status: 'running', endsAt: now + (120 + 18) * minute, remainingMs: 18 * minute });
		expect(normalizeHatagoesFocusTimer(resumed, now + (120 + 4) * minute).remainingMs).toBe(14 * minute);
	});

	test('preserves idle or finished states on pause and restarts a finished mode explicitly', () => {
		const initial = createHatagoesFocusTimer('break');
		expect(pauseHatagoesFocusTimer(initial, now)).toEqual(initial);
		const running = startHatagoesFocusTimer(initial, now);
		const finished = pauseHatagoesFocusTimer(running, now + 5 * minute);
		expect(finished).toMatchObject({ mode: 'break', status: 'finished', endsAt: null, remainingMs: 0 });
		expect(pauseHatagoesFocusTimer(finished, now + 10 * minute)).toEqual(finished);
		expect(startHatagoesFocusTimer(finished, now + 10 * minute)).toMatchObject({ mode: 'break', status: 'running', endsAt: now + 15 * minute, remainingMs: 5 * minute });
	});

	test('resets the current mode or selects a new mode without starting it', () => {
		const running = startHatagoesFocusTimer(createHatagoesFocusTimer(), now);
		expect(resetHatagoesFocusTimer(running)).toEqual(createHatagoesFocusTimer());
		const paused = pauseHatagoesFocusTimer(running, now + minute);
		expect(resetHatagoesFocusTimer(paused, 'break')).toEqual(createHatagoesFocusTimer('break'));
		expect(resetHatagoesFocusTimer(createHatagoesFocusTimer('break'))).toEqual(createHatagoesFocusTimer('break'));
	});
});

describe('HataGoes focus timer normalization', () => {
	test.each([null, [], 'timer', {}, { mode: 'other', status: 'running', endsAt: now + minute }, { mode: 'focus', status: 'unknown' }])('rejects an invalid timer shape %j', value => {
		expect(normalizeHatagoesFocusTimer(value, now)).toEqual(createHatagoesFocusTimer());
	});

	test.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0, 'soon', null, now + 25 * minute + 1])('rejects invalid or excessive running deadlines %s', endsAt => {
		expect(normalizeHatagoesFocusTimer({ mode: 'focus', status: 'running', endsAt, remainingMs: minute }, now)).toEqual(createHatagoesFocusTimer());
	});

	test('enforces the shorter break limit and derives running time from its deadline alone', () => {
		expect(normalizeHatagoesFocusTimer({ mode: 'break', status: 'running', endsAt: now + 5 * minute + 1, remainingMs: minute }, now)).toEqual(createHatagoesFocusTimer('break'));
		expect(normalizeHatagoesFocusTimer({ mode: 'break', status: 'running', endsAt: now + minute, remainingMs: Number.NaN, note: 'not timer state' }, now)).toMatchObject({ mode: 'break', status: 'running', endsAt: now + minute, remainingMs: minute });
	});

	test.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 5 * minute + 1, '1000', null])('rejects invalid paused duration %s', remainingMs => {
		expect(normalizeHatagoesFocusTimer({ mode: 'break', status: 'paused', endsAt: null, remainingMs }, now)).toEqual(createHatagoesFocusTimer('break'));
	});

	test('canonicalizes completed and zero-duration states without retaining a stale deadline', () => {
		expect(normalizeHatagoesFocusTimer({ mode: 'focus', status: 'paused', endsAt: now + minute, remainingMs: 0 }, now)).toMatchObject({ mode: 'focus', status: 'finished', endsAt: null, remainingMs: 0 });
		expect(normalizeHatagoesFocusTimer({ mode: 'break', status: 'finished', endsAt: Number.POSITIVE_INFINITY, remainingMs: Number.NaN }, now)).toMatchObject({ mode: 'break', status: 'finished', endsAt: null, remainingMs: 0 });
	});
});

describe('HataGoes configurable focus and break durations', () => {
	test('keeps both preferences through start, reset and switching modes', () => {
		const configured = configureHatagoesFocusTimer(createHatagoesFocusTimer(), { focus: 50, break: 10 }, now);
		expect(configured).toMatchObject({ status: 'idle', remainingMs: 50 * minute, durationsMinutes: { focus: 50, break: 10 }, sessionDurationMs: 50 * minute });
		const running = startHatagoesFocusTimer(configured, now);
		expect(running.endsAt).toBe(now + 50 * minute);
		expect(resetHatagoesFocusTimer(running)).toEqual(configured);
		const rest = resetHatagoesFocusTimer(running, 'break');
		expect(rest).toMatchObject({ mode: 'break', remainingMs: 10 * minute, durationsMinutes: { focus: 50, break: 10 }, sessionDurationMs: 10 * minute });
		expect(startHatagoesFocusTimer(rest, now).endsAt).toBe(now + 10 * minute);
	});

	test.each([1, 1440])('accepts the supported boundary of %i minutes for either mode', minutes => {
		const state = configureHatagoesFocusTimer(createHatagoesFocusTimer(), { focus: minutes, break: minutes }, now);
		for (const mode of ['focus', 'break'] as const) {
			const running = startHatagoesFocusTimer(resetHatagoesFocusTimer(state, mode), now);
			expect(running.endsAt).toBe(now + minutes * minute);
			expect(normalizeHatagoesFocusTimer(running, now + minutes * minute - 1).remainingMs).toBe(1);
			expect(normalizeHatagoesFocusTimer(running, now + minutes * minute).status).toBe('finished');
		}
	});

	test.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 0.5, 10.5, 1441, '10', null])('rejects invalid preference %j without applying either changed field', invalid => {
		const timer = startHatagoesFocusTimer(createHatagoesFocusTimer('focus', { focus: 50, break: 10 }), now);
		const value = invalid as unknown as number;
		expect(configureHatagoesFocusTimer(timer, { focus: value, break: 15 }, now)).toEqual(timer);
		expect(configureHatagoesFocusTimer(timer, { focus: 60, break: value }, now)).toEqual(timer);
	});

	test('preserves a running session across shorter preference edits and reload, then uses the new times', () => {
		const running = startHatagoesFocusTimer(createHatagoesFocusTimer(), now);
		const configured = configureHatagoesFocusTimer(running, { focus: 10, break: 7 }, now + 3 * minute);
		expect(configured).toMatchObject({ status: 'running', endsAt: now + 25 * minute, remainingMs: 22 * minute, sessionDurationMs: 25 * minute, durationsMinutes: { focus: 10, break: 7 } });
		writeHatagoesFocusTimer('alice', configured, now + 3 * minute);
		const reloaded = readHatagoesFocusTimer('alice', now + 4 * minute);
		expect(reloaded).toMatchObject({ status: 'running', endsAt: running.endsAt, remainingMs: 21 * minute, durationsMinutes: { focus: 10, break: 7 } });
		const finished = normalizeHatagoesFocusTimer(reloaded, now + 25 * minute);
		expect(startHatagoesFocusTimer(finished, now + 30 * minute)).toMatchObject({ endsAt: now + 40 * minute, remainingMs: 10 * minute, sessionDurationMs: 10 * minute });
		expect(resetHatagoesFocusTimer(reloaded, 'break').remainingMs).toBe(7 * minute);
	});

	test('preserves paused time after preference edits, including resume and reload', () => {
		const paused = pauseHatagoesFocusTimer(startHatagoesFocusTimer(createHatagoesFocusTimer(), now), now + 7 * minute);
		const configured = configureHatagoesFocusTimer(paused, { focus: 5, break: 2 }, now + 30 * minute);
		expect(configured).toMatchObject({ status: 'paused', remainingMs: 18 * minute, sessionDurationMs: 25 * minute });
		writeHatagoesFocusTimer('alice', configured, now + 30 * minute);
		const reloaded = readHatagoesFocusTimer('alice', now + 60 * minute);
		expect(reloaded).toEqual(configured);
		const resumed = startHatagoesFocusTimer(reloaded, now + 60 * minute);
		expect(resumed.endsAt).toBe(now + 78 * minute);
		expect(normalizeHatagoesFocusTimer(resumed, now + 61 * minute).remainingMs).toBe(17 * minute);
		expect(resetHatagoesFocusTimer(resumed).remainingMs).toBe(5 * minute);
	});

	test('updates finished timers to an idle preview and does not mutate caller-owned preferences', () => {
		const ended = normalizeHatagoesFocusTimer(startHatagoesFocusTimer(createHatagoesFocusTimer('break'), now), now + 5 * minute);
		const preferences = { focus: 45, break: 15 };
		const configured = configureHatagoesFocusTimer(ended, preferences, now + 5 * minute);
		preferences.break = 1;
		expect(configured).toMatchObject({ status: 'idle', mode: 'break', remainingMs: 15 * minute, durationsMinutes: { focus: 45, break: 15 } });
	});

	test('upgrades legacy running and paused storage without restarting the current session', () => {
		for (const mode of ['focus', 'break'] as const) {
			const legacy = { mode, status: 'running', endsAt: now + 2 * minute, remainingMs: 999 };
			saved.set('hatagoes:state:alice:focus-timer', JSON.stringify(legacy));
			expect(readHatagoesFocusTimer('alice', now)).toMatchObject({ ...legacy, remainingMs: 2 * minute, durationsMinutes: { focus: 25, break: 5 }, sessionDurationMs: HATAGOES_FOCUS_DURATION_MS[mode] });
			saved.set('hatagoes:state:alice:focus-timer', JSON.stringify({ ...legacy, status: 'paused', endsAt: null, remainingMs: minute }));
			expect(readHatagoesFocusTimer('alice', now + 60 * minute)).toMatchObject({ status: 'paused', remainingMs: minute, durationsMinutes: { focus: 25, break: 5 } });
		}
		expect(miLocalStorage.setItem).not.toHaveBeenCalled();
	});

	test('repairs corrupted preferences independently while validating the saved session duration', () => {
		const valid = createHatagoesFocusTimer('break', { focus: 50, break: 10 });
		expect(normalizeHatagoesFocusTimer({ ...valid, durationsMinutes: { focus: 0, break: 10 } }, now).durationsMinutes).toEqual({ focus: 25, break: 10 });
		for (const sessionDurationMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 0.5 * minute, 1441 * minute, '60000']) {
			expect(normalizeHatagoesFocusTimer({ ...valid, status: 'running', endsAt: now + minute, sessionDurationMs }, now)).toEqual(valid);
		}
	});
});

describe('HataGoes focus timer device storage', () => {
	test('restores running and paused timers after reload without per-tick writes', () => {
		const running = startHatagoesFocusTimer(createHatagoesFocusTimer());
		writeHatagoesFocusTimer('alice', running);
		vi.setSystemTime(now + 12 * minute);
		expect(readHatagoesFocusTimer('alice')).toMatchObject({ status: 'running', remainingMs: 13 * minute, endsAt: running.endsAt });
		for (let seconds = 1; seconds <= 60; seconds++) {
			const time = now + 12 * minute + seconds * 1000;
			expect(normalizeHatagoesFocusTimer(running, time).remainingMs).toBe(13 * minute - seconds * 1000);
			readHatagoesFocusTimer('alice', time);
		}
		expect(miLocalStorage.setItem).toHaveBeenCalledTimes(1);
		const paused = pauseHatagoesFocusTimer(readHatagoesFocusTimer('alice'));
		writeHatagoesFocusTimer('alice', paused);
		vi.setSystemTime(now + 60 * minute);
		expect(readHatagoesFocusTimer('alice')).toEqual(paused);
	});

	test('restores a finished timer after a background sleep without writing or switching modes', () => {
		writeHatagoesFocusTimer('alice', startHatagoesFocusTimer(createHatagoesFocusTimer()));
		vi.setSystemTime(now + 2 * 60 * minute);
		expect(readHatagoesFocusTimer('alice')).toMatchObject({ mode: 'focus', status: 'finished', endsAt: null, remainingMs: 0 });
		expect(miLocalStorage.setItem).toHaveBeenCalledTimes(1);
	});

	test('keeps account timers separate and stores only the timer fields', () => {
		const alice = { ...startHatagoesFocusTimer(createHatagoesFocusTimer()), text: 'unrelated content' };
		const bob = startHatagoesFocusTimer(createHatagoesFocusTimer('break'));
		writeHatagoesFocusTimer('alice', alice);
		writeHatagoesFocusTimer('bob', bob);
		expect(hatagoesFocusTimerKey('alice')).toBe('hatagoes:state:alice:focus-timer');
		expect(readHatagoesFocusTimer('alice')).toEqual(startHatagoesFocusTimer(createHatagoesFocusTimer()));
		expect(readHatagoesFocusTimer('bob')).toEqual(bob);
		expect([...saved.keys()]).toEqual(['hatagoes:state:alice:focus-timer', 'hatagoes:state:bob:focus-timer']);
		const stored = saved.get('hatagoes:state:alice:focus-timer');
		if (!stored) throw new Error('Missing saved timer');
		expect(Object.keys(JSON.parse(stored))).toEqual(['mode', 'status', 'endsAt', 'remainingMs', 'durationsMinutes', 'sessionDurationMs']);
	});

	test.each(['{broken', 'null', '[]', '{"mode":"focus","status":"running","endsAt":1e999}', '{"mode":"break","status":"paused","remainingMs":1e999}'])('falls back safely for corrupt saved data %s', value => {
		saved.set('hatagoes:state:alice:focus-timer', value);
		expect(readHatagoesFocusTimer('alice').status).toBe('idle');
		expect(miLocalStorage.setItem).not.toHaveBeenCalled();
	});

	test('does not access storage without an account', () => {
		expect(hatagoesFocusTimerKey(undefined)).toBeUndefined();
		expect(readHatagoesFocusTimer(undefined)).toEqual(createHatagoesFocusTimer());
		writeHatagoesFocusTimer(undefined, startHatagoesFocusTimer(createHatagoesFocusTimer()));
		expect(miLocalStorage.getItem).not.toHaveBeenCalled();
		expect(miLocalStorage.setItem).not.toHaveBeenCalled();
	});

	test('keeps timer operations usable when storage reads and writes are blocked', () => {
		vi.mocked(miLocalStorage.getItem).mockImplementation(() => { throw new Error('denied'); });
		vi.mocked(miLocalStorage.setItem).mockImplementation(() => { throw new Error('denied'); });
		const running = startHatagoesFocusTimer(readHatagoesFocusTimer('alice'), now);
		expect(() => writeHatagoesFocusTimer('alice', running, now)).not.toThrow();
		expect(normalizeHatagoesFocusTimer(running, now + minute).remainingMs).toBe(24 * minute);
		const paused = pauseHatagoesFocusTimer(running, now + minute);
		expect(() => writeHatagoesFocusTimer('alice', paused, now + minute)).not.toThrow();
		expect(paused.status).toBe('paused');
		expect(readHatagoesFocusTimer('alice')).toEqual(createHatagoesFocusTimer());
	});
});
