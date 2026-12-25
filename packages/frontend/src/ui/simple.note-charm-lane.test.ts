/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileStyleAsync, compileTemplate, parse } from '@vue/compiler-sfc';
import { parse as parseCss } from 'postcss';
import * as ts from 'typescript';
import * as Vue from 'vue';
import { afterEach, beforeAll, expect, test } from 'vitest';
import HataBambuSky from '@/components/HataBambuSky.vue';
import { bambuSkyFor } from '@/utility/bambu-glass.js';
import { hatagoesUrl } from '@/utility/hatagoes-navigation.js';
import { isNoteCharmLanePath } from '@/utility/note-charm-lane-routes.js';

const filename = resolve(process.cwd(), 'src/ui/simple.vue');
const descriptor = parse(readFileSync(filename, 'utf8'), { filename }).descriptor;
const root = descriptor.template?.ast?.children.find(node => node.type === 1);
if (root?.type !== 1 || !descriptor.scriptSetup) throw new Error('Missing production shell');
const lane = root.props.find(prop => prop.type === 7 && prop.name === 'bind' && prop.arg?.type === 4 && prop.arg.content === 'data-note-charm-lane');
if (lane?.type !== 7 || lane.exp?.type !== 4) throw new Error('Missing production charm lane binding');
const laneExpression = lane.exp.content;
const setup = ts.createSourceFile(filename, descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const routeCondition = setup.statements.find(statement => ts.isVariableStatement(statement)
	&& statement.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === 'isHataGoesPage'));
if (!routeCondition) throw new Error('Missing production HataGoes route condition');
const routeCode = ts.transpileModule(`${routeCondition.getText(setup)}\nreturn isHataGoesPage;`, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;
// 旗鯖fork(2026-11-19): チャームの帯は、ノートを出す画面だけ（utility/note-charm-lane-routes.ts の一覧）
const laneCondition = setup.statements.find(statement => ts.isVariableStatement(statement)
	&& statement.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === 'isNoteCharmLanePage'));
