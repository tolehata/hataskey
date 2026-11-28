/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import HatagoesHomeOverview from './HatagoesHomeOverview.vue';
import type { HatagoesHomeOverviewCard, HatagoesHomeOverviewRitual } from '@/utility/hatagoes-home-layout.js';
import { HATAGOES_HOME_WORKSPACE_HEIGHT, hatagoesHomeOverviewLayout, hatagoesHomeOverviewRows } from '@/utility/hatagoes-home-layout.js';

vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { render: () => h('span') } }));
vi.mock('@/utility/hata-feature-icon.js', () => ({ hataFeatureForScreen: () => undefined }));

const rituals: HatagoesHomeOverviewRitual[] = (['mood', 'meal', 'todo', 'water', 'reading'] as const).map((id, index) => ({ id, label: id, summary: `${id}の記録`, icon: 'ti ti-check', done: true, path: `/app/${id}`, order: index + 2 }));
const cards: HatagoesHomeOverviewCard[] = [{ id: 'schedule', label: '予定', summary: '次の予定', icon: 'ti ti-calendar', path: '/schedule', order: 1 }, { id: 'issues', label: 'イシュー', summary: '対応中', icon: 'ti ti-message', path: '/issues', order: 7 }];
const daily = { greeting: 'こんにちは', date: '11月9日', count: 5, streak: 3, known: true };
const launcherApps = Array.from({ length: 14 }, (_, index) => ({ id: `app-${index}`, app: 'hatask' as const, label: `App ${index}`, icon: 'ti ti-apps', path: `/apps/${index}` }));
let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

function element<T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string): T {
	const found = parent.querySelector<T>(selector);
	if (!found) throw new Error(`Missing overview element: ${selector}`);
	return found;
}

