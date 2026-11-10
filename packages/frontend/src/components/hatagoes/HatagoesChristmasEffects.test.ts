/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, reactive, ref } from 'vue';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import HatagoesChristmasEffects from './HatagoesChristmasEffects.vue';
import HatagoesChristmasSnowCap from './HatagoesChristmasSnowCap.vue';

type CompiledRule = { selector: string; media?: string; declarations: Record<string, string> };
type CssParent = { type: string; name?: string; params?: string; parent?: CssParent };
const compiled: Record<string, { classes: Record<string, string>; rules: CompiledRule[] }> = {};
const cleanups: Array<() => void> = [];
const resizeCallbacks = new Set<() => void>();
let media: MediaQueryList;
let hidden = false;
let width = 390;
let height = 700;
const disconnected = vi.fn();

beforeAll(async () => {
	for (const name of ['HatagoesChristmasEffects', 'HatagoesChristmasSnowCap']) {
		const filename = resolve(process.cwd(), `src/components/hatagoes/${name}.vue`);
		const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
		const style = await compileStyleAsync({ filename, source: descriptor.styles[0].content, id: name, preprocessLang: 'scss', modules: true });
		if (style.errors.length || !style.rawResult || !style.modules) throw new Error(`Christmas styles failed: ${style.errors.join(', ')}`);
		const rules: CompiledRule[] = [];
		style.rawResult.root.walkRules(rule => {
			let mediaCondition: string | undefined;
			for (let parent = rule.parent as CssParent | undefined; parent; parent = parent.parent) {
				if (parent.type === 'atrule' && parent.name === 'media') mediaCondition = parent.params;
			}
			const declarations: Record<string, string> = {};
			rule.walkDecls(declaration => { declarations[declaration.prop] = declaration.value; });
			for (const selector of rule.selector.split(',')) rules.push({ selector: normalizeSelector(selector), media: mediaCondition, declarations });
		});
		compiled[name] = { classes: style.modules, rules };
	}
});