if (!laneCondition) throw new Error('Missing production note charm lane route condition');
const laneCode = ts.transpileModule(`${laneCondition.getText(setup)}\nreturn isNoteCharmLanePage;`, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

let classes
: Record<string, string>;
let css: string;
let render: Vue.RenderFunction;
let backgroundRender: Vue.RenderFunction;
let backgroundCss: string;
const cleanup: (() => void)[] = [];

type TemplateNode = NonNullable<NonNullable<typeof descriptor.template>['ast']>['children'][number];
type ElementNode = Extract<TemplateNode, { type: 1 }>;

function elements(nodes: TemplateNode[]): ElementNode[] {
	return nodes.flatMap(node => node.type === 1 ? [node, ...elements(node.children)] : []);
}

function binding(node: ElementNode, name: string): string {
	const prop = node.props.find(item => item.type === 7 && item.name === 'bind' && item.arg?.type === 4 && item.arg.content === name);
	if (prop?.type !== 7 || prop.exp?.type !== 4) throw new Error(`Missing ${name} binding`);
	return prop.exp.content;
}

const backgroundCode = ts.transpileModule(['glassSky', 'timelineGlassBg', 'timelineGlassCards', 'glassEffect', 'desktopGlassBg'].map(name => {
	const declaration = setup.statements.find(statement => ts.isVariableStatement(statement)
		&& statement.declarationList.declarations.some(item => ts.isIdentifier(item.name) && item.name.text === name));
	if (!declaration) throw new Error(`Missing ${name} production binding`);
	return declaration.getText(setup);
}).join('\n') + '\nreturn { glassSky, timelineGlassBg, timelineGlassCards, glassEffect, desktopGlassBg };', {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

beforeAll(async () => {
	const result = await compileStyleAsync({ filename, source: descriptor.styles[0].content, id: 'charm-shell-test', preprocessLang: 'scss', modules: true });
	expect(result.errors).toEqual([]);
	classes = result.modules!;
	const laneRules: string[] = [];
	parseCss(result.code).walkRules(rule => { if (rule.selector.includes('[data-note-charm-lane=')) laneRules.push(rule.toString()); });
	expect(laneRules.length).toBeGreaterThan(0);
	css = laneRules.join('\n');
	const compiled = compileTemplate({
		source: `<div class="${classes.root}" :data-note-charm-lane="${laneExpression}" style="--note-charm-rail-width: 110px"><div class="${classes.mainColumn}"><div class="${classes.mainColumnInner}" data-test-column></div></div></div>`,
		filename: 'simple-charm-lane-test.vue', id: 'charm-shell-test', compilerOptions: { mode: 'function', prefixIdentifiers: true },
	});
	expect(compiled.errors).toEqual([]);
	render = new Function('Vue', compiled.code)(Vue);
	const background = (name: string) => {
		const matches = elements([root]).filter(node => node.props.some(prop => prop.type === 7
			&& prop.name === 'bind' && prop.arg?.type === 4 && prop.arg.content === 'class'
			&& prop.exp?.type === 4 && prop.exp.content === `$style.${name}`));
		if (matches.length !== 1) throw new Error(`Expected one ${name} background`);
		return matches[0].loc.source;
	};
	const backgroundTemplate = compileTemplate({
		source: `<div class="${classes.root}" :data-bambu="${binding(root, 'data-bambu')}" :data-shared-glass="${binding(root, 'data-shared-glass')}">${background('bambuSky')}${background('desktopBanner')}<nav class="${classes.sidebar}">${background('sidebarBanner')}</nav><main class="${classes.mainColumn}">${background('timelineBanner')}</main><aside class="${classes.desktopWidgets}">${background('desktopWidgetsBanner')}</aside></div>`,
		filename: 'simple-background-test.vue', id: 'simple-background-test', compilerOptions: { mode: 'function', prefixIdentifiers: true },
	});
	expect(backgroundTemplate.errors).toEqual([]);
	backgroundRender = new Function('Vue', backgroundTemplate.code)(Vue);
	const surfaceRules: string[] = [];
	parseCss(result.code).walkRules(rule => {
		if (rule.selector.includes('[data-shared-glass]') ||
			(rule.selector.includes('[data-bambu=') && rule.selector.includes(`.${classes.sidebar}`))) surfaceRules.push(rule.toString());
	});
	expect(surfaceRules.length).toBeGreaterThan(0);
	backgroundCss = surfaceRules.join('\n');
});

afterEach(() => cleanup.splice(0).forEach(dispose => dispose()));

function mount(fullPath: string, options: { available?: boolean; desktop?: boolean; deck?: boolean } = {}) {
	const route = Vue.ref({ path: new URL(fullPath, 'https://local.invalid').pathname });
	const sheet = window.document.createElement('style'); sheet.textContent = css; window.document.head.append(sheet);
	const host = window.document.createElement('div'); window.document.body.append(host);
	const app = Vue.createApp({ render, setup: () => ({
		isHataGoesPage: new Function('computed', 'mainRouter', routeCode)(Vue.computed, { currentRoute: route }),
		isNoteCharmLanePage: new Function('computed', 'mainRouter', 'isNoteCharmLanePath', laneCode)(Vue.computed, { currentRoute: route, getCurrentFullPath: () => route.value.path }, isNoteCharmLanePath),
		noteCharmShellAvailable: options.available ?? true, isDesktop: options.desktop ?? true, deckActive: options.deck ?? false,
	}) });
	app.mount(host);
	cleanup.push(() => { app.unmount(); host.remove(); sheet.remove(); });
	return {
		root: host.firstElementChild!,
		padding: () => Number.parseFloat(window.getComputedStyle(host.querySelector<HTMLElement>('[data-test-column]')!).paddingRight) || 0,
		navigate: async (path: string) => { route.value = { path: new URL(path, 'https://local.invalid').pathname }; await Vue.nextTick(); },
	};
}

test.each(['home', '/hatask?tab=garden', '/hatady?tab=records', '/hatafeed?tab=issues'])('HataGoes %s uses the full content column without a charm lane', view => {
	const shell = mount(hatagoesUrl(view));
	expect(shell.root.hasAttribute('data-note-charm-lane')).toBe(false);
	expect(shell.padding()).toBe(0);
});

test.each(['/', '/@alice', '/notes/note-id'])('the note surface %s retains its outside charm lane', path => {
	const shell = mount(path);
	expect(shell.root.getAttribute('data-note-charm-lane')).toBe('on');
	expect(shell.padding()).toBe(110);
});

test.each(['/settings', '/settings/note-charm', '/settings/profile', '/earthquake', '/my/drive', '/about', '/@alice/following'])('the page without notes %s uses the full content column without a charm lane', path => {
	const shell = mount(path);
	expect(shell.root.hasAttribute('data-note-charm-lane')).toBe(false);
	expect(shell.padding()).toBe(0);
});

test('navigating into HataGoes and back toggles the existing lane without remounting the shell', async () => {
	const shell = mount('/');
	expect(shell.padding()).toBe(110);
	await shell.navigate(hatagoesUrl('/hatask?tab=garden'));
	expect(shell.padding()).toBe(0);
	await shell.navigate('/');
	expect(shell.padding()).toBe(110);
});

test.each([{ desktop: false }, { deck: true }, { available: false }])('preserves the existing unavailable-lane gate %j', options => {
	const shell = mount('/', options);
	expect(shell.root.hasAttribute('data-note-charm-lane')).toBe(false);
	expect(shell.padding()).toBe(0);
});

function mountBackground(safe = false) {
	const state = Vue.reactive({ desktop: true, glass: true, glassUi: true, theme: 'off', noBanner: false, page: false, app: '', deck: false, bannerUrl: '/banner.webp' as string | null });
	const account = Vue.reactive({ get bannerUrl() { return state.bannerUrl; } });
	const bindings = new Function('computed', 'isDesktop', 'prefer', 'glassUiLocal', 'normalNoBannerBg', 'isPageView', 'deckActive', '$i', 'isSafeMode', 'activeBambuSky', 'isSettingsPage', 'isHataGoesPage', 'isHataskPage', 'isHatadyPage', 'isHataFeedPage', backgroundCode)(
		Vue.computed, Vue.toRef(state, 'desktop'), { r: { 'simpleUi.glassEffect': Vue.toRef(state, 'glass'), 'simpleUi.glassTheme': Vue.toRef(state, 'theme') } },
		Vue.toRef(state, 'glassUi'), Vue.toRef(state, 'noBanner'), Vue.toRef(state, 'page'), Vue.toRef(state, 'deck'), account, safe, bambuSkyFor,
		...['settings', 'hatagoes', 'hatask', 'hatady', 'hatafeed'].map(app => Vue.computed(() => state.app === app)),
	);
	const host = window.document.createElement('div'); window.document.body.append(host);
	const sheet = window.document.createElement('style'); sheet.textContent = backgroundCss; window.document.head.append(sheet);
	const app = Vue.createApp({ components: { HataBambuSky }, render: backgroundRender, setup: () => bindings });
	app.config.globalProperties.$style = classes;
	app.config.globalProperties.$i = account;
	app.mount(host);
	cleanup.push(() => { app.unmount(); host.remove(); sheet.remove(); });
	return { state, bindings, host };
}

test('desktop glass shares one banner behind both panes and the timeline', () => {
	const { host } = mountBackground();
	expect(host.firstElementChild!.getAttribute('data-shared-glass')).toBe('true');
	expect(host.querySelectorAll('img')).toHaveLength(1);
	expect(host.querySelector(`.${classes.desktopBanner} img`)).not.toBeNull();
	for (const selector of ['nav', 'aside']) {
		expect(window.getComputedStyle(host.querySelector(selector)!).backgroundColor).toBe('transparent');
		expect(window.getComputedStyle(host.querySelector(selector)!).borderColor).toBe('transparent');
	}
});

test.each(['desktop', 'glass', 'glassUi', 'noBanner', 'page', 'deck', 'bannerUrl'] as const)('shared desktop background respects %s changes', async key => {
	const { state, bindings, host } = mountBackground();
	expect(bindings.desktopGlassBg.value).toBe(true);
	if (key === 'bannerUrl') state.bannerUrl = null;
	else state[key] = !state[key];
	await Vue.nextTick();
	expect(bindings.desktopGlassBg.value).toBe(false);
	expect(host.querySelector(`.${classes.desktopBanner}`)).toBeNull();
	expect(host.firstElementChild!.hasAttribute('data-shared-glass')).toBe(false);
	if (key === 'glass') expect(host.querySelector(`.${classes.timelineBanner} img`)).not.toBeNull();
	if (key === 'noBanner' || key === 'glassUi' || key === 'page' || key === 'deck') {
		expect(host.querySelector(`.${classes.sidebarBanner} img`)).not.toBeNull();
		expect(host.querySelector(`.${classes.desktopWidgetsBanner} img`)).not.toBeNull();
	}
});

test('Bambu keeps the sky continuous across the side panes even on routed pages', async () => {
	const { state, host } = mountBackground();
	state.theme = 'night';
	state.page = true;
	state.app = 'settings';
	await Vue.nextTick();
	expect(host.firstElementChild!.hasAttribute('data-shared-glass')).toBe(false);
	expect(host.querySelectorAll('[data-bambu-sky]')).toHaveLength(1);
	for (const selector of ['nav', 'aside']) {
		const style = window.getComputedStyle(host.querySelector(selector)!);
		expect(style.backgroundColor).toBe('transparent');
		expect(style.borderColor).toBe('transparent');
		expect(style.getPropertyValue('backdrop-filter')).not.toContain('blur(');
	}
});

test('Bambu shares one sky without needing a profile banner and restores the banner when disabled', async () => {
	const { state, host, bindings } = mountBackground();
	state.theme = 'dusk';
	await Vue.nextTick();
	expect(host.querySelectorAll('[data-bambu-sky="dusk"]')).toHaveLength(1);
	expect(host.querySelector('img')).toBeNull();
	state.bannerUrl = null;
	state.desktop = false;
	state.theme = 'night';
	await Vue.nextTick();
	expect(bindings.timelineGlassBg.value).toBe(true);
	expect(host.querySelector('[data-bambu-sky="night"]')).not.toBeNull();
	state.glass = false;
	await Vue.nextTick();
	expect(bindings.timelineGlassBg.value).toBe(false);
	expect(host.firstElementChild!.getAttribute('data-bambu')).toBe('solid');
	state.glass = true;
	state.deck = true;
	state.theme = 'morning';
	await Vue.nextTick();
	expect(host.querySelector('[data-bambu-sky="morning"]')).not.toBeNull();
	state.deck = false;
	state.page = true;
	await Vue.nextTick();
	expect(host.querySelector('[data-bambu-sky]')).toBeNull();
	for (const app of ['settings', 'hatagoes', 'hatask', 'hatady', 'hatafeed']) {
		state.app = app;
		await Vue.nextTick();
		expect(host.querySelectorAll('[data-bambu-sky="morning"]')).toHaveLength(1);
		expect(bindings.timelineGlassBg.value).toBe(false);
	}
	state.app = '';
	state.page = false;
	state.desktop = true;
	state.bannerUrl = '/banner.webp';
	for (const theme of ['off', 'unknown']) {
		state.theme = theme;
		await Vue.nextTick();
		expect(host.querySelector('[data-bambu-sky]')).toBeNull();
		expect(host.querySelector(`.${classes.desktopBanner} img`)).not.toBeNull();
	}
});

test('タイムラインのカードの透け方は、ページやデッキを開いても変わらず、見えている間は背景と同じになる', async () => {
	const { state, bindings } = mountBackground();
	for (const [theme, bannerUrl, glass] of [['off', '/banner.webp', true], ['off', null, true], ['night', null, true], ['night', null, false], ['off', '/banner.webp', false]] as const) {
		Object.assign(state, { theme, bannerUrl, glass, page: false, deck: false, app: '' });
		await Vue.nextTick();
		const shown = bindings.timelineGlassCards.value;
		expect(shown).toBe(bindings.timelineGlassBg.value);
		for (const covered of [{ page: true, app: '' }, { page: true, app: 'settings' }, { page: false, app: '', deck: true }]) {
			Object.assign(state, covered);
			await Vue.nextTick();
			expect(bindings.timelineGlassCards.value).toBe(shown);
		}
	}
});

test('Bambu stays disabled in safe mode', async () => {
	const { state, host } = mountBackground(true);
	state.theme = 'night';
	await Vue.nextTick();
	expect(host.querySelector('[data-bambu-sky]')).toBeNull();
	expect(host.querySelector(`.${classes.desktopBanner} img`)).not.toBeNull();
});
