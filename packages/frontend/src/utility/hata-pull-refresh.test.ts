/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, shallowRef } from 'vue';
import { HATA_PULL_FIRE, HATA_PULL_HOLD, HATA_PULL_MAX, hataPullDistance, useHataPullRefresh } from './hata-pull-refresh.js';

function touch(type: string, x = 0, y = 0): Event {
	const event = new Event(type, { bubbles: true });
	Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
	return event;
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

function mount(options: { enabled?: () => boolean; refresh: () => Promise<unknown> }) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	let state!: ReturnType<typeof useHataPullRefresh>;
	const el = shallowRef<HTMLElement | null>(null);
	const app = createApp(defineComponent({
		setup() {
			state = useHataPullRefresh(el, { enabled: options.enabled ?? (() => true), refresh: options.refresh });
			return () => h('div', { ref: el, 'data-root': '' });
		},
	}));
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return { root: () => target.querySelector('[data-root]')!, state: () => state };
}

describe('pull distance', () => {
	test('half of the finger movement, capped', () => {
		expect(hataPullDistance(-20)).toBe(0);
		expect(hataPullDistance(100)).toBe(50);
		expect(hataPullDistance(1000)).toBe(HATA_PULL_MAX);
	});
});

describe('pull to refresh', () => {
	test('a long enough pull refreshes, holds while refreshing, then springs back', async () => {
		let finish: () => void = () => {};
		const refresh = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
		const { root, state } = mount({ refresh });
		await nextTick();
		root().dispatchEvent(touch('touchstart', 10, 100));
		root().dispatchEvent(touch('touchmove', 10, 100 + HATA_PULL_FIRE * 2 + 4));
		expect(state().dragging.value).toBe(true);
		root().dispatchEvent(touch('touchend'));
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(state().refreshing.value).toBe(true);
		expect(state().pull.value).toBe(HATA_PULL_HOLD);
		finish();
		await Promise.resolve(); await Promise.resolve();
		expect(state().refreshing.value).toBe(false);
		expect(state().pull.value).toBe(0);
	});

	test('a short pull does nothing', async () => {
		const refresh = vi.fn(async () => {});
		const { root, state } = mount({ refresh });
		await nextTick();
		root().dispatchEvent(touch('touchstart', 10, 100));
		root().dispatchEvent(touch('touchmove', 10, 150));
		root().dispatchEvent(touch('touchend'));
		expect(refresh).not.toHaveBeenCalled();
		expect(state().pull.value).toBe(0);
	});

	test('a sideways swipe (the carousel) is not a pull', async () => {
		const refresh = vi.fn(async () => {});
		const { root, state } = mount({ refresh });
		await nextTick();
		root().dispatchEvent(touch('touchstart', 100, 100));
		root().dispatchEvent(touch('touchmove', 200, 120));
		root().dispatchEvent(touch('touchmove', 200, 300));
		root().dispatchEvent(touch('touchend'));
		expect(refresh).not.toHaveBeenCalled();
		expect(state().pull.value).toBe(0);
	});

	test('does nothing while disabled or when the page is scrolled down', async () => {
		const refresh = vi.fn(async () => {});
		let enabled = false;
		const { root } = mount({ refresh, enabled: () => enabled });
		await nextTick();
		root().dispatchEvent(touch('touchstart', 10, 100));
		root().dispatchEvent(touch('touchmove', 10, 400));
		root().dispatchEvent(touch('touchend'));
		expect(refresh).not.toHaveBeenCalled();
		enabled = true;
		const scroller = window.document.body;
		const style = vi.spyOn(window, 'getComputedStyle').mockImplementation(el => ({ getPropertyValue: () => el === scroller ? 'auto' : 'visible' }) as unknown as CSSStyleDeclaration);
		Object.defineProperty(scroller, 'scrollTop', { value: 200, configurable: true });
		root().dispatchEvent(touch('touchstart', 10, 100));
		root().dispatchEvent(touch('touchmove', 10, 400));
		root().dispatchEvent(touch('touchend'));
		expect(refresh).not.toHaveBeenCalled();
		style.mockRestore();
		Object.defineProperty(scroller, 'scrollTop', { value: 0, configurable: true });
	});
});
