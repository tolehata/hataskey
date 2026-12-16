/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: ピル型タブ（htkPillTabs）のある画面が、どれも HataSlidingPill で選んだタブの塗りを滑らせていることを、SFC の木と CSS で確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import { describe, expect, it } from 'vitest';

type Descriptor = ReturnType<typeof parse>['descriptor'];
type RootNode = NonNullable<NonNullable<Descriptor['template']>['ast']>;
type ChildNode = RootNode['children'][number];
type ElementNode = Extract<ChildNode, { type: 1 }>;

const squash = (text: string) => text.replace(/\s+/g, ' ');

function load(path: string) {
	const filename = resolve(process.cwd(), path);
	const source = readFileSync(filename, 'utf8');
	const descriptor = parse(source, { filename }).descriptor;
	if (!descriptor.template?.ast) throw new Error(`Missing template: ${path}`);
	return { source, descriptor, ast: descriptor.template.ast, style: squash(descriptor.styles.map(block => block.content).join('\n')) };
}

/** 静的な属性の値か、v-bind（:name）・v-if の式 */
function attr(node: ElementNode, name: string): string | undefined {
	for (const item of node.props) {
		if (item.type === 6 && item.name === name) return item.value?.content ?? '';
		if (item.type === 7) {
			if (name === 'v-if' && item.name === 'if') return item.exp?.type === 4 ? item.exp.content : undefined;
			if (item.name === 'bind' && item.arg?.type === 4 && item.arg.content === name) return item.exp?.type === 4 ? item.exp.content : undefined;
		}
	}
	return undefined;
}

function findAll(root: RootNode | ElementNode, predicate: (node: ElementNode) => boolean, found: ElementNode[] = []): ElementNode[] {
	for (const child of root.children) {
		if (child.type !== 1) continue;
		if (predicate(child)) found.push(child);
		findAll(child, predicate, found);
	}
	return found;
}

const elementChildren = (node: ElementNode) => node.children.filter((child): child is ElementNode => child.type === 1);
const byClass = (cls: string) => (node: ElementNode) => new RegExp(`\\$style\\.${cls}(?![A-Za-z0-9_])`).test(attr(node, 'class') ?? '');

const pages = [
	'src/pages/about.vue',
	'src/pages/announcements.vue',
	'src/pages/channel.vue',
	'src/pages/channels.vue',
	'src/pages/chat/home.vue',
	'src/pages/explore.vue',
	'src/pages/flash/flash-index.vue',
	'src/pages/gallery/index.vue',
	'src/pages/my-clips/index.vue',
	'src/pages/my-groups/index.vue',
	'src/pages/pages.vue',
	'src/pages/user/index.vue',
];

describe.each(pages)('%s', path => {
	const page = load(path);
	const rows = findAll(page.ast, byClass('htkPillTabsInner'));

	it('slides the selected tab of every pill row with HataSlidingPill', () => {
		expect(rows.length).toBeGreaterThan(0);
		for (const row of rows) {
			const [pill, ...buttons] = elementChildren(row);
			expect(pill.tag).toBe('HataSlidingPill');
			// :selected は、ボタンの htkPillTabActive の条件で比べているものと同じ
			const selectedIn = /\[\$style\.htkPillTabActive\]:\s*([\w.]+)\s*===/.exec(attr(buttons[0], 'class') ?? '')?.[1];
			expect(selectedIn).toBeTruthy();
			expect(attr(pill, 'selected')).toBe(selectedIn);
			expect(attr(pill, 'activeClass')).toBe('$style.htkPillTabActive');
			for (const button of buttons) {
				expect(attr(button, 'aria-label')).toBeTruthy();
				expect(attr(button, 'title')).toBe(attr(button, 'aria-label'));
				const label = elementChildren(button).find(child => child.tag === 'HataPillLabel');
				expect(label).toBeDefined();
				expect(attr(label!, 'active')).toContain(selectedIn);
				expect(attr(label!, 'icon')).toBeTruthy();
			}
		}
		expect(page.source).toMatch(/import HataSlidingPill from '@\/components\/HataSlidingPill\.vue';/);
	});

	it('lays the pill out under the tabs and lets the tabs stop painting themselves once it is drawn', () => {
		const inner = /\.htkPillTabsInner \{([^{}]*)/.exec(page.style)?.[1] ?? '';
		expect(inner).toContain('position: relative;');
		expect(inner).toContain('isolation: isolate;');
		const ready = /\.htkPillTabsInner\[data-pill-ready\] \.htkPillTab \{([^}]*\{[^}]*\})?[^}]*\}/.exec(page.style)?.[0] ?? '';
		expect(ready).toContain('var(--hata-pill-cover, 0)');
		expect(ready).toMatch(/&\.htkPillTabActive \{ background: transparent; \}/);
	});
});

describe('MkTab (pill)', () => {
	const tab = load('src/components/MkTab.vue');

	it('slides the selected tab only in the pill design', () => {
		const [root] = findAll(tab.ast, byClass('tabsRoot'));
		const [pill] = elementChildren(root);
		expect(pill.tag).toBe('HataSlidingPill');
		expect(attr(pill, 'v-if')).toBe('pill');
		expect(attr(pill, 'selected')).toBe('modelValue');
		expect(attr(pill, 'activeClass')).toBe('$style.active');
	});

	it('lays the pill out under the tabs and lets the tabs stop painting themselves once it is drawn', () => {
		const root = /\.tabsRoot\.pill \{([^{}]*)/.exec(tab.style)?.[1] ?? '';
		expect(root).toContain('position: relative;');
		expect(root).toContain('isolation: isolate;');
		expect(tab.style).toMatch(/\.tabsRoot\.pill\[data-pill-ready\] \.tabButton[^{]*\{[^}]*var\(--hata-pill-cover, 0\)/);
	});
});
