/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-09 切断表示の作り直し): Hatask・HataFeed・Hatady の上のカプセルに入る切断の帯の組み込みを、SFC の木で確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const filename = resolve(process.cwd(), 'src/pages/hatagoes.vue');
const descriptor = parse(readFileSync(filename, 'utf8'), { filename }).descriptor;
if (!descriptor.template?.ast || !descriptor.scriptSetup) throw new Error('Missing hatagoes SFC');
const setup = ts.createSourceFile('hatagoes.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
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

/** 同じ選択子の規則の中身をすべてつなげる（選択子は空白を詰めて比べる。規則の前の注釈は選択子に含めない） */
function declarations(selector: string): string {
	let found = '';
	for (const match of style.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		if (squash(match[1]).split(',').includes(squash(selector))) found += squash(match[2]);
	}
	return found;
}

/** setup の文の並び（宣言の前後を比べる） */
function statementIndex(name: string): number {
	return setup.statements.findIndex(statement => ts.isVariableStatement(statement) && statement.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === name));
}

/** ref="name" の要素と、そのすぐ前の兄弟の要素 */
function withPrevious(refName: string): { node: ElementNode; previous: ElementNode | undefined }[] {
	const found: { node: ElementNode; previous: ElementNode | undefined }[] = [];
	walk(descriptor.template!.ast!, (node, parent) => {
		if (attr(node, 'ref') !== refName) return;
		const siblings = parent.children.filter((child): child is ElementNode => child.type === 1);
		found.push({ node, previous: siblings[siblings.indexOf(node) - 1] });
	});
	return found;
}

describe('Hatask shell connection strip in the top case', () => {
	it('registers a page host only when the strip has a case', () => {
		expect(squash(initializer('connectionOwned'))).toBe(squash("useConnectionHost('page', computed(() => shellActive.value && (!narrowShell.value || noticeInCase.value)))"));
		expect(squash(initializer('connectionStripOpen'))).toBe(squash('computed(() => connectionOwned.value && connectionStatus.stripOpen.value)'));
		expect(statementIndex('connectionOwned')).toBeGreaterThan(statementIndex('noticeInCase'));
	});

	it('places the strip before each notice host', () => {
		const desktop = withPrevious('desktopNoticeHost');
		const mobile = withPrevious('mobileNoticeHost');
		expect(desktop).toHaveLength(2);
		expect(mobile).toHaveLength(2);
		for (const { previous } of desktop) {
			expect(previous?.tag).toBe('MkConnectionStrip');
			expect(squash(attr(previous!, 'v-if'))).toBe(squash('connectionOwned && !narrowShell'));
		}
		for (const { previous } of mobile) {
			expect(previous?.tag).toBe('MkConnectionStrip');
			expect(squash(attr(previous!, 'v-if'))).toBe(squash('connectionOwned && narrowShell'));
		}
		const strips = findAll(node => node.tag === 'MkConnectionStrip');
		expect(strips).toHaveLength(4);
		for (const strip of strips) {
			expect(attr(strip, 'place')).toBe('case');
			expect(attr(strip, 'class')).toBe('$style.connectionStrip');
		}
		for (const { previous } of withPrevious('fallbackNoticeHost')) expect(previous?.tag).not.toBe('MkConnectionStrip');
	});

	it('gives the case the notice look while the strip is open', () => {
		for (const cls of ['lookCase', 'lookMobileCase']) {
			const [node] = findAll(byClass(cls));
			expect(squash(attr(node, 'data-notice'))).toBe(squash('noticeGlowVisible || connectionStripOpen'));
		}
		for (const cls of ['lookCase', 'lookMobileCase', 'apps', 'mobileNoticeSurface']) {
			const nodes = findAll(byClass(cls));
			expect(nodes).toHaveLength(1);
			expect(attr(nodes[0], 'data-connection')).toBe('connectionStripOpen');
		}
		for (const cls of ['lookCase', 'lookMobileCase', 'mobileNoticeSurface']) {
			expect(attr(findAll(byClass(cls))[0], 'data-connection-radius')).toBe('26');
		}
	});

	it('draws the outline on the notice outline and pauses it under the notice glow', () => {
		const outlines = findAll(node => node.tag === 'MkConnectionOutline');
		expect(outlines).toHaveLength(1);
		expect(attr(outlines[0], 'v-if')).toBe('connectionOwned');
		expect(attr(outlines[0], 'target')).toBe('shellNoticeOutline');
		expect(attr(outlines[0], 'suspended')).toBe('noticeGlowVisible');
	});

	it('fills the bare Hatady tabs only while the strip is open', () => {
		const open = declarations(".lookCaseRow[data-hatady='true'] > .lookMobileCase[data-mode='tabs'][data-connection='true']");
		expect(open).toContain('padding:4px');
		expect(open).toContain('background:var(--hl-panel)');
		expect(open).toContain('border-color:var(--hl-line)');
		// 動きを止めた設定（.shell[data-motion='false'] の transition: none）が勝つように、移り変わりは強すぎない選択子に置く
		const bare = declarations(".lookCaseRow[data-hatady='true'] > .lookMobileCase");
		expect(bare).toContain('background-color.3s');
		expect(bare).toContain('border-color.3s');
		expect(bare).toContain('padding.35scubic-bezier(.22,1,.36,1)');
	});

	it('widens the PC case and spans the old grid', () => {
		expect(declarations(".lookCase[data-connection='true']")).toContain('min-width:min(400px,100%)');
		const strip = declarations('.apps > .connectionStrip');
		expect(strip).toContain('grid-column:1/-1');
		expect(strip).toContain('grid-row:3');
	});

	it('uses the Hata Look colors', () => {
		for (const cls of ['.lookCase', '.lookMobileCase', '.apps', '.mobileNoticeSurface']) {
			const block = declarations(cls);
			expect(block).toContain('--hata-conn-fg:var(--hl-text)');
			expect(block).toContain('--hata-conn-muted:var(--hl-sub)');
			expect(block).toContain('--hata-conn-line:var(--hl-line,var(--rule))');
			expect(block).toContain('--hata-conn-line-strong:var(--hl-line2,var(--hl-line,var(--rule)))');
			expect(block).toContain('--hata-conn-hover:var(--hl-accent-soft)');
		}
	});
});
