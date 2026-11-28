/*
 * SPDX-FileCopyrightText: hataskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import WelcomeAppPage from './WelcomeAppPage.vue';
import WelcomeAppMark from './WelcomeAppMark.vue';
import type { WelcomeAppId } from './welcome-app-page.js';

const accountIO = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), api: vi.fn() }));
vi.mock('@/utility/hatasaba-device-prefs.js', () => ({ readHatagoesDeviceCache: accountIO.read, writeHatagoesDeviceCache: accountIO.write }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: accountIO.api }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { emojiStyle: (await import('vue')).ref('twemoji') } } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {}, tsx: {} } }));

type Effect = { element: HTMLElement; frames: Keyframe[]; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> };
const effects: Effect[] = [];
const cleanups: (() => void)[] = [];
const observers: TestResizeObserver[] = [];
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
let media: EventTarget & { matches: boolean };
let animateDescriptor: PropertyDescriptor | undefined;
let paletteCss: string;

beforeAll(async () => {
	const previewFilename = resolve(process.cwd(), 'src/pages/welcome-peek/WelcomeAppPage.vue');
	const previewStyle = parse(readFileSync(previewFilename, 'utf8')).descriptor.styles.find(block => block.scoped);
	if (!previewStyle) throw new Error('The app preview must expose its palette styles');
	const themeFilename = resolve(process.cwd(), 'src/components/hatask/hatask-themes.scss');
	const themes = await compileStyleAsync({ source: readFileSync(themeFilename, 'utf8'), filename: themeFilename, id: 'welcome-themes', preprocessLang: 'scss' });
	const preview = await compileStyleAsync({ source: previewStyle.content, filename: previewFilename, id: 'welcome-preview' });
	expect(themes.errors).toEqual([]);
	expect(preview.errors).toEqual([]);
	paletteCss = themes.code + '\n' + preview.code;
});

function installPaletteCss() {
	// Use the production rules because Vitest omits stylesheet rendering by
	// default. This exercises CSS token selection, not browser layout or pixels.
	const style = window.document.createElement('style');
	style.textContent = paletteCss;
	window.document.head.append(style);
	cleanups.push(() => style.remove());
}

class TestResizeObserver implements ResizeObserver {
	private elements: Element[] = [];
	observe(target: Element) { this.elements.push(target); }
	unobserve = vi.fn();
	disconnect = vi.fn();
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	measure(width: number, contentHeight?: number, previewHeight = 820) {
		const element = this.elements[0];
		if (!element) throw new Error('The preview must observe its actual container.');
		Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
		const preview = this.elements.find(item => item.classList.contains('previewPalette'));
		if (!preview) throw new Error('The preview must observe the height left after its explanation.');
		Object.defineProperty(preview, 'clientHeight', { configurable: true, value: previewHeight });
		const content = this.elements.find(item => item.hasAttribute('data-preview-scroll'));
		if (content && contentHeight != null) Object.defineProperty(content, 'clientHeight', { configurable: true, value: contentHeight });
		this.callback([], this);
	}
}

beforeEach(() => {
	effects.length = 0;
	observers.length = 0;
	frames.clear();
	accountIO.read.mockClear(); accountIO.write.mockClear(); accountIO.api.mockClear();
	vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
	media = Object.assign(new EventTarget(), { matches: false });
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
		const id = ++nextFrame;
		frames.set(id, callback);
		return id;
	}));
	vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => frames.delete(id)));
	vi.spyOn(window, 'matchMedia').mockImplementation(() => media as unknown as MediaQueryList);
	// Happy DOM has no layout. These explicit boxes only exercise effect scheduling;
	// they do not establish rendered geometry or browser visual fidelity.
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 1100, 100));
	animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value(this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
		const cancel = vi.fn();
		effects.push({ element: this, frames, options, cancel });
		return { cancel, finished: new Promise(() => {}) };
	} });
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	if (animateDescriptor) Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
	else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function mount(props: { app?: WelcomeAppId; active?: boolean; motion?: boolean; dark?: boolean; lang?: 'ja' | 'en' } = {}, width = 1100) {
	const state = reactive({ app: 'hatask' as WelcomeAppId, active: true, motion: false, dark: false, lang: 'ja' as 'ja' | 'en', ...props });
	const back = vi.fn();
	const element = window.document.createElement('div');
	window.document.body.append(element);
	const app = createApp(defineComponent({ setup: () => () => h(WelcomeAppPage, { ...state, onBack: back }) }));
	app.mount(element);
	const observer = observers.at(-1)!;
	observer.measure(width);
	let disposed = false;
	const unmount = () => { if (!disposed) { disposed = true; app.unmount(); element.remove(); } };
	cleanups.push(unmount);
	return { element, state, back, observer, unmount };
}

async function flush() {
	await nextTick();
	for (const [id, callback] of [...frames]) {
		frames.delete(id);
		callback(1000);
	}
	await nextTick();
}

function button(element: ParentNode, text: string, exact = true): HTMLButtonElement {
	const found = [...element.querySelectorAll<HTMLButtonElement>('button')].find(candidate => {
		if (candidate.closest('[inert]')) return false;
		const label = candidate.textContent?.trim() ?? '';
		return candidate.getAttribute('aria-label') === text || (exact ? label === text : label.includes(text));
	});
	if (!found) throw new Error(`No visible preview button contains: ${text}`);
	return found;
}

function shellNav(element: HTMLElement): HTMLElement {
	const nav = element.querySelector('header nav');
	if (!(nav instanceof HTMLElement)) throw new Error('The desktop app switcher must mount.');
	return nav;
}

async function switchApp(element: HTMLElement, name: string) {
	button(shellNav(element), name).click();
	await flush();
}

// 旗鯖fork(2026-11-19): HataGoes は Hatask に統合した。見出しの Hatask は Today のホームで、カレンダー・ToDo などの画面へは、ホームの「いま」のカードから進む
async function openTaskScreens(element: HTMLElement) {
	await switchApp(element, 'Hatask');
	element.querySelector<HTMLButtonElement>('[data-card="schedule"] button')!.click();
	await flush();
}

function screenNav(element: HTMLElement): HTMLElement {
	const nav = [...element.querySelectorAll('nav')].find(item => !item.closest('header'));
	if (!(nav instanceof HTMLElement)) throw new Error('The app screen switcher must mount.');
	return nav;
}

describe('Welcome app preview interactions', () => {
	test('all three app entries and their screen tabs work without navigating or persisting', async () => {
		const { element } = mount();
		await flush();
		expect([...shellNav(element).querySelectorAll('button')].map(item => item.textContent?.trim())).toEqual(['Hatask', 'Hatady', 'HataFeed']);
		expect(element.querySelector('h2')?.textContent).toContain('予定も、日々の記録も、アプリへの入口も');
		expect(button(shellNav(element), 'Hatask').getAttribute('aria-pressed')).toBe('true');
		await openTaskScreens(element);
		// 旗鯖fork(2026-11-19 利用者の指摘): Apps のタブ（画面）に切り替えたときは、その説明に変わる
		expect(element.querySelector('h2')?.textContent).toContain('Apps から、いつもの画面へ');
		expect(element.querySelector('.previewFeatures')?.textContent).toContain('カレンダー');
		expect(button(shellNav(element), 'Hatask').getAttribute('aria-pressed')).toBe('true');
		// 旧 Hatask の「きょう」は Today のホームと重なるので、画面の切り替えには無い
		expect([...screenNav(element).querySelectorAll('button')].some(item => item.textContent?.trim() === 'きょう')).toBe(false);
		for (const name of ['ToDo', 'きもち', 'ごはん', 'おはな', 'カレンダー']) {
			button(screenNav(element), name).click();
			await flush();
			expect(button(screenNav(element), name).getAttribute('aria-pressed')).toBe('true');
		}
		await switchApp(element, 'Hatady');
		for (const [name, content] of [['記録', 'ストレッチ'], ['コレクション', '小さな旅の手帖'], ['じぶん', 'あなたの記録がここに並びます'], ['ホーム', 'おすすめ']]) {
			button(screenNav(element), name).click();
			await flush();
			expect(button(screenNav(element), name).getAttribute('aria-pressed')).toBe('true');
			expect(element.textContent).toContain(content);
		}
		await switchApp(element, 'HataFeed');
		button(screenNav(element), 'イシュー').click();
		await flush();
		expect(element.textContent).toContain('小さい画面でメニューが重なる');
		button(screenNav(element), 'ロードマップ').click();
		await flush();
		expect(element.textContent).toContain('対応中');
		expect(element.textContent).toContain('解決');
		await switchApp(element, 'Hatask');
		expect(element.textContent).toContain('Favorite App');
	});

	test('daily records stay shared across the current home and Hatask after interaction', async () => {
		const { element } = mount();
		await flush();
		const home = element.querySelector<HTMLElement>('[data-welcome-goes-home]')!;
		expect([...home.querySelectorAll('[data-selected-ritual]')].map(item => item.getAttribute('data-selected-ritual'))).toEqual(['water', 'mood']);
		button(home, 'きもちをいいで記録').click();
		button(home, '水をあげる').click();
		home.querySelector<HTMLButtonElement>('[data-ritual="todo"]')!.click();
		await flush();
		button(home.querySelector('[data-selected-ritual="todo"]')!, '読みかけの本を返すを完了にする').click();
		home.querySelector<HTMLButtonElement>('[data-ritual="reading"]')!.click();
		await flush();
		button(home.querySelector('[data-selected-ritual="reading"]')!, '続き').click();
		home.querySelector<HTMLButtonElement>('[data-ritual="meal"]')!.click();
		await flush();
		button(home.querySelector('[data-selected-ritual="meal"]')!, '昼記録する').click();
		await flush();
		expect(home.textContent).toContain('きょうの記録がそろいました。');
		expect(home.textContent).toContain('成長 76%');
		expect(home.querySelectorAll('[data-selected-ritual]')).toHaveLength(2);
		await openTaskScreens(element);
		button(screenNav(element), 'ToDo').click();
		await flush();
		expect(button(element, '読みかけの本を返す', false).querySelector('.ti-square-check-filled')).not.toBeNull();
		button(screenNav(element), 'きもち').click();
		await flush();
		expect(element.textContent).toContain('いい · きもちを記録しました');
		button(screenNav(element), 'ごはん').click();
		await flush();
		expect(button(element, '昼ごはん', false).textContent).toContain('記録済み');
		button(screenNav(element), 'おはな').click();
		await flush();
		expect(element.textContent).toContain('成長 76%');
		await switchApp(element, 'Hatask');
		expect(button(home, '水やり済み').disabled).toBe(true);
		home.querySelector<HTMLButtonElement>('[data-ritual="reading"]')!.click();
		await flush();
		expect(home.textContent).toContain('96/240 ページ');
	});

	test('mobile home uses the same two operation slots and the merged bottom navigation', async () => {
		const { element, observer } = mount({}, 360);
		await flush();
		const home = element.querySelector<HTMLElement>('[data-welcome-goes-home]')!;
		expect(home.querySelectorAll('[data-ritual]')).toHaveLength(5);
		expect(home.querySelectorAll('[data-selected-ritual]')).toHaveLength(2);
		const mood = home.querySelector<HTMLButtonElement>('[data-ritual="mood"]')!;
		expect(mood.getAttribute('aria-pressed')).toBe('true');
		button(home, 'きもちをいいで記録').click();
		await flush();
		expect(mood.getAttribute('aria-label')).toContain('「いい」で記録');
		for (const label of ['Apps', 'Hatady', 'HataFeed', 'Today']) {
			element.querySelector<HTMLButtonElement>(`.previewMobileNav button[aria-label="${label}"]`)!.click();
			await flush();
			expect(element.querySelector(`.previewMobileNav button[aria-label="${label}"]`)?.getAttribute('aria-pressed')).toBe('true');
		}
		observer.measure(1100);
		await flush();
		expect(button(shellNav(element), 'Hatask').getAttribute('aria-pressed')).toBe('true');
		expect(home.querySelector('[data-ritual="mood"]')?.getAttribute('aria-label')).toContain('「いい」で記録');
	});

	// 旗鯖fork(2026-11-20): 見本のテーマを今の18種のうち6つ（夜・昼・墨・苔・ラテ・ソーダ）にした。ホームも画面も同じテーマ、Hatady は自分の配色。
	// 今のテーマは明るい・暗いが決まっているので、選んだあとはページの明暗に合わせて変わらない。選ぶまではページの明暗に合わせて昼・夜
	test('before a theme is picked the sample follows the page as Day or Night', async () => {
		const { element, state } = mount();
		await flush();
		const palette = () => element.querySelector<HTMLElement>('.previewPalette')!;
		expect(palette().dataset.hataskTheme).toBe('look');
		for (const dark of [false, true, false]) {
			state.dark = dark; await flush();
			expect(palette().style.getPropertyValue('--hl-bg')).toBe(dark ? '#0E1117' : '#F3F1EC');
			expect(palette().dataset.hataskMode).toBe(dark ? 'dark' : 'light');
		}
		button(element, '設定').click(); await flush();
		expect(button(element, '昼').getAttribute('aria-pressed')).toBe('true');
		expect(element.textContent).not.toContain('暁');
		expect(element.textContent).not.toContain('ハタキュ');
	});

	test('the Today home and the Hatask screens share one theme while Hatady keeps its palette', async () => {
		const { element, state } = mount();
		await flush();
		button(element, '設定').click(); await flush();
		expect(element.textContent).toContain('Hataskのテーマ');
		expect(element.textContent).not.toContain('ホーム専用テーマ');
		for (const name of ['夜', '昼', '墨', '苔', 'ラテ', 'ソーダ']) expect(button(element, name).getAttribute('aria-pressed')).toBe(name === '昼' ? 'true' : 'false');
		button(element, '苔').click(); await flush();
		const palette = () => element.querySelector<HTMLElement>('.previewPalette')!;
		expect(palette().dataset.hataskTheme).toBe('look');
		expect(palette().style.getPropertyValue('--hl-accent')).toBe('#8FD19E');
		expect(palette().dataset.hataskMode).toBe('dark');
		await openTaskScreens(element);
		expect(palette().hasAttribute('data-hatask-theme')).toBe(false);
		expect(palette().style.getPropertyValue('--bg')).toBe('#0F1612');
		button(element, '設定').click(); await flush();
		expect(button(element, '苔').getAttribute('aria-pressed')).toBe('true');
		button(element, 'ソーダ').click(); await flush();
		state.dark = true; await flush();
		await switchApp(element, 'Hatady');
		expect(palette().style.getPropertyValue('--bg')).toBe('#192321');
		await switchApp(element, 'Hatask');
		expect(palette().dataset.hataskTheme).toBe('look');
		expect(palette().style.getPropertyValue('--hl-accent')).toBe('#D42A66');
		// ソーダは明るいテーマなので、ページが暗くても見本は明るいまま
		expect(palette().dataset.hataskMode).toBe('light');
	});

	test.each([
		['夜', '#0E1117', '#EEF0F4', true],
		['昼', '#F3F1EC', '#1C1F26', false],
		['墨', '#0B0B0C', '#F5F5F5', true],
		['苔', '#0F1612', '#EAF2EC', true],
		['ラテ', '#F4ECE3', '#2B1E16', false],
		['ソーダ', '#F2F6FF', '#141A33', false],
	] as const)('The Today home %s keeps its colors through light-dark-light without remounting its sample', async (name, bg, fg, themeDark) => {
		installPaletteCss();
		const { element, state } = mount();
		await flush();
		const palette = element.querySelector<HTMLElement>('.previewPalette');
		const home = element.querySelector<HTMLElement>('[data-welcome-goes-home]');
		if (!palette || !home) throw new Error('The home sample and its palette must mount');
		button(home, 'きもちをいいで記録').click();
		button(home, '水をあげる').click();
		button(element, '設定').click(); await flush();
		button(element, name).click(); await flush();
		for (const dark of [false, true, false]) {
			state.dark = dark; await flush();
			expect(element.querySelector('.previewPalette')).toBe(palette);
			expect(element.querySelector('[data-welcome-goes-home]')).toBe(home);
			expect(palette.dataset.hataskTheme).toBe('look');
			expect(palette.dataset.hataskMode).toBe(themeDark ? 'dark' : 'light');
			expect(palette.style.colorScheme).toBe(themeDark ? 'dark' : 'light');
			expect(palette.style.getPropertyValue('--hl-bg')).toBe(bg);
			// hatask-themes.scss の look が --fg を --hl-text から取る（Happy DOM は継承した変数を color で解決する）
			expect(window.getComputedStyle(home).color.toLowerCase()).toBe(fg.toLowerCase());
			expect(button(element, name).getAttribute('aria-pressed')).toBe('true');
			expect(button(home, 'きもちをいいで記録').getAttribute('aria-pressed')).toBe('true');
			expect(button(home, '水やり済み').disabled).toBe(true);
		}
		expect(accountIO.api).not.toHaveBeenCalled();
		expect(accountIO.write).not.toHaveBeenCalled();
	});

	test.each([
		['夜', '#0E1117', true],
		['昼', '#F3F1EC', false],
		['墨', '#0B0B0C', true],
		['苔', '#0F1612', true],
		['ラテ', '#F4ECE3', false],
		['ソーダ', '#F2F6FF', false],
	] as const)('Hatask %s keeps its colors through light-dark-light while preserving its selected screen and recorded ToDo', async (name, bg, themeDark) => {
		const { element, state } = mount({ app: 'hatask' });
		await flush();
		await openTaskScreens(element);
		button(screenNav(element), 'ToDo').click(); await flush();
		const todo = button(element, '読みかけの本を返す', false);
		todo.click();
		button(element, '設定').click(); await flush();
		button(element, name).click(); await flush();
		const palette = element.querySelector<HTMLElement>('.previewPalette');
		if (!palette) throw new Error('The Hatask preview palette must mount');
		for (const dark of [false, true, false]) {
			state.dark = dark; await flush();
			expect(element.querySelector('.previewPalette')).toBe(palette);
			expect(palette.style.colorScheme).toBe(themeDark ? 'dark' : 'light');
			expect(palette.style.getPropertyValue('--bg')).toBe(bg);
			expect(palette.style.getPropertyValue('--bg-image')).toBe('none');
			expect(button(element, name).getAttribute('aria-pressed')).toBe('true');
			expect(button(screenNav(element), 'ToDo').getAttribute('aria-pressed')).toBe('true');
			expect(button(element, '読みかけの本を返す', false)).toBe(todo);
			expect(todo.querySelector('.ti-square-check-filled')).not.toBeNull();
		}
	});

	test.each(['hatady', 'hatafeed'] as const)('%s follows time-of-day palette changes without resetting the active screen', async appId => {
		const { element, state } = mount({ app: appId });
		await flush();
		const tab = appId === 'hatady' ? '記録' : 'イシュー';
		button(screenNav(element), tab).click(); await flush();
		const palette = element.querySelector<HTMLElement>('.previewPalette');
		if (!palette) throw new Error('The activity preview palette must mount');
		for (const dark of [false, true, false]) {
			state.dark = dark; await flush();
			expect(element.querySelector('.previewPalette')).toBe(palette);
			expect(palette.style.colorScheme).toBe(dark ? 'dark' : 'light');
			expect(palette.style.getPropertyValue('--bg')).toBe(dark ? '#192321' : '#eef2f3');
			expect(palette.style.getPropertyValue('--sf')).toBe(dark ? '#25312d' : '#ffffff');
			expect(palette.style.getPropertyValue('--fg')).toBe(dark ? '#e7eeea' : '#263b35');
			expect(button(screenNav(element), tab).getAttribute('aria-pressed')).toBe('true');
		}
	});

	test.each(['hatask', 'hatady', 'hatafeed'] as const)('%s fills the measured preview width on both sides of the mobile layout boundary', async appId => {
		const { element, observer } = mount({ app: appId, dark: true }, 320);
		await flush();
		const palette = element.querySelector<HTMLElement>('.previewPalette');
		if (!palette) throw new Error('The app preview palette must mount');
		for (const width of [320, 390, 420, 600, 699, 736, 850, 1024]) {
			observer.measure(width, 300, 400); await flush();
			const shell = palette.firstElementChild as HTMLElement;
			// Explicit mocked dimensions verify the layout contract, not browser
			// geometry. The old fixed 390px shell left 30/210/309px unpainted.
			expect(parseFloat(shell.style.width) * Number(shell.style.zoom)).toBeCloseTo(width, 5);
			expect(Math.abs(parseFloat(shell.style.height) * Number(shell.style.zoom) - 400)).toBeLessThan(1);
		}
	});

	test('the real overview chooses density and workspace from the actual preview area', async () => {
		const { element, observer } = mount({}, 1100);
		await flush();
		const overview = () => element.querySelector<HTMLElement>('[data-welcome-goes-home] > [data-density]')!;
		const palette = element.querySelector<HTMLElement>('.previewPalette')!;
		expect(overview().dataset.desktop).toBe('true');
		expect(overview().dataset.workspace).toBe('true');
		expect(element.querySelectorAll('[data-selected-ritual]')).toHaveLength(2);
		expect(element.querySelector('[data-workspace-todos]')).not.toBeNull();
		expect(element.querySelector('[aria-label="Favorite App"] [data-hata-feature]')).not.toBeNull();
		expect((palette.firstElementChild as HTMLElement).style.zoom).toBe('1');
		expect((palette.firstElementChild as HTMLElement).style.height).toBe('820px');
		observer.measure(1100, 440, 560); await flush();
		expect((palette.firstElementChild as HTMLElement).style.height).toBe('560px');
		expect(overview().dataset.workspace).toBe('false');
		expect(element.querySelector('[data-home-workspace]')?.hasAttribute('inert')).toBe(true);
		observer.measure(850, 600); await flush();
		expect(element.querySelector('.previewShellHeader')?.getAttribute('data-narrow')).toBe('true');
		expect(overview().dataset.desktop).toBe('false');
		expect(overview().dataset.narrow).toBe('false');
		expect((palette.firstElementChild as HTMLElement).style.width).toBe('850px');
		expect(element.querySelector<HTMLElement>('.previewMobileNav')?.style.position).toBe('relative');
		observer.measure(639, 550); await flush();
		expect(overview().dataset.narrow).toBe('true');
		expect(overview().dataset.workspace).toBe('false');
		expect(element.querySelectorAll('[data-selected-ritual]')).toHaveLength(2);
		// Width scaling remains unchanged; every app now receives the measured
		// remaining height instead of a fixed 660/680/820px screen.
		observer.measure(358, 200, 340); await flush();
		for (const name of ['Apps', 'Hatady', 'HataFeed', 'Today']) {
			element.querySelector<HTMLButtonElement>(`.previewMobileNav button[aria-label="${name}"]`)!.click();
			await flush();
			const shell = palette.firstElementChild as HTMLElement;
			expect(Math.abs(parseFloat(shell.style.height) * Number(shell.style.zoom) - 340)).toBeLessThan(1);
			expect(element.querySelectorAll('.previewFeatures > li')).toHaveLength(4);
			expect(button(element, '戻る')).not.toBeNull();
		}
		observer.measure(358, 140, 280); await flush();
		expect((palette.firstElementChild as HTMLElement).style.height).toBe('280px');
		expect(element.querySelectorAll('.previewMobileNav button')).toHaveLength(5);
	});

	test('schedule, issues, favorites and the app directory stay inside the anonymous preview', async () => {
		const { element } = mount(); await flush();
		element.querySelector<HTMLButtonElement>('[data-card="schedule"] button')!.click(); await flush();
		expect(button(screenNav(element), 'カレンダー').getAttribute('aria-pressed')).toBe('true');
		await switchApp(element, 'Hatask');
		element.querySelector<HTMLButtonElement>('[data-card="issues"] button')!.click(); await flush();
		expect(button(screenNav(element), 'イシュー').getAttribute('aria-pressed')).toBe('true');
		await switchApp(element, 'Hatask');
		button(element.querySelector('[aria-label="Favorite App"]')!, 'Hatady コレクション').click(); await flush();
		expect(button(screenNav(element), 'コレクション').getAttribute('aria-pressed')).toBe('true');
		await switchApp(element, 'Hatask');
		button(element.querySelector('[aria-label="Favorite App"]')!, 'すべての App').click(); await flush();
		button(element.querySelector('.previewDirectory')!, 'ロードマップ').click(); await flush();
		expect(button(screenNav(element), 'ロードマップ').getAttribute('aria-pressed')).toBe('true');
		expect(accountIO.api).not.toHaveBeenCalled();
	});

	test('workspace tasks and configurable timers never read or write account state', async () => {
		vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
		vi.setSystemTime(new Date('2026-11-12T12:00:00Z'));
		const existingKey = 'hatagoes:state:existing-account:focus-timer';
		const existingValue = '{"mode":"break","status":"paused","remainingMs":12000}';
		window.localStorage.setItem(existingKey, existingValue);
		const storageRead = vi.spyOn(window.localStorage, 'getItem');
		const storageWrite = vi.spyOn(window.localStorage, 'setItem');
		const { element, unmount } = mount(); await flush();
		const workspace = element.querySelector<HTMLElement>('section[aria-label="ToDoと集中タイマー"]')!;
		expect(workspace.querySelector('[role="timer"]')?.textContent).toBe('25:00');
		button(workspace, '読みかけの本を返すを完了にする').click(); await flush();
		expect(workspace.querySelector('[data-workspace-todos]')?.textContent).not.toContain('読みかけの本を返す');
		button(workspace, 'タイマーの時間を設定').click(); await flush();
		const fields = [...workspace.querySelectorAll<HTMLInputElement>('input[type="number"]')];
		for (const [index, value] of ['45', '12'].entries()) { fields[index].value = value; fields[index].dispatchEvent(new Event('input', { bubbles: true })); }
		await flush();
		workspace.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await flush();
		expect(workspace.querySelector('[role="timer"]')?.textContent).toBe('45:00');
		button(workspace, '開始').click(); await flush();
		await vi.advanceTimersByTimeAsync(2000); await flush();
		expect(workspace.querySelector('[role="timer"]')?.textContent).toBe('44:58');
		button(workspace, '一時停止').click(); await flush();
		button(workspace, '再開').click(); await flush();
		await switchApp(element, 'Hatady');
		await vi.advanceTimersByTimeAsync(1000); await flush();
		await switchApp(element, 'Hatask');
		expect(workspace.querySelector('[role="timer"]')?.textContent).toBe('44:57');
		button(workspace, '休憩').click(); await flush();
		expect(workspace.querySelector('[role="timer"]')?.textContent).toBe('12:00');
		button(workspace, '開始').click(); await flush();
		unmount();
		expect(vi.getTimerCount()).toBe(0);
		expect(accountIO.read).not.toHaveBeenCalled();
		expect(accountIO.write).not.toHaveBeenCalled();
		expect(accountIO.api).not.toHaveBeenCalled();
		expect(storageRead).not.toHaveBeenCalled();
		expect(storageWrite).not.toHaveBeenCalled();
		storageRead.mockRestore(); storageWrite.mockRestore();
		expect(window.localStorage.getItem(existingKey)).toBe(existingValue);
		window.localStorage.removeItem(existingKey);
	});

	test('Hatady recommendation and sample records update, and HataFeed agreement toggles', async () => {
		const { element } = mount({ app: 'hatady' });
		await flush();
		const title = () => element.querySelector('[data-preview-hatady] h3')?.textContent;
		expect(title()).toBe('風の便り');
		element.querySelector<HTMLButtonElement>('button[aria-label="次のおすすめ"]')!.click();
		await flush();
		expect(title()).toBe('日々を編む');
		button(element, '記録する').click();
		await flush();
		expect(element.textContent).toContain('いまの記録 1');
		expect(element.textContent).toContain('3時間5分');
		await switchApp(element, 'HataFeed');
		const agree = element.querySelector<HTMLButtonElement>('button[aria-label="賛成"]')!;
		const initial = Number(agree.textContent?.trim());
		agree.click();
		await flush();
		expect(agree.getAttribute('aria-pressed')).toBe('true');
		expect(Number(agree.textContent?.trim())).toBe(initial + 1);
		agree.click();
		await flush();
		expect(agree.getAttribute('aria-pressed')).toBe('false');
		expect(Number(agree.textContent?.trim())).toBe(initial);
	});

	test('external app selection resets the local screen and back returns to the entrance', async () => {
		const { element, state, back } = mount({ app: 'hatask' });
		await flush();
		await switchApp(element, 'Hatady');
		state.app = 'hatafeed';
		state.lang = 'en';
		await flush();
		expect(element.querySelector('h2')?.textContent).toBe('Watch what you reported get fixed');
		button(element, 'Back').click();
		expect(back).toHaveBeenCalledOnce();
	});

	test('activation staggers the mock and pausing, leaving or unmounting cancels effects', async () => {
		const { element, state, unmount, observer } = mount({ motion: true, active: false });
		await flush();
		expect(effects).toHaveLength(0);
		expect(element.firstElementChild?.hasAttribute('inert')).toBe(true);
		state.active = true;
		await flush();
		expect(effects.length).toBeGreaterThan(0);
		expect(effects[0].options).toMatchObject({ duration: 560, delay: 60, easing: 'cubic-bezier(.22,1,.36,1)' });
		expect(effects[1].options.delay).toBe(105);
		const running = effects.slice();
		state.motion = false;
		await flush();
		for (const effect of running) expect(effect.cancel).toHaveBeenCalledOnce();
		await switchApp(element, 'HataFeed');
		expect(effects).toHaveLength(running.length);
		state.motion = true;
		await switchApp(element, 'Hatady');
		const activeEffect = effects.at(-1)!;
		expect(activeEffect.element.closest('[data-preview-hatady]')).not.toBeNull();
		expect(activeEffect.element.closest('[data-welcome-goes-home]')).toBeNull();
		state.active = false;
		await flush();
		expect(activeEffect.cancel).toHaveBeenCalledOnce();
		state.active = true;
		await flush();
		const finalEffect = effects.at(-1)!;
		unmount();
		expect(finalEffect.cancel).toHaveBeenCalledOnce();
		expect(observer.disconnect).toHaveBeenCalledOnce();
		expect(frames.size).toBe(0);
	});

	test('the final motion prop can enable reveals despite OS reduction and pause without hiding text', async () => {
		media.matches = true;
		const { element, state } = mount({ motion: true });
		await flush();
		expect(effects.length).toBeGreaterThan(0);
		const heading = element.querySelector<HTMLHeadingElement>('h2[data-title-motion]')!;
		const title = heading.getAttribute('aria-label');
		expect(heading.textContent).toBe(title);
		const running = effects.slice();
		state.motion = false;
		await flush();
		for (const effect of running) expect(effect.cancel).toHaveBeenCalledOnce();
		expect(heading.textContent).toBe(title);
		for (const character of heading.querySelectorAll<HTMLElement>('[data-title-char]')) {
			expect(character.style.opacity).not.toBe('0');
			expect(character.style.transform).toBe('');
		}
	});

	test('all app titles reuse the entrance character poses and survive switching and interruption', async () => {
		const { element, state, unmount } = mount({ motion: true });
		await flush();
		for (const [name, mode, pose] of [
			['Hatask', 'wipe', 'translate3d(0,88px,0) rotate(5deg)'],
			['Hatady', 'stretch', 'translate3d(0,26px,0) scale(2.1,.58)'],
			['HataFeed', 'scatter', 'scale(.65)'],
		]) {
			if (name !== 'Hatask') await switchApp(element, name);
			const heading = element.querySelector<HTMLHeadingElement>('h2[data-title-motion]')!;
			const characters = [...heading.querySelectorAll<HTMLElement>('[data-title-char]')];
			const reveals = effects.filter(effect => characters.includes(effect.element) && effect.cancel.mock.calls.length === 0);
			expect(heading.dataset.titleMotion).toBe(mode);
			expect(reveals).toHaveLength(characters.length);
			expect(reveals.length).toBeGreaterThan(1);
			expect(reveals[0].frames[0].transform).toContain(pose);
			expect(reveals[0].frames[0]).toMatchObject({ opacity: 0, filter: 'blur(5px)' });
			expect(reveals[0].frames.at(-1)).toMatchObject({ opacity: 1, transform: 'none', filter: 'none' });
			expect(reveals[0].options).toMatchObject({ duration: 1400, delay: 60, fill: 'backwards' });
			expect(reveals[1].frames[1].offset).toBeGreaterThan(0);
			expect(heading.textContent).toBe(heading.getAttribute('aria-label'));
			expect(heading.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
		}
		const running = effects.filter(effect => effect.cancel.mock.calls.length === 0);
		state.active = false;
		await flush();
		for (const effect of running) expect(effect.cancel).toHaveBeenCalledOnce();
		state.active = true;
		await flush();
		const finalReveal = effects.filter(effect => effect.element.hasAttribute('data-title-char')).at(-1)!;
		unmount();
		expect(finalReveal.cancel).toHaveBeenCalledOnce();
	});

	test('headings and introductions trim only final stops across languages and small layouts', async () => {
		const { element, state, observer } = mount();
		await flush();
		for (const lang of ['ja', 'en'] as const) {
			state.lang = lang;
			for (const app of ['hatask', 'hatady', 'hatafeed'] as const) {
				state.app = app;
				await flush();
				const heading = element.querySelector<HTMLHeadingElement>('h2[data-title-motion]')!;
				const introduction = heading.nextElementSibling!;
				expect(heading.textContent).not.toMatch(/[。.]$/);
				expect(introduction.textContent).not.toMatch(/[。.]$/);
				if (app === 'hatask') {
					expect(introduction.textContent).toContain(lang === 'ja' ? 'Hataskey のアプリへも、ここから' : 'every other Hataskey app open from here');
				}
				if (app === 'hatask' && lang === 'ja') {
					expect(heading.textContent).toBe('予定も、日々の記録も、アプリへの入口も。ひとつのホームから');
					expect([...heading.children].map(segment => segment.textContent)).toEqual(['予定も、', '日々の記録も、', 'アプリへの入口も。', 'ひとつのホームから']);
				}
			}
		}
		state.lang = 'ja';
		state.app = 'hatask';
		observer.measure(360);
		await flush();
		const heading = element.querySelector<HTMLHeadingElement>('h2[data-title-motion]')!;
		expect(heading.textContent).toBe('予定も記録も、ここから');
		expect(heading.nextElementSibling?.textContent).toBe('Today・ToDo・きもち・ごはん・おはな');
	});
});

describe('Welcome app marks', () => {
	test.each(['hatask', 'hatady', 'hatafeed'] as const)('%s keeps its vector, wordmark and dark treatment', async appId => {
		const element = window.document.createElement('div');
		const state = reactive({ app: appId, size: 32, showName: true, dark: false });
		const app = createApp(defineComponent({ setup: () => () => h(WelcomeAppMark, state) }));
		app.mount(element);
		cleanups.push(() => app.unmount());
		expect(element.textContent?.toLowerCase()).toBe(appId);
		expect(element.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
		expect(element.querySelectorAll('svg > g')).toHaveLength(1);
		expect(element.querySelector('svg > g')?.children.length).toBeGreaterThan(0);
		state.dark = true;
		await nextTick();
		const wordmark = element.querySelector<HTMLElement>('span[style*="white-space"]')!;
		const white = window.document.createElement('span');
		white.style.color = '#ffffff';
		expect(wordmark.style.color).toBe(white.style.color);
		state.size = 0;
		await nextTick();
		expect(element.querySelector('svg')).toBeNull();
		expect(element.textContent?.toLowerCase()).toBe(appId);
	});
});
