/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileTemplate, parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import * as Vue from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import MkMascotRestoreButton from '@/components/MkMascotRestoreButton.vue';
import { mobileMascotRestore, mobileMascotRestoreHostAvailable, setMobileMascotRestore } from '@/utility/mascot-restore.js';

const filename = resolve(process.cwd(), 'src/ui/simple.vue');
const descriptor = parse(readFileSync(filename, 'utf8'), { filename }).descriptor;
type Root = NonNullable<NonNullable<typeof descriptor.template>['ast']>;
type Element = Extract<Root['children'][number], { type: 1 }>;

function prop(node: Element, name: string): string | undefined {
	const value = node.props.find(item => item.type === 6 ? item.name === name : item.arg?.type === 4 && item.arg.content === name);
	return value?.type === 6 ? value.value?.content : value?.exp?.type === 4 ? value.exp.content : undefined;
}

function find(root: Root | Element, predicate: (node: Element) => boolean): Element {
	for (const child of root.children) {
		if (child.type !== 1) continue;
		if (predicate(child)) return child;
		try { return find(child, predicate); } catch { /* search the next branch */ }
	}
	throw new Error('Missing production mascot navigation');
}

function opening(node: Element) {
	return node.loc.source.slice(0, node.children[0].loc.start.offset - node.loc.start.offset);
}

const root = descriptor.template!.ast!;
const topBar = find(root, node => prop(node, 'class')?.includes('$style.topBar,') ?? false);
const nav = find(topBar, node => prop(node, 'class') === '$style.topPillNav');
const mascot = find(nav, node => node.tag === 'MkMascotRestoreButton');
const tabs = find(nav, node => prop(node, 'class') === '$style.topPillTabs');
const header = find(root, node => prop(node, 'class') === '$style.pageHeader');
// Keep the production visibility, order, and page controls. Timeline tabs are
// empty geometry here; their unrelated routing behavior has its own tests.
const template = compileTemplate({
	source: `<div>${opening(topBar)}${opening(nav)}${mascot.loc.source}${opening(tabs)}</div></div></div>${header.loc.source}</div>`,
	filename: 'mascot-navbar-fixture.vue', id: 'mascot-navbar-fixture',
	compilerOptions: { mode: 'function', prefixIdentifiers: true, cacheHandlers: false },
});
if (template.errors.length) throw new Error(String(template.errors[0]));
const render = new Function('Vue', template.code)(Vue);
// 隠すかどうかの条件も、本物の computed を取り出して使う
const setup = ts.createSourceFile('simple.ts', descriptor.scriptSetup!.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const hiddenStatement = setup.statements.find(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(item => ts.isIdentifier(item.name) && item.name.text === 'topBarHidden'));
if (!hiddenStatement) throw new Error('Missing production topBarHidden');
const hiddenCode = `${ts.transpileModule(hiddenStatement.getText(setup), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText}\nreturn topBarHidden;`;
const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach(cleanup => cleanup()));

function mount() {
	const state = Vue.reactive({
		nativeNavbarVisible: true, mobileToastVisible: false, punchVisible: false,
		navbarSearchOpen: false, navbarLoadingShown: false, showTopBar: false,
		navbarNewNotes: null, connectionBarLingering: false, emojiVoteInNavbar: false, navbarNotificationShowing: false, navbarNotificationShrinking: false,
		mobileNotificationOnly: false, footerIsDark: true, isDesktop: false,
		isPageView: false, showPageHeader: true, isCollectionTimelinePage: false, isSettingsPage: false, isHataGoesIntroPage: false,
	});
	const owner = Symbol();
	const restore = vi.fn(() => setMobileMascotRestore(owner, null));
	const goBack = vi.fn();
	const app = Vue.createApp({ components: { MkMascotRestoreButton }, setup: () => {
		const bindings = { ...Vue.toRefs(state), computed: Vue.computed, mobileMascotRestore, pullRefresh: { active: { value: false } } };
		return {
			...bindings, topBarHidden: new Function(...Object.keys(bindings), hiddenCode)(...Object.values(bindings)), goBack, pageMetadata: { title: 'Notifications' },
			prefer: { r: { animation: { value: true } } },
		};
	}, render });
	app.config.globalProperties.$style = new Proxy({}, { get: (_, key) => key });
	const target = window.document.createElement('div'); window.document.body.append(target); app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); setMobileMascotRestore(owner, null); });
	return { state, target, restore, goBack, minimize: () => setMobileMascotRestore(owner, { imageUrl: '/cat.png', label: 'Show mascot', restore }) };
}

test('最小化中はスクロールで上部ナビを隠さず、タブの左側の画像で復元できる', async () => {
	const view = mount();
	const bar = view.target.querySelector<HTMLElement>('.topBar')!;
	expect(bar.getAttribute('data-hidden')).toBe('true');
	view.minimize();
	await Vue.nextTick();
	expect(bar.getAttribute('data-hidden')).toBe('false');
	const navElement = view.target.querySelector('.topPillNav')!;
	const button = navElement.querySelector<HTMLButtonElement>('[data-mascot-restore]')!;
	expect(navElement.firstElementChild).toBe(button);
	expect(button.nextElementSibling).toBe(navElement.querySelector('.topPillTabs'));
	button.click();
	await Vue.nextTick();
	expect(view.restore).toHaveBeenCalledOnce();
	expect(bar.getAttribute('data-hidden')).toBe('true');
});

test('設定を含むページへ移動しても上部に復元口と戻る操作を残し、復元後は元のヘッダー設定に戻る', async () => {
	const view = mount();
	view.minimize();
	await Vue.nextTick();
	Object.assign(view.state, { isPageView: true, nativeNavbarVisible: false, mobileNotificationOnly: true, isSettingsPage: true, showPageHeader: false });
	await Vue.nextTick();
	const headerElement = view.target.querySelector<HTMLElement>('.pageHeader')!;
	expect(headerElement.style.display).not.toBe('none');
	expect(view.target.querySelectorAll('[data-mascot-restore]')).toHaveLength(1);
	expect(headerElement.querySelector('.pageHeaderSpacer')?.getAttribute('data-mascot')).toBe('true');
	headerElement.querySelector<HTMLButtonElement>('.pageBackBtn')!.click();
	expect(view.goBack).toHaveBeenCalledOnce();
	headerElement.querySelector<HTMLButtonElement>('[data-mascot-restore]')!.click();
	await Vue.nextTick();
	expect(view.restore).toHaveBeenCalledOnce();
	expect(headerElement.style.display).toBe('none');
});

test.each(['timeline', 'page'] as const)('%s はPC幅を狭めたときだけ復元口を登録し、幅を戻すと解除する', async page => {
	const view = mount();
	Object.assign(view.state, {
		isDesktop: true,
		isPageView: page === 'page',
		nativeNavbarVisible: page === 'timeline',
	});
	await Vue.nextTick();
	expect(mobileMascotRestoreHostAvailable.value).toBe(false);

	view.state.isDesktop = false;
	await Vue.nextTick();
	expect(mobileMascotRestoreHostAvailable.value).toBe(true);
	view.minimize();
	await Vue.nextTick();
	expect(view.target.querySelectorAll('[data-mascot-restore="navbar"]')).toHaveLength(1);

	view.state.isDesktop = true;
	await Vue.nextTick();
	expect(mobileMascotRestoreHostAvailable.value).toBe(false);
	expect(view.target.querySelector('[data-mascot-restore="navbar"]')).toBeNull();
});