function normalizeSelector(selector: string): string {
	return selector.trim().replace(/=(["'])([\w-]+)\1\]/gu, '=$2]');
}

function element<T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string): T {
	const found = parent.querySelector<T>(selector);
	if (!found) throw new Error(`Missing Christmas decoration: ${selector}`);
	return found;
}

function declarations(name: string, selector: string, mediaCondition?: string) {
	return Object.assign({}, ...compiled[name].rules.filter(rule => rule.selector === normalizeSelector(selector) && rule.media === mediaCondition).map(rule => rule.declarations)) as Record<string, string>;
}

function mount(initial: Partial<{ active: boolean; animation: boolean }> = {}, keepAlive = false) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const props = reactive({ active: true, animation: true, ...initial });
	const shown = ref(true);
	const app = createApp({ render: () => keepAlive ? h(KeepAlive, null, { default: () => shown.value ? h(HatagoesChristmasEffects, props) : null }) : h(HatagoesChristmasEffects, props) });
	app.mount(target);
	let mounted = true;
	const unmount = () => {
		if (!mounted) return;
		app.unmount(); target.remove(); mounted = false;
	};
	cleanups.push(unmount);
	return { target, props, shown, unmount, root: () => element(target, '[data-christmas-effects]') };
}

beforeEach(() => {
	hidden = false; width = 390; height = 700;
	resizeCallbacks.clear(); disconnected.mockClear();
	media = Object.assign(new EventTarget(), { matches: false }) as MediaQueryList;
	vi.spyOn(window, 'matchMedia').mockReturnValue(media);
	vi.spyOn(window.document, 'hidden', 'get').mockImplementation(() => hidden);
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) }));
	vi.stubGlobal('ResizeObserver', class {
		private notify: () => void;
		constructor(callback: ResizeObserverCallback) { this.notify = () => callback([], this as unknown as ResizeObserver); }
		observe() { resizeCallbacks.add(this.notify); }
		unobserve() { resizeCallbacks.delete(this.notify); }
		disconnect() { resizeCallbacks.delete(this.notify); disconnected(); }
	});
});
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe('HataGoes Christmas effects', () => {
	test('keeps the approved 64 snowflakes in three depths and 13 warm lights, sized to the shell', async () => {
		const view = mount(); await nextTick();
		const flakes = view.target.querySelectorAll<HTMLElement>('[data-christmas-flake]');
		expect(flakes).toHaveLength(64);
		expect(new Set([...flakes].map(flake => flake.dataset.depth))).toEqual(new Set(['near', 'middle', 'far']));
		expect(view.target.querySelectorAll('[data-christmas-light]')).toHaveLength(13);
		expect(view.root().style.getPropertyValue('--winter-fall-distance')).toBe('740px');
		expect(view.root().dataset.running).toBe('true');
		expect(view.root().getAttribute('aria-hidden')).toBe('true');
		height = 900; resizeCallbacks.forEach(callback => callback()); await nextTick();
		expect(view.root().style.getPropertyValue('--winter-fall-distance')).toBe('940px');
		expect(view.target.querySelector('[data-christmas-flake]')).toBe(flakes[0]);
	});

	test('pauses and hides all layers while inactive and resumes the existing particles', async () => {
		const view = mount(); await nextTick();
		const flake = element(view.target, '[data-christmas-flake]');
		view.props.active = false; await nextTick();
		expect(view.root().dataset.active).toBe('false');
		expect(view.root().dataset.running).toBe('false');
		view.props.active = true; await nextTick(); await nextTick();
		expect(view.root().dataset.running).toBe('true');
		expect(element(view.target, '[data-christmas-flake]')).toBe(flake);
	});

	test('pauses in a hidden document or zero-sized shell, then resumes when both are visible', async () => {
		const view = mount(); await nextTick();
		hidden = true; window.document.dispatchEvent(new Event('visibilitychange')); await nextTick();
		expect(view.root().dataset.running).toBe('false');
		height = 0; resizeCallbacks.forEach(callback => callback());
		hidden = false; window.document.dispatchEvent(new Event('visibilitychange')); await nextTick();
		expect(view.root().dataset.running).toBe('false');
		height = 700; resizeCallbacks.forEach(callback => callback()); await nextTick();
		expect(view.root().dataset.running).toBe('true');
	});

	test('keeps static snow when app animation is disabled or reduced motion is requested', async () => {
		const view = mount({ animation: false }); await nextTick();
		expect(view.root().dataset.motion).toBe('false');
		expect(view.target.querySelectorAll('[data-christmas-flake]')).toHaveLength(64);
		view.props.animation = true; await nextTick();
		expect(view.root().dataset.running).toBe('true');
		Object.assign(media, { matches: true }); media.dispatchEvent(Object.assign(new Event('change'), { matches: true })); await nextTick();
		expect(view.root().dataset.motion).toBe('false');
		expect(view.root().dataset.running).toBe('false');
		Object.assign(media, { matches: false }); media.dispatchEvent(Object.assign(new Event('change'), { matches: false })); await nextTick();
		expect(view.root().dataset.running).toBe('true');
	});

	test('honors an initial reduced-motion preference before any animation can start', async () => {
		Object.assign(media, { matches: true });
		const view = mount(); await nextTick();
		expect(view.root().dataset.motion).toBe('false');
		expect(view.root().dataset.running).toBe('false');
	});

	test('stops while cached by KeepAlive and resumes on activation', async () => {
		const view = mount({}, true); await nextTick();
		const root = view.root();
		view.shown.value = false; await nextTick(); await nextTick();
		expect(root.dataset.running).toBe('false');
		view.shown.value = true; await nextTick(); await nextTick();
		expect(view.root()).toBe(root);
		expect(root.dataset.running).toBe('true');
	});

	test('releases all visibility, size and motion listeners on unmount', async () => {
		const removeMedia = vi.spyOn(media, 'removeEventListener');
		const removeDocument = vi.spyOn(window.document, 'removeEventListener');
		const removeWindow = vi.spyOn(window, 'removeEventListener');
		const view = mount(); await nextTick(); view.unmount();
		expect(disconnected).toHaveBeenCalledOnce();
		expect(resizeCallbacks.size).toBe(0);
		expect(removeMedia).toHaveBeenCalledWith('change', expect.any(Function));
		expect(removeDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
		expect(removeWindow).toHaveBeenCalledWith('resize', expect.any(Function));
	});

	test('compiled layers never intercept controls and implement pause and static states', () => {
		expect(normalizeSelector('.root[data-active="false"]')).toBe(normalizeSelector(".root[data-active='false']"));
		expect(normalizeSelector(".root[data-active='false']")).toBe('.root[data-active=false]');
		expect(normalizeSelector('.root[data-active=true]')).not.toBe(normalizeSelector('.root[data-active=false]'));
		const name = 'HatagoesChristmasEffects';
		const classes = compiled[name].classes;
		const layers = ['root', 'atmosphere', 'weather', 'lights'].map(key => declarations(name, `.${classes[key]}`));
		const passThrough = (items: Record<string, string>[]) => items.every(item => item.position === 'absolute' && item['pointer-events'] === 'none');
		expect(passThrough([{ ...layers[0], 'pointer-events': 'auto' }])).toBe(false);
		expect(passThrough([...layers, declarations(name, `.${classes.trim}`)])).toBe(true);
		expect(layers[0]['z-index']).toBeUndefined();
		expect(layers.slice(1).map(layer => layer['z-index'])).toEqual(['0', '4', '7']);
		expect(declarations(name, `.${classes.root}[data-active='false']`).visibility).toBe('hidden');
		for (const selector of [`.${classes.flake}`, `.${classes.flake} i`, `.${classes.lights} span::after`]) {
			expect(declarations(name, `.${classes.root}[data-running='false'] ${selector}`)['animation-play-state']).toBe('paused');
			expect(declarations(name, `.${classes.root}[data-motion='false'] ${selector}`).animation).toBe('none');
			expect(declarations(name, selector, '(prefers-reduced-motion: reduce)').animation).toBe('none');
		}
		expect(declarations(name, `.${classes.root}[data-motion='false'] .${classes.flake}`).top).toBe('var(--snow-rest)');
	});

	test('snow caps preserve seven static drifts and do not intercept navigation', () => {
		const target = window.document.createElement('div'); window.document.body.append(target);
		const app = createApp({ render: () => h(HatagoesChristmasSnowCap) }); app.mount(target);
		cleanups.push(() => { app.unmount(); target.remove(); });
		const cap = element(target, '[data-christmas-snow-cap]');
		expect(cap.querySelectorAll(':scope > i')).toHaveLength(7);
		expect(cap.getAttribute('aria-hidden')).toBe('true');
		const name = 'HatagoesChristmasSnowCap';
		const css = declarations(name, `.${compiled[name].classes.cap}`);
		expect(css.position).toBe('absolute');
		expect(css['pointer-events']).toBe('none');
		expect(css.top).toBe('-8px');
		expect(compiled[name].rules.some(rule => rule.declarations.animation || rule.declarations.transition)).toBe(false);
	});

	test('separates the daylight ribbon and colored lights inside the header margin', () => {
		const name = 'HatagoesChristmasEffects';
		const classes = compiled[name].classes;
		const light = (selector: string) => declarations(name, `[data-hatask-mode='light'] ${selector}`);
		const trim = declarations(name, `.${classes.trim}`);
		const lightTrim = light(`.${classes.trim}`);
		const lights = light(`.${classes.lights}`);
		const lamp = light(`.${classes.lights} span::after`);
		const longestStem = light(`.${classes.lights} span:nth-child(3n)`);
		expect(parseFloat(lightTrim.height)).toBeGreaterThan(parseFloat(trim.height));
		expect(lightTrim.opacity).toBe('1');
		expect(Number(lightTrim['z-index'])).toBeGreaterThan(Number(declarations(name, `.${classes.lights}`)['z-index']));
		// The wire starts below the full ribbon; even the longest bulb stays in the top margin.
		expect(parseFloat(lights['inset-block-start'])).toBeGreaterThanOrEqual(parseFloat(lightTrim.height));
		expect(parseFloat(lights['inset-block-start']) + parseFloat(longestStem.height) + parseFloat(lamp.height)).toBeLessThanOrEqual(16);
		const colors = [lamp.background, light(`.${classes.lights} span:nth-child(3n+2)::after`).background, light(`.${classes.lights} span:nth-child(3n)::after`).background];
		expect(new Set(colors).size).toBe(3);
		expect(colors).not.toContain(declarations(name, `.${classes.lights} span::after`).background);
		expect(light(`.${classes.atmosphere}`).background).not.toBe(declarations(name, `.${classes.atmosphere}`).background);
	});

	test('makes snow visible on the light canvas while preserving the dark scene and motion paths', () => {
		const name = 'HatagoesChristmasEffects';
		const classes = compiled[name].classes;
		const flake = declarations(name, `.${classes.flake}`);
		const lightFlake = declarations(name, `[data-hatask-mode='light'] .${classes.flake}`);
		const lightSnow = declarations(name, `[data-hatask-mode='light'] .${classes.flake} i`);
		expect(flake['--winter-flake-opacity']).toBe('var(--snow-opacity)');
		expect(flake.opacity).toBe('var(--winter-flake-opacity)');
		expect(lightFlake['--winter-flake-opacity']).toBe('calc(var(--snow-opacity) + .2)');
		for (const keyframe of ['8%', '90%']) expect(declarations(name, keyframe).opacity).toBe(flake.opacity);
		expect(lightSnow.background).toContain('#7d9cae');
		expect(lightSnow['box-shadow']).toMatch(/0 0 0 0?\.6px/u);
		expect(declarations(name, `.${classes.flake} i`).background).toContain('#fff 20%');
		const maskOpacity = (selector: string) => {
			const match = declarations(name, selector)['mask-image'].match(/(?:#000([0-9a-f])|rgba\(0, 0, 0, ([\d.]+)\)) 40%/u);
			if (!match) throw new Error('Missing center snow-mask opacity');
			return match[1] ? parseInt(match[1], 16) / 15 : Number(match[2]);
		};
		const darkMask = maskOpacity(`.${classes.weather}`);
		const lightMask = maskOpacity(`[data-hatask-mode='light'] .${classes.weather}`);
		expect(darkMask).toBeCloseTo(5 / 15);
		expect(lightMask).toBeCloseTo(9 / 15);
		// The center mask and the far-flake opacity used to compound to 7.8%.
		// Keep the same particles, with at least 20% effective opacity in light mode.
		const centerOpacity = (opacity: number, mask: number) => opacity * .65 * mask;
		expect(centerOpacity(.36, darkMask)).toBeLessThan(.2);
		expect(centerOpacity(.36 + .2, lightMask)).toBeGreaterThanOrEqual(.2);
	});
});
