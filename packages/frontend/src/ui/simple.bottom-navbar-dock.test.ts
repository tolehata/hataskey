/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import { describe, expect, test } from 'vitest';

const filename = 'src/ui/simple.vue';
const source = readFileSync(resolve(process.cwd(), filename), 'utf8');
const descriptor = parse(source, { filename }).descriptor;
const script = descriptor.scriptSetup!.content.replace(/\s+/g, ' ');
const style = descriptor.styles.map(block => block.content).join('\n');
type Root = NonNullable<NonNullable<typeof descriptor.template>['ast']>;
type Child = Root['children'][number];
type Element = Extract<Child, { type: 1 }>;

function find(root: Root | Child, predicate: (node: Element) => boolean): Element {
	let found: Element | undefined;

	function visit(node: Root | Child) {
		if (node.type === 1 && predicate(node)) found ??= node;
		if ('children' in node && Array.isArray(node.children)) node.children.forEach(child => visit(child as Child));
	}

	visit(root);
	if (!found) throw new Error('Missing element in simple.vue template');
	return found;
}

function children(node: Element): Element[] {
	return node.children.filter((child): child is Element => child.type === 1);
}

// 静的な属性は値を、v-bind は式を返す
function prop(node: Element, name: string): string | undefined {
	const value = node.props.find(item => item.type === 6 ? item.name === name : item.name === 'bind' && item.arg?.type === 4 && item.arg.content === name);
	return value?.type === 6 ? value.value?.content : value?.exp?.type === 4 ? value.exp.content : undefined;
}

function directive(node: Element, name: string): string | undefined {
	const value = node.props.find(item => item.type === 7 && item.name === name);
	return value?.type === 7 && value.exp?.type === 4 ? value.exp.content : undefined;
}

function handler(node: Element, event: string): string | undefined {
	const value = node.props.find(item => item.type === 7 && item.name === 'on' && item.arg?.type === 4 && item.arg.content === event);
	return value?.type === 7 && value.exp?.type === 4 ? value.exp.content : undefined;
}

function hasClass(node: Element, name: string): boolean {
	return prop(node, 'class')?.includes(`$style.${name}`) ?? false;
}

function rule(selector: string): string {
	const match = new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(style);
	if (match == null) throw new Error(`Missing CSS rule ${selector}`);
	return match[1];
}

const root = descriptor.template!.ast!;
const bottom = find(root, node => hasClass(node, 'bottomSearchBar'));
const row = find(bottom, node => hasClass(node, 'bottomNavRow'));

