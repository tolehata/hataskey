/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import { transform } from 'lightningcss';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import HataskThemePreview from './HataskThemePreview.vue';
import type { Selector } from 'lightningcss';

vi.mock('@/utility/hatask-theme.js', () => ({ getHataskHatakyuStyle: () => ({}) }));

let style: HTMLStyleElement | undefined;
let cleanup: (() => void) | undefined;
type CompiledStyle = Awaited<ReturnType<typeof compileStyleAsync>>;
type Declaration = { selector: string; property: string; value: string; important: boolean };
const sheets: Record<string, { classes: Record<string, string>; declarations: Declaration[] }> = {};

function declarations(result: CompiledStyle): Declaration[] {
	expect(result.errors).toEqual([]);
	if (!result.rawResult) throw new Error('Missing compiled theme stylesheet');
	const values: Declaration[] = [];
	result.rawResult.root.walkRules(rule => {
		if (rule.parent?.type !== 'root') return;
		for (const selector of rule.selectors) {
			rule.walkDecls(declaration => { values.push({ selector, property: declaration.prop, value: declaration.value, important: !!declaration.important }); });
		}
	});
	return values;
}

// Happy DOM does not fully model selector specificity. Resolve the compiled
// palette declarations using Lightning CSS's selector AST instead.
function selectorWeight(selector: Selector): number {
	return selector.reduce((weight, part) => {
		if (part.type === 'id') return weight + 10000;
		if (part.type === 'class' || part.type === 'attribute') return weight + 100;
		if (part.type === 'type' || part.type === 'pseudo-element') return weight + 1;
		if (part.type === 'pseudo-class') {
			if (part.kind === 'where') return weight;
			if (part.kind === 'is' || part.kind === 'not' || part.kind === 'has') return weight + Math.max(...part.selectors.map(selectorWeight));
			throw new Error(`Unsupported palette pseudo-class: ${part.kind}`);
		}
		if (part.type === 'combinator' || part.type === 'universal' || part.type === 'namespace') return weight;
		throw new Error(`Unsupported palette selector: ${part.type}`);
	}, 0);
}

const weights = new Map<string, number>();

function specificity(selector: string): number {
	const cached = weights.get(selector);
	if (cached !== undefined) return cached;
	let value: number | undefined;
	transform({ filename: 'palette-selector.css', code: Buffer.from(`${selector} { --probe: 1; }`), visitor: { Rule: { style(rule) { value = selectorWeight(rule.value.selectors[0]); } } } });
	if (value === undefined) throw new Error(`Missing palette selector: ${selector}`);
	weights.set(selector, value);
	return value;
}

function winningDeclaration(rules: Declaration[], element: Element, property: string): Declaration | undefined {
	return rules.map((rule, order) => ({ ...rule, order }))
		.filter(rule => rule.property === property && element.matches(rule.selector))
		.sort((a, b) => Number(a.important) - Number(b.important) || specificity(a.selector) - specificity(b.selector) || a.order - b.order).at(-1);
}

beforeAll(async () => {
	const filename = resolve(process.cwd(), 'src/components/hatask/hatask-themes.scss');
	const result = await compileStyleAsync({ source: readFileSync(filename, 'utf8'), filename, id: 'hatagoes-christmas-preview', preprocessLang: 'scss' });
	expect(result.errors).toEqual([]);
	style = window.document.createElement('style');
	style.textContent = result.code;
	window.document.head.append(style);
	sheets.shared = { classes: {}, declarations: declarations(result) };
	for (const [name, path] of [['page', 'src/pages/hatagoes.vue'], ['preview', 'src/components/hatask/HataskThemePreview.vue']]) {
		const moduleFilename = resolve(process.cwd(), path);
		const { descriptor } = parse(readFileSync(moduleFilename, 'utf8'), { filename: moduleFilename });
		const source = descriptor.styles.find(block => block.module)?.content;
		if (!source) throw new Error(`Missing ${name} CSS Modules`);
		const compiled = await compileStyleAsync({ source, filename: moduleFilename, id: `christmas-${name}`, modules: true });
		if (!compiled.modules) throw new Error(`Missing ${name} module classes`);
		sheets[name] = { classes: compiled.modules, declarations: declarations(compiled) };
	}
});
afterEach(() => { cleanup?.(); cleanup = undefined; });
afterAll(() => { style?.remove(); });

