/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import { expect, test } from 'vitest';
import type { ElementNode, TemplateChildNode } from '@vue/compiler-core';

const filename = resolve(process.cwd(), 'src/pages/MkMascotSettings.vue');
const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
const style = await compileStyleAsync({
	filename, id: 'mascot-settings-layout', source: descriptor.styles[0].content, preprocessLang: 'scss', modules: true,
});
if (style.errors.length || !style.rawResult || !style.modules) throw new Error(`Cannot compile mascot styles: ${style.errors.join(', ')}`);
const css = style.rawResult.root;
const classes = style.modules;

function* elements(nodes: TemplateChildNode[]): Generator<ElementNode> {
	for (const node of nodes) {
		if (node.type !== 1) continue;
		yield node;
		yield* elements(node.children);
	}
}

function hasClass(node: ElementNode, name: string) {
	return node.props.some(prop => prop.type === 7 && prop.name === 'bind' && prop.exp?.loc.source.includes(`$style.${name}`));
}

test.each([
	[600, 'minmax(0, 1fr)', ['characters', 'preview', 'settings', 'special']],
	[900, '420px minmax(0, 1fr)', ['characters characters', 'preview settings', 'special special']],
	[1180, '420px repeat(2, minmax(0, 1fr))', ['preview settings characters', 'preview settings special']],
] as const)('settings content width %ipx determines where the image controls fit', (width, columns, expectedRows) => {
	const grid: Record<string, string> = {};
	let rows: string[] = [];
	css.walkRules(`.${classes.layout}`, rule => {
		const condition = rule.parent;
		if (condition?.type === 'atrule') {
			expect(condition.name, 'Layout must respond to the pane width').toBe('container');
			const minimum = /^mascot-settings\s*\(min-width:\s*(\d+)px\)$/u.exec(condition.params);
			if (!minimum) throw new Error(`Unexpected layout condition: ${condition.params}`);
			if (width < Number(minimum[1])) return;
		}
		rule.walkDecls(declaration => {
			grid[declaration.prop] = declaration.value;
			if (declaration.prop === 'grid-template-areas') {
				rows = Array.from(declaration.value.matchAll(/["']([^"']+)["']/gu), match => match[1]);
			}
		});
	});
	expect(grid.display).toBe('grid');
	expect(grid['grid-template-columns']).toBe(columns);
	expect(rows).toEqual(expectedRows);
});

test('the form owns the size query and renders one group for each grid area', () => {
	const root = Array.from(elements(descriptor.template?.ast?.children ?? [])).find(node => hasClass(node, 'root'));
	const layout = Array.from(elements(root?.children ?? [])).find(node => hasClass(node, 'layout'));
	const groups = (layout?.children ?? []).filter((node): node is ElementNode => node.type === 1);
	const declarations: Record<string, string> = {};
	for (const [name, property] of Object.entries({
		root: 'container', colCharacters: 'grid-area', colPreview: 'grid-area', colSettings: 'grid-area', colSpecial: 'grid-area',
	})) {
		css.walkRules(`.${classes[name]}`, rule => {
			rule.walkDecls(property, declaration => { declarations[name] = declaration.value; });
		});
		if (name !== 'root') expect(groups.filter(group => hasClass(group, name)), name).toHaveLength(1);
	}
	expect(declarations).toEqual({
		root: expect.stringMatching(/^mascot-settings\s*\/\s*inline-size$/u),
		colCharacters: 'characters', colPreview: 'preview', colSettings: 'settings', colSpecial: 'special',
	});
	expect(groups.find(group => hasClass(group, 'colSettings'))?.loc.source).toContain('@click="addExpression"');
	expect(groups.find(group => hasClass(group, 'colSpecial'))?.loc.source).toContain('@click="chooseNotifyImage"');
});

// 旗鯖fork(マスコットの吹き出し調整窓): 窓で開いた広い画面(3列)では、列ごとに窓の高さいっぱいでスクロールする。
test('in the modal, the three wide columns fill the window height and scroll one by one', () => {
	const root = Array.from(elements(descriptor.template?.ast?.children ?? [])).find(node => hasClass(node, 'root'));
	expect(root?.props.some(prop => prop.type === 7 && prop.name === 'bind' && prop.arg?.loc.source === 'data-fill' && prop.exp?.loc.source === '!embedded')).toBe(true);
	const found: Record<string, Record<string, string>> = {};
	css.walkAtRules('container', atRule => {
		if (!/min-width:\s*1100px/u.test(atRule.params)) return;
		atRule.walkRules(rule => {
			for (const [name, selector] of Object.entries({
				layout: `.${classes.root}[data-fill="true"] .${classes.layout}`,
				columns: [classes.colPreview, classes.colSettings, classes.colCharacters, classes.colSpecial].map(c => `.${classes.root}[data-fill="true"] .${c}`).join(', '),
			})) {
				// SCSS は属性値の引用符を外すので、引用符を除いて比べる
				if (rule.selector.replace(/\s+/gu, ' ').replaceAll('"', '') !== selector.replaceAll('"', '')) continue;
				found[name] = {};
				rule.walkDecls(declaration => { found[name][declaration.prop] = declaration.value; });
			}
		});
	});
	expect(found.layout).toEqual(expect.objectContaining({ height: 'calc(100cqh - 40px)', 'grid-template-rows': 'minmax(0, max-content) minmax(0, 1fr)' }));
	expect(found.columns).toEqual(expect.objectContaining({ 'max-height': '100%', 'overflow-y': 'auto', 'min-height': '0', 'box-sizing': 'border-box' }));
});

// 旗鯖fork(マスコットの吹き出し調整窓): 列の高さを固定しても、プレビュー列の中身は縮めずに列をスクロールさせる
// (縮むとプレビューの枠が潰れ、舞台が小さくなる)。
test('the preview column children keep their height when the column is height-limited', () => {
	const shrink: Record<string, string> = {};
	for (const name of ['previewStageWrap', 'adjustOpenBtn', 'previewMeta']) {
		css.walkRules(`.${classes[name]}`, rule => {
			if (rule.parent?.type === 'atrule') return;
			rule.walkDecls('flex-shrink', declaration => { shrink[name] = declaration.value; });
		});
	}
	expect(shrink).toEqual({ previewStageWrap: '0', adjustOpenBtn: '0', previewMeta: '0' });
});
