/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('./misskey-api.js', () => ({ misskeyApi: api }));
import { HATAGOES_RETIRED_KEYS, useHatagoesPreferences } from './hatagoes-preferences.js';
import { getHatagoesAppPinCandidates, HATAGOES_APP_PIN_LIMIT, normalizeHatagoesAppPins } from './hatagoes-app-pins.js';
import { DEFAULT_HATAGOES_HATASK_PINS } from './hatagoes-hatask-pins.js';

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>(done => { resolve = done; });
	return { promise, resolve };
}

describe('HataGoes account preferences', () => {
	// 段階⑦（2026-11-18 利用者の裁定「データも消す」）：旧 HataGoes ホームのテーマ・カードは読みも書きもせず、見つけたら registry から消す
	test('removes only the retired home theme and card keys it finds, and never reads them', async () => {
		const saved = { theme: { theme: 'christmas', darkMode: true, autoTheme: false }, cards: [{ id: 'meal', hidden: true }], cardsV3: [{ id: 'daily', hidden: true }], appPins: ['hatask.recipe'], homeV4: { widgets: ['rss'] } };
		api.mockReset().mockImplementation(async (endpoint: string) => endpoint === 'i/registry/get-all' ? saved : null);
		const prefs = useHatagoesPreferences();
		await prefs.load();
		await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
		expect(api.mock.calls.filter(call => call[0] === 'i/registry/remove').map(call => call[1])).toEqual(HATAGOES_RETIRED_KEYS.map(key => ({ scope: ['client', 'hatagoes'], key })));
		expect(api.mock.calls.some(call => call[0] === 'i/registry/set')).toBe(false); // 消すだけで、何も書かない
		expect(api.mock.calls.some(call => (call[1] as { scope?: string[] }).scope?.join('/') === 'client/hatask')).toBe(false); // Hatask の設定は読まない
		expect(prefs.appPins.value).toEqual(['hatask.recipe']);
		expect(prefs.homeLayout.value.widgets).toEqual(['rss']);
		expect('theme' in prefs).toBe(false);
		expect('cards' in prefs).toBe(false);
		expect('cardsV3' in prefs).toBe(false);
	});

	test('asks to remove nothing when the old keys are already gone, and a failed removal does not block loading', async () => {
		api.mockReset().mockResolvedValue({ appPins: [] });
		const clean = useHatagoesPreferences();
		await clean.load();
		expect(api.mock.calls.some(call => call[0] === 'i/registry/remove')).toBe(false);
		api.mockReset().mockImplementation(async (endpoint: string) => {
			if (endpoint === 'i/registry/get-all') return { theme: { theme: 'koke' }, appPins: ['hatask.recipe'] };
			throw new Error('offline');
		});
		const prefs = useHatagoesPreferences();
		await prefs.load();
		await Promise.resolve(); await Promise.resolve();
		expect(api.mock.calls.filter(call => call[0] === 'i/registry/remove')).toHaveLength(1); // 陽性対照：消そうとはした
		expect(prefs.ready.value).toBe(true);
		expect(prefs.error.value).toBe(false);
		expect(prefs.appPins.value).toEqual(['hatask.recipe']);
	});

	test('saves the merged home layout under homeV4', async () => {
		api.mockReset().mockImplementation(async (endpoint: string) => endpoint === 'i/registry/get-all' ? {} : null);
		const prefs = useHatagoesPreferences();
		await prefs.load();
		await prefs.save('homeV4', { hidden: ['meal'], widgets: ['memo'] });
		expect(api.mock.calls.at(-1)?.[1]).toEqual({ scope: ['client', 'hatagoes'], key: 'homeV4', value: prefs.homeLayout.value });
		expect(prefs.homeLayout.value.hidden).toEqual(['meal']);
	});

	test('K22 app pins start empty and normalize only explicit candidates up to eight', () => {
		expect(normalizeHatagoesAppPins(undefined)).toEqual([]);
		expect(normalizeHatagoesAppPins([])).toEqual([]);
		expect(normalizeHatagoesAppPins(['hatask.cal', 'hatask.recipe', 'hatask.side-studio'])).toEqual(['hatask.recipe', 'hatask.side-studio']);
		expect(HATAGOES_APP_PIN_LIMIT).toBe(8);
		expect(normalizeHatagoesAppPins([
			'hatask.recipe', 'hatask.recipe', 'hatask.cal', 'hatask.appearance', 'hatask.side-studio',
			'hatask.earthquake', 'hatask.games', 'hatask.qr', 'hatask.scratchpad', 'hatask.pages', 'hatask.gallery',
		])).toEqual([
			'hatask.recipe', 'hatask.appearance', 'hatask.side-studio', 'hatask.earthquake',
			'hatask.games', 'hatask.qr', 'hatask.scratchpad', 'hatask.pages',
		]);
		const candidates = getHatagoesAppPinCandidates();
		expect(candidates.find(item => item.id === 'hatask.recipe')?.group).toBe('hatask');
		expect(candidates.find(item => item.id === 'hatask.side-studio')?.group).toBe('hataskey');
		for (const id of ['hatask.cal', 'hatask.todo', 'hatask.mood', 'hatask.meal', 'hatask.today', 'hatask.apps', 'hatask.tools', 'hatask.review', 'hatask.support-admin']) {
			expect(candidates.some(item => item.id === id)).toBe(false);
		}
	});

	test('loads and saves app pins independently under the HataGoes registry scope', async () => {
		api.mockReset().mockImplementation(async (endpoint: string, params: { scope: string[]; key?: string }) => {
			if (endpoint === 'i/registry/get-all' && params.scope.join('/') === 'client/hatagoes') return { theme: { theme: 'akatsuki' }, appPins: ['hatask.recipe', 'unknown', 'hatask.recipe'] };
			if (endpoint === 'i/registry/set') return null;
			throw new Error(endpoint);
		});
		const prefs = useHatagoesPreferences();
		await prefs.load();
		expect(prefs.appPins.value).toEqual(['hatask.recipe']);
		await prefs.save('appPins', ['hatask.side-studio', 'hatask.side-studio', 'hatask.cal']);
		expect(api.mock.calls.at(-1)?.[1]).toEqual({ scope: ['client', 'hatagoes'], key: 'appPins', value: ['hatask.side-studio'] });
		expect(prefs.appPins.value).toEqual(['hatask.side-studio']);
	});

	test('saves Hatask capsule pins under a separate account key', async () => {
		api.mockReset().mockResolvedValue({ theme: { theme: 'akatsuki' }, pins: ['hatady.records'], appPins: ['hatask.recipe'] });
		const prefs = useHatagoesPreferences();
		await prefs.load();
		expect(prefs.hataskPins.value).toEqual(DEFAULT_HATAGOES_HATASK_PINS);
		await prefs.save('hataskPins', ['hatask.today', 'hatask.recipe', 'hatask.garden']);
		expect(api.mock.calls.at(-1)?.[1]).toEqual({ scope: ['client', 'hatagoes'], key: 'hataskPins', value: ['hatask.today', 'hatask.recipe', 'hatask.garden'] });
		expect(prefs.pins.value).toEqual(['hatady.records']);
		expect(prefs.appPins.value).toEqual(['hatask.recipe']);
	});

	test('desktop Hatask pins read mobile fallback and save a sixth choice independently', async () => {
		const mobile = ['hatask.today', 'hatask.recipe', 'hatask.garden', 'hatask.todo', 'hatask.meal'];
		api.mockReset().mockResolvedValue({ theme: { theme: 'akatsuki' }, hataskPins: mobile });
		const prefs = useHatagoesPreferences();
		await prefs.load();
		expect(prefs.hataskPinsDesktop.value).toEqual(mobile);
		expect(api.mock.calls.filter(call => call[0] === 'i/registry/set')).toHaveLength(0);
		await prefs.save('hataskPins', ['hatask.today', 'hatask.cal']);
		expect(prefs.hataskPinsDesktop.value).toEqual(['hatask.today', 'hatask.cal']);
		await prefs.save('hataskPinsDesktop', [...mobile, 'hatask.cal']);
		expect(api.mock.calls.at(-1)?.[1]).toEqual({ scope: ['client', 'hatagoes'], key: 'hataskPinsDesktop', value: [...mobile, 'hatask.cal'] });
		expect(prefs.hataskPins.value).toEqual(['hatask.today', 'hatask.cal']);
		expect(prefs.hataskPinsDesktop.value).toEqual([...mobile, 'hatask.cal']);
		await prefs.save('hataskPins', mobile);
		expect(prefs.hataskPinsDesktop.value).toEqual([...mobile, 'hatask.cal']);
	});

	test('failed app pin save keeps the last persisted selection', async () => {
		api.mockReset().mockResolvedValueOnce({ appPins: ['hatask.recipe'] }).mockRejectedValueOnce(new Error('offline'));
		const prefs = useHatagoesPreferences();
		await prefs.load();
		await expect(prefs.save('appPins', ['hatask.gallery'])).rejects.toThrow('offline');
		expect(prefs.appPins.value).toEqual(['hatask.recipe']);
		expect(prefs.error.value).toBe(true);
	});
	test('a failed read leaves preferences locked and never writes defaults', async () => {
		api.mockReset().mockRejectedValue(new Error('offline'));
		const prefs = useHatagoesPreferences();
		await prefs.load();
		expect(prefs.ready.value).toBe(false);
		expect(prefs.error.value).toBe(true);
		await expect(prefs.save('homeV4', {})).rejects.toThrow('not loaded');
		expect(api.mock.calls.map(call => call[0])).toEqual(['i/registry/get-all']);
	});

	test('late load cannot overwrite the newer response', async () => {
		const first = deferred<Record<string, unknown>>();
		api.mockReset().mockImplementationOnce(() => first.promise).mockResolvedValue({ appPins: ['hatask.recipe'] });
		const prefs = useHatagoesPreferences();
		const oldLoad = prefs.load();
		await prefs.load();
		first.resolve({ appPins: ['hatask.gallery'] });
		await oldLoad;
		expect(prefs.appPins.value).toEqual(['hatask.recipe']);
		expect(api.mock.calls.filter(call => call[0] === 'i/registry/set')).toHaveLength(0);
	});
});
