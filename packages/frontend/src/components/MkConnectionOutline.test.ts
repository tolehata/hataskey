/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'vue';
import MkConnectionOutline from './MkConnectionOutline.vue';
import { connectionStatus } from '@/utility/connection-status.js';

vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: { animation: true, serverDisconnectedBehavior: 'quiet' }, r: { animation: ref(true), serverDisconnectedBehavior: ref('quiet') } } };
});
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true } } }));

let app: App | undefined;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	vi.stubGlobal('ResizeObserver', class {
		observe() {}
		disconnect() {}
	});
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	connectionStatus.reset();
	window.document.body.innerHTML = '';
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function target(width = 360, height = 120) {
	const element = window.document.createElement('div');
	window.document.body.append(element);
	Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => width });
	Object.defineProperty(element, 'offsetHeight', { configurable: true, get: () => height });
	return element;
}

async function mount(element: HTMLElement, props: Record<string, unknown> = {}) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(MkConnectionOutline, { target: element, ...props }) });
	app.mount(root);
	await nextTick();
	await nextTick();
	return () => element.querySelector<SVGSVGElement>('svg[data-connection-outline]');
}

async function goDown() {
	connectionStatus.disconnected();
	vi.advanceTimersByTime(10_000);
	await nextTick();
}

describe('MkConnectionOutline', () => {
	it('draws a rounded rect inside the target', async () => {
		const svg = await mount(target(), { radius: 24 });
		const rect = svg()?.querySelector('rect');
		expect(svg()?.getAttribute('aria-hidden')).toBe('true');
		expect(rect?.getAttribute('x')).toBe('0.75');
		expect(rect?.getAttribute('y')).toBe('0.75');
		expect(rect?.getAttribute('width')).toBe('358.5');
		expect(rect?.getAttribute('height')).toBe('118.5');
		expect(rect?.getAttribute('rx')).toBe('24');
	});

	it('reads data-connection-radius when no radius is given', async () => {
		const element = target();
		element.dataset.connectionRadius = '26';
		const svg = await mount(element);
		expect(svg()?.querySelector('rect')?.getAttribute('rx')).toBe('26');
	});

	it('clamps the radius to half the height', async () => {
		const svg = await mount(target(360, 40), { radius: 999 });
		expect(svg()?.querySelector('rect')?.getAttribute('rx')).toBe('19.25');
	});

	it('marks the phase and hides when idle', async () => {
		const svg = await mount(target(), { radius: 24 });
		expect(svg()?.dataset.phase).toBe('idle');
		await goDown();
		expect(svg()?.dataset.phase).toBe('down');
		connectionStatus.dismiss();
		await nextTick();
		expect(svg()?.dataset.phase).toBe('dismissed');
		connectionStatus.connected();
		await nextTick();
		expect(svg()?.dataset.phase).toBe('back');
		vi.advanceTimersByTime(1_700);
		await nextTick();
		expect(svg()?.dataset.phase).toBe('leaving');
		vi.advanceTimersByTime(800);
		await nextTick();
		expect(svg()?.dataset.phase).toBe('idle');
	});

	it('hides while suspended', async () => {
		const svg = await mount(target(), { radius: 24, suspended: true });
		expect(svg()?.dataset.suspended).toBe('true');
	});

	it('shows the remnant only when the strip is closed', async () => {
		const svg = await mount(target(), { remnant: true });
		await goDown();
		expect(svg()?.dataset.phase).toBe('idle');
		connectionStatus.dismiss();
		await nextTick();
		expect(svg()?.dataset.phase).toBe('dismissed');
	});

	it('grows by inset', async () => {
		const svg = await mount(target(), { radius: 24, inset: 3 });
		expect(svg()?.style.width).toBe('366px');
		expect(svg()?.style.inset).toBe('-3px');
	});

	it('anchors a static target and restores it', async () => {
		const element = target();
		await mount(element, { radius: 24 });
		expect(element.style.position).toBe('relative');
		app?.unmount();
		app = undefined;
		expect(element.style.position).toBe('');
	});

	// 枠線のある置き場（通知ページのカプセル・リロードの丸）では、絶対配置の基準が枠線の内側になる。大きさも枠線の内側で測る
	it('draws inside the border of a bordered target', async () => {
		const element = target(360, 48);
		Object.defineProperty(element, 'clientWidth', { configurable: true, get: () => 358 });
		Object.defineProperty(element, 'clientHeight', { configurable: true, get: () => 46 });
		const svg = await mount(element, { radius: 23 });
		expect(svg()?.style.width).toBe('358px');
		expect(svg()?.querySelector('rect')?.getAttribute('width')).toBe('356.5');
		expect(svg()?.querySelector('rect')?.getAttribute('height')).toBe('44.5');
		expect(svg()?.querySelector('rect')?.getAttribute('rx')).toBe('22.25');
	});
});
