/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ぼかしを切った軽い見た目（html.no-blur。低い画質を含む）で止める動き（2026-12-10）。
// 組み上げた CSS を本物と同じ並びに当てて確かめる。happy-dom は一度計算した見た目を覚えているので、html の class を付けてから組み立てる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';

async function compileModule(rel: string) {
	const { compileStyleAsync, parse } = await import('@vue/compiler-sfc');
	const file = resolve(process.cwd(), rel);
	const { descriptor } = parse(readFileSync(file, 'utf8'));
	const style = descriptor.styles.find(st => st.module)!;
	const out = await compileStyleAsync({ source: style.content, filename: file, id: 'data-v-light-look', scoped: false, modules: true, preprocessLang: 'scss' });
	expect(out.errors).toEqual([]);
	return { css: out.code, modules: out.modules as Record<string, string> };
}

const cleanups: (() => void)[] = [];
afterEach(() => {
	while (cleanups.length) cleanups.pop()!();
	document.documentElement.className = '';
});

function mountDot(css: string, cls: string) {
	const styleEl = document.createElement('style');
	styleEl.textContent = css;
	document.head.appendChild(styleEl);
	const dot = document.createElement('i');
	dot.className = cls;
	document.body.appendChild(dot);
	cleanups.push(() => { dot.remove(); styleEl.remove(); });
	return dot;
}

describe('the online dot of the people capsule', () => {
	// happy-dom は animation の値を計算しないので、組み上げた CSS の規則で確かめる（@media の外にあること）
	test('breathes in the normal look, and stands still (keeping its glow) in the light look', async () => {
		const { css, modules } = await compileModule('src/ui/virtual/chrome/VPeople.vue');
		const dot = modules['online-dot'];
		expect(dot).toBeTruthy();
		const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
		const top = rules.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
		const ruleOf = (sel: string) => [...top.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(r => r[1].split(',').map(x => x.trim()).includes(sel)).map(r => r[2]);
		expect(ruleOf(`.${dot}`).join(';')).toMatch(/animation: [^;]*infinite/);
		expect(ruleOf(`html.no-blur .${dot}`).join(';')).toMatch(/animation: none/);
		// 光（box-shadow）は消さない
		expect(ruleOf(`html.no-blur .${dot}`).join(';')).not.toMatch(/box-shadow/);
		// 組み上げた CSS を当てても、軽い見た目で点の光が残る
		document.documentElement.classList.add('no-blur');
		const still = mountDot(css, dot);
		expect(getComputedStyle(still).boxShadow).toContain('rgba(74, 222, 128');
	});
});

// ぼかしを切った軽い見た目で、ボタンの地が崩れないこと（2026-12-10 の見直しで見つけた 4 か所）。
// html の class を付けてから、組み上げた CSS と本物と同じ並びの要素を作る（happy-dom は一度計算した見た目を覚えているため）
function mountHtml(css: string, html: string) {
	const styleEl = document.createElement('style');
	styleEl.textContent = css;
	document.head.appendChild(styleEl);
	const root = document.createElement('div');
	root.innerHTML = html;
	document.body.appendChild(root);
	cleanups.push(() => { root.remove(); styleEl.remove(); });
	return root;
}

const bg = (el: Element | null) => getComputedStyle(el as HTMLElement).background.replace(/\s+/g, '').replace(/(^|[^0-9])0\./g, '$1.');

describe('buttons keep their look in the light look (html.no-blur)', () => {
	for (const light of [false, true]) {
		const look = light ? 'light look' : 'normal look';

		test(`top-right buttons: transparent at rest, the open light (.14) while a sheet is open (${look})`, async () => {
			if (light) document.documentElement.classList.add('no-blur');
			const { css, modules: m } = await compileModule('src/ui/virtual/chrome/VChrome.vue');
			const root = mountHtml(css, `<div class="${m['top-right']} top-right ${m.joined} joined"><button class="${m['icon-btn']} icon-btn bell" aria-expanded="false"></button><button class="${m['icon-btn']} icon-btn menu-btn" aria-expanded="true"></button></div>`);
			expect(bg(root.querySelector('.bell'))).toBe('transparent');
			expect(bg(root.querySelector('.menu-btn'))).toContain('rgba(255,255,255,.14)');
		});

		test(`favorites ✓ keeps its warm background (${look})`, async () => {
			if (light) document.documentElement.classList.add('no-blur');
			const { css, modules: m } = await compileModule('src/ui/virtual/chrome/VFavoritesPage.vue');
			const root = mountHtml(css, `<div class="${m['fav-head']}"><button class="${m['glass-btn']} glass-btn ${m['icon-btn']} icon-btn ${m['fav-ok']} fav-ok"></button></div>`);
			const v = bg(root.querySelector('button'));
			expect(v).toMatch(/ffd9a8|rgb\(255,217,168\)/);
			expect(v).not.toContain('rgba(14,18,28');
		});

		test(`temp capsule in the top row: buttons transparent, maximized one lit (.14) (${look})`, async () => {
			if (light) document.documentElement.classList.add('no-blur');
			const { css, modules: m } = await compileModule('src/ui/virtual/chrome/VTempControls.vue');
			const root = mountHtml(css, `<div class="${m.root}"><button class="${m.btn} icon-btn max" aria-pressed="true"></button><button class="${m.btn} icon-btn close"></button></div>`);
			expect(bg(root.querySelector('.close'))).toBe('transparent');
			expect(bg(root.querySelector('.max'))).toContain('rgba(255,255,255,.14)');
		});

		test(`temp capsule on the board (narrow windows): buttons transparent, maximized one lit (.14) (${look})`, async () => {
			if (light) document.documentElement.classList.add('no-blur');
			const { css } = await compileModule('src/ui/virtual/chrome/VPageHost.vue');
			const root = mountHtml(css, '<div class="glass-pages"><div class="gpage glass3d gp-temp"><div class="gp-ctrl"><button class="glass-btn icon-btn gp-max" aria-pressed="true"></button><button class="glass-btn icon-btn gp-close"></button></div></div></div>');
			expect(bg(root.querySelector('.gp-close'))).toBe('transparent');
			expect(bg(root.querySelector('.gp-max'))).toContain('rgba(255,255,255,.14)');
		});
	}
});
