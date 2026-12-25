/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI の、分けて読む部品・行き先の先読み・ページから戻ったときの位置を、本物の simple.vue から取り出して確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import * as Vue from 'vue';
import { describe, expect, test, vi } from 'vitest';

function sfc(path: string) {
	const filename = resolve(process.cwd(), 'src', path);
	const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
	if (!descriptor.scriptSetup || !descriptor.template) throw new Error(`Missing SFC blocks: ${path}`);
	return { template: descriptor.template.content, script: ts.createSourceFile(`${path}.ts`, descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS) };
}

const simple = sfc('ui/simple.vue');

/** 起動のときに一緒に読まれる import（型だけの import は除く） */
function staticImports(file: ts.SourceFile): string[] {
	return file.statements.flatMap(node => ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier) ? [node.moduleSpecifier.text] : []);
}

function declared(name: string): ts.Statement {
	const found = simple.script.statements.find(node => ts.isFunctionDeclaration(node) ? node.name?.text === name
		: ts.isVariableStatement(node) && node.declarationList.declarations.some(item => ts.isIdentifier(item.name) && item.name.text === name));
	if (!found) throw new Error(`Missing production ${name}`);
	return found;
}

function run<T>(statements: ts.Statement[], result: string, bindings: Record<string, unknown>): T {
	const source = `${statements.map(node => node.getText(simple.script)).join('\n')}\nreturn ${result};`;
	const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
	return new Function(...Object.keys(bindings), code)(...Object.values(bindings)) as T;
}

