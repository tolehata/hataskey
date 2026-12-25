/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
import {
	fallbackHataLook, HATA_LOOK_BLENDS, HATA_LOOK_FAMILIES, HATA_LOOK_NAMES, HATA_LOOK_THEMES, HATA_LOOK_TOKENS, hataLookControlVars, hataLookVars, hataLookView, hataTodayWindowMask,
	hataLookSeason, hataLookSeasonPick, isHataLookTheme, isLightHataLook, loadHataLookMigrating, normalizeHataLookChoice, useHataLook,
} from './hata-look.js';
import { hataSvgUrl, kasumiTileSvg, snowTileSvg } from './hata-season-art.js';

function luminance(hex: string): number {
	const n = hex.replace('#', '');
	const [r, g, b] = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}

beforeEach(() => { api.mockReset(); });

describe('HataLook tokens', () => {
	// Hatask 統合の段階⑤：今の8種に、コーヒー・ポップ・ライト・アンティーク・オーロラ（明暗の2つずつ）を足した18種。
	// 2026-11-27：14.0 のリリースフィルムの黄緑×青を「芽吹き」（Sprout・Firefly）として足して20種。
	// 2026-12-02：ハタキュの昼「らくがき」・夜「よふかし」を足して22種。
	// 2026-12-12：季節にクリスマス（holly）・お正月（shogatsu）を足して24種。
	test('has exactly the twenty-four redesign themes, each with a name and every token', () => {
		expect(HATA_LOOK_THEMES).toEqual([
			'night', 'day', 'sumi', 'yuki', 'sakura', 'koke', 'noel', 'hinata', 'holly', 'shogatsu',
			'latte', 'espresso', 'soda', 'neon', 'paper', 'slate', 'parchment', 'walnut', 'nebula', 'opal',
			'sprout', 'firefly', 'rakugaki', 'yofukashi',
		]);
		expect(HATA_LOOK_NAMES.holly).toEqual({ en: 'Christmas', ja: 'クリスマス' });
		expect(HATA_LOOK_NAMES.shogatsu).toEqual({ en: 'New Year', ja: 'お正月' });
		expect(HATA_LOOK_NAMES.sprout).toEqual({ en: 'Sprout', ja: '芽吹き' });
		expect(HATA_LOOK_NAMES.firefly).toEqual({ en: 'Firefly', ja: '蛍' });
		expect(HATA_LOOK_NAMES.rakugaki).toEqual({ en: 'Rakugaki', ja: 'らくがき' });
		expect(HATA_LOOK_NAMES.yofukashi).toEqual({ en: 'Yofukashi', ja: 'よふかし' });
		const keys = ['bg', 'panel', 'panel2', 'line', 'line2', 'text', 'sub', 'muted', 'accent', 'onAccent', 'accentSoft'];
		for (const theme of HATA_LOOK_THEMES) {
			expect(Object.keys(HATA_LOOK_TOKENS[theme]).sort()).toEqual([...keys].sort());
			expect(HATA_LOOK_NAMES[theme].en).not.toBe('');
		}
	});

	test('old themes are not part of the new set', () => {
		for (const old of ['akatsuki', 'kisetsu', 'kashin', 'suri', 'hatakyu', 'halloween', 'christmas']) expect(isHataLookTheme(old)).toBe(false);
	});

	test('a saved old Christmas theme does not turn into the new one', () => {
		expect(normalizeHataLookChoice({ theme: 'christmas', chosenAt: '2026-12-01T00:00:00.000Z' })).toBeNull();
		expect(normalizeHataLookChoice({ theme: 'holly', chosenAt: '2026-12-01T00:00:00.000Z' })).toEqual({ theme: 'holly', chosenAt: '2026-12-01T00:00:00.000Z' });
	});

	// 2026-12-13：季節かどうかを決めるのはここだけ（シェルの data-season と、今日の窓の景色が見る）
	test('only the two seasonal themes have a season', () => {
		expect(hataLookSeason('holly')).toBe('holly');
		expect(hataLookSeason('shogatsu')).toBe('shogatsu');
		for (const theme of HATA_LOOK_THEMES.filter(t => t !== 'holly' && t !== 'shogatsu')) expect(hataLookSeason(theme)).toBeNull();
	});

	test('the seasonal pair are light, tiled with a small svg, and filled with their own accent', () => {
		for (const theme of ['holly', 'shogatsu'] as const) {
			const vars = hataLookVars(theme) as Record<string, string>;
			expect(vars['--hl-bg-image']).toContain('url("data:image/svg+xml,');
			expect(vars['--hl-accent-fill']).toBe(HATA_LOOK_TOKENS[theme].accent);
		}
		// 2026-12-13：お正月は霞と青海波の繰り返しのタイル 1 枚、クリスマスは金と緑のにじみの下に雪の結晶のタイル
		expect(HATA_LOOK_BLENDS.shogatsu!.bgImage).toBe(hataSvgUrl(kasumiTileSvg()));
		expect(HATA_LOOK_BLENDS.holly!.bgImage.endsWith(hataSvgUrl(snowTileSvg()))).toBe(true);
		expect(HATA_LOOK_TOKENS.holly.bg).not.toBe(HATA_LOOK_TOKENS.noel.bg);
	});

	test('Noel no longer looks like Koke (different background and accent)', () => {
		expect(HATA_LOOK_TOKENS.noel.bg).not.toBe(HATA_LOOK_TOKENS.koke.bg);
		expect(HATA_LOOK_TOKENS.noel.accent).not.toBe(HATA_LOOK_TOKENS.koke.accent);
	});

	test('ピルとボタンにはクリスマスを含む各テーマのアクセントと対になる文字色を使う', () => {
		for (const theme of HATA_LOOK_THEMES) {
			const vars = hataLookControlVars(theme) as Record<string, string>;
			const tokens = HATA_LOOK_TOKENS[theme];
			expect(vars['--MI_THEME-fgOnAccent']).toBe(tokens.onAccent);
			for (const key of ['accent', 'buttonGradateA', 'buttonGradateB']) {
				expect(vars['--MI_THEME-' + key]).toBe(tokens.accent);
			}
		}
	});

	test('maps tokens to --hl-* variables', () => {
		const vars = hataLookVars('day') as Record<string, string>;
		expect(vars['--hl-bg']).toBe('#F3F1EC');
		expect(vars['--hl-on-accent']).toBe('#FFFFFF');
		// 段階⑤：にじみとピルの塗り。オーロラ以外はにじみなし・アクセントの単色
		expect(vars['--hl-bg-image']).toBe('none');
		expect(vars['--hl-accent-fill']).toBe('#C43F5B');
		expect(Object.keys(vars)).toHaveLength(13);
		const aurora = hataLookVars('nebula') as Record<string, string>;
		expect(aurora['--hl-bg-image']).toContain('radial-gradient');
		expect(aurora['--hl-accent-fill']).toBe('linear-gradient(120deg, #E58BD0, #B48CFF 52%, #7FA0FF)');
	});

	test('the light themes are the bright half of each family', () => {
		expect(HATA_LOOK_THEMES.filter(isLightHataLook)).toEqual(['day', 'sakura', 'hinata', 'holly', 'shogatsu', 'latte', 'soda', 'paper', 'parchment', 'opal', 'sprout', 'rakugaki']);
	});

	test('the families list every theme exactly once, in the theme order', () => {
		expect(HATA_LOOK_FAMILIES.map(family => family.label)).toEqual(['定番', '和', '季節', 'コーヒー', 'ポップ', 'ライト', 'アンティーク', 'オーロラ', '芽吹き', 'ハタキュ']);
		expect(HATA_LOOK_FAMILIES.flatMap(family => family.themes)).toEqual([...HATA_LOOK_THEMES]);
		// にじみとグラデーションのピルを持つのは、オーロラと芽吹き（黄緑と青がにじむ）。地の模様はハタキュ（方眼・星と罫線）と季節の明るい2種（雪・青海波）も持つ
		expect(Object.keys(HATA_LOOK_BLENDS)).toEqual(['nebula', 'opal', 'sprout', 'firefly', 'rakugaki', 'yofukashi', 'holly', 'shogatsu']);
	});

	test('every text color reads at 4.5:1 or more on its grounds, including over the aurora gradients', () => {
		const failures: string[] = [];
		for (const theme of HATA_LOOK_THEMES) {
			const t = HATA_LOOK_TOKENS[theme];
			const pairs: [string, string, string][] = [];
			for (const fg of ['text', 'sub', 'muted'] as const) for (const bg of ['bg', 'panel', 'panel2'] as const) pairs.push([`${fg}/${bg}`, t[fg], t[bg]]);
			pairs.push(['accent/panel', t.accent, t.panel], ['onAccent/accent', t.onAccent, t.accent]);
			for (const stop of HATA_LOOK_BLENDS[theme]?.fill.match(/#[0-9A-Fa-f]{6}/g) ?? []) pairs.push([`onAccent/${stop}`, t.onAccent, stop]);
			for (const [label, fg, bg] of pairs) if (contrast(fg, bg) < 4.5) failures.push(`${theme} ${label} ${contrast(fg, bg).toFixed(2)}`);
		}
		expect(failures).toEqual([]);
		// 測り方が効いていること（薄い組み合わせは 4.5 に届かない）
		expect(contrast('#A0A0A0', '#B0B0B0')).toBeLessThan(4.5);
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

	test('別の画面での保存は即座に反映し、遅れた読み込みや保存失敗で戻さない', async () => {
		const hatask = useHataLook();
		const chat = useHataLook();
		let resolve!: (value: unknown) => void;
		api.mockReturnValueOnce(new Promise(done => { resolve = done; }));
		const loading = hatask.load();
		api.mockResolvedValueOnce(undefined);
		await chat.save('holly');
		expect(hatask.theme()).toBe('holly');
		resolve({ theme: 'day', chosenAt: '' });
		await loading;
		expect(hatask.theme()).toBe('holly');
		api.mockRejectedValueOnce(new Error('network'));
		await expect(hatask.save('yuki')).rejects.toThrow('network');
		expect(chat.theme()).toBe('holly');
		api.mockResolvedValueOnce(undefined);
		await hatask.save('night');
		expect(chat.theme()).toBe('night');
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

// 旗鯖fork(2026-12-08): 外から差し込まれた見た目（Hataskey UI V の臨時のページが、暗いガラスに合わせて渡す）。
// 差し込みがあれば描くテーマと「選び済み」はそれ、無ければ useHataLook の値をそのまま使う。
describe('hataLookView', () => {
	async function lookWith(saved: unknown) {
		if (saved === undefined) api.mockRejectedValueOnce({ code: 'NO_SUCH_KEY' });
		else api.mockResolvedValueOnce(saved);
		const look = useHataLook({ prefersDark: () => false });
		await look.load();
		return look;
	}

	test('without a handed-in look, the saved theme and choice are used as they are', async () => {
		const chose = hataLookView(await lookWith({ theme: 'sakura', chosenAt: '' }), null);
		expect(chose.own).toBe(true);
		expect(chose.theme()).toBe('sakura');
		expect(chose.chosen()).toBe(true);
		expect(chose.needsChoice()).toBe(false);
		const fresh = hataLookView(await lookWith(undefined), null);
		expect(fresh.theme()).toBe('day');
		expect(fresh.chosen()).toBe(false);
		expect(fresh.needsChoice()).toBe(true);
	});

	test('a look that has not loaded yet neither counts as chosen nor asks', () => {
		const view = hataLookView(useHataLook({ prefersDark: () => true }), null);
		expect(view.theme()).toBe('night');
		expect(view.chosen()).toBe(false);
		expect(view.needsChoice()).toBe(false);
	});

	test('a handed-in chosen look replaces the theme and never asks for the first choice', async () => {
		for (const saved of [{ theme: 'sakura', chosenAt: '' }, undefined]) {
			const view = hataLookView(await lookWith(saved), { theme: 'night', chosen: true });
			expect(view.own).toBe(false);
			expect(view.theme()).toBe('night');
			expect(view.chosen()).toBe(true);
			expect(view.needsChoice()).toBe(false);
		}
	});

	test('a handed-in look that is not marked chosen only replaces the theme', async () => {
		const view = hataLookView(await lookWith(undefined), { theme: 'night', chosen: false });
		expect(view.theme()).toBe('night');
		expect(view.chosen()).toBe(false);
		expect(view.needsChoice()).toBe(true);
	});

	test('follows the saved look as it changes', async () => {
		const look = await lookWith(undefined);
		const view = hataLookView(look, null);
		api.mockResolvedValueOnce(undefined);
		await look.save('koke');
		expect(view.theme()).toBe('koke');
		expect(view.chosen()).toBe(true);
		expect(view.needsChoice()).toBe(false);
	});
});

// 旗鯖fork: 最初のテーマ選択で「NEW LOOK」（移行）を出すか。
describe('loadHataLookMigrating', () => {
	function registry(goes: Record<string, unknown>, hatask: Record<string, unknown>) {
		api.mockImplementation(async (_endpoint: string, params: { scope: string[] }) => params.scope[1] === 'hatagoes' ? goes : hatask);
	}

	test('reads both scopes, asking Hatask only for the key it looks at', async () => {
		registry({}, {});
		await loadHataLookMigrating();
		expect(api.mock.calls.map(call => call[1])).toEqual([{ scope: ['client', 'hatagoes'] }, { scope: ['client', 'hatask'], keys: ['settings'] }]);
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

describe('season pick', () => {
	const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
	test('Christmas from Dec 1 to Dec 25, New Year from Jan 1 to Jan 15, both ends included', () => {
		expect(hataLookSeasonPick('holly', at(2026, 12, 1, 0, 0))).toBe(true);
		expect(hataLookSeasonPick('holly', at(2026, 12, 25, 23, 59))).toBe(true);
		expect(hataLookSeasonPick('holly', at(2026, 11, 30, 23, 59))).toBe(false);
		expect(hataLookSeasonPick('holly', at(2026, 12, 26, 0, 0))).toBe(false);
		expect(hataLookSeasonPick('shogatsu', at(2027, 1, 1, 0, 0))).toBe(true);
		expect(hataLookSeasonPick('shogatsu', at(2027, 1, 15, 23, 59))).toBe(true);
		expect(hataLookSeasonPick('shogatsu', at(2027, 1, 16, 0, 0))).toBe(false);
		expect(hataLookSeasonPick('shogatsu', at(2026, 12, 31, 23, 59))).toBe(false);
	});
	test('other themes are never picked', () => {
		for (const theme of HATA_LOOK_THEMES.filter(t => t !== 'holly' && t !== 'shogatsu')) {
			expect(hataLookSeasonPick(theme, at(2026, 12, 12))).toBe(false);
			expect(hataLookSeasonPick(theme, at(2027, 1, 3))).toBe(false);
		}
	});
});
