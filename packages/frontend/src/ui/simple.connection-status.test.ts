/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-09 切断表示の作り直し): Hataskey UI の切断の帯（ナビバーのピル）と右下のカードの組み込みを、SFC の木で確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const filename = resolve(process.cwd(), 'src/ui/simple.vue');
const descriptor = parse(readFileSync(filename, 'utf8'), { filename }).descriptor;
if (!descriptor.template?.ast || !descriptor.scriptSetup) throw new Error('Missing simple UI SFC');
const setup = ts.createSourceFile('simple.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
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

describe('Hataskey UI connection strip in the navbar pill', () => {
	it('registers the navbar host while the pill can show', () => {
		expect(squash(initializer('connectionNavbarOwned'))).toBe(squash("useConnectionHost('navbar', computed(() => nativeNavbarVisible.value || mobileNotificationOnly.value))"));
		expect(squash(initializer('connectionStripOpen'))).toBe(squash('computed(() => connectionNavbarOwned.value && connectionStatus.stripOpen.value)'));
	});

	it('puts the strip right after the tabs', () => {
		const [content] = findAll(byClass('navbarPullContent'));
		const children = elementChildren(content);
		const tabsIndex = children.findIndex(byClass('topPillNav'));
		expect(tabsIndex).toBeGreaterThanOrEqual(0);
		const strip = children[tabsIndex + 1];
		expect(strip?.tag).toBe('MkConnectionStrip');
		expect(attr(strip, 'v-if')).toBe('connectionNavbarOwned');
		expect(squash(attr(strip, 'place'))).toBe(squash("isDesktop ? 'navbar' : 'navbarMobile'"));
		expect(attr(strip, 'data-mobile')).toBe('!isDesktop');
		expect(attr(strip, 'class')).toBe('$style.connectionStrip');
		expect(style).toMatch(/\.connectionStrip\s*\{\s*order:\s*1;?\s*\}/);
		expect(style).toMatch(/\.connectionStrip\[data-mobile='true'\]\s*\{\s*order:\s*0;?\s*\}/);
	});

	// 帯が閉じる動きの間（0.35 秒）もバーを出しておく。スマホの通知だけのピルが、× や再接続のあと一瞬で消えないように
	it('keeps the top bar shown while the strip is open or closing', () => {
		const [topBar] = findAll(node => (attr(node, 'class') ?? '').includes('$style.topBar,') || (attr(node, 'class') ?? '').includes('$style.topBar]'));
		expect(squash(attr(topBar, 'v-show'))).toContain('||connectionBarLingering');
		expect(attr(topBar, 'data-hidden')).toBe('topBarHidden');
		expect(squash(initializer('topBarHidden'))).toContain('&&!connectionBarLingering.value');
		expect(squash(initializer('connectionBarLingering'))).toBe(squash('useConnectionClosing(connectionStripOpen)'));
	});

	// スマホのタイムライン以外の画面では、ピルに帯しか入っていない。× のあとは、ページの中の最初に押せる所へ移す
	it('hands the first control of the page to the strip as the focus target only when the pill holds nothing else', () => {
		const [strip] = findAll(node => node.tag === 'MkConnectionStrip');
		expect(attr(strip, 'focusFallback')).toBe('connectionStripFocusFallback');
		const source = descriptor.scriptSetup!.content;
		const fn = source.slice(source.indexOf('function connectionStripFocusFallback('));
		const body = squash(fn.slice(0, fn.indexOf('\n}') + 2));
		expect(body).toContain(squash('if (!mobileNotificationOnly.value) return null;'));
		expect(body).toContain(squash('return firstFocusableIn(contentEl.value);'));
	});

	it('draws the outline on the pill frame and pauses it under a notice', () => {
		const outlines = findAll(node => node.tag === 'MkConnectionOutline' && attr(node, 'v-if') === 'connectionNavbarOwned');
		expect(outlines).toHaveLength(1);
		expect(attr(outlines[0], 'target')).toBe('notificationOutlineEl');
		expect(attr(outlines[0], 'radius')).toBe('24');
		expect(attr(outlines[0], 'suspended')).toBe('navbarNotificationShowing');
	});

	it('widens the pill', () => {
		const [pill] = findAll(byClass('topPill'));
		expect(attr(pill, 'data-connection')).toBe('connectionStripOpen');
		expect(style).toMatch(/\.topPill\[data-connection='true'\]\s*\{\s*min-width:\s*min\(400px,\s*100%\);?\s*\}/);
	});

	it('sets the strip colors with the navbar notice colors', () => {
		const dark = style.match(/\.topBarDark \.topPill \{([^}]*)\}/)?.[1] ?? '';
		const light = style.match(/\.topBarLight \.topPill \{([^}]*)\}/)?.[1] ?? '';
		for (const block of [dark, light]) {
			expect(squash(block)).toContain('--hata-conn-fg:var(--hata-toast-fg)');
			expect(squash(block)).toContain('--hata-conn-muted:var(--hata-toast-muted)');
		}
		expect(squash(dark)).toContain('--hata-conn-line:rgba(255,255,255,.09)');
		expect(squash(dark)).toContain('--hata-conn-line-strong:rgba(255,255,255,.14)');
		expect(squash(dark)).toContain('--hata-conn-hover:rgba(255,255,255,.08)');
		expect(squash(light)).toContain('--hata-conn-line:rgba(0,0,0,.07)');
		expect(squash(light)).toContain('--hata-conn-line-strong:rgba(0,0,0,.1)');
		expect(squash(light)).toContain('--hata-conn-hover:rgba(0,0,0,.05)');
	});
});