describe('起動のときに読まない部品', () => {
	test.each([
		['MkMobileNavbarSearch', '@/components/MkMobileNavbarSearch.vue'],
		['MkTimelineHighlights', '@/components/MkTimelineHighlights.vue'],
		['MkExternalTimeline', '@/components/MkExternalTimeline.vue'],
		['MkHatadyTimeline', '@/components/MkHatadyTimeline.vue'],
		['HatadyTimelineFilterBar', '@/components/hatady/HatadyTimelineFilterBar.vue'],
		['HataSideStudioFlowers', '@/components/HataSideStudioFlowers.vue'],
		['HataSideStudioEarthquake', '@/components/HataSideStudioEarthquake.vue'],
		['HatasabaDeck', './_common_/hatasaba-deck.vue'],
	])('%s は分けて読む', (name, path) => {
		expect(staticImports(simple.script)).not.toContain(path);
		const loader = /defineAsyncComponent\((\w+)\)/.exec(declared(name).getText(simple.script))?.[1];
		expect(loader).toBeDefined();
		expect(declared(loader!).getText(simple.script)).toContain(`import('${path}')`);
	});

	test('以前の UI のタイムラインも、外部のタイムラインは分けて読む', () => {
		const timeline = sfc('pages/timeline.vue').script;
		expect(staticImports(timeline)).not.toContain('@/components/MkExternalTimeline.vue');
		expect(timeline.text).toContain("defineAsyncComponent(() => import('@/components/MkExternalTimeline.vue'))");
	});

	test('左メニューの部品は、置いてある物だけを読む', () => {
		const loadStudioFlowers = vi.fn();
		const loadStudioEarthquake = vi.fn();
		const nodes = Vue.ref<unknown[]>([{ type: 'button' }, { type: 'widget', kind: 'clock' }]);
		const warm = run<() => void>([declared('warmUpStudioWidgets')], 'warmUpStudioWidgets', {
			studioExpandedNodes: nodes, loadStudioFlowers, loadStudioEarthquake,
			warmUp: (...loaders: (() => void)[]) => loaders.forEach(load => load()),
		});
		warm();
		expect(loadStudioFlowers).not.toHaveBeenCalled();
		expect(loadStudioEarthquake).not.toHaveBeenCalled();
		nodes.value = [{ type: 'group', children: [{ type: 'widget', kind: 'earthquake' }] }];
		warm();
		expect(loadStudioEarthquake).toHaveBeenCalledOnce();
		expect(loadStudioFlowers).not.toHaveBeenCalled();
		nodes.value = [{ type: 'widget', kind: 'hataskFlowers' }];
		warm();
		expect(loadStudioFlowers).toHaveBeenCalledOnce();
	});

	test('遅れて届く左メニューの部品は、その部品が自分で持つ高さを先に取る', () => {
		const height = run<(item: { kind: string; size: string }) => number>([declared('lazyWidgetMinHeight')], 'lazyWidgetMinHeight', {});
		const css = (name: string) => readFileSync(resolve(process.cwd(), `src/components/${name}.vue`), 'utf8');
		const flowers = /min-height:(\d+)px/.exec(css('HataSideStudioFlowers'))?.[1];
		const earthquake = css('HataSideStudioEarthquake');
		expect(height({ kind: 'hataskFlowers', size: 'normal' })).toBe(Number(flowers));
		expect(height({ kind: 'flowers', size: 'small' })).toBe(Number(flowers));
		expect(height({ kind: 'earthquake', size: 'normal' })).toBe(Number(/\.empty \{[^}]*min-height:(\d+)px/.exec(earthquake)?.[1]));
		expect(height({ kind: 'earthquake', size: 'small' })).toBe(Number(/\[data-size="small"\] \.empty \{ min-height:(\d+)px/.exec(earthquake)?.[1]));
		expect(height({ kind: 'clock', size: 'normal' })).toBe(0);
	});
});

describe('押した時点の先読み', () => {
	function setup() {
		const preloadPage = vi.fn();
		const handler = run<(ev: Event) => void>([declared('MENU_PAGE_PATHS'), declared('preloadMenuPage')], 'preloadMenuPage', {
			preloadPage,
			sidebarOrder: Vue.ref([{ id: 'chat', external: true, url: 'https://example.com' }, { id: 'notifications' }]),
			navbarItemDef: { clips: { to: '/my/clips' }, antennas: { to: '/my/antennas' }, about: { action: vi.fn() } },
		});
		const root = window.document.createElement('div');
		root.addEventListener('pointerdown', handler);
		const press = (html: string) => {
			preloadPage.mockClear();
			root.innerHTML = html;
			root.querySelector('i')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
			return preloadPage.mock.calls.map(call => call[0]);
		};
		return press;
	}

	test('メニューのボタンの中を押しても、行き先のページを読み始める', () => {
		const press = setup();
		expect(press('<button data-menu-id="notifications"><i></i></button>')).toEqual(['/my/notifications']);
		expect(press('<button data-preload-menu="hatask"><i></i></button>')).toEqual(['/hatask']);
		expect(press('<button data-preload-page="/settings"><i></i></button>')).toEqual(['/settings']);
		expect(press('<button data-menu-id="clips"><i></i></button>')).toEqual(['/my/clips']);
	});

	test('ページを開かない項目・外部リンク・項目の外では何もしない', () => {
		const press = setup();
		for (const id of ['chat', 'timeline', 'antennas', 'about', 'reload', 'unknown']) expect(press(`<button data-menu-id="${id}"><i></i></button>`)).toEqual([]);
		expect(press('<div><i></i></div>')).toEqual([]);
	});

	test('設定・デッキ・検索のボタンにつながっている', () => {
		expect(simple.template.match(/@pointerdown="preloadMenuPage"/g)).toHaveLength(3);
		expect(simple.template.match(/data-preload-page="\/settings"/g)).toHaveLength(3);
		expect(simple.template).toMatch(/@pointerenter="preloadDeck" @pointerdown="preloadDeck" @click="setDeckMode\(true\)"/);
		expect(simple.template).toContain('@pointerdown="prepareNavbarSearch()"');
	});
});

describe('ページやデッキから戻ったときの位置', () => {
	function setup() {
		const place = { save: vi.fn(), restore: vi.fn(), discard: vi.fn() };
		const refs = {
			isPageView: Vue.ref(false), deckActive: Vue.ref(false), highlightsOpen: Vue.ref(false),
			tab: Vue.ref('local'), withRenotes: Vue.ref(true), withSensitive: Vue.ref(true), onlyFiles: Vue.ref(false),
		};
		const watches = simple.script.statements.filter(node => ts.isExpressionStatement(node) && /^watch\([^]*timelineReadingPlace\./.test(node.getText(simple.script)));
		expect(watches).toHaveLength(3);
		const scope = Vue.effectScope();
		const covered = scope.run(() => run<Vue.Ref<boolean>>([declared('timelineCovered'), ...watches], 'timelineCovered', { ...refs, computed: Vue.computed, watch: Vue.watch, nextTick: Vue.nextTick, timelineReadingPlace: place }));
		return { ...refs, place, covered: covered!, stop: () => scope.stop() };
	}

	/** 描き直しと、そのあとの nextTick まで待つ */
	async function settle() {
		await Vue.nextTick();
		await Vue.nextTick();
	}

	test('位置を戻すのは、v-show が TL を出したあと', async () => {
		const place = { save: vi.fn(), restore: vi.fn(), discard: vi.fn() };
		const isPageView = Vue.ref(true);
		const watches = simple.script.statements.filter(node => ts.isExpressionStatement(node) && /^watch\([^]*timelineReadingPlace\./.test(node.getText(simple.script)));
		const root = window.document.createElement('div');
		const app = Vue.createApp({
			setup() {
				const no = Vue.ref(false);
				run([declared('timelineCovered'), ...watches], 'timelineCovered', {
					isPageView, deckActive: no, highlightsOpen: no, tab: no, withRenotes: no, withSensitive: no, onlyFiles: no,
					computed: Vue.computed, watch: Vue.watch, nextTick: Vue.nextTick, timelineReadingPlace: place,
				});
				return () => Vue.withDirectives(Vue.h('div', { id: 'tl' }), [[Vue.vShow, !isPageView.value]]);
			},
		});
		app.mount(root);
		const tl = root.querySelector<HTMLElement>('#tl')!;
		expect(tl.style.display).toBe('none');
		const shown: string[] = [];
		place.restore.mockImplementation(() => { shown.push(tl.style.display); });
		isPageView.value = false;
		await settle();
		expect(shown).toEqual(['']);
		app.unmount();
	});

	test('ページを開くと控え、戻ると 1 回だけ戻す。ページからデッキへ移る間は隠れたまま', async () => {
		const view = setup();
		view.isPageView.value = true;
		await settle();
		expect(view.place.save).toHaveBeenCalledOnce();
		view.deckActive.value = true;
		view.isPageView.value = false;
		await settle();
		expect(view.covered.value).toBe(true);
		expect(view.place.restore).not.toHaveBeenCalled();
		view.deckActive.value = false;
		await settle();
		expect(view.place.save).toHaveBeenCalledOnce();
		expect(view.place.restore).toHaveBeenCalledOnce();
		view.stop();
	});

	test.each(['tab', 'withRenotes', 'withSensitive', 'onlyFiles'] as const)('%s が変わったら、控えをその場で捨てる', key => {
		const view = setup();
		if (key === 'tab') view.tab.value = 'social';
		else view[key].value = !view[key].value;
		expect(view.place.discard).toHaveBeenCalledOnce();
		view.stop();
	});

	test('ハイライトを開いていたら控えず、ハイライトの復元に任せる', async () => {
		const view = setup();
		view.highlightsOpen.value = true;
		view.isPageView.value = true;
		await settle();
		view.isPageView.value = false;
		await settle();
		expect(view.place.save).not.toHaveBeenCalled();
		expect(view.place.restore).not.toHaveBeenCalled();
		expect(view.place.discard).toHaveBeenCalledOnce();
		view.stop();
	});

	test('隠れているかどうかを、4 つのタイムラインに渡す', () => {
		const timelines = simple.template.match(/<MkStreamingNotesTimeline[^>]+>/g) ?? [];
		expect(timelines).toHaveLength(4);
		for (const timeline of timelines) {
			expect(timeline).toContain(':coveredByPage="timelineCovered"');
			expect(timeline).toContain(':glassBg="timelineGlassCards"');
		}
	});
});

test('画面の枠のテンプレートは、件数や通信の有無を直接読まない', () => {
	expect(simple.template).not.toMatch(/pendingApiRequestsCount|navbarNewNotesContent|navbarNewNotes[^SE]/);
	expect(simple.template).toContain(':data-hidden="topBarHidden"');
	expect(simple.template).toContain('[$style.bottomBarHidden]: bottomBarHidden');
});
