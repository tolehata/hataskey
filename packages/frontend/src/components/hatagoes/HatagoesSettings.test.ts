/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import { HATAGOES_CATALOG } from '@/utility/hatagoes-catalog.js';
import { normalizeHatagoesCards, normalizeHatagoesCardsV3 } from '@/utility/hatagoes-preferences.js';
import type { HatagoesCardV3, HatagoesHomeTheme } from '@/utility/hatagoes-preferences.js';
import HatagoesSettings from './HatagoesSettings.vue';

vi.mock('@/store.js', async () => ({ store: { r: { darkMode: (await import('vue')).ref(true) } } }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/components/hatask/HataskThemePreview.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { theme: String, mode: String }, setup(props) { return () => h('span', { 'data-preview': props.theme, 'data-mode': props.mode }); } }) };
});

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });

async function mount(withFeed = false) {
	const props = reactive({
		pins: ['hatask.cal'], appPins: ['hatask.recipe'], cards: normalizeHatagoesCards(undefined), cardsV3: normalizeHatagoesCardsV3(undefined),
		theme: { theme: 'akatsuki', darkMode: false, autoTheme: true } as HatagoesHomeTheme, ready: true, saving: false, error: false,
		screens: HATAGOES_CATALOG.filter(screen => withFeed || screen.app !== 'hatafeed'),
	});
	const editAppPins = vi.fn();
	const appSettings = vi.fn();
	const navigate = vi.fn();
	const save = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HatagoesSettings, { ...props, onEditAppPins: editAppPins, onAppSettings: appSettings, onNavigate: navigate, onSave: save }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await nextTick();
	return { target, props, editAppPins, appSettings, navigate, save };
}

