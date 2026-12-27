/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path: string) => readFileSync(`${process.cwd()}/src/${path}`, 'utf8');

test('無印の画面のぼかしは、すべて「UIにぼかし効果を使用」に従う', () => {
	const declarations = [...read('ui/simple.vue').matchAll(/backdrop-filter:\s*([^;]+);/g)].map(match => match[1]);
	expect(declarations.length).toBeGreaterThan(20);
	expect(declarations.filter(value => value.includes('blur(') && !value.startsWith('var(--MI-blur,'))).toEqual([]);
});

test('UI S の部品・デッキ・古い UI のナビのぼかしも、すべて従う', () => {
	const hk3 = readdirSync(`${process.cwd()}/src/components/hataskey3`).filter(name => /\.(vue|scss)$/.test(name)).map(name => `components/hataskey3/${name}`);
	for (const path of [...hk3, 'ui/_common_/hatasaba-deck.vue', 'ui/_common_/navbar.vue']) {
		const declarations = [...read(path).matchAll(/[\s;{]backdrop-filter:\s*([^;]+);/g)].map(match => match[1]);
		expect(declarations.filter(value => value.includes('blur(') && !/^(?:var\(--hk3-rss-backdrop-filter, )?var\(--MI-blur,/.test(value)), path).toEqual([]);
	}
});

test('UI S で常に出ている下のドックと横のメニューは、ぼかさないときに濃くする', () => {
	for (const path of ['components/hataskey3/Hk3MobileDock.vue', 'components/hataskey3/Hk3SideNav.vue']) {
		const rule = path.includes('Dock') ? read(path).match(/\.dock::before \{([^}]+)\}/)![1] : read(path).match(/&\[data-glass\] \{([^}]+)\}/)![1];
		expect(rule.match(/backdrop-filter: var\(--MI-blur, /g), path).toHaveLength(2);
		expect(rule, path).toContain('var(--hata-no-blur-opacity, 0%)');
	}
});

test('UI S と古い UI のナビで、ぼかしていた面は、ぼかさないときに濃くする', () => {
	// 列の境目をなじませるだけで、上に字が載らない
	const seams = ['Hk3SideWorkspace.vue'];
	for (const name of readdirSync(`${process.cwd()}/src/components/hataskey3`).filter(name => /\.(vue|scss)$/.test(name) && !seams.includes(name))) {
		const source = read(`components/hataskey3/${name}`);
		if (source.includes('--MI-blur')) expect(source, name).toContain('--hata-no-blur-opacity');
	}
	// ノートの中の面は、触れたときの色の変化を残したまま不透明にする
	const note = read('components/hataskey3/Hk3Note.vue');
	expect(note).toContain('--hk3-note-solid: color-mix(in srgb, var(--hk3-surface) var(--hata-no-blur-opacity), transparent);');
	const replySurfaces = [...note.matchAll(/background: ([^;]*--hk3-glass-soft-alpha[^;]*);/g)].map(match => match[1]);
	expect(replySurfaces).toHaveLength(11);
	expect(replySurfaces.filter(value => !value.includes('var(--hk3-note-solid, transparent)'))).toEqual([]);
	expect(read('ui/_common_/navbar.vue').match(/background: color-mix\(in srgb, var\(--MI_THEME-navBg\) var\(--hata-no-blur-opacity\), transparent\);/g)).toHaveLength(2);
	// バナーをナビ全体の背景に出しているときは、上端に地の色を敷かない
	expect(read('ui/_common_/navbar.vue')).toMatch(/\.overBanner \{\s*--hata-no-blur-opacity: 0%;/);
	expect(read('ui/_common_/navbar.vue')).toContain("[$style.overBanner]: ['all', 'bg'].includes(<string>bannerDisplay)");
});

test('透ける面は、ぼかさないときに濃くする値を持ち、ふだんは今の濃さのまま', () => {
	const simple = read('ui/simple.vue');
	expect(simple).toContain('background:rgb(30 30 30 / var(--hata-no-blur-opacity, 78%))');
	expect(simple).toContain('background:rgb(245 245 245 / var(--hata-no-blur-opacity, 78%))');
	expect(simple.match(/var\(--hata-no-blur-opacity, var\(--htk-glass-card-opacity, 55%\)\)/g)).toHaveLength(2);
	const boot = read('boot/common.ts');
	expect(boot).toContain("setProperty('--hata-no-blur-opacity', '100%')");
	expect(boot).toContain("removeProperty('--hata-no-blur-opacity')");
});