describe('HataGoes Christmas theme preview', () => {
	test('detects a stronger shared reset even when the Christmas gradient appears later', () => {
		const target = window.document.createElement('div');
		target.dataset.hataskTheme = 'christmas'; target.dataset.hataskMode = 'light';
		const reset = { selector: "[data-hatask-theme][data-hatask-mode]:not([data-hatask-theme='akatsuki'])", property: '--bg-image', value: 'none', important: false };
		const palette = { ...reset, selector: "[data-hatask-theme='christmas'][data-hatask-mode]", value: 'linear-gradient(#f5eee0, #e7f0ec)' };
		expect(specificity(reset.selector)).toBe(300);
		expect(specificity(palette.selector)).toBe(200);
		expect(specificity(':is(.shell, #test)[data-hatask-theme]')).toBe(10100);
		expect(winningDeclaration([reset, palette], target, '--bg-image')).toEqual({ ...reset, order: 0 });
		expect(winningDeclaration([palette, reset], target, '--bg-image')).toEqual({ ...reset, order: 1 });
	});

	test.each(['shared-first', 'modules-first'])('retains the palette and gradient through light-dark-light changes with %s CSS', order => {
		const moduleRules = [...sheets.page.declarations, ...sheets.preview.declarations];
		const rules = order === 'shared-first' ? [...sheets.shared.declarations, ...moduleRules] : [...moduleRules, ...sheets.shared.declarations];
		for (const host of ['shell', 'overlayTheme', 'palette', 'preview']) {
			const target = window.document.createElement('div');
			if (host === 'preview') {
				target.className = `htk-theme-preview ${sheets.preview.classes.preview}`;
				target.dataset.theme = 'christmas';
			} else {
				if (host === 'palette') target.dataset.hatagoesPalette = '';
				else target.className = sheets.page.classes[host];
				target.dataset.hataskTheme = 'christmas';
			}
			for (const mode of ['light', 'dark', 'light']) {
				if (host === 'preview') target.dataset.mode = mode;
				else target.dataset.hataskMode = mode;
				const token = (property: string) => winningDeclaration(rules, target, property)?.value;
				expect(token('--bg'), `${host} ${mode} background`).toBe(mode === 'light' ? '#f8f4ea' : '#172923');
				expect(token('--surface')).toBe(mode === 'light' ? '#fffdf7' : '#21372e');
				expect(token('--fg')).toBe(mode === 'light' ? '#26382e' : '#f6f1e5');
				expect(token('--accent')).toBe(mode === 'light' ? '#a72e43' : '#f28c96');
				const backgroundImage = token('--bg-image');
				expect(backgroundImage, `${host} ${mode} gradient`).toContain(mode === 'light' ? 'linear-gradient(145deg' : 'linear-gradient(155deg');
				for (const glow of ['ellipse at 92% 0%', 'ellipse at 0% 82%', 'ellipse at 100% 78%']) {
					if (mode === 'light') expect(backgroundImage).toContain(glow);
					else expect(backgroundImage).not.toContain(glow);
				}
			}
		}
	});

	test('uses the approved home palette in both modes and clears it when another theme is selected', async () => {
		const props = reactive({ theme: 'christmas' as 'christmas' | 'koke', mode: 'light' as 'light' | 'dark', app: 'hatagoes' as const });
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(HataskThemePreview, props) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		const preview = target.querySelector<HTMLElement>('.htk-theme-preview')!;
		expect(preview.textContent).toContain('HataGoes');
		expect(preview.getAttribute('aria-hidden')).toBe('true');
		const token = (name: string) => getComputedStyle(preview).getPropertyValue(name).trim();
		for (const [mode, background, surface, ink, accent] of [
			['light', '#f8f4ea', '#fffdf7', '#26382e', '#a72e43'],
			['dark', '#172923', '#21372e', '#f6f1e5', '#f28c96'],
		] as const) {
			props.mode = mode;
			await nextTick();
			expect(token('--bg')).toBe(background);
			expect(token('--surface')).toBe(surface);
			expect(token('--fg')).toBe(ink);
			expect(token('--accent')).toBe(accent);
			expect(token('--card-radius')).toBe('24px');
			expect(token('--bg-image')).toContain('linear-gradient');
		}
		props.theme = 'koke';
		await nextTick();
		expect(token('--surface')).toBe('#213025');
		expect(token('--accent')).toBe('#accb99');
		expect(token('--bg-image')).not.toContain('ellipse at 92% 0%');
	});

	test('shares Christmas with HataGoes palette hosts without adding it to standalone Hatask', () => {
		const target = window.document.createElement('div');
		target.className = 'htk-root';
		target.dataset.theme = 'christmas';
		target.dataset.mode = 'light';
		window.document.body.append(target);
		cleanup = () => { target.remove(); };
		const surface = () => getComputedStyle(target).getPropertyValue('--surface').trim();
		const backgroundImage = () => getComputedStyle(target).getPropertyValue('--bg-image');
		expect(surface()).not.toBe('#fffdf7');
		expect(backgroundImage()).not.toContain('ellipse at 92% 0%');
		target.dataset.hataskTheme = 'christmas';
		target.dataset.hataskMode = 'light';
		expect(surface()).toBe('#fffdf7');
		expect(backgroundImage()).toContain('ellipse at 92% 0%');
		target.dataset.hataskMode = 'dark';
		expect(surface()).toBe('#21372e');
		expect(backgroundImage()).not.toContain('ellipse at 92% 0%');
		delete target.dataset.hataskTheme;
		delete target.dataset.hataskMode;
		expect(surface()).not.toBe('#21372e');
	});
});
