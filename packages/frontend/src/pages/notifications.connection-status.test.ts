/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-09 切断表示の作り直し): 通知ページのタブのカプセルに入る切断の帯の組み込みを、SFC の木で確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const filename = resolve(process.cwd(), 'src/pages/notifications.vue');
const descriptor = parse(readFileSync(filename, 'utf8'), { filename }).descriptor;
if (!descriptor.template?.ast || !descriptor.scriptSetup) throw new Error('Missing notifications page SFC');
const setup = ts.createSourceFile('notifications.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const style = descriptor.styles.map(block => block.content).join('\n');
type RootNode = NonNullable<NonNullable<typeof descriptor.template>['ast']>;
type ChildNode = RootNode['children'][number];
type ElementNode = Extract<ChildNode, { type: 1 }>;

const squash = (text: string | undefined) => text?.replace(/\s+/g, '') ?? '';

/** 静的な属性の値か、v-bind（:name）・v-if・v-show の式 */
function attr(node: ElementNode, name: string): string | undefined {
	for (const item of node.props) {
		if (item.type === 6 && item.name === name) return item.value?.content ?? '';
		if (item.type === 7) {
			if ((name === 'v-if' && item.name === 'if') || (name === 'v-show' && item.name === 'show') || (name === 'ref' && false)) return item.exp?.type === 4 ? item.exp.content : undefined;
			if (item.name === 'bind' && item.arg?.type === 4 && item.arg.content === name) return item.exp?.type === 4 ? item.exp.content : undefined;
			if (item.name === 'on' && item.arg?.type === 4 && `@${item.arg.content}` === name) return item.exp?.type === 4 ? item.exp.content : undefined;
		}
	}
	return undefined;
}

function walk(root: RootNode | ElementNode, visit: (node: ElementNode, parent: RootNode | ElementNode) => void) {
	for (const child of root.children) {
		if (child.type !== 1) continue;
		visit(child, root);
		walk(child, visit);
	}
}

function findAll(predicate: (node: ElementNode) => boolean): ElementNode[] {
	const found: ElementNode[] = [];
	walk(descriptor.template!.ast!, node => { if (predicate(node)) found.push(node); });
	return found;
}

// クラス名は語として一致させる（topPill で topPillFrame を拾わない）
const byClass = (cls: string) => (node: ElementNode) => new RegExp(`\\$style\\.${cls}(?![A-Za-z0-9_])`).test(attr(node, 'class') ?? '');
const elementChildren = (node: ElementNode) => node.children.filter((child): child is ElementNode => child.type === 1);

function initializer(name: string): string {
	for (const statement of setup.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const declaration of statement.declarationList.declarations) {
			if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration.initializer?.getText(setup) ?? '';
		}
	}
	throw new Error(`Missing ${name}`);
}

/** CSS の規則の中身（選択子は空白を詰めて比べる。規則の前の // の注釈は選択子に含めない） */
function rule(selector: string): string {
	for (const match of style.replace(/\/\/[^\n]*/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		if (squash(match[1]).split(',').includes(squash(selector))) return squash(match[2]);
	}
	return '';
}

describe('notifications page connection strip in the tab capsule', () => {
	it('registers a page host while the page is active', () => {
		expect(squash(initializer('connectionOwned'))).toBe(squash("useConnectionHost('page', pageActive)"));
		expect(squash(initializer('connectionStripOpen'))).toBe(squash('computed(() => connectionOwned.value && connectionStatus.stripOpen.value)'));
	});

	it('puts the strip under the tabs inside the capsule', () => {
		const [capsule] = findAll(node => node.props.some(item => item.type === 6 && item.name === 'data-notification-capsule'));
		const children = elementChildren(capsule);
		expect(children.map(child => child.tag)).toEqual(['nav', 'MkConnectionStrip', 'div']);
		expect(attr(children[1], 'v-if')).toBe('connectionOwned');
		expect(attr(children[1], 'place')).toBe('case');
		expect(byClass('pullPrompt')(children[2])).toBe(true);
	});

	it('fixes the corner at 23px and draws the outline', () => {
		const [capsule] = findAll(node => node.props.some(item => item.type === 6 && item.name === 'data-notification-capsule'));
		expect(attr(capsule, 'ref')).toBe('capsuleEl');
		expect(attr(capsule, 'data-connection')).toBe('connectionStripOpen');
		const outlines = findAll(node => node.tag === 'MkConnectionOutline');
		expect(outlines).toHaveLength(1);
		expect(attr(outlines[0], 'v-if')).toBe('connectionOwned');
		expect(attr(outlines[0], 'target')).toBe('capsuleEl');
		expect(attr(outlines[0], 'radius')).toBe('23');
		// 角は、帯が閉じ終わるまで（閉じる 0.35 秒の間も）23px に保つ。閉じる途中で 999px に戻すと、背の高いカプセルの角が膨らむ
		expect(rule('.htkPillCapsule:has(> [data-connection-strip]:not([data-collapsed]))')).toContain('border-radius:23px');
		expect(rule(".htkPillCapsule[data-connection='true']")).not.toContain('border-radius');
	});

	it('keeps the pull prompt below the strip', () => {
		const prompt = rule(".htkPillCapsule[data-connection='true'] .pullPrompt");
		expect(prompt).toContain('inset:auto00');
		expect(prompt).toContain('height:var(--navbar-pull-height,0px)');
	});

	it('uses the Misskey theme colors', () => {
		const capsule = rule('.htkPillCapsule');
		expect(capsule).toContain('--hata-conn-fg:var(--MI_THEME-fg)');
		expect(capsule).toContain('--hata-conn-line:var(--MI_THEME-divider)');
		expect(capsule).toContain('--hata-conn-line-strong:color-mix(insrgb,var(--MI_THEME-fg)16%,transparent)');
		expect(capsule).toContain('--hata-conn-hover:var(--MI_THEME-buttonHoverBg)');
		expect(capsule).toContain('--hata-conn-muted:color-mix(insrgb,var(--MI_THEME-fg)64%,transparent)');
	});
});