describe('Hataskey UI bottom navbar dock (timeline)', () => {
	test('menu sits inside the nav room, before a divider', () => {
		const [menu, divider] = children(row);
		expect(menu.tag).toBe('button');
		expect(hasClass(menu, 'navMenu')).toBe(true);
		expect(prop(menu, 'aria-label')).toBe('i18n.ts.menu');
		expect(prop(menu, 'inert')).toBe('navbarSearchOpen');
		expect(children(menu)[0] && prop(children(menu)[0], 'class')).toBe('ti ti-menu-2');
		expect(divider.tag).toBe('span');
		expect(hasClass(divider, 'navDivider')).toBe(true);
		expect(prop(divider, 'aria-hidden')).toBe('true');
	});

	test('the divider shows only when a button follows it', () => {
		// 下のボタンを全部隠したとき、≡ のあとに仕切りだけが残らない
		const [, divider] = children(row);
		expect(directive(divider, 'if')).toBe('visibleBottomNav.length > 0');
	});

	test('the post circle stays above the nav room by its own stacking order', () => {
		// 丸が部屋の上に来るのを backdrop-filter 任せにしない。ぼかしを切っても、食い込んだ所のタップは投稿が受ける
		const post = rule('.navPost');
		expect(post).toMatch(/(?:^|[\s;])position:relative;/);
		expect(post).toMatch(/(?:^|[\s;])z-index:1;/);
	});

	test('home and notifications have accessible names', () => {
		const home = find(row, node => node.tag === 'button' && directive(node, 'else-if') === "item.id==='home'");
		const notifications = find(row, node => node.tag === 'button' && directive(node, 'else-if') === "item.id==='notifications'");
		expect(prop(home, 'aria-label')).toBe('i18n.ts.home');
		expect(prop(notifications, 'aria-label')).toBe('i18n.ts.notifications');
	});

	test('post is a circle outside the nav room, and the spacer is gone', () => {
		const [dock, post, ...rest] = children(bottom);
		expect(rest).toEqual([]);
		expect(hasClass(dock, 'navDock')).toBe(true);
		expect(post.tag).toBe('button');
		expect(hasClass(post, 'navPost')).toBe(true);
		expect(directive(post, 'if')).toBe('bottomNavHasPost');
		expect(prop(post, 'aria-label')).toBe('composeLabel');
		expect(prop(post, 'inert')).toBe('navbarSearchOpen');
		expect(post.props.some(item => item.type === 6 && item.name === 'data-cy-open-post-form')).toBe(true);
		expect(source).not.toContain('bottomSideSpacer');
		expect(script).toContain('const bottomNavHasPost = computed(() => !isPageView.value || isCollectionTimelinePage.value || isNotifPage.value);');
	});

	test('nav room bites only with a post and while search is closed', () => {
		const dock = children(bottom)[0];
		const [shadow, pill] = children(dock);
		expect(shadow.tag).toBe('svg');
		expect(hasClass(shadow, 'navDockShadow')).toBe(true);
		expect(directive(shadow, 'if')).toBe('navbarDockPath');
		expect(prop(shadow, 'aria-hidden')).toBe('true');
		expect(hasClass(pill, 'searchPill')).toBe(true);
		expect(prop(pill, 'ref')).toBe('navbarSearchShell');
		expect(prop(pill, 'style')).toContain('navbarDockPath');
		// 余白と丸の食い込みは「えぐりたいか」で決め、測り終える前から形をそろえる（読み込みや検索を閉じたあとに、えぐりがボタンに食い込む一瞬を作らない）
		expect(prop(dock, 'data-dock-bite')).toBe('navbarDockBite');
		const edge = children(pill)[0];
		expect(edge.tag).toBe('svg');
		expect(hasClass(edge, 'navDockEdge')).toBe(true);
		expect(directive(edge, 'if')).toBe('navbarDockPath');
		expect(script).toContain('const navbarDockBite = computed(() => bottomNavHasPost.value && !navbarSearchOpen.value);');
		expect(script).toContain('const navbarDockPath = useHataNavbarDockShape(navbarSearchShell, navbarDockBite);');
	});

	test('the room drops its own shadow only while the shaped shadow and edge are drawn', () => {
		expect(rule('.navDock:has(> .navDockShadow) .navPill')).toMatch(/box-shadow\s*:\s*none/);
		expect(style).not.toContain(".navDock[data-dock-bite='true'] .navPill");
	});

	test('the room makes space for the bite at once, so the carve never cuts into the last button', () => {
		// 通知のページなどから戻ったとき、えぐりは最初の描画から付く。余白を動かすと、その間えぐりが最後のボタンに食い込む
		expect(rule('.bottomNavRow')).not.toMatch(/transition[^;]*padding/);
	});

	test('the shadow is a sibling layer, never a filter on an ancestor of the glass', () => {
		for (const selector of ['.bottomBar', '.navDock']) expect(rule(selector)).not.toMatch(/(^|[;\s])filter\s*:/);
		expect(rule('.navDockShadow')).toMatch(/filter\s*:\s*blur\(/);
	});
});

describe('Hataskey UI bottom navbar dock (external timeline)', () => {
	const external = find(root, node => hasClass(node, 'bottomBar') && (directive(node, 'show')?.includes('isExternalTab && !isPageView') ?? false));

	test('menu, divider and bell share one nav room that bites around the post circle', () => {
		const [dock, post, ...rest] = children(external);
		expect(rest).toEqual([]);
		expect(hasClass(dock, 'navDock')).toBe(true);
		expect(prop(dock, 'data-dock-bite')).toBe('true');
		const [shadow, pill] = children(dock);
		expect(hasClass(shadow, 'navDockShadow')).toBe(true);
		expect(directive(shadow, 'if')).toBe('externalDockPath');
		expect(hasClass(pill, 'navPill')).toBe(true);
		expect(prop(pill, 'ref')).toBe('externalNavPillEl');
		expect(prop(pill, 'style')).toContain('externalDockPath');
		const [edge, row] = children(pill);
		expect(hasClass(edge, 'navDockEdge')).toBe(true);
		expect(hasClass(row, 'bottomNavRow')).toBe(true);
		const [menu, divider, bell, ...others] = children(row);
		expect(others).toEqual([]);
		expect(hasClass(menu, 'navMenu')).toBe(true);
		expect(prop(menu, 'aria-label')).toBe('i18n.ts.menu');
		expect(hasClass(divider, 'navDivider')).toBe(true);
		expect(directive(divider, 'if')).toBe('isExternalLinked');
		expect(directive(bell, 'if')).toBe('isExternalLinked');
		expect(prop(bell, 'aria-label')).toBe('i18n.ts.notifications');
		expect(handler(bell, 'click')).toContain('goToExternalNotifications()');
		expect(script).toContain('const externalNavPillEl = ref<HTMLElement | null>(null);');
		expect(script).toContain('const externalDockPath = useHataNavbarDockShape(externalNavPillEl, isExternalTab);');
	});

	test('the pencil becomes the post circle', () => {
		const post = children(external)[1];
		expect(post.tag).toBe('button');
		expect(hasClass(post, 'navPost')).toBe(true);
		expect(prop(post, 'aria-label')).toBe('i18n.ts.note');
		expect(handler(post, 'click')).toContain('onExtPostClick()');
		expect(prop(children(post)[0], 'class')).toBe('ti ti-pencil');
	});

	test('the old floating side circles are gone', () => {
		expect(source).not.toContain('$style.sideBtn');
		expect(style).not.toContain('.sideBtn');
	});
});
