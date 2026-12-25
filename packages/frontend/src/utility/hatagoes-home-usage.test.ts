/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HatagoesRitual } from './hatagoes-home-v3.js';
import { recordHatagoesHomeUsage } from './hatagoes-home-usage.js';
import { readAkatsukiUsage, recordAkatsukiUsage } from './hatask-akatsuki-usage.js';
import { miLocalStorage } from '@/local-storage.js';

const now = new Date(2026, 10, 10, 12).getTime();
const eligible: readonly HatagoesRitual[] = ['mood', 'meal', 'todo', 'water', 'reading'];
const entry = (score: number, lastUsedAt = now) => ({ score, lastUsedAt });
let usageSaved: Map<string, unknown>;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	usageSaved = new Map();
	vi.spyOn(miLocalStorage, 'getItemAsJson').mockImplementation(key => usageSaved.get(key));
	vi.spyOn(miLocalStorage, 'setItemAsJson').mockImplementation((key, value) => { usageSaved.set(key, structuredClone(value)); });
	vi.spyOn(miLocalStorage, 'getItem').mockImplementation(() => null);
	vi.spyOn(miLocalStorage, 'setItem').mockImplementation(() => {});
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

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

	test('does not access device storage without an account or for an unknown ritual', () => {
		recordHatagoesHomeUsage(undefined, 'water', now);
		recordHatagoesHomeUsage('alice', 'unknown' as HatagoesRitual, now);
		expect(miLocalStorage.getItem).not.toHaveBeenCalled();
		expect(miLocalStorage.getItemAsJson).not.toHaveBeenCalled();
		expect(miLocalStorage.setItem).not.toHaveBeenCalled();
		expect(miLocalStorage.setItemAsJson).not.toHaveBeenCalled();
	});

	test('does not throw when reads or writes are blocked', () => {
		vi.mocked(miLocalStorage.getItemAsJson).mockImplementation(() => { throw new Error('denied'); });
		vi.mocked(miLocalStorage.setItemAsJson).mockImplementation(() => { throw new Error('denied'); });
		expect(() => recordHatagoesHomeUsage('alice', 'water', now)).not.toThrow();
	});
});