function search(target: ParentNode, value: string) {
	const input = target.querySelector<HTMLInputElement>('input[type="search"]');
	if (!input) throw new Error('Missing settings search');
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('HataGoes settings categories', () => {
	test('the daily preview uses compact horizontal entries on PC and stacked entries on mobile', async () => {
		const filename = resolve(process.cwd(), 'src/components/hatagoes/HatagoesSettings.vue');
		const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
		const style = await compileStyleAsync({ filename, source: descriptor.styles[0].content, id: 'home-settings-preview', preprocessLang: 'scss', modules: true });
		if (style.errors.length || !style.rawResult || !style.modules) throw new Error(`Settings preview styles failed: ${style.errors.join(', ')}`);
		const classes = style.modules;
		const desktop: Record<string, string> = {}, mobile: Record<string, string> = {}, preview: Record<string, string> = {}, summary: Record<string, string> = {}, quickWide: Record<string, string> = {}, quickNarrow: Record<string, string> = {}, workspace: Record<string, string> = {};
		const declarations = new Map([
			[`.${classes.previewDailyRows} > div`, desktop],
			[`.${classes.cardPreview}[data-preview-mode=mobile] .${classes.previewDailyRows} > div`, mobile],
			[`.${classes.cardPreview}`, preview],
			[`.${classes.previewSummary}`, summary],
			[`.${classes.previewWorkspace}`, workspace],
			[`.${classes.previewQuickGroup}`, quickWide],
			[`.${classes.cardPreview}[data-preview-mode=mobile] .${classes.previewQuickGroup}`, quickNarrow],
		]);
		style.rawResult.root.walkRules(rule => {
			const selector = rule.selector.replace(/=(["'])([\w-]+)\1\]/gu, '=$2]');
			const target = declarations.get(selector);
			if (target) rule.walkDecls(declaration => { target[declaration.prop] = declaration.value; });
		});
		expect(desktop.display).toBe('flex');
		expect(desktop['flex-direction'] ?? 'row').toBe('row');
		expect(desktop['min-height']).toBe('28px');
		expect(mobile['flex-direction']).toBe('column');
		expect(mobile['min-height']).toBe('36px');
		expect(preview['grid-auto-rows']).toBe('max-content');
		expect(preview['align-items']).toBe('start');
		expect(summary['flex-direction']).toBe('row');
		expect(quickWide['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))');
		expect(quickNarrow['grid-template-columns']).toBe('minmax(0, 1fr)');
		expect(workspace['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))');
		expect(workspace['grid-column'].replaceAll(' ', '')).toBe('1/-1');
		expect(workspace['align-items']).toBe('start');
	});

	test('previews two distinct visible records and a single mobile launcher row without adding save actions', async () => {
		const view = await mount();
		const preview = view.target.querySelector('[aria-label="現在のホームの並び"]');
		if (!preview) throw new Error('Missing home placement preview');
		const quick = preview.querySelector('[data-preview-quick]');
		if (!quick) throw new Error('Missing selected record preview');
		expect(quick.textContent).toContain('おはな');
		expect(quick.textContent).toContain('水やり');
		expect(quick.getAttribute('aria-hidden')).toBe('true');
		expect(quick.querySelector('button')).toBeNull();
		const quickIds = () => [...preview.querySelectorAll<HTMLElement>('[data-preview-quick]')].map(record => record.dataset.previewQuick);
		expect(quickIds()).toEqual(['flower', 'mood']);
		expect([...preview.querySelectorAll('[data-preview-quick] strong')].map(label => label.textContent)).toEqual(['おはな', 'きもち']);
		const mobile = view.target.querySelector<HTMLButtonElement>('[aria-label="配置プレビューの画面幅"] button:last-child');
		if (!mobile) throw new Error('Missing mobile preview selector');
		mobile.click();
		await nextTick();
		expect(preview.querySelectorAll('[data-preview-launcher] > div > span')).toHaveLength(4);
		view.props.cardsV3 = view.props.cardsV3.map(card => card.id === 'daily' ? { ...card, hidden: true } : card);
		await nextTick();
		expect(quickIds()).toEqual(['flower', 'mood']);
		expect(preview.querySelectorAll('[data-preview-quick-group][data-separate="true"]')).toHaveLength(1);
		view.props.cardsV3 = normalizeHatagoesCardsV3([{ id: 'reading' }, { id: 'schedule' }, { id: 'mood' }]).map(card => ({ ...card, hidden: !['reading', 'schedule', 'mood'].includes(card.id) }));
		await nextTick();
		expect([...preview.querySelectorAll<HTMLElement>('[data-card]')].map(card => card.dataset.card)).toEqual(['reading', 'schedule', 'mood']);
		expect(quickIds()).toEqual(['mood', 'reading']);
		view.props.cardsV3 = normalizeHatagoesCardsV3([{ id: 'reading' }, { id: 'schedule' }, { id: 'todo' }]).map(card => ({ ...card, hidden: !['reading', 'schedule', 'todo'].includes(card.id) }));
		await nextTick();
		expect(quickIds()).toEqual(['reading', 'todo']);
		view.props.cardsV3 = view.props.cardsV3.map(card => ({ ...card, hidden: card.id !== 'meal' }));
		await nextTick();
		expect(quickIds()).toEqual(['meal']);
		expect(preview.querySelector('[data-preview-quick] strong')?.textContent).toBe('ごはん');
		expect(preview.querySelector('[data-preview-quick-group]')?.getAttribute('data-single')).toBe('true');
		view.props.cardsV3 = view.props.cardsV3.map(card => ({ ...card, hidden: card.id !== 'schedule' }));
		await nextTick();
		expect(preview.querySelector('[data-preview-quick]')).toBeNull();
		expect(view.save).not.toHaveBeenCalled();
	});

	test('shows the tasks and configurable timer preview only on PC without changing saved card order or visibility', async () => {
		const view = await mount();
		const preview = view.target.querySelector('[aria-label="現在のホームの並び"]');
		const desktop = view.target.querySelector<HTMLButtonElement>('[aria-label="配置プレビューの画面幅"] button:first-child');
		const mobile = view.target.querySelector<HTMLButtonElement>('[aria-label="配置プレビューの画面幅"] button:last-child');
		if (!preview || !desktop || !mobile) throw new Error('Missing home placement preview controls');
		desktop.click(); await nextTick();
		const workspace = preview.querySelector('[data-preview-workspace]');
		if (!workspace) throw new Error('Missing PC tasks and timer preview');
		expect([...workspace.querySelectorAll('strong')].map(label => label.textContent)).toEqual(['ToDo', '集中タイマー']);
		expect(workspace.querySelectorAll('[data-preview-todo-row] .ti-square')).toHaveLength(2);
		expect(workspace.querySelector('.ti-settings')).not.toBeNull();
		expect(workspace.textContent).not.toContain('付箋');
		expect(workspace.getAttribute('aria-hidden')).toBe('true');
		expect(workspace.querySelector('button, textarea, input')).toBeNull();
		expect(workspace.nextElementSibling?.hasAttribute('data-preview-launcher')).toBe(true);
		view.props.cardsV3 = normalizeHatagoesCardsV3([{ id: 'reading' }, { id: 'schedule' }, { id: 'mood' }]).map(card => ({ ...card, hidden: !['reading', 'schedule', 'mood'].includes(card.id) }));
		await nextTick();
		const saved = view.props.cardsV3.map(card => ({ ...card }));
		const order = () => [...preview.querySelectorAll<HTMLElement>('[data-card]')].map(card => card.dataset.card);
		expect(order()).toEqual(['reading', 'schedule', 'mood']);
		mobile.click(); await nextTick();
		expect(preview.querySelector('[data-preview-workspace]')).toBeNull();
		expect(order()).toEqual(['reading', 'schedule', 'mood']);
		desktop.click(); await nextTick();
		expect(preview.querySelector('[data-preview-workspace]')).not.toBeNull();
		expect(order()).toEqual(['reading', 'schedule', 'mood']);
		expect(view.props.cardsV3).toEqual(saved);
		expect(view.save).not.toHaveBeenCalled();
	});

	test('uses the brand font only for English application names', async () => {
		const view = await mount(true);
		const wordmarks = [...view.target.querySelectorAll<HTMLElement>('[class*="appWordmark"]')];
		expect(wordmarks.map(node => node.textContent)).toEqual(expect.arrayContaining(['Hatask', 'Hatady', 'HataFeed']));
		expect(wordmarks.every(node => /^(Hatask|Hatady|HataFeed)$/u.test(node.textContent ?? ''))).toBe(true);
		expect(view.target.querySelector('section[aria-label="設定の検索結果"]')).toBeNull();
	});
	test('puts the theme first and saves carousel, appearance, pin and card changes without mount writes', async () => {
		const view = await mount(true);
		expect(view.save).not.toHaveBeenCalled();
		const sections = [...view.target.querySelectorAll<HTMLElement>('section')];
		expect(sections.find(section => section.getAttribute('aria-label') === 'ホーム専用テーマ')).toBe(sections[1]);
		expect(view.target.querySelectorAll('[data-theme]')).toHaveLength(8);
		const next = view.target.querySelector<HTMLButtonElement>('[aria-label="次のテーマ"]');
		next?.click();
		expect(view.save).toHaveBeenLastCalledWith('theme', { theme: 'koke', darkMode: false, autoTheme: true });
		view.props.theme.theme = 'koke';
		await nextTick();
		expect(view.target.querySelector('[data-theme="koke"]')?.getAttribute('aria-pressed')).toBe('true');
		const auto = [...view.target.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find(input => input.parentElement?.textContent?.includes('端末の設定に合わせる'));
		auto?.click();
		expect(view.save).toHaveBeenLastCalledWith('theme', { theme: 'koke', darkMode: false, autoTheme: false });
		view.props.theme.autoTheme = false;
		await nextTick();
		const dark = [...view.target.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find(input => input.parentElement?.textContent?.includes('ダークモード'));
		dark?.click();
		expect(view.save).toHaveBeenLastCalledWith('theme', { theme: 'koke', darkMode: true, autoTheme: false });
		expect(view.target.textContent).not.toContain('上部ナビに表示するアプリ');
		expect(view.props.pins).toEqual(['hatask.cal']);
		const card = view.target.querySelector<HTMLInputElement>('input[aria-label="あなたのイシューを表示"]');
		card?.click();
		expect(view.save).toHaveBeenLastCalledWith('cardsV3', expect.arrayContaining([expect.objectContaining({ id: 'issues', hidden: true })]));
	});

	test('offers Halloween in October without selecting it automatically and saves its independent theme choice', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 9, 19, 12));
		const view = await mount();
		const cardsBefore = view.props.cardsV3.map(card => ({ ...card }));
		expect(view.target.querySelector('[data-theme="halloween"]')?.textContent).toContain('10月のおすすめ');
		expect(view.props.theme.theme).toBe('akatsuki');
		expect(view.save).not.toHaveBeenCalled();
		view.target.querySelector<HTMLButtonElement>('[aria-label="ハロウィン テーマへ移動"]')?.click();
		expect(view.save).toHaveBeenLastCalledWith('theme', { theme: 'halloween', darkMode: false, autoTheme: true });
		expect(view.props.cardsV3).toEqual(cardsBefore);
		view.props.theme = { theme: 'halloween', darkMode: true, autoTheme: false };
		await nextTick();
		expect(view.target.querySelector('[data-theme="halloween"]')?.getAttribute('aria-pressed')).toBe('true');
		expect(view.target.querySelector('[data-preview="halloween"]')?.getAttribute('data-mode')).toBe('dark');
		search(view.target, 'ハロウィン');
		await nextTick();
		expect(view.target.querySelector('section[aria-label="ホーム専用テーマ"]')).not.toBeNull();
		expect(view.target.textContent).not.toContain('一致する設定はありません。');
	});

	test('keeps Halloween selectable outside October without seasonal recommendation copy', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 10, 1, 12));
		const view = await mount();
		expect(view.target.querySelector('[data-theme="halloween"]')?.textContent).toContain('かぼちゃ色と夜の紫');
		expect(view.target.querySelector('[data-theme="halloween"]')?.textContent).not.toContain('10月のおすすめ');
		view.target.querySelector<HTMLButtonElement>('[aria-label="ハロウィン テーマへ移動"]')?.click();
		expect(view.save).toHaveBeenLastCalledWith('theme', { theme: 'halloween', darkMode: false, autoTheme: true });
	});
	test('chooses Christmas only on request and previews automatic and manual appearance without changing cards', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 11, 24, 12));
		const view = await mount();
		const cardsBefore = view.props.cardsV3.map(card => ({ ...card }));
		expect(view.target.querySelector('[data-theme="christmas"]')?.textContent).toContain('雪の白と深い緑');
		expect(view.props.theme.theme).toBe('akatsuki');
		expect(view.save).not.toHaveBeenCalled();
		view.target.querySelector<HTMLButtonElement>('[aria-label="クリスマス テーマへ移動"]')?.click();
		expect(view.save).toHaveBeenLastCalledWith('theme', { theme: 'christmas', darkMode: false, autoTheme: true });
		view.props.theme = { theme: 'christmas', darkMode: false, autoTheme: true };
		await nextTick();
		expect(view.target.querySelector('[data-theme="christmas"]')?.getAttribute('aria-pressed')).toBe('true');
		expect(view.target.querySelector('[data-preview="christmas"]')?.getAttribute('data-mode')).toBe('dark');
		view.props.theme.autoTheme = false;
		await nextTick();
		expect(view.target.querySelector('[data-preview="christmas"]')?.getAttribute('data-mode')).toBe('light');
		view.props.theme.darkMode = true;
		await nextTick();
		expect(view.target.querySelector('[data-preview="christmas"]')?.getAttribute('data-mode')).toBe('dark');
		expect(view.props.cardsV3).toEqual(cardsBefore);
		expect(view.appSettings).not.toHaveBeenCalled();
	});
	test.each(['クリスマス', 'CHRISTMAS', '雪', 'snowfall'])('finds the home-only Christmas choice for %s without routing to Hatask settings', async query => {
		const view = await mount(true);
		search(view.target, query);
		await nextTick();
		expect(view.target.querySelector('section[aria-label="ホーム専用テーマ"]')).not.toBeNull();
		expect(view.target.querySelector('section[aria-label="設定の検索結果"]')).toBeNull();
		expect(view.target.textContent).not.toContain('一致する設定はありません。');
		view.target.querySelector<HTMLButtonElement>('[aria-label="クリスマス テーマへ移動"]')?.click();
		expect(view.save).toHaveBeenLastCalledWith('theme', { theme: 'christmas', darkMode: false, autoTheme: true });
		expect(view.appSettings).not.toHaveBeenCalled();
	});

	test('supports keyboard theme navigation and locks controls while saving', async () => {
		const view = await mount();
		const carousel = view.target.querySelector('[aria-label="ホームのデザインテーマ"]');
		carousel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		expect(view.save).toHaveBeenCalledWith('theme', { theme: 'koke', darkMode: false, autoTheme: true });
		view.props.saving = true;
		await nextTick();
		const count = view.save.mock.calls.length;
		view.target.querySelector<HTMLButtonElement>('[aria-label="次のテーマ"]')?.click();
		expect(view.save).toHaveBeenCalledTimes(count);
		expect(view.target.querySelector<HTMLButtonElement>('[data-theme="koke"]')?.disabled).toBe(true);
	});

	test('keeps the home preview in saved order and omits hidden cards', async () => {
		const view = await mount();
		const preview = view.target.querySelector('[aria-label="現在のホームの並び"]');
		expect(preview?.querySelectorAll('[data-card]')).toHaveLength(3);
		expect(preview?.lastElementChild?.hasAttribute('data-preview-launcher')).toBe(true);
		expect(preview?.querySelector('[data-card]')?.textContent).toContain('きょうの記録');
		view.props.cardsV3 = [{ id: 'flower', hidden: false }, { id: 'daily', hidden: true }, ...view.props.cardsV3.filter(card => card.id !== 'flower' && card.id !== 'daily')];
		await nextTick();
		expect(preview?.querySelector('[data-card]')?.textContent).toContain('おはな');
		expect(preview?.textContent).not.toContain('きょうの記録');
		view.target.querySelector<HTMLButtonElement>('[aria-label="配置プレビューの画面幅"] button:last-child')?.click();
		await nextTick();
		expect(preview?.lastElementChild?.hasAttribute('data-preview-launcher')).toBe(true);
	});

	test.each(['desktop', 'mobile'] as const)('%s preview groups all five records and preserves grouped settings when moved', async mode => {
		const view = await mount();
		view.props.cardsV3 = view.props.cardsV3.map(card => card.id === 'mood' ? { ...card, hidden: true } : card);
		const groupedBefore = view.props.cardsV3.filter(card => !['daily', 'schedule', 'issues'].includes(card.id)).map(card => ({ ...card }));
		view.target.querySelector<HTMLButtonElement>(`[aria-label="配置プレビューの画面幅"] button:${mode === 'mobile' ? 'last' : 'first'}-child`)?.click();
		await nextTick();
		const ids = () => [...view.target.querySelectorAll<HTMLElement>('[aria-label="現在のホームの並び"] [data-card]')].map(card => card.dataset.card);
		const preview = view.target.querySelector('[aria-label="現在のホームの並び"]')!;
		expect(ids()).toEqual(['daily', 'schedule', 'issues']);
		expect(preview.lastElementChild?.hasAttribute('data-preview-launcher')).toBe(true);
		expect(preview.querySelector('[data-card="daily"]')?.getAttribute('data-wide')).toBe('true');
		expect(preview.querySelector('[data-card="schedule"]')?.getAttribute('data-wide')).toBe(mode === 'mobile' ? 'true' : 'false');
		expect([...preview.querySelectorAll('[aria-label="きょうの記録にまとめる項目"] span')].map(item => item.textContent)).toEqual(['きもち', 'ごはん', 'ToDo', '水やり', '読書']);
		expect(view.target.textContent).toContain('5つの記録は「きょうの記録」にまとめます。');
		expect(view.target.querySelector('[aria-label="いまのきもちを表示"]')).toBeNull();
		expect(view.save).not.toHaveBeenCalled();
		view.target.querySelector<HTMLButtonElement>('[aria-label="あなたのイシューを前へ"]')?.click();
		const saved = view.save.mock.lastCall?.[1] as HatagoesCardV3[];
		expect(saved.map(card => card.id)).toEqual(['daily', 'issues', 'flower', 'todo', 'mood', 'meal', 'reading', 'schedule']);
		expect(saved.filter(card => !['daily', 'schedule', 'issues'].includes(card.id))).toEqual(groupedBefore);
		view.props.cardsV3 = saved;
		await nextTick();
		expect(ids()).toEqual(['daily', 'issues', 'schedule']);
		view.target.querySelector<HTMLButtonElement>('[aria-label="配置プレビューの画面幅"] button:first-child')?.click();
		await nextTick();
		expect(ids()).toEqual(['daily', 'issues', 'schedule']);
		expect(view.target.querySelector('[aria-label="いまのきもちを表示"]')).toBeNull();
		expect(view.props.cardsV3.filter(card => !['daily', 'schedule', 'issues'].includes(card.id))).toEqual(groupedBefore);
	});

	test.each(['desktop', 'mobile'] as const)('%s preview restores saved individual order when daily is hidden', async mode => {
		const view = await mount();
		view.target.querySelector<HTMLButtonElement>(`[aria-label="配置プレビューの画面幅"] button:${mode === 'mobile' ? 'last' : 'first'}-child`)?.click();
		await nextTick();
		view.target.querySelector<HTMLInputElement>('[aria-label="きょうの記録を表示"]')?.click();
		view.props.cardsV3 = view.save.mock.lastCall?.[1] as HatagoesCardV3[];
		await nextTick();
		const preview = view.target.querySelector('[aria-label="現在のホームの並び"]')!;
		expect([...preview.querySelectorAll<HTMLElement>('[data-card]')].map(card => card.dataset.card)).toEqual(['schedule', 'flower', 'todo', 'mood', 'meal', 'reading', 'issues']);
		expect([...preview.querySelectorAll<HTMLElement>('[data-wide="true"]')].map(card => card.dataset.card)).toEqual(['issues']);
		expect(preview.lastElementChild?.hasAttribute('data-preview-launcher')).toBe(true);
		view.props.cardsV3 = normalizeHatagoesCardsV3([{ id: 'schedule' }, { id: 'daily' }, { id: 'issues' }]);
		await nextTick();
		expect([...preview.querySelectorAll<HTMLElement>('[data-card]')].map(card => card.dataset.card)).toEqual(['schedule', 'daily', 'issues']);
		expect([...preview.querySelectorAll<HTMLElement>('[data-wide="true"]')].map(card => card.dataset.card)).toEqual(['schedule', 'daily', 'issues']);
	});

	test('pairs destinations in both previews when daily is hidden', async () => {
		const view = await mount();
		view.props.cardsV3 = normalizeHatagoesCardsV3(undefined).map(card => ({ ...card, hidden: !['schedule', 'mood', 'issues'].includes(card.id) }));
		await nextTick();
		const preview = view.target.querySelector('[aria-label="現在のホームの並び"]')!;
		for (const position of ['first', 'last']) {
			view.target.querySelector<HTMLButtonElement>(`[aria-label="配置プレビューの画面幅"] button:${position}-child`)?.click();
			await nextTick();
			expect([...preview.querySelectorAll<HTMLElement>('[data-card]')].map(card => card.dataset.card)).toEqual(['schedule', 'mood', 'issues']);
			expect([...preview.querySelectorAll<HTMLElement>('[data-wide="true"]')].map(card => card.dataset.card)).toEqual(['issues']);
		}
		expect(view.save).not.toHaveBeenCalled();
	});

	test('returns individually hidden cards after disabling daily without changing their saved flags', async () => {
		const view = await mount();
		view.props.cardsV3 = normalizeHatagoesCardsV3([{ id: 'reading' }, { id: 'mood', hidden: true }, { id: 'daily' }]);
		const before = view.props.cardsV3.map(card => ({ ...card }));
		await nextTick();
		expect(view.target.querySelector('[aria-label="いまのきもちを表示"]')).toBeNull();
		view.target.querySelector<HTMLInputElement>('[aria-label="きょうの記録を表示"]')!.click();
		const hiddenDaily = view.save.mock.lastCall?.[1] as HatagoesCardV3[];
		expect(hiddenDaily).toEqual(before.map(card => card.id === 'daily' ? { ...card, hidden: true } : card));
		view.props.cardsV3 = hiddenDaily;
		await nextTick();
		expect(view.target.querySelector('[data-card]')?.getAttribute('data-card')).toBe('reading');
		expect(view.target.querySelector('[data-card="mood"]')).toBeNull();
		expect(view.target.querySelector('[aria-label="いまのきもちを表示"]')).not.toBeNull();
		view.target.querySelector<HTMLInputElement>('[aria-label="きょうの記録を表示"]')!.click();
		expect(view.save.mock.lastCall?.[1]).toEqual(before);
	});

	test('filters retired cards passed by an older caller without changing props or emitting a save', async () => {
		const view = await mount();
		const legacy = [{ id: 'feed', hidden: false }, { id: 'reading', hidden: true }, { id: 'history', hidden: false }, { id: 'daily', hidden: false }];
		view.props.cardsV3 = legacy as HatagoesCardV3[];
		await nextTick();
		expect(view.target.querySelector('[data-card="history"]')).toBeNull();
		expect(view.target.querySelector('[data-card="feed"]')).toBeNull();
		expect(view.target.querySelector('[aria-label="読みかけを表示"]')).toBeNull();
		expect(view.props.cardsV3).toEqual(legacy);
		expect(view.save).not.toHaveBeenCalled();
	});

	test('starts with the actual narrow layout and keeps an explicit preview choice', async () => {
		const originalWidth = window.innerWidth;
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
		try {
			const view = await mount();
			const mode = view.target.querySelector('[aria-label="配置プレビューの画面幅"]')!;
			expect(mode.querySelector<HTMLButtonElement>('button:last-child')?.getAttribute('aria-pressed')).toBe('true');
			mode.querySelector<HTMLButtonElement>('button:first-child')?.click();
			window.dispatchEvent(new Event('resize'));
			await nextTick();
			expect(mode.querySelector<HTMLButtonElement>('button:first-child')?.getAttribute('aria-pressed')).toBe('true');
		} finally { Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth }); }
	});

	test('drag handle reorders a card, hidden cards can return, and saving locks editing', async () => {
		const view = await mount();
		view.props.cardsV3 = view.props.cardsV3.map(card => card.id === 'daily' ? { ...card, hidden: true } : card);
		await nextTick();
		const flowerHandle = view.target.querySelector<HTMLButtonElement>('[aria-label="おはなをドラッグして並べ替え"]')!;
		flowerHandle.dispatchEvent(new Event('dragstart', { bubbles: true }));
		view.target.querySelector<HTMLElement>('[data-card="schedule"]')?.dispatchEvent(new Event('drop', { bubbles: true }));
		expect((view.save.mock.lastCall?.[1] as HatagoesCardV3[]).map(card => card.id).slice(0, 3)).toEqual(['daily', 'flower', 'schedule']);
		view.props.cardsV3 = view.props.cardsV3.map(card => card.id === 'mood' ? { ...card, hidden: true } : card);
		await nextTick();
		expect(view.target.querySelector('[data-card="mood"]')).toBeNull();
		view.target.querySelector<HTMLInputElement>('[aria-label="いまのきもちを表示"]')?.click();
		expect(view.save).toHaveBeenLastCalledWith('cardsV3', expect.arrayContaining([expect.objectContaining({ id: 'mood', hidden: false })]));
		view.props.saving = true;
		await nextTick();
		const calls = view.save.mock.calls.length;
		expect(flowerHandle.disabled).toBe(true);
		view.target.querySelector<HTMLButtonElement>('[aria-label="おはなを前へ"]')?.click();
		expect(view.save).toHaveBeenCalledTimes(calls);
	});

	test('shows source, insertion target and a trail during drag without saving until drop', async () => {
		const view = await mount();
		view.props.cardsV3 = view.props.cardsV3.map(card => card.id === 'daily' ? { ...card, hidden: true } : card);
		await nextTick();
		const handle = view.target.querySelector<HTMLButtonElement>('[aria-label="おはなをドラッグして並べ替え"]')!;
		const source = view.target.querySelector<HTMLElement>('[data-card="flower"]')!;
		const target = view.target.querySelector<HTMLElement>('[data-card="schedule"]')!;
		handle.dispatchEvent(new Event('dragstart', { bubbles: true }));
		target.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
		await nextTick();
		expect(source.className).toContain('dragSource');
		expect(target.className).toContain('dragTarget');
		expect(view.target.textContent).toContain('「おはな」を「いま」の前へ');
		expect(view.target.querySelector('svg[class*="dragTrail"] path[d^="M "]')).not.toBeNull();
		expect(view.save).not.toHaveBeenCalled();
		handle.dispatchEvent(new Event('dragend', { bubbles: true }));
		await nextTick();
		expect(view.target.querySelector('svg[class*="dragTrail"]')).toBeNull();
		expect(target.className).not.toContain('dragTarget');
		expect(view.save).not.toHaveBeenCalled();
		handle.dispatchEvent(new Event('dragstart', { bubbles: true }));
		target.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
		target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
		expect((view.save.mock.lastCall?.[1] as HatagoesCardV3[]).map(card => card.id).slice(0, 3)).toEqual(['daily', 'flower', 'schedule']);
	});

	test('resets only card order and preserves hidden cards, guarded by readiness', async () => {
		const view = await mount();
		const reset = view.target.querySelector<HTMLButtonElement>('button[class*="resetOrder"]')!;
		expect(reset.disabled).toBe(true);
		view.props.cardsV3 = [
			{ id: 'flower', hidden: true },
			...view.props.cardsV3.filter(card => card.id !== 'flower').map(card => card.id === 'issues' ? { ...card, hidden: true } : card),
		];
		await nextTick();
		expect(reset.disabled).toBe(false);
		reset.click();
		const saved = view.save.mock.lastCall?.[1] as HatagoesCardV3[];
		expect(saved.map(card => card.id)).toEqual(normalizeHatagoesCardsV3(undefined).map(card => card.id));
		expect(saved.find(card => card.id === 'flower')?.hidden).toBe(true);
		expect(saved.find(card => card.id === 'issues')?.hidden).toBe(true);
		expect(view.target.textContent).toContain('表示・非表示はそのままです。');
		view.props.saving = true;
		await nextTick();
		const calls = view.save.mock.calls.length;
		reset.click();
		expect(view.save).toHaveBeenCalledTimes(calls);
	});

	test('searches common and app settings and hides HataFeed when unavailable', async () => {
		const view = await mount();
		expect(view.target.textContent).toContain('ホームのカード（8件）');
		expect(view.target.textContent).not.toContain('先週のきょう');
		expect(view.target.textContent).not.toContain('みんなのきょう');
		expect([...view.target.querySelectorAll('section button')].some(button => button.textContent === 'HataFeed')).toBe(false);
		search(view.target, 'Hatady');
		await nextTick();
		expect(view.target.textContent).toContain('Hatadyの管理');
		const hatady = [...view.target.querySelectorAll<HTMLButtonElement>('section button')].find(button => button.textContent === 'Hatady');
		hatady?.click();
		expect(view.appSettings).toHaveBeenCalledExactlyOnceWith('hatady');
		search(view.target, 'Appピン');
		await nextTick();
		await vi.waitFor(() => expect(view.target.querySelectorAll('section[aria-label="ホーム専用テーマ"]')).toHaveLength(0));
		const edit = [...view.target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('＋メニューの項目を編集'));
		edit?.click();
		expect(view.editAppPins).toHaveBeenCalledOnce();
		search(view.target, '存在しない設定');
		await nextTick();
		expect(view.target.textContent).toContain('一致する設定はありません。');
	});

	test('opens real app sections and existing account and notification routes from search', async () => {
		const view = await mount();
		search(view.target, '週の始まり');
		await nextTick();
		const calendar = [...view.target.querySelectorAll<HTMLButtonElement>('[aria-label="設定の検索結果"] button')].find(button => button.textContent?.includes('カレンダー'));
		calendar?.click();
		expect(view.appSettings).toHaveBeenCalledWith('hatask', 'calendar');
		search(view.target, 'プロフィール');
		await nextTick();
		const profile = [...view.target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('プロフィールとアカウント設定'));
		profile?.click();
		expect(view.navigate).toHaveBeenCalledWith('/settings/profile');
		search(view.target, '通知設定');
		await nextTick();
		const notifications = [...view.target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('アカウント全体の通知配信'));
		notifications?.click();
		expect(view.navigate).toHaveBeenCalledWith('/settings/notifications');
		expect(view.target.textContent).toContain('Hatady・HataFeed の通知一覧は各アプリから確認できます。');
	});

	test('uses the live dark mode for automatic theme previews', async () => {
		const view = await mount(true);
		expect(view.target.querySelector('[data-preview="akatsuki"]')?.getAttribute('data-mode')).toBe('dark');
		view.props.theme.autoTheme = false;
		await nextTick();
		expect(view.target.querySelector('[data-preview="akatsuki"]')?.getAttribute('data-mode')).toBe('light');
		expect([...view.target.querySelectorAll('section button')].some(button => button.textContent === 'HataFeed')).toBe(true);
	});
});