function mount(options: Partial<InstanceType<typeof HatagoesHomeOverview>['$props']> = {}, workspace?: (props: { compact: boolean; visible: boolean }) => ReturnType<typeof h>) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const navigate = vi.fn(), openApp = vi.fn(), allApps = vi.fn(), retry = vi.fn();
	const overview = ref<InstanceType<typeof HatagoesHomeOverview> | null>(null);
	const props = ref(options);
	const app = createApp({ render: () => h(HatagoesHomeOverview, { ref: overview, daily, rituals, summaryCards: cards, launcherApps, width: 366, height: 550, ...props.value, onNavigate: navigate, onOpenApp: openApp, onAllApps: allApps, onRetry: retry }, workspace ? { workspace } : undefined) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return { target, navigate, openApp, allApps, retry, overview, props };
}

describe('HataGoes Home overview', () => {
	test('all completed rituals remain reachable while only the second operation panel changes', async () => {
		const view = mount();
		for (const ritual of rituals) {
			const button = element<HTMLButtonElement>(view.target, `button[title="${ritual.label} · ${ritual.summary}"]`);
			expect(button.disabled).toBe(false);
			button.click(); await nextTick();
			expect(view.target.querySelectorAll('[data-selected-ritual]')).toHaveLength(2);
			expect(view.target.querySelector('[data-selected-ritual]')?.getAttribute('data-selected-ritual')).toBe('water');
			expect(view.target.querySelector(`[data-selected-ritual="${ritual.id}"]`)).not.toBeNull();
			element<HTMLButtonElement>(view.target, `[data-selected-ritual="${ritual.id}"] button`).click();
		}
		expect(view.navigate.mock.calls.map(call => call[0])).toEqual(rituals.map(ritual => ritual.path));
		expect(view.overview.value?.dailyCounter).toBeInstanceOf(HTMLElement);
	});

	test('defaults to water and mood, keeps displayed choices stable and resets on home reentry', async () => {
		const view = mount();
		const selected = () => [...view.target.querySelectorAll('[data-selected-ritual]')].map(panel => panel.getAttribute('data-selected-ritual'));
		expect(selected()).toEqual(['water', 'mood']);
		const waterPanel = element(view.target, '[data-selected-ritual="water"]');
		for (const id of ['water', 'mood']) expect(element(view.target, `[data-ritual="${id}"]`).getAttribute('aria-pressed')).toBe('true');
		element<HTMLButtonElement>(view.target, '[data-ritual="meal"]').click(); await nextTick();
		expect(selected()).toEqual(['water', 'meal']);
		expect(element(view.target, '[data-selected-ritual="water"]')).toBe(waterPanel);
		for (const id of ['water', 'meal']) element<HTMLButtonElement>(view.target, `[data-ritual="${id}"]`).click();
		await nextTick(); expect(selected()).toEqual(['water', 'meal']);
		view.props.value = { width: 1280, height: 900 }; await nextTick();
		expect(selected()).toEqual(['water', 'meal']);
		view.props.value = { ...view.props.value, daily: { ...daily, count: 4 } }; await nextTick();
		expect(selected()).toEqual(['water', 'meal']);
		view.props.value = { ...view.props.value, active: false }; await nextTick();
		view.props.value = { ...view.props.value, active: true, featuredRitualIds: ['reading', 'todo'] }; await nextTick();
		expect(selected()).toEqual(['reading', 'todo']);
		expect(view.navigate).not.toHaveBeenCalled();
	});

	test('removes duplicate and hidden candidates and fills the remaining visible slot', async () => {
		const view = mount({ featuredRitualIds: ['reading', 'reading', 'water'] });
		const selected = () => [...view.target.querySelectorAll('[data-selected-ritual]')].map(panel => panel.getAttribute('data-selected-ritual'));
		expect(selected()).toEqual(['reading', 'water']);
		view.props.value = { ...view.props.value, rituals: rituals.filter(ritual => ritual.id === 'reading' || ritual.id === 'meal') }; await nextTick();
		expect(selected()).toEqual(['reading', 'meal']);
		view.props.value = { ...view.props.value, rituals: rituals.filter(ritual => ritual.id === 'meal') }; await nextTick();
		expect(selected()).toEqual(['meal']);
		view.props.value = { ...view.props.value, rituals: [] }; await nextTick();
		expect(selected()).toEqual([]);
	});

	test('keeps the workspace mounted and its edited value while smaller viewports hide it', async () => {
		const mounted = vi.fn(), unmounted = vi.fn();
		const Scratchpad = {
			setup() {
				const note = ref('');
				onMounted(mounted); onUnmounted(unmounted);
				return () => h('textarea', { value: note.value, 'aria-label': 'メモ', onInput: (event: Event) => { note.value = (event.target as HTMLTextAreaElement).value; } });
			},
		};
		const view = mount({ width: 1280, height: 800 }, ({ compact, visible }) => h(Scratchpad, { 'data-compact': compact, 'data-visible': visible }));
		const workspace = element(view.target, '[data-home-workspace]');
		const note = element<HTMLTextAreaElement>(workspace, 'textarea');
		expect(workspace.style.display).not.toBe('none');
		expect(workspace.getAttribute('aria-hidden')).toBe('false');
		expect(workspace.hasAttribute('inert')).toBe(false);
		expect(note.getAttribute('data-compact')).toBe('false');
		expect(note.getAttribute('data-visible')).toBe('true');
		expect(workspace.nextElementSibling?.getAttribute('aria-label')).toBe('Favorite App');
		note.value = '書きかけのメモ'; note.dispatchEvent(new Event('input', { bubbles: true })); await nextTick();
		for (const size of [{ width: 366, height: 536 }, { width: 1280, height: 440 }]) {
			view.props.value = size; await nextTick();
			expect(workspace.style.display).toBe('none');
			expect(workspace.getAttribute('aria-hidden')).toBe('true');
			expect(workspace.hasAttribute('inert')).toBe(true);
			expect(note.getAttribute('data-visible')).toBe('false');
			expect(element(workspace, 'textarea')).toBe(note);
			expect(note.value).toBe('書きかけのメモ');
		}
		view.props.value = { width: 1280, height: 640 }; await nextTick();
		expect(workspace.style.display).not.toBe('none');
		expect(workspace.hasAttribute('inert')).toBe(false);
		expect(note.getAttribute('data-compact')).toBe('true');
		expect(note.getAttribute('data-visible')).toBe('true');
		expect(element(workspace, 'textarea')).toBe(note);
		expect(note.value).toBe('書きかけのメモ');
		expect(mounted).toHaveBeenCalledOnce();
		expect(unmounted).not.toHaveBeenCalled();
	});

	test.each([960, 1280, 1600])('width %i reserves the complete workspace before exposing it', width => {
		const rows = hatagoesHomeOverviewRows(true, 0, rituals, cards);
		for (const height of [640, 660, 800, 1000]) {
			const layout = hatagoesHomeOverviewLayout(width, height, rows, 2, true);
			expect(layout.workspace).toBe(true);
			expect(layout.workspaceHeight).toBe(height < 800 ? HATAGOES_HOME_WORKSPACE_HEIGHT.compact : HATAGOES_HOME_WORKSPACE_HEIGHT.roomy);
			expect(layout.minimumHeight).toBe(height === 640 ? 596 : height === 660 ? 630 : 706);
			expect(layout.minimumHeight).toBeLessThanOrEqual(height);
			expect(height - layout.minimumHeight).toBeGreaterThanOrEqual(16);
			expect(layout.density).toBe(height === 640 ? 'short' : height === 660 ? 'compact' : 'roomy');
			expect(layout.rows).toBe('max-content max-content');
		}
	});

	test('keeps small viewports unchanged and includes custom-order rows in the workspace decision', () => {
		const rows = hatagoesHomeOverviewRows(true, 0, rituals, cards);
		const workspaceMinimum = hatagoesHomeOverviewLayout(1280, 640, rows, 2, true).minimumHeight;
		expect(hatagoesHomeOverviewLayout(1280, workspaceMinimum + 15, rows, 2, true).workspace).toBe(false);
		expect(hatagoesHomeOverviewLayout(1280, workspaceMinimum + 16, rows, 2, true).workspace).toBe(true);
		for (const [width, height] of [[366, 536], [959, 1000], [1280, 440], [1280, 600]]) {
			expect(hatagoesHomeOverviewLayout(width, height, rows, 2, true)).toEqual(hatagoesHomeOverviewLayout(width, height, rows, 2, false));
		}
		const custom = hatagoesHomeOverviewRows(true, 4, rituals, [{ ...cards[0], order: 2 }, { ...cards[1], order: 6 }]);
		const hiddenDaily = hatagoesHomeOverviewRows(false, 0, rituals, cards);
		for (const arranged of [custom, hiddenDaily]) {
			const small = hatagoesHomeOverviewLayout(1280, 600, arranged, 2, true);
			expect(small.workspace).toBe(false);
			expect(small).toEqual(hatagoesHomeOverviewLayout(1280, 600, arranged, 2, false));
			const enough = hatagoesHomeOverviewLayout(1280, 800, arranged, 2, true);
			expect(enough.workspace).toBe(true);
			expect(enough.minimumHeight).toBeLessThanOrEqual(800);
			expect(enough.rows).not.toContain('1fr');
		}
		expect(custom.map(row => row.id)).toEqual(['schedule', 'daily', 'issues']);
		expect(hiddenDaily.flatMap(row => row.cards.map(card => card.id))).toEqual(['schedule', 'mood', 'meal', 'todo', 'water', 'reading', 'issues']);
		const empty = hatagoesHomeOverviewLayout(1280, 800, [], 0, true);
		expect(empty.minimumHeight).toBe(empty.launcher + empty.workspaceHeight + 2 * empty.gap);
	});

	test('keeps unavailable destinations disabled and exposes retry without losing navigation', () => {
		const view = mount({ daily: { ...daily, status: 'error' }, summaryCards: [{ ...cards[0], unavailable: true }, { ...cards[1], status: 'error' }] });
		const unavailable = element<HTMLButtonElement>(view.target, '[data-card="schedule"] button');
		expect(unavailable.disabled).toBe(true);
		unavailable.click();
		expect(view.navigate).not.toHaveBeenCalled();
		element<HTMLButtonElement>(view.target, '[aria-label="きょうの記録を再読み込み"]').click();
		element<HTMLButtonElement>(view.target, '[aria-label="イシューを再読み込み"]').click();
		expect(view.retry.mock.calls.map(call => call[0])).toEqual(['daily', 'issues']);
		element<HTMLButtonElement>(view.target, '[data-card="issues"] button').click();
		expect(view.navigate).toHaveBeenCalledWith('/issues');
	});

	test.each([[366, 720, 7], [366, 550, 3], [366, 380, 3], [1280, 550, 12]])('viewport %ix%i keeps %i favorites and the all-apps entry', async (width, height, count) => {
		const view = mount({ width, height });
		await nextTick();
		const launcher = element(view.target, '[aria-label="Favorite App"]');
		const entries = launcher.querySelectorAll<HTMLButtonElement>('button[title^="App "]');
		expect(entries).toHaveLength(count);
		entries[0].click();
		expect(view.openApp).toHaveBeenCalledWith('app-0');
		const all = [...launcher.querySelectorAll<HTMLButtonElement>('button')].find(button => button.getAttribute('aria-label') === 'すべての App' || button.textContent.includes('すべての App'));
		if (!all) throw new Error('Missing all-apps button');
		all.click();
		expect(view.allApps).toHaveBeenCalledOnce();
	});

	test('preserves custom order with the daily section between its neighboring destinations', () => {
		const rows = hatagoesHomeOverviewRows(true, 4, rituals, [{ ...cards[0], order: 2 }, { ...cards[1], order: 6 }]);
		expect(rows.map(row => row.id)).toEqual(['schedule', 'daily', 'issues']);
		const hiddenDaily = hatagoesHomeOverviewRows(false, 0, [rituals[2], rituals[4]], cards);
		expect(hiddenDaily.flatMap(row => row.cards.map(card => card.id))).toEqual(['schedule', 'todo', 'reading', 'issues']);
	});

	test.each([366, 1280, 1600])('surplus height at %ipx never stretches the greeting or summary cards', width => {
		const regularRows = hatagoesHomeOverviewRows(true, 0, rituals, cards);
		const onlyDaily = hatagoesHomeOverviewRows(true, 0, rituals, []);
		for (const height of [550, 900, 1200]) {
			const regular = hatagoesHomeOverviewLayout(width, height, regularRows);
			expect(regular.rows).toBe('max-content max-content');
			const single = hatagoesHomeOverviewLayout(width, height, onlyDaily);
			expect(single.rows).toBe('max-content');
			expect(single.daily).toBeLessThanOrEqual(width < 640 ? 328 : 252);
		}
	});

	test.each([[296, 480], [366, 550], [406, 700], [744, 440], [1280, 600], [1600, 900]])('the selected minimum blocks fit %ix%i without reducing touch controls', (width, height) => {
		for (const rows of [hatagoesHomeOverviewRows(true, 0, rituals, cards), hatagoesHomeOverviewRows(false, 0, rituals, cards)]) {
			const layout = hatagoesHomeOverviewLayout(width, height, rows);
			expect(layout.minimumHeight).toBeLessThanOrEqual(height);
			expect(layout.card).toBeGreaterThanOrEqual(44);
			// The densest five-way ritual row retains at least a 44px-wide target.
			expect((width - 34 - 4 * 6) / 5).toBeGreaterThanOrEqual(44);
		}
	});

	test('compiles the layout stylesheet and keeps destinations reachable below its minimum size', async () => {
		const filename = resolve(process.cwd(), 'src/components/hatagoes/HatagoesHomeOverview.vue');
		const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
		const style = await compileStyleAsync({ filename, id: 'home-overview', source: descriptor.styles[0].content, preprocessLang: 'scss', modules: true });
		if (style.errors.length || !style.rawResult || !style.modules) throw new Error(`Overview styles failed: ${style.errors.join(', ')}`);
		const rootDeclarations: Record<string, string> = {};
		style.rawResult.root.walkRules(`.${style.modules.overview}`, rule => { rule.walkDecls(decl => { rootDeclarations[decl.prop] = decl.value; }); });
		expect(rootDeclarations.display).toBe('grid');
		expect(rootDeclarations['block-size']).toBe('100%');
		expect(rootDeclarations['grid-template-rows']).toBe('max-content max-content');
		expect(rootDeclarations['align-content']).toBe('start');
		expect(rootDeclarations.overflow).toBeUndefined();
		const css = style.rawResult.root, classes = style.modules;
		const normalize = (selector: string) => selector.trim().replace(/=(["'])([\w-]+)\1\]/gu, '=$2]');
		const declarations = (selectors: string[]) => {
			const result: Record<string, string> = {};
			css.walkRules(rule => {
				if (!rule.selector.split(',').some(selector => selectors.includes(normalize(selector)))) return;
				rule.walkDecls(declaration => { result[declaration.prop] = declaration.value; });
			});
			return result;
		};
		const homeButtons = `.${classes.overview} > :where(:not([data-home-workspace])) button`;
		const resetSelectors: string[] = [];
		css.walkRules(rule => {
			if (rule.selector.startsWith(homeButtons)) resetSelectors.push(normalize(rule.selector));
		});
		expect(resetSelectors).toEqual([homeButtons, `${homeButtons}:focus-visible`, `${homeButtons}:hover:not(:disabled)`, `${homeButtons}:disabled`]);
		expect(declarations([homeButtons])['min-block-size']).toBe('44px');
		expect(declarations([`.${classes.overview} button`])).toEqual({});
		const fixture = window.document.createElement('div');
		fixture.className = classes.overview;
		fixture.innerHTML = '<div><section><button data-check="record"></button><button data-check="summary"></button></section></div><div data-home-workspace><button data-check="workspace"></button></div><section><button data-check="launcher"></button></section>';
		expect([...fixture.querySelectorAll(homeButtons)].map(button => button.getAttribute('data-check'))).toEqual(['record', 'summary', 'launcher']);
		expect(declarations([`.${classes.rituals}`])['align-items']).toBe('start');
		expect(declarations([`.${classes.summaryLink}`])['flex-direction']).toBe('row');
		expect(declarations([`.${classes.sections}`])['align-content']).toBe('start');
		expect(declarations([`.${classes.overview}[data-workspace=true]`])['grid-template-rows']).toBe('max-content max-content max-content');
		expect(declarations([`.${classes.workspace}`])['align-self']).toBe('start');
		expect(declarations([`.${classes.workspace}`]).overflow).toBeUndefined();
		expect(declarations([`.${classes.recordGrid}`])['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))');
		expect(declarations([`.${classes.recordGrid}`, `.${classes.overview}[data-narrow=true] .${classes.recordGrid}`])['grid-template-columns']).toBe('minmax(0, 1fr)');
		expect(declarations([`.${classes.record} h3`])['line-height']).toBe('16px');
		expect(declarations([`.${classes.ritual} strong`])['font-size']).toBe('14px');
		expect(declarations([`.${classes.ritual} small`])['font-size']).toBe('12px');
		for (const density of ['roomy', 'compact', 'short']) {
			const dailyStyle = declarations([`.${classes.daily}`, `.${classes.overview}[data-density=${density}] .${classes.daily}`]);
			expect(dailyStyle['grid-auto-rows']).toBe('max-content');
			expect(dailyStyle['align-content']).toBe('start');
			for (const narrow of [true, false]) {
				const ritualStyle = declarations([homeButtons, `.${classes.ritual}`, `.${classes.overview}[data-narrow=${narrow}] .${classes.ritual}`, `.${classes.overview}[data-density=${density}] .${classes.ritual}`]);
				expect(ritualStyle['min-block-size']).toBe('44px');
				expect(ritualStyle['flex-direction'] ?? 'row').toBe(narrow ? 'column' : 'row');
			}
		}
		const fontSizes: string[] = [];
		style.rawResult.root.walkDecls('font-size', decl => { fontSizes.push(decl.value); });
		expect(fontSizes).toContain('12px');
		for (const size of fontSizes.filter(value => /^\d+px$/.test(value))) expect(parseFloat(size)).toBeGreaterThanOrEqual(12);
		const view = mount({ width: 280, height: 180 });
		expect(view.target.querySelectorAll('button[title$="の記録"]')).toHaveLength(5);
		expect(view.target.querySelectorAll('[data-card]')).toHaveLength(2);
		expect(view.target.querySelector('button[aria-label="すべての App"]')).not.toBeNull();
	});

	test.each([[366, 536], [494, 508], [296, 480], [1280, 600]])('daily, two quick operations, summaries and favorites fit %ix%i', (width, height) => {
		const layout = hatagoesHomeOverviewLayout(width, height, hatagoesHomeOverviewRows(true, 0, rituals, cards));
		expect(layout.minimumHeight).toBeLessThanOrEqual(height);
		expect(layout.daily).toBeGreaterThanOrEqual(width < 640 ? 276 : 200);
		expect(layout.rows).not.toContain('1fr');
	});

	test('retains the custom card order when records use the shared operation panel', async () => {
		const view = mount({ daily: undefined, rituals: [{ ...rituals[4], order: 0 }, { ...rituals[0], order: 2 }], summaryCards: [{ ...cards[0], order: 1 }] });
		expect([...view.target.querySelectorAll('[data-card]')].map(card => card.getAttribute('data-card'))).toEqual(['reading', 'schedule', 'mood']);
		element<HTMLButtonElement>(view.target, '[data-card="mood"] button').click(); await nextTick();
		expect(view.navigate).not.toHaveBeenCalled();
		expect([...view.target.querySelectorAll('[data-selected-ritual]')].map(panel => panel.getAttribute('data-selected-ritual'))).toEqual(['mood', 'reading']);
		element<HTMLButtonElement>(view.target, '[data-card="schedule"] button').click();
		expect(view.navigate).toHaveBeenCalledWith('/schedule');
		expect([...view.target.querySelectorAll('[data-card]')].map(card => card.getAttribute('data-card'))).toEqual(['reading', 'schedule', 'mood']);
	});

	test('reserves the compiled two-line launcher height in all width and density modes', async () => {
		const filename = resolve(process.cwd(), 'src/components/hatagoes/HatagoesHomeOverview.vue');
		const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
		const style = await compileStyleAsync({ filename, id: 'home-overview-budget', source: descriptor.styles[0].content, preprocessLang: 'scss', modules: true });
		if (style.errors.length || !style.rawResult || !style.modules) throw new Error(`Overview styles failed: ${style.errors.join(', ')}`);
		const css = style.rawResult.root, classes = style.modules;
		const declarations = (name: string, density: string) => {
			const result: Record<string, string> = {};
			css.walkRules(rule => {
				if (!rule.selector.endsWith(`.${classes[name]}`)) return;
				const condition = /data-density=(?:['"]([^'"]+)['"]|([\w-]+))/.exec(rule.selector);
				if (condition && (condition[1] ?? condition[2]) !== density) return;
				rule.walkDecls(declaration => { result[declaration.prop] = declaration.value; });
			});
			return result;
		};
		const rows = hatagoesHomeOverviewRows(true, 0, rituals, cards);
		for (const width of [366, 1280]) {
			for (const height of [900, 500, 380]) {
				const layout = hatagoesHomeOverviewLayout(width, height, rows);
				const launcher = declarations('launcher', layout.density);
				const app = declarations('app', layout.density);
				const icon = declarations('appIcon', layout.density);
				const label = declarations('appLabel', layout.density);
				const apps = declarations('apps', layout.density);
				expect(label['white-space']).toBe('pre-line');
				expect(label['-webkit-line-clamp']).toBe('2');
				const appHeight = parseFloat(icon['block-size']) + parseFloat(app.gap) + 2 * parseFloat(label['font-size']) * parseFloat(label['line-height']) + 2 * parseFloat(app.padding);
				const appRows = layout.desktop || layout.launcherLimit === 3 ? 1 : 2;
				const minimum = 2 * parseFloat(launcher.padding) + 2 + (layout.desktop ? 44 : 20) + parseFloat(launcher.gap) + appRows * appHeight + (appRows - 1) * parseFloat(apps.gap);
				expect(layout.launcher, `${layout.density}, width ${width}`).toBeGreaterThanOrEqual(minimum);
			}
		}
	});
	test('compiled controls fit a 320px phone without shrinking its five mood choices', async () => {
		const overviewFile = resolve(process.cwd(), 'src/components/hatagoes/HatagoesHomeOverview.vue');
		// 段階⑦：旧ホーム（HatagoesHome.vue）は撤去した。同じ記録の欄はログイン前の紹介（WelcomeGoesHome.vue）が持っている
		const homeFile = resolve(process.cwd(), 'src/pages/welcome-peek/WelcomeGoesHome.vue');
		const overviewSource = parse(readFileSync(overviewFile, 'utf8'), { filename: overviewFile }).descriptor;
		const homeSource = parse(readFileSync(homeFile, 'utf8'), { filename: homeFile }).descriptor;
		const overviewCss = await compileStyleAsync({ filename: overviewFile, id: 'overview-width', source: overviewSource.styles[0].content, preprocessLang: 'scss', modules: true });
		const homeCss = await compileStyleAsync({ filename: homeFile, id: 'home-width', source: homeSource.styles[0].content });
		if (overviewCss.errors.length || homeCss.errors.length || !overviewCss.rawResult || !overviewCss.modules || !homeCss.rawResult) throw new Error('Quick-record styles failed to compile');
		const values = (selector: string) => {
			const result: Record<string, string> = {};
			homeCss.rawResult?.root.walkRules(rule => {
				if (!rule.selector.split(',').map(item => item.trim()).includes(selector)) return;
				rule.walkDecls(declaration => { result[declaration.prop] = declaration.value; });
			});
			return result;
		};
		const control = values('.hgh-quick button');
		const moods = values('.hgh-quick-moods');
		const quick = values('.hgh-quick');
		expect(control['min-width']).toBe('44px'); expect(control['min-height']).toBe('44px');
		expect(values('.hgh-quick small')['font-size']).toBe('12px');
		let tightPadding = Number.NaN;
		overviewCss.rawResult.root.walkRules(rule => {
			if (!rule.selector.includes('data-tight') || !rule.selector.includes(`.${overviewCss.modules?.daily}`)) return;
			rule.walkDecls('padding-inline', declaration => { tightPadding = parseFloat(declaration.value); });
		});
		expect(tightPadding).toBe(4);
		const required = 6 * parseFloat(control['min-width']) + 4 * parseFloat(moods.gap) + parseFloat(quick.gap);
		for (const screenWidth of [320, 360]) {
			// Home has 12px padding on each side; reserve another 8px for the shell.
			const contentWidth = screenWidth - 24 - 8;
			const padding = contentWidth < 340 ? tightPadding : 10;
			expect(contentWidth - 2 * padding - 2).toBeGreaterThanOrEqual(required);
		}
		const moodHeight = 20 + 3 + 2 * 12 * 1.35 + 2 * 4;
		expect(parseFloat(quick['min-height'])).toBe(56);
		const visibleMoodHeight = Math.max(parseFloat(quick['min-height']), moodHeight);
		expect(visibleMoodHeight).toBeLessThanOrEqual(64);
		expect(homeSource.template?.content).toContain(':width="38"');
		const bookHeight = Math.round(38 * 1.36);
		expect(bookHeight).toBeLessThanOrEqual(parseFloat(quick['min-height']));
		for (const height of [536, 508, 480]) {
			const layout = hatagoesHomeOverviewLayout(366, height, hatagoesHomeOverviewRows(true, 0, rituals, cards));
			// Two distinct records need at most one 64px mood row and one 56px row.
			const waterHeight = Math.max(parseFloat(quick['min-height']), 14 * 1.35 + 2 * 12 * 1.35 + 2 * 2);
			const recordsHeight = 2 * 16 + visibleMoodHeight + Math.max(waterHeight, bookHeight) + 4;
			expect(layout.daily).toBeGreaterThanOrEqual(44 + 44 + recordsHeight + 1 + 12 + 16 + 2);
			expect(layout.minimumHeight).toBeLessThanOrEqual(height);
		}
	});
});
