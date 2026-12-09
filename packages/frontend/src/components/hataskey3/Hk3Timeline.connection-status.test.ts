/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-09 切断表示の作り直し): UI S のタイムラインの上端の切断の帯の組み込みを、SFC の木で確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

function load(file: string) {
	const filename = resolve(process.cwd(), file);
	const descriptor = parse(readFileSync(filename, 'utf8'), { filename }).descriptor;
	if (!descriptor.template?.ast || !descriptor.scriptSetup) throw new Error(`Missing ${file}`);
	const setup = ts.createSourceFile(filename, descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	return { descriptor, setup, style: descriptor.styles.map(block => block.content).join('\n') };
}

const timeline = load('src/components/hataskey3/Hk3Timeline.vue');
const appSfc = load('src/components/hataskey3/Hk3App.vue');
type RootNode = NonNullable<NonNullable<typeof timeline.descriptor.template>['ast']>;
type ChildNode = RootNode['children'][number];
type ElementNode = Extract<ChildNode, { type: 1 }>;

const squash = (text: string | undefined) => text?.replace(/\s+/g, '') ?? '';

/** 静的な属性の値か、v-bind（:name）・v-if・v-on（@name）の式 */
function attr(node: ElementNode, name: string): string | undefined {
	for (const item of node.props) {
		if (item.type === 6 && item.name === name) return item.value?.content ?? '';
		if (item.type === 7) {
			if (name === 'v-if' && item.name === 'if') return item.exp?.type === 4 ? item.exp.content : undefined;
			if (item.name === 'bind' && item.arg?.type === 4 && item.arg.content === name) return item.exp?.type === 4 ? item.exp.content : undefined;
			if (item.name === 'on' && item.arg?.type === 4 && `@${item.arg.content}` === name) return item.exp?.type === 4 ? item.exp.content : undefined;
		}
	}
	return undefined;
}

function findAll(root: RootNode, predicate: (node: ElementNode) => boolean): ElementNode[] {
	const found: ElementNode[] = [];
	const walk = (parent: RootNode | ElementNode) => {
		for (const child of parent.children) {
			if (child.type !== 1) continue;
			if (predicate(child)) found.push(child);
			walk(child);
		}
	};
	walk(root);
	return found;
}

const byClass = (cls: string) => (node: ElementNode) => new RegExp(`\\$style\\.${cls}(?![A-Za-z0-9_])`).test(attr(node, 'class') ?? '');

function initializer(setup: ts.SourceFile, name: string): string {
	for (const statement of setup.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const declaration of statement.declarationList.declarations) {
			if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration.initializer?.getText(setup) ?? '';
		}
	}
	throw new Error(`Missing ${name}`);
}

describe('UI S timeline connection band', () => {
	it('puts the band first in the banner stack', () => {
		const [stack] = findAll(timeline.descriptor.template!.ast!, byClass('bannerStack'));
		const first = stack.children.find((child): child is ElementNode => child.type === 1);
		expect(first?.tag).toBe('Hk3ConnectionBand');
		expect(attr(first!, 'v-if')).toBe('connectionOwned');
		expect(attr(first!, 'compact')).toBe('compact');
		expect(squash(attr(first!, '@space'))).toBe('connectionBandSpace=$event');
		expect(attr(first!, 'focusFallback')).toBe('connectionFocusFallback');
	});

	it('hands the current tab of the visible tab strip to the band as the focus target after ×', () => {
		const source = timeline.descriptor.scriptSetup!.content;
		const fn = source.slice(source.indexOf('function connectionFocusFallback('));
		const body = squash(fn.slice(0, fn.indexOf('\n}') + 2));
		// スマホは上のカプセル、PC は横の列（どちらも帯の置き場の外にある）
		expect(body).toContain(squash('const nav = props.compact ? mobileCapsuleEl.value : navEl.value;'));
		expect(body).toContain(squash('nav?.querySelector<HTMLElement>(\'button[data-active="true"]:not(:disabled)\')'));
		expect(body).toContain(squash('nav?.querySelector<HTMLElement>(\'button:not(:disabled)\')'));
	});

	it('registers a page host from the connectionActive prop', () => {
		expect(squash(initializer(timeline.setup, 'connectionOwned'))).toBe(squash("useConnectionHost('page', computed(() => props.connectionActive))"));
		expect(timeline.descriptor.scriptSetup!.content).toMatch(/connectionActive\?: boolean;/);
		expect(timeline.descriptor.scriptSetup!.content).toMatch(/connectionActive: false,/);
	});

	it('moves the floating notice below the band', () => {
		const [stack] = findAll(timeline.descriptor.template!.ast!, byClass('bannerStack'));
		expect(squash(attr(stack, 'style'))).toContain(squash("'--hk3-connection-band-space': `${connectionBandSpace}px`"));
		const block = timeline.style.slice(timeline.style.indexOf('.bannerStack {'));
		const rss = block.match(/&\[data-rss\] > \.banner \{([^}]*)\}/)?.[1] ?? '';
		expect(squash(rss)).toContain('top:var(--hk3-connection-band-space,0px);');
	});

	it('passes the notice visibility from the app', () => {
		const timelines = findAll(appSfc.descriptor.template!.ast!, node => node.tag === 'Hk3Timeline');
		expect(timelines).toHaveLength(2);
		for (const node of timelines) expect(attr(node, 'connectionActive')).toBe('timelineNoticeActive');
		expect(squash(initializer(appSfc.setup, 'timelineNoticeActive'))).toBe(squash('computed(() => timelineVisible.value && !(isMobile.value && (drawerOpen.value || mobilePane.value != null)))'));
		const calls: ts.CallExpression[] = [];
		const visit = (node: ts.Node) => {
			if (ts.isCallExpression(node) && node.expression.getText(appSfc.setup) === 'registerNotificationPageContext') calls.push(node);
			ts.forEachChild(node, visit);
		};
		visit(appSfc.setup);
		expect(calls).toHaveLength(1);
		expect(squash(calls[0].arguments[1]?.getText(appSfc.setup))).toBe('()=>timelineNoticeActive.value');
	});
});
