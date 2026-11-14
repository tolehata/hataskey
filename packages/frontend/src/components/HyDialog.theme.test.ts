/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';

let css: string, panelClass: string;
const cleanup: Array<() => void> = [];
beforeAll(async () => {
	const filename = resolve(process.cwd(), 'src/components/HyDialog.vue');
	const style = parse(readFileSync(filename, 'utf8')).descriptor.styles.find(block => block.module)!;
	const compiled = await compileStyleAsync({ source: style.content, filename, id: 'hatady-theme-regression', modules: true, preprocessLang: 'scss' });
	expect(compiled.errors).toEqual([]);
	panelClass = compiled.modules!.panel;
	css = readFileSync(resolve(process.cwd(), 'src/components/hatady-ui.css'), 'utf8') + '\n' + compiled.code;
});
afterEach(() => { cleanup.splice(0).reverse().forEach(fn => fn()); });

describe('timeline Hatady form palette', () => {
	test.each(['ui', 'uis'])('%s applies the active light/dark palette to native controls and nested forms', variant => {
		const style = window.document.createElement('style'); style.textContent = css;
		window.document.head.append(style);
		// happy-dom does not resolve inherited color-scheme consistently. Check
		// both real CSS bridge declarations; native select menus need a browser.
		const rules = [...style.sheet!.cssRules].filter((rule): rule is CSSStyleRule => 'selectorText' in rule);
		for (const selector of [`[data-hatady-variant='${variant}'] .hatady-scope`, `.${panelClass}[data-hatady-variant='${variant}']`]) {
			const rule = rules.find(item => item.selectorText.replaceAll(/["']/g, '') === selector.replaceAll(/["']/g, ''));
			expect(rule?.style.getPropertyValue('color-scheme')).toBe('inherit');
		}
		const root = window.document.createElement('main');
		root.innerHTML = `<section class="hatady-scope ${panelClass}" data-hatady-variant="${variant}" data-hatady-theme="light"><select class="hy-input"><option>分野</option></select><input class="hy-input" name="creator"><div class="hatady-scope"><select class="hy-input"><option>分野</option></select><input class="hy-input" name="creator"></div></section>`;
		window.document.body.append(root);
		cleanup.push(() => { root.remove(); style.remove(); });
		for (const dark of [false, true]) {
			const background = dark ? '#181c20' : '#eef1f4';
			const foreground = dark ? '#e6edf3' : '#202830';
			root.style.cssText = `--MI_THEME-bg:${background};--MI_THEME-panel:${background};--MI_THEME-fg:${foreground};--hk3-bg:${background};--hk3-surface:${background};--hk3-text:${foreground};color-scheme:${dark ? 'dark' : 'light'}`;

			for (const control of root.querySelectorAll<HTMLElement>('.hy-input')) {
				const computed = window.getComputedStyle(control);
				expect(computed.backgroundColor, `${variant} ${dark} ${control.tagName}`).toBe(background);
				expect(computed.color).toBe(foreground);
			}
		}
	});
});
