/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
import {
	fallbackHataLook, HATA_LOOK_NAMES, HATA_LOOK_THEMES, HATA_LOOK_TOKENS, hataLookVars, hataTodayWindowMask,
	isHataLookTheme, isLightHataLook, loadHataLookMigrating, normalizeHataLookChoice, useHataLook,
} from './hata-look.js';

beforeEach(() => { api.mockReset(); });

describe('HataLook tokens', () => {
	test('has exactly the eight redesign themes, each with a name and every token', () => {
		expect(HATA_LOOK_THEMES).toEqual(['night', 'day', 'sumi', 'yuki', 'sakura', 'koke', 'noel', 'hinata']);
		const keys = ['bg', 'panel', 'panel2', 'line', 'line2', 'text', 'sub', 'muted', 'accent', 'onAccent', 'accentSoft'];
		for (const theme of HATA_LOOK_THEMES) {
			expect(Object.keys(HATA_LOOK_TOKENS[theme]).sort()).toEqual([...keys].sort());
			expect(HATA_LOOK_NAMES[theme].en).not.toBe('');
		}
	});

	test('old themes are not part of the new set', () => {
		for (const old of ['akatsuki', 'kisetsu', 'kashin', 'suri', 'hatakyu', 'halloween', 'christmas']) expect(isHataLookTheme(old)).toBe(false);
	});

	test('Noel no longer looks like Koke (different background and accent)', () => {
		expect(HATA_LOOK_TOKENS.noel.bg).not.toBe(HATA_LOOK_TOKENS.koke.bg);
		expect(HATA_LOOK_TOKENS.noel.accent).not.toBe(HATA_LOOK_TOKENS.koke.accent);
	});

	test('maps tokens to --hl-* variables', () => {
		const vars = hataLookVars('day') as Record<string, string>;
		expect(vars['--hl-bg']).toBe('#F3F1EC');
		expect(vars['--hl-on-accent']).toBe('#FFFFFF');
		expect(Object.keys(vars)).toHaveLength(11);
	});

	test('only Day, Sakura and Hinata are light', () => {
		expect(HATA_LOOK_THEMES.filter(isLightHataLook)).toEqual(['day', 'sakura', 'hinata']);
		expect(fallbackHataLook(true)).toBe('night');
		expect(fallbackHataLook(false)).toBe('day');
	});
});

describe('today window fade', () => {
	test('every theme fades both edges all the way to transparent', () => {
		for (const theme of HATA_LOOK_THEMES) {
			for (const layout of ['desktop', 'mobile'] as const) {
				const mask = hataTodayWindowMask(theme, layout);
				expect(mask.startsWith('linear-gradient(to bottom, transparent 0%')).toBe(true);
				expect(mask.endsWith('transparent 100%)')).toBe(true);
			}
		}
	});

	test('light themes use a shorter fade than dark themes', () => {
		expect(hataTodayWindowMask('day', 'desktop')).toContain('#000 7%, #000 93%');
		expect(hataTodayWindowMask('night', 'desktop')).toContain('#000 9%, #000 91%');
		expect(hataTodayWindowMask('hinata', 'mobile')).toContain('#000 6%, #000 88%');
		expect(hataTodayWindowMask('koke', 'mobile')).toContain('#000 8%, #000 84%');
	});
});

describe('saved choice', () => {
	test('a broken or old value counts as not chosen yet', () => {
		expect(normalizeHataLookChoice(undefined)).toBeNull();
		expect(normalizeHataLookChoice({ theme: 'akatsuki' })).toBeNull();
		expect(normalizeHataLookChoice({ theme: 'sakura', chosenAt: '2026-11-15T00:00:00.000Z' })).toEqual({ theme: 'sakura', chosenAt: '2026-11-15T00:00:00.000Z' });
	});

	test('reads only the new key and never writes a default when the key is missing', async () => {
		api.mockRejectedValueOnce({ code: 'NO_SUCH_KEY' });
		const look = useHataLook({ prefersDark: () => false });
		await look.load();
		expect(api).toHaveBeenCalledTimes(1);
		expect(api).toHaveBeenCalledWith('i/registry/get', { scope: ['client', 'hatagoes'], key: 'look' });
		expect(look.ready.value).toBe(true);
		expect(look.choice.value).toBeNull();
		expect(look.theme()).toBe('day');
	});

	test('a failed read stays not-ready and writes nothing', async () => {
		api.mockRejectedValueOnce(new Error('network'));
		const look = useHataLook({ prefersDark: () => true });
		await look.load();
		expect(look.ready.value).toBe(false);
		expect(look.error.value).toBe(true);
		expect(api).toHaveBeenCalledTimes(1);
		expect(look.theme()).toBe('night');
	});

	test('saving writes the new key with the chosen theme', async () => {
		api.mockResolvedValueOnce(undefined);
		const look = useHataLook();
		await look.save('koke', new Date('2026-11-15T01:02:03.000Z'));
		expect(api).toHaveBeenCalledWith('i/registry/set', { scope: ['client', 'hatagoes'], key: 'look', value: { theme: 'koke', chosenAt: '2026-11-15T01:02:03.000Z' } });
		expect(look.theme()).toBe('koke');
		expect(look.saving.value).toBe(false);
	});

	test('a failed save keeps the previous choice', async () => {
		api.mockResolvedValueOnce({ theme: 'yuki', chosenAt: '' });
		const look = useHataLook();
		await look.load();
		api.mockRejectedValueOnce(new Error('network'));
		await expect(look.save('noel')).rejects.toThrow('network');
		expect(look.theme()).toBe('yuki');
		expect(look.saving.value).toBe(false);
	});
});

// 旗鯖fork: 最初のテーマ選択で「NEW LOOK」（移行）を出すか。
describe('loadHataLookMigrating', () => {
	function registry(goes: Record<string, unknown>, hatask: Record<string, unknown>) {
		api.mockImplementation(async (_endpoint: string, params: { scope: string[] }) => params.scope[1] === 'hatagoes' ? goes : hatask);
	}

	test('reads both scopes', async () => {
		registry({}, {});
		await loadHataLookMigrating();
		expect(api.mock.calls.map(call => call[1])).toEqual([{ scope: ['client', 'hatagoes'] }, { scope: ['client', 'hatask'] }]);
	});

	test('someone with nothing saved, or only the theme the old home writes for everyone, is new', async () => {
		registry({}, {});
		expect(await loadHataLookMigrating()).toBe(false);
		registry({ theme: { theme: 'akatsuki' }, look: { theme: 'night' } }, { other: 1 });
		expect(await loadHataLookMigrating()).toBe(false);
	});

	test('saved HataGoes settings or Hatask settings mean the previous version was used', async () => {
		registry({ theme: {}, pins: [] }, {});
		expect(await loadHataLookMigrating()).toBe(true);
		registry({ newHome: true }, {});
		expect(await loadHataLookMigrating()).toBe(true);
		registry({}, { settings: { theme: 'koke' } });
		expect(await loadHataLookMigrating()).toBe(true);
	});

	test('a failed read is left to the caller', async () => {
		api.mockRejectedValue(new Error('offline'));
		await expect(loadHataLookMigrating()).rejects.toThrow('offline');
	});
});
