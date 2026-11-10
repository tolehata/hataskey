/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HatagoesRitual } from './hatagoes-home-v3.js';
import { recordHatagoesHomeUsage, selectHatagoesHomeRituals, selectHatagoesHomeRitualsFromUsage } from './hatagoes-home-usage.js';
import { readAkatsukiUsage, recordAkatsukiUsage } from './hatask-akatsuki-usage.js';
import { miLocalStorage } from '@/local-storage.js';

const now = new Date(2026, 10, 10, 12).getTime();
const day = 86_400_000;
const eligible: readonly HatagoesRitual[] = ['mood', 'meal', 'todo', 'water', 'reading'];
const entry = (score: number, lastUsedAt = now) => ({ score, lastUsedAt });
let usageSaved: Map<string, unknown>;
let stateSaved: Map<string, string>;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	usageSaved = new Map();
	stateSaved = new Map();
	vi.spyOn(miLocalStorage, 'getItemAsJson').mockImplementation(key => usageSaved.get(key));
	vi.spyOn(miLocalStorage, 'setItemAsJson').mockImplementation((key, value) => { usageSaved.set(key, structuredClone(value)); });
	vi.spyOn(miLocalStorage, 'getItem').mockImplementation(key => stateSaved.get(key) ?? null);
	vi.spyOn(miLocalStorage, 'setItem').mockImplementation((key, value) => { stateSaved.set(key, value); });
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('HataGoes home record selection', () => {
	test('starts with water and mood, and saves only the selected identifiers once', () => {
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['water', 'mood']);
		expect(stateSaved.get('hatagoes:state:alice:home-records')).toBe('["water","mood"]');
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['water', 'mood']);
		expect(miLocalStorage.setItem).toHaveBeenCalledTimes(1);
		expect(miLocalStorage.setItemAsJson).not.toHaveBeenCalled();
	});

	test('uses high-frequency existing aliases on the first visit, with fourteen-day decay', () => {
		usageSaved.set('hataskAkatsukiUsage:alice', {
			garden: entry(8, now - 28 * day),
			mood: entry(1),
			meal: entry(4),
			hycollection: entry(3),
		});
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['meal', 'reading']);
	});

	test('requires both an absolute point and a twenty-five percent lead before replacement', () => {
		const previous = ['water', 'mood'];
		// Relative lead is large enough, but the absolute difference is below one.
		expect(selectHatagoesHomeRitualsFromUsage(eligible, { garden: entry(2), mood: entry(8), meal: entry(2.99) }, previous, now)).toEqual(previous);
		expect(selectHatagoesHomeRitualsFromUsage(eligible, { garden: entry(2), mood: entry(8), meal: entry(3) }, previous, now)).toEqual(['meal', 'mood']);
		// Absolute lead is large enough, but the relative difference is below 25%.
		expect(selectHatagoesHomeRitualsFromUsage(eligible, { garden: entry(8), mood: entry(20), meal: entry(9.99) }, previous, now)).toEqual(previous);
		expect(selectHatagoesHomeRitualsFromUsage(eligible, { garden: entry(8), mood: entry(20), meal: entry(10) }, previous, now)).toEqual(['meal', 'mood']);
	});

	test('keeps the same pair in its saved order even when their relative ranking changes', () => {
		stateSaved.set('hatagoes:state:alice:home-records', '["water","mood"]');
		usageSaved.set('hataskAkatsukiUsage:alice', { garden: entry(4), mood: entry(8) });
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['water', 'mood']);
		expect(miLocalStorage.setItem).not.toHaveBeenCalled();
	});

	test('replaces the later tied slot first and can replace both slots when both leads qualify', () => {
		expect(selectHatagoesHomeRitualsFromUsage(eligible, { garden: entry(4), mood: entry(4), todo: entry(5) }, ['water', 'mood'], now)).toEqual(['water', 'todo']);
		expect(selectHatagoesHomeRitualsFromUsage(eligible, { garden: entry(1), mood: entry(2), todo: entry(8), hycollection: entry(10) }, ['water', 'mood'], now)).toEqual(['reading', 'todo']);
	});

	test('excludes hidden records and fills a newly available slot without hysteresis', () => {
		const visible: HatagoesRitual[] = ['mood', 'meal', 'reading'];
		const usage = { garden: entry(100), mood: entry(4), meal: entry(0.5), hycollection: entry(0.25) };
		expect(selectHatagoesHomeRitualsFromUsage(visible, usage, ['water', 'mood'], now)).toEqual(['mood', 'meal']);
		expect(selectHatagoesHomeRitualsFromUsage(['reading', 'reading'], usage, ['water', 'water'], now)).toEqual(['reading']);
		expect(selectHatagoesHomeRitualsFromUsage([], usage, ['water', 'mood'], now)).toEqual([]);
	});

	test('uses the default visible order when no eligible record has a score', () => {
		expect(selectHatagoesHomeRitualsFromUsage(['reading', 'todo', 'meal'], {}, ['reading', 'todo'], now)).toEqual(['meal', 'todo']);
		expect(selectHatagoesHomeRitualsFromUsage(['mood', 'todo'], { garden: entry(10) }, [], now)).toEqual(['mood', 'todo']);
	});

	test('returns to defaults when all old usage expires, honoring the supplied clock', () => {
		const usage = { todo: entry(4), hycollection: entry(2) };
		expect(selectHatagoesHomeRitualsFromUsage(eligible, usage, ['todo', 'reading'], now + 90 * day)).toEqual(['todo', 'reading']);
		expect(selectHatagoesHomeRitualsFromUsage(eligible, usage, ['todo', 'reading'], now + 90 * day + 1)).toEqual(['water', 'mood']);
		usageSaved.set('hataskAkatsukiUsage:alice', usage);
		stateSaved.set('hatagoes:state:alice:home-records', '["todo","reading"]');
		vi.setSystemTime(now + 91 * day);
		expect(selectHatagoesHomeRituals('alice', eligible)).toEqual(['water', 'mood']);
	});

	test.each(['broken json', 'null', '{}', '"todo"', '["unknown",null,"todo","todo"]'])('repairs malformed saved selection %s without losing existing usage', saved => {
		stateSaved.set('hatagoes:state:alice:home-records', saved);
		usageSaved.set('hataskAkatsukiUsage:alice', { todo: entry(9), hycollection: entry(5) });
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['todo', 'reading']);
		expect(stateSaved.get('hatagoes:state:alice:home-records')).toBe('["todo","reading"]');
	});

	test('ignores invalid usage and never mutates caller inputs', () => {
		const available = Object.freeze([...eligible]);
		const previous = Object.freeze(['reading', 'mood']);
		const usage = Object.freeze({
			garden: Object.freeze(entry(2)),
			meal: Object.freeze(entry(Number.NaN)),
			todo: Object.freeze(entry(-1)),
			mood: Object.freeze(entry(10, now + 1)),
			hycollection: Object.freeze(entry(100, now - 91 * day)),
		});
		expect(selectHatagoesHomeRitualsFromUsage(available, usage, previous, now)).toEqual(['reading', 'water']);
		expect(previous).toEqual(['reading', 'mood']);
		expect(available).toEqual(eligible);
	});

	test('separates account history and the selected pair across reloads', () => {
		usageSaved.set('hataskAkatsukiUsage:alice', { todo: entry(4), meal: entry(3) });
		usageSaved.set('hataskAkatsukiUsage:bob', { hycollection: entry(4), garden: entry(3) });
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['todo', 'meal']);
		expect(selectHatagoesHomeRituals('bob', eligible, now)).toEqual(['reading', 'water']);
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['todo', 'meal']);
		expect([...stateSaved.entries()]).toEqual([
			['hatagoes:state:alice:home-records', '["todo","meal"]'],
			['hatagoes:state:bob:home-records', '["reading","water"]'],
		]);
	});

	test('does not access device storage without an account or for an unknown ritual', () => {
		expect(selectHatagoesHomeRituals(undefined, eligible, now)).toEqual(['water', 'mood']);
		recordHatagoesHomeUsage(undefined, 'water', now);
		recordHatagoesHomeUsage('alice', 'unknown' as HatagoesRitual, now);
		expect(miLocalStorage.getItem).not.toHaveBeenCalled();
		expect(miLocalStorage.getItemAsJson).not.toHaveBeenCalled();
		expect(miLocalStorage.setItem).not.toHaveBeenCalled();
		expect(miLocalStorage.setItemAsJson).not.toHaveBeenCalled();
	});

	test('continues selecting and recording when reads or writes are blocked', () => {
		vi.mocked(miLocalStorage.getItem).mockImplementation(() => { throw new Error('denied'); });
		vi.mocked(miLocalStorage.setItem).mockImplementation(() => { throw new Error('denied'); });
		usageSaved.set('hataskAkatsukiUsage:alice', { todo: entry(4), meal: entry(3) });
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['todo', 'meal']);
		vi.mocked(miLocalStorage.getItemAsJson).mockImplementation(() => { throw new Error('denied'); });
		vi.mocked(miLocalStorage.setItemAsJson).mockImplementation(() => { throw new Error('denied'); });
		expect(selectHatagoesHomeRituals('alice', eligible, now)).toEqual(['water', 'mood']);
		expect(() => recordHatagoesHomeUsage('alice', 'water', now)).not.toThrow();
	});
});

