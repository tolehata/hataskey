/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HATAGOES_CATALOG } from './hatagoes-catalog.js';
import { HATAGOES_USAGE_ALIAS, HATAGOES_USAGE_ALIASES, hatagoesUsageScreenForPath, hatagoesUsageScreensForViewer, rankHatagoesLauncherScreens, recordHatagoesScreenUsage } from './hatagoes-launcher-usage.js';
import { readAkatsukiUsage } from './hatask-akatsuki-usage.js';
import { miLocalStorage } from '@/local-storage.js';
import { hataskRecapStatus } from '@/utility/hatask-recap-status.js';

const now = new Date(2026, 9, 3, 12).getTime();
const day = 86_400_000;
const candidates = HATAGOES_CATALOG.filter(screen => ['hatask.cal', 'hatask.todo', 'hatask.emotion-analysis', 'hatady.home', 'hatady.records', 'hatafeed.home', 'hatafeed.issues'].includes(screen.id));
let saved: Map<string, unknown>;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	saved = new Map();
	vi.spyOn(miLocalStorage, 'getItemAsJson').mockImplementation(key => saved.get(key));
	vi.spyOn(miLocalStorage, 'setItemAsJson').mockImplementation((key, value) => { saved.set(key, structuredClone(value)); });
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('HataGoes launcher usage', () => {
	test('maps legacy Hatask history to catalog destinations and decays older use', () => {
		const usage = {
			cal: { score: 8, lastUsedAt: now - 28 * day },
			analyze: { score: 3, lastUsedAt: now },
			card: { score: 1, lastUsedAt: now },
			hatady: { score: 1, lastUsedAt: now - day },
			feed: { score: 1, lastUsedAt: now - 2 * day },
		};
		expect(rankHatagoesLauncherScreens(candidates, usage, now).slice(0, 5).map(screen => screen.id)).toEqual([
			'hatask.emotion-analysis', 'hatask.cal', 'hatady.home', 'hatafeed.home', 'hatask.todo',
		]);
		expect(HATAGOES_USAGE_ALIAS['hatask.appearance']).toBe('settings');
		expect(HATAGOES_USAGE_ALIAS['hatask.drawing-tool']).toBeUndefined();
	});

	// 旗鯖fork(2026-11-27): 撤去した機能解説の使用回数（docs・intro）は、ほかのアプリの並びに足さない
	test('ignores usage left by the retired guide when ranking', () => {
		const screens = HATAGOES_CATALOG.filter(screen => ['hatask.side-studio', 'hatask.emotion-analysis'].includes(screen.id));
		expect(screens).toHaveLength(2);
		const usage = { docs: { score: 9, lastUsedAt: now }, intro: { score: 9, lastUsedAt: now }, analyze: { score: 1, lastUsedAt: now } };
		expect(rankHatagoesLauncherScreens(screens, usage, now).map(screen => screen.id)).toEqual(['hatask.emotion-analysis', 'hatask.side-studio']);
		expect(HATAGOES_USAGE_ALIASES).not.toContain('docs');
		expect(HATAGOES_USAGE_ALIASES).not.toContain('intro');
	});

	test('uses mock defaults then catalog order for unrecorded candidates, respecting supplied ACL and hidden IDs', () => {
		const raw = [...candidates, HATAGOES_CATALOG.find(screen => screen.id === 'hatask.scratchpad')!];
		const available = raw.filter(screen => screen.id !== 'hatafeed.issues'); // no feed access
		const ranked = rankHatagoesLauncherScreens(available, {}, now).map(screen => screen.id);
		expect(ranked.slice(0, 5)).toEqual(['hatask.cal', 'hatask.todo', 'hatady.home', 'hatady.records', 'hatafeed.home']);
		expect(ranked).not.toContain('hatask.scratchpad');
		expect(ranked).not.toContain('hatafeed.issues');
		expect(ranked.at(-1)).toBe('hatask.emotion-analysis');
	});

	test('records in the existing account-local key and throttles the same legacy alias', () => {
		expect(HATAGOES_USAGE_ALIASES).toHaveLength(new Set(HATAGOES_USAGE_ALIASES).size);
		expect(HATAGOES_USAGE_ALIASES.length).toBeLessThan(64);
		expect(HATAGOES_USAGE_ALIASES.every(alias => /^[a-z]+$/.test(alias))).toBe(true);
		recordHatagoesScreenUsage('alice', 'hatask.cal', candidates, now);
		recordHatagoesScreenUsage('alice', 'hatask.cal', candidates, now + 30_000);
		expect(miLocalStorage.setItemAsJson).toHaveBeenCalledTimes(1);
		expect(readAkatsukiUsage('alice').cal.score).toBe(1);
		recordHatagoesScreenUsage('bob', 'hatady.records', candidates, now);
		expect(readAkatsukiUsage('bob').hyrecords.score).toBe(1);
		expect(readAkatsukiUsage('alice').hyrecords).toBeUndefined();
		expect([...saved.keys()]).toEqual(['hataskAkatsukiUsage:alice', 'hataskAkatsukiUsage:bob']);
	});

	test('ignores inaccessible IDs and malformed or expired saved usage', () => {
		saved.set('hataskAkatsukiUsage:alice', {
			cal: { score: 2, lastUsedAt: now },
			card: { score: Number.NaN, lastUsedAt: now },
			analyze: { score: 4, lastUsedAt: now - 91 * day },
			'hatask.todo': { score: 9, lastUsedAt: now },
		});
		const before = readAkatsukiUsage('alice');
		expect(rankHatagoesLauncherScreens(candidates, before, now)[0].id).toBe('hatask.cal');
		expect(recordHatagoesScreenUsage('alice', 'hatafeed.issues', candidates.filter(screen => screen.app !== 'hatafeed'), now)).toEqual(before);
		expect(recordHatagoesScreenUsage('alice', 'hatask.scratchpad', HATAGOES_CATALOG, now)).toEqual(before);
		expect(miLocalStorage.setItemAsJson).not.toHaveBeenCalled();
	});

	test('resolves standalone routes only within visible authorized destinations', () => {
		const ordinary = hatagoesUsageScreensForViewer({ policies: { canAccessHataFeed: false, canUseMascot: false } });
		expect(hatagoesUsageScreenForPath('/hatask/card-maker', ordinary)).toBeUndefined();
		expect(hatagoesUsageScreenForPath('/hatask?tab=todo', ordinary)?.id).toBe('hatask.todo');
		expect(hatagoesUsageScreenForPath('/scratchpad', ordinary)).toBeUndefined();
		expect(hatagoesUsageScreenForPath('/mascot', ordinary)).toBeUndefined();
		expect(hatagoesUsageScreenForPath('/hatafeed?tab=issues', ordinary)).toBeUndefined();
		const staff = hatagoesUsageScreensForViewer({ isModerator: true, policies: { canUseMascot: true } });
		expect(hatagoesUsageScreenForPath('/hatafeed?tab=issues', staff)?.id).toBe('hatafeed.issues');
		expect(hatagoesUsageScreenForPath('/hatask?tab=review', staff)?.id).toBe('hatask.review');
	});

	// 旗鯖fork: Recap のタイルは状態（期間中か・作れるか）で出し入れする。使った回数の別名は持たない（季節のタイルで、並びは目録の順に任せる）
	test('shows the Recap tile only while the Recap status makes it visible', () => {
		const viewer = { policies: {} };
		const has = () => hatagoesUsageScreensForViewer(viewer).some(screen => screen.id === 'hatask.recap');
		hataskRecapStatus.value = null;
		expect(has()).toBe(false);
		hataskRecapStatus.value = { active: true, year: 2026, startsAt: '2026-12-14T15:00:00.000Z', endsAt: '2027-01-15T15:00:00.000Z', limit: 3, used: 0, remaining: 3, createdAt: null };
		expect(has()).toBe(true);
		hataskRecapStatus.value = { ...hataskRecapStatus.value, active: false };
		expect(has()).toBe(false);
		hataskRecapStatus.value = null;
		expect(HATAGOES_USAGE_ALIAS['hatask.recap']).toBeUndefined();
	});
});
