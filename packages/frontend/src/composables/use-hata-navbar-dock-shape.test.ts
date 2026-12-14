/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import type { Ref } from 'vue';
import { useHataNavbarDockShape } from './use-hata-navbar-dock-shape.js';
import { hataNavbarDockPath } from '@/utility/hata-navbar-dock-shape.js';

// happy-dom は大きさを測らないので、offsetWidth・offsetHeight は手で決め、ResizeObserver は手で呼ぶ偽物にする
let size = { width: 300, height: 56 };
const observers: FakeObserver[] = [];

class FakeObserver {
	targets = new Set<Element>();
	disconnected = 0;
	constructor(private callback: () => void) { observers.push(this); }
	observe(element: Element) { this.targets.add(element); }
	disconnect() { this.targets.clear(); this.disconnected++; }
	fire() { if (this.targets.size > 0) this.callback(); }
}

function fireAll() { for (const observer of observers) observer.fire(); }

function mount(enabled: Ref<boolean>) {
	const target = ref<HTMLElement | null>(null);
	let path!: Readonly<Ref<string>>;
	const app = createApp(defineComponent({
		setup() {
			path = useHataNavbarDockShape(target, enabled);
			return () => h('div', { ref: target });
		},
	}));
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app.mount(root);
	return { path: () => path.value, target, unmount: () => { app.unmount(); root.remove(); } };
}

beforeEach(() => {
	size = { width: 300, height: 56 };
	observers.length = 0;
	vi.stubGlobal('ResizeObserver', FakeObserver);
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => size.width);
	vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size.height);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('useHataNavbarDockShape', () => {
	test('gives the path only while enabled and follows resizes', async () => {
		const enabled = ref(false);
		const view = mount(enabled);
		await nextTick();
		expect(view.path()).toBe('');

		enabled.value = true; await nextTick();
		expect(view.path()).toBe(hataNavbarDockPath(300, 56));

		size = { width: 320, height: 56 }; fireAll();
		expect(view.path()).toBe(hataNavbarDockPath(320, 56));

		enabled.value = false; await nextTick();
		expect(view.path()).toBe('');
		size = { width: 340, height: 56 }; fireAll();
		expect(view.path()).toBe('');
		view.unmount();
	});

	test('drops the bite while the room is too tall and brings it back when it shrinks', async () => {
		const view = mount(ref(true));
		await nextTick();
		size = { width: 360, height: 300 }; fireAll();
		expect(view.path()).toBe('');
		size = { width: 300, height: 56 }; fireAll();
		expect(view.path()).toBe(hataNavbarDockPath(300, 56));
		view.unmount();
	});

	test('measures once without ResizeObserver', async () => {
		vi.stubGlobal('ResizeObserver', undefined);
		const view = mount(ref(true));
		await nextTick();
		expect(view.path()).toBe(hataNavbarDockPath(300, 56));
		view.unmount();
	});

	test('disconnects on unmount', async () => {
		const view = mount(ref(true));
		await nextTick();
		const observer = observers.at(-1)!;
		expect(observer.targets.size).toBe(1);
		view.unmount();
		expect(observer.disconnected).toBeGreaterThan(0);
		expect(observer.targets.size).toBe(0);
	});
});
