/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	bowSvg, garlandBallSvg, garlandTileSvg, hankoSvg, hataSeasonVars, hataSvgUrl, hollySprigSvg, kagamimochiSvg, kasumiTileSvg, komaSvg, mizuhikiBowSvg,
	mizuhikiKnotSvg, mizuhikiLineSvg, nyCornerSvg, ornamentSvg, snowTileSvg, umeSvg, wreathSvg, xmasCornerSvg,
} from './hata-season-art.js';
import type { HataSeasonVarName } from './hata-season-art.js';

// 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 季節テーマの小さな絵と地のタイル
const builders: Record<string, () => string> = {
	hollySprigSvg, umeSvg, wreathSvg, kagamimochiSvg, ornamentSvg, komaSvg, hankoSvg, bowSvg, mizuhikiKnotSvg, xmasCornerSvg, nyCornerSvg,
	snowTileSvg, kasumiTileSvg, mizuhikiLineSvg, mizuhikiBowSvg,
	garland: garlandTileSvg,
	ballRed: () => garlandBallSvg(true),
	ballGold: () => garlandBallSvg(false),
};

const VAR_NAMES: HataSeasonVarName[] = ['--hs-motif', '--hs-empty', '--hs-loading', '--hs-done', '--hs-knot', '--hs-garland', '--hs-garland-ball-start', '--hs-garland-ball-end', '--hs-garland-knot', '--hs-corner'];
const XMLNS = '<svg xmlns="http://www.w3.org/2000/svg"';

describe('季節の絵', () => {
	test('every builder is deterministic', () => {
		for (const [name, build] of Object.entries(builders)) expect(build(), name).toBe(build());
	});

	test('svgs are self-contained', () => {
		for (const [name, build] of Object.entries(builders)) {
			const svg = build();
			expect(svg.startsWith(XMLNS), name).toBe(true);
			const rest = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
			expect(rest, name).not.toMatch(/http|href|@import/);
			for (const ref of rest.match(/url\([^)]*\)/g) ?? []) expect(ref.startsWith('url(#'), `${name}: ${ref}`).toBe(true);
		}
	});

	test('ids are unique inside each svg', () => {
		for (const [name, build] of Object.entries(builders)) {
			const svg = build();
			const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
			expect(new Set(ids).size, name).toBe(ids.length);
			for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids, `${name}: ${m[1]}`).toContain(m[1]);
		}
	});

	// 見直しで見つかった：玉は帯の繰り返しの中に描くと、幅によって透けた絵のボタンの後ろに入った。帯は綱と針だけにし、玉は別の絵にする
	test('garland tile is only the rope, and the balls are their own pictures', () => {
		const garland = garlandTileSvg();
		// 340px のたるみ 2 つで 1 枚
		expect(garland).toContain('width="680"');
		expect(garland).toContain('height="44"');
		expect(garland).not.toContain('data-hang');
		for (const red of [true, false]) {
			const ball = garlandBallSvg(red);
			expect(ball).toContain('width="24"');
			expect(ball).toContain('height="44"');
		}
		expect(garlandBallSvg(true)).not.toBe(garlandBallSvg(false));
	});

	// 見直しで見つかった：クリスマスでは絵の文字列がシェルの根に約 247KB 載っていた。針は色ごとに 1 本の path にまとめる
	test('needles are drawn as one path per colour', () => {
		expect(garlandTileSvg().match(/<path/g)?.length).toBeLessThanOrEqual(4);
		expect(xmasCornerSvg().match(/<path/g)?.length).toBeLessThan(80);
	});

	test('urls only escape what they must', () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0,0 L1.5,2" fill="#2D6A4A"/><text>50% é</text></svg>';
		const url = hataSvgUrl(svg);
		expect(url.startsWith('url("data:image/svg+xml,')).toBe(true);
		expect(url.endsWith('")')).toBe(true);
		const body = url.slice('url("data:image/svg+xml,'.length, -2);
		// 外の url("…") を閉じる " と、data URI で意味を持つ # % < > と、ASCII 以外は残さない
		expect(body).not.toMatch(/["#<>]|[^\x20-\x7E]/);
		expect(body).not.toMatch(/%(?![0-9A-F]{2})/);
		// 空白・, ・= ・/ は % にしない（短くするため）
		expect(body).toContain("d='M0,0 L1.5,2'");
		expect(decodeURIComponent(body).replace(/'/g, '"')).toBe(svg);
	});

	test('season art stays light', () => {
		for (const season of ['holly', 'shogatsu'] as const) {
			const sizes = Object.values(hataSeasonVars(season)).map(value => value.length);
			expect(sizes.reduce((a, b) => a + b, 0), season).toBeLessThan(80_000);
			for (const size of sizes) expect(size, season).toBeLessThan(30_000);
		}
	});

	test('season vars', () => {
		for (const season of ['holly', 'shogatsu'] as const) {
			const vars = hataSeasonVars(season);
			expect(Object.keys(vars).sort()).toEqual([...VAR_NAMES].sort());
			for (const [key, value] of Object.entries(vars)) {
				expect(value === 'none' || value.startsWith('url("data:image/svg+xml,'), `${season} ${key}`).toBe(true);
			}
			expect(hataSeasonVars(season)).toBe(vars);
		}
		expect(hataSeasonVars('holly')['--hs-done']).toBe('none');
		expect(hataSeasonVars('holly')['--hs-garland-knot']).toBe('none');
		expect(hataSeasonVars('holly')['--hs-garland']).toBe(hataSvgUrl(garlandTileSvg()));
		expect(hataSeasonVars('holly')['--hs-garland-ball-start']).toBe(hataSvgUrl(garlandBallSvg(true)));
		expect(hataSeasonVars('holly')['--hs-garland-ball-end']).toBe(hataSvgUrl(garlandBallSvg(false)));
		expect(hataSeasonVars('shogatsu')['--hs-garland-ball-start']).toBe('none');
		expect(hataSeasonVars('shogatsu')['--hs-garland-ball-end']).toBe('none');
		expect(hataSeasonVars('shogatsu')['--hs-done']).toBe(hataSvgUrl(hankoSvg()));
	});
});