describe('Hataskey UI connection card', () => {
	it('registers the card host as the last resort', () => {
		expect(squash(initializer('connectionCardOwned'))).toBe(squash("useConnectionHost('card', computed(() => true))"));
	});

	it('renders the card with the reload button as the remnant', () => {
		const cards = findAll(node => node.tag === 'MkConnectionCard');
		expect(cards).toHaveLength(1);
		expect(attr(cards[0], 'v-if')).toBe('connectionCardOwned');
		expect(attr(cards[0], 'remnantTarget')).toBe('sbReloadBtnEl');
		const [reload] = findAll(byClass('sbReloadBtn'));
		expect(attr(reload, 'ref')).toBe('sbReloadBtnEl');
	});
});

// スマホのタイムライン以外の画面では、帯の入ったピルがページの見出しの上に浮く。
// 帯が出ている間だけ、バーと見出しの間に帯と同じ高さの場所を空け、戻るボタンや見出しを覆わない
describe('Hataskey UI room under the floating pill on phones', () => {
	const isTopBar = (node: ElementNode) => (attr(node, 'class') ?? '').includes('$style.topBar,');

	it('opens room only while the strip is open on pages other than the timeline', () => {
		expect(squash(initializer('connectionPageInset'))).toBe(squash('useConnectionInset(computed(() => mobileNotificationOnly.value && connectionStripOpen.value), measureConnectionPageInset)'));
	});

	it('puts the room between the floating bar and the page header', () => {
		const [column] = findAll(byClass('mainColumnInner'));
		const children = elementChildren(column);
		const barIndex = children.findIndex(isTopBar);
		expect(barIndex).toBeGreaterThanOrEqual(0);
		const room = children[barIndex + 1];
		expect(attr(room, 'class')).toBe('$style.connectionPageInset');
		expect(squash(attr(room, 'style'))).toBe(squash('{ height: `${connectionPageInset}px` }'));
		expect(attr(room, 'data-motion')).toBe('connectionMotion');
		expect(attr(room, 'aria-hidden')).toBe('true');
		expect(byClass('pageHeader')(children[barIndex + 2])).toBe(true);
	});

	it('grows and shrinks with the strip, and at once without motion', () => {
		expect(squash(initializer('connectionMotion'))).toBe(squash('useConnectionMotion()'));
		expect(style).toMatch(/\.connectionPageInset\s*\{\s*flex:\s*none;\s*height:\s*0;\s*transition:\s*height \.35s cubic-bezier\(\.22,\s*1,\s*\.36,\s*1\);?\s*\}/);
		expect(style).toMatch(/\.connectionPageInset\[data-motion='false'\]\s*\{\s*transition:\s*none;?\s*\}/);
	});

	it('measures the padding of the bar and the strip at its full height', () => {
		const [topBar] = findAll(isTopBar);
		expect(attr(topBar, 'ref')).toBe('topBarEl');
		const [strip] = findAll(node => node.tag === 'MkConnectionStrip');
		expect(attr(strip, 'ref')).toBe('connectionStripEl');
		const source = descriptor.scriptSetup!.content;
		const fn = source.slice(source.indexOf('function measureConnectionPageInset('));
		const body = squash(fn.slice(0, fn.indexOf('\n}') + 2));
		expect(body).toContain(squash('const bar = topBarEl.value;'));
		expect(body).toContain(squash('const strip = connectionStripEl.value;'));
		expect(body).toContain(squash('if (!bar || !strip) return 0;'));
		expect(body).toContain(squash('const barStyle = window.getComputedStyle(bar);'));
		expect(body).toContain(squash('return parseFloat(barStyle.paddingTop) + strip.openHeight() + parseFloat(barStyle.paddingBottom);'));
	});
});
