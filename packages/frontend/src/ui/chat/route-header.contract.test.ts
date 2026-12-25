/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI C（ui/code.vue）は、根の側に題のバー（戻る・h1）を持つ。
// 画面の見出しをそのバーへ移して 1 本にするのは PageWithHeader（と、useChatHeader を自分で呼ぶ画面）だけ。
// ルートの画面が MkPageHeader を直接置くと移らず、タイトルバーが二重になる（2026-12-24 利用者の指摘：地震・津波情報）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// ⚠️new URL(..., import.meta.url) は Vite が書き換えるので使わない。process.cwd()（packages/frontend）基準
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');
/** テンプレートのコメントに書いた部品の名前は数えない */
const withoutComments = (source: string) => source.replace(/<!--[\s\S]*?-->/g, '');

/** router.definition.ts が読むルートの画面（src からの相対パス） */
const routePages = [...new Set(
	[...read('router.definition.ts').matchAll(/import\('@\/(pages\/[^']+\.vue)'\)/g)].map(match => match[1]),
)].sort();

/** MkPageHeader を直接置いていて、UI C のバーへ移す道（PageWithHeader・useChatHeader）を持たない */
function placesHeaderDirectly(path: string) {
	const source = withoutComments(read(path));
	return source.includes('<MkPageHeader') && !source.includes('<PageWithHeader') && !source.includes('useChatHeader');
}

/**
 * まだ直していない画面と、その理由。直したらここから外す。
 * 新しい画面をここに足さない（PageWithHeader を使う）。
 */
const KNOWN_DIRECT: Record<string, string> = {
	// upstream のファイル。見出しのタブ（v-model:tab）と自前の MkSwiper を持ち、PageWithHeader も tabs があると MkSwiper を挟むので、
	// 載せ替えるにはスワイプの二重を避ける直しが要る。地震・津波情報の指摘の外なので分けて扱う
	'pages/drive.file.vue': 'upstream。タブと自前の MkSwiper を持つので、載せ替えは別に扱う',
};

describe('UI C のタイトルバーとルートの画面の見出し', () => {
	test('router.definition.ts からルートの画面を拾えている', () => {
		expect(routePages.length).toBeGreaterThan(100);
		expect(routePages).toContain('pages/earthquake.vue');
		expect(routePages).toContain('pages/mascot.vue');
	});

	test('ルートの画面は MkPageHeader を直接置かない（UI C でタイトルバーが二重になる）', () => {
		const direct = routePages.filter(placesHeaderDirectly);
		expect(direct.filter(path => !(path in KNOWN_DIRECT))).toEqual([]);
	});

	test('許可リストの画面は、今も直接置いている（直したら許可リストから外す）', () => {
		for (const path of Object.keys(KNOWN_DIRECT)) {
			expect(routePages, path).toContain(path);
			expect(placesHeaderDirectly(path), path).toBe(true);
		}
	});

	test('地震・津波情報は PageWithHeader に載り、HataGoes の殻の中（embedded）では見出しを出さない', () => {
		const source = read('pages/earthquake.vue');
		const template = withoutComments(source.slice(source.indexOf('<template>'), source.indexOf('<script')));
		const root = template.match(/<PageWithHeader\b[^>]*>/)?.[0] ?? '';
		expect(root).toContain(':class="$style.bulletin"');
		expect(root).toContain(':actions="headerActions"');
		expect(root).toContain(':hideHeader="embedded"');
		expect(template).not.toContain('<MkPageHeader');
		expect(template).not.toContain('<MkStickyContainer');
		// PageWithHeader の根（._pageScrollable）の地は --MI-page-canvas を先に見る。白い掲示板の地を保つ
		expect(source).toMatch(/\.bulletin \{[^}]*--MI-page-canvas: #fff;/u);
	});

	test('マスコットのページも PageWithHeader に載る', () => {
		const source = read('pages/mascot.vue');
		const template = withoutComments(source.slice(source.indexOf('<template>'), source.indexOf('<script')));
		expect(template).toMatch(/<PageWithHeader\b[^>]*:actions="headerActions"/u);
		expect(template).not.toContain('<MkPageHeader');
		expect(template).not.toContain('<MkStickyContainer');
	});
});
