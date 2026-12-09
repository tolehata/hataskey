/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey fork(2026-12-09 利用者の指摘): UI V の板（data-flow の段組み）で、カードを押すとその段が消えたり、少しして戻ったりした。
// Safari は段組み（columns）の中で動き（transform）を持った物を描き損ねるので、段組みの間は、乗せた・押した・出てくる動きに transform を使わない。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import postcss from 'postcss';
import { describe, expect, test } from 'vitest';

async function compiledRoot(file: string) {
	const source = readFileSync(resolve(process.cwd(), file), 'utf8');
	const { descriptor } = parse(source);
	const style = descriptor.styles.find(s => s.module) ?? descriptor.styles[0];
	const compiled = await compileStyleAsync({ source: style.content, filename: file, id: 'data-v-flow-test', scoped: false, preprocessLang: 'scss' });
	expect(compiled.errors).toEqual([]);
	return postcss.parse(compiled.code);
}

/** transform を動かす keyframes の名前 */
function transformKeyframes(root: postcss.Root): Set<string> {
	const names = new Set<string>();
	root.walkAtRules('keyframes', at => {
		let moves = false;
		at.walkDecls('transform', () => { moves = true; });
		if (moves) names.add(at.params.trim());
	});
	return names;
}

function selectorsOf(rule: postcss.Rule): string[] {
	return rule.selectors.map(s => s.replace(/\s+/g, ' ').trim());
}

/** セレクタの最後の部分（.card:hover など）。前置き（.root[data-motion='true'] など）は見ない */
function lastCompound(selector: string): string {
	const parts = selector.split(/\s+|>/).filter(Boolean);
	return parts[parts.length - 1];
}

describe('Hatask home in the flowing columns (data-flow) keeps transforms out, for Safari', () => {
	test('every hover / press lift has a flow rule that turns its transform off', async () => {
		const root = await compiledRoot('src/components/hatask/HataskNewHome.vue');
		const moving: string[] = [];
		const stilled = new Set<string>();
		root.walkRules(rule => {
			for (const sel of selectorsOf(rule)) {
				const last = lastCompound(sel);
				if (!/:hover|:active/.test(last)) continue;
				rule.walkDecls('transform', d => {
					if (d.value.trim() === 'none') {
						if (sel.includes('[data-flow]')) stilled.add(last);
					} else moving.push(last);
				});
			}
		});
		expect(moving.length).toBeGreaterThan(0);
		const missing = [...new Set(moving)].filter(m => !stilled.has(m));
		expect(missing).toEqual([]);
	});

	test('every entrance / pop animation that moves has a flow rule that swaps it for one that does not', async () => {
		const root = await compiledRoot('src/components/hatask/HataskNewHome.vue');
		const movingNames = transformKeyframes(root);
		const moving: string[] = [];
		const stilled = new Set<string>();
		root.walkRules(rule => {
			for (const sel of selectorsOf(rule)) {
				const last = lastCompound(sel);
				rule.walkDecls(/^animation(-name)?$/, d => {
					const name = d.value.split(/\s+/)[0];
					if (sel.includes('[data-flow]')) {
						if (!movingNames.has(name)) stilled.add(last);
					} else if (movingNames.has(name)) moving.push(last);
				});
			}
		});
		expect(moving.length).toBeGreaterThan(0);
		const missing = [...new Set(moving)].filter(m => !stilled.has(m));
		expect(missing).toEqual([]);
	});

	test('the extra cards (HataFeed, login days, reading…) do not shrink on press inside the flowing columns', async () => {
		const root = await compiledRoot('src/components/hatask/HataskHomeExtra.vue');
		const flowRules: string[] = [];
		root.walkRules(rule => {
			for (const sel of selectorsOf(rule)) {
				if (sel.includes('.hg-new-home[data-flow]') && /:active/.test(sel)) rule.walkDecls('transform', d => { if (d.value.trim() === 'none') flowRules.push(sel); });
			}
		});
		expect(flowRules.length).toBeGreaterThan(0);
	});
});