describe('HataGoes home usage recording', () => {
	test('records the five legacy aliases and preserves unrelated existing counts', () => {
		usageSaved.set('hataskAkatsukiUsage:alice', { cal: entry(7) });
		for (const id of eligible) recordHatagoesHomeUsage('alice', id, now);
		expect(readAkatsukiUsage('alice')).toEqual({ cal: entry(7), mood: entry(1), meal: entry(1), todo: entry(1), garden: entry(1), hycollection: entry(1) });
		expect([...usageSaved.keys()]).toEqual(['hataskAkatsukiUsage:alice']);
		expect(miLocalStorage.setItem).not.toHaveBeenCalled();
	});

	test('shares the one-minute throttle with existing app visits and records again at the boundary', () => {
		recordAkatsukiUsage('alice', 'garden', ['garden'], now);
		recordHatagoesHomeUsage('alice', 'water', now + 59_999);
		expect(miLocalStorage.setItemAsJson).toHaveBeenCalledTimes(1);
		vi.setSystemTime(now + 60_000);
		recordHatagoesHomeUsage('alice', 'water', now + 60_000);
		expect(miLocalStorage.setItemAsJson).toHaveBeenCalledTimes(2);
		expect(readAkatsukiUsage('alice').garden.score).toBeCloseTo(2);
		expect(readAkatsukiUsage('alice').garden.lastUsedAt).toBe(now + 60_000);
		recordHatagoesHomeUsage('bob', 'water', now + 60_000);
		expect(readAkatsukiUsage('bob').garden.score).toBe(1);
	});
});
