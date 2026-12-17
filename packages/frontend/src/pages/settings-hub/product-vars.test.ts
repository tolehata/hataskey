/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import tinycolor from 'tinycolor2';
import { describe, expect, test, vi } from 'vitest';
import darkTheme from '@@/themes/_dark.json5';
import lightTheme from '@@/themes/_light.json5';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

const { hubProductVars } = await import('./product-vars.js');
const { HATA_LOOK_THEMES, HATA_LOOK_TOKENS, hataLookControlVars } = await import('@/utility/hata-look.js');

type Name = `--MI_THEME-${string}`;

/** パネルの中に、そのまま描く製品の部品。使う物が増えたら足す。panels/ から読み込む物は自動で入る */
const used = [
	...['MkInput', 'MkTextarea', 'MkButton', 'MkSwitch', 'MkSelect', 'MkFolder', 'MkInfo', 'MkUserCardMini', 'MkPagination', 'MkNoteCharmSettings'].map(name => `components/${name}.vue`),
	'pages/settings/2fa.vue',
	'components/external-account/SigninConnection.vue',
	'components/concrnt/ConcrntApproval.vue',
	'components/concrnt/ConcrntVerifiedId.vue',
	// どこからでも使える部品とクラス
	...readdirSync(resolve('src/components/global')).filter(name => name.endsWith('.vue') || name === 'MkMfm.ts').map(name => `components/global/${name}`),
	'style.scss',
].map(path => resolve('src', path));

const panelsDir = resolve('src/pages/settings-hub/panels');
const panels = existsSync(panelsDir) ? readdirSync(panelsDir, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.vue')).map(name => join(panelsDir, name)) : [];

function locate(from: string, path: string): string | null {
	const base = path.startsWith('@/') ? resolve('src', path.slice(2))
		: path.startsWith('@@/') ? resolve('../frontend-shared', path.slice(3))
		: path.startsWith('.') ? resolve(dirname(from), path) : null;
	return base != null && /\.(vue|css|scss)$/.test(base) && existsSync(base) ? base : null;
}

/** 描かれる部品とスタイルを、読み込みをたどって集める。os.popup で開く物（画面の外側に出る）の import() は、たどらない */
function collect(roots: readonly string[]): Map<string, string> {
	const files = new Map<string, string>();
	const queue = [...roots];
	for (let file = queue.pop(); file != null; file = queue.pop()) {
		if (files.has(file)) continue;
		const code = readFileSync(file, 'utf8');
		files.set(file, code);
		for (const [, path] of code.matchAll(/(?:\bfrom|\bimport|@use|@import|defineAsyncComponent\(\(\) => import\()\s*['"]([^'"]+)['"]/g)) {
			const next = locate(file, path);
			if (next != null) queue.push(next);
		}
	}
	return files;
}

function contrast(text: string, ground: string, behind: string): number {
	const { a, ...rgb } = tinycolor(ground).toRgb();
	return tinycolor.readability(text, tinycolor.mix(behind, rgb, a * 100));
}

describe('hubProductVars', () => {
	const vars = hubProductVars('night');

	test('製品のテーマが決めている色を、1 つも欠かさない', () => {
		const names = [...new Set([...Object.keys(lightTheme.props), ...Object.keys(darkTheme.props)])];
		expect(names.filter(name => !(`--MI_THEME-${name}` in vars))).toEqual([]);
	});

	test('パネルの中の部品が読む色は、すべてある', () => {
		const files = collect([...used, ...panels]);
		expect(files.size).toBeGreaterThan(60);
		const missing = [...files].flatMap(([file, code]) => [...code.matchAll(/--MI_THEME-[\w-]+/g)]
			// 部品が自分で決めている寸法（MkModalWindow の headerHeight）
			.filter(([name]) => !new RegExp(`${name}\\s*:`).test(code) && !(name in vars))
			.map(([name]) => `${name} ${file}`));
		expect([...new Set(missing)]).toEqual([]);
	});

	test.each(HATA_LOOK_THEMES)('%s：決まった値だけを渡す。外側のテーマの色は混ざらない', theme => {
		for (const [name, value] of Object.entries(hubProductVars(theme))) {
			expect(name).toMatch(/^--MI_THEME-\w+$/);
			expect(value, name).not.toContain('var(');
			if (name !== '--MI_THEME-panelBorder') expect(tinycolor(value).isValid(), `${name}: ${value}`).toBe(true);
		}
	});

	test('設定画面の操作の部品と同じ色から作る', () => {
		for (const theme of HATA_LOOK_THEMES) {
			const { '--MI_THEME-accent': accent, ...rest } = hataLookControlVars(theme);
			expect(hubProductVars(theme)).toMatchObject({ '--MI_THEME-fgOnAccent': rest['--MI_THEME-fgOnAccent'], '--MI_THEME-buttonBg': rest['--MI_THEME-buttonBg'], '--MI_THEME-bg': HATA_LOOK_TOKENS[theme].bg });
			// アクセントは、淡いアクセントの上でも読めるように、明るさだけが動くことがある
			const before = tinycolor(accent).toHsl();
			const after = tinycolor(hubProductVars(theme)['--MI_THEME-accent']).toHsl();
			if (before.s > 0) expect(Math.abs(before.h - after.h), theme).toBeLessThan(3);
			expect(Math.abs(before.l - after.l), theme).toBeLessThan(.12);
		}
	});

	const texts: [text: string, grounds: string[]][] = [
		['fg', ['panel', 'bg', 'popup', 'panelHighlight', 'buttonBg', 'buttonHoverBg', 'folderHeaderBg', 'folderHeaderHoverBg', 'windowHeader']],
		['fgTransparentWeak', ['panel', 'bg']],
		['fgMuted', ['panel', 'bg']],
		['fgTransparent', ['panel', 'bg']],
		['error', ['panel', 'bg', 'buttonBg', 'buttonHoverBg']],
		['warn', ['panel', 'bg']],
		['success', ['panel', 'bg', 'folderHeaderBg', 'folderHeaderHoverBg']],
		['link', ['panel', 'bg', 'infoBg', 'infoWarnBg']],
		['mention', ['panel', 'bg']],
		['hashtag', ['panel', 'bg']],
		['renote', ['panel', 'bg']],
		['accent', ['panel', 'bg', 'accentedBg', 'folderHeaderHoverBg']],
		['infoFg', ['infoBg']],
		['infoWarnFg', ['infoWarnBg']],
		['fgOnAccent', ['accent', 'accentLighten', 'buttonGradateA', 'buttonGradateB']],
		['switchOnFg', ['switchOnBg']],
		['fgOnWhite', ['#fff']],
	];

	test.each(texts)('24 テーマで、%s は %j の上で 4.5 以上', (text, grounds) => {
		expect(HATA_LOOK_THEMES).toHaveLength(24);
		const low = HATA_LOOK_THEMES.flatMap(theme => {
			const color = (name: string) => name.startsWith('#') ? name : hubProductVars(theme)[`--MI_THEME-${name}` as Name];
			return grounds.flatMap(ground => ['panel', 'bg']
				.map(behind => contrast(color(text), color(ground), color(behind)))
				.filter(ratio => ratio < 4.5)
				.map(ratio => `${theme} ${ground} ${ratio.toFixed(2)}`));
		});
		expect(low).toEqual([]);
	});
});
