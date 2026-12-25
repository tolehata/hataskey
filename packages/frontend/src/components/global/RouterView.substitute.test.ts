/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import RouterView from './RouterView.vue';
import type { Router } from '@/router.js';

vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false, smoothTransitionAnimations: false, numberOfPageCache: 3 } } }));
vi.mock('@/pages/_loading_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/router.js', () => ({}));

let unmount: (() => void) | null = null;
afterEach(() => { unmount?.(); unmount = null; });

function setup(substituteHome: boolean) {
	const started: string[] = [];
	const page = (name: string) => defineComponent({ setup() { started.push(name); return () => h('p', name); } });
	const routes = {
		home: { path: '/', name: 'index', component: page('timeline') },
		settings: { path: '/settings', name: 'settings', component: page('settings') },
	};
	const stub = page('stub');
	let route: keyof typeof routes = 'home';
	let onChange: (event: unknown) => void = () => {};
	const router = {
		get current() { return { route: routes[route], props: new Map() }; },
		getCurrentFullPath: () => routes[route].path,
		useListener: (_: string, listener: typeof onChange) => { onChange = listener; },
	} as unknown as Router;
	const root = window.document.createElement('div');
	const app = createApp({ render: () => h(RouterView, { router, substitute: substituteHome ? (r: { name?: string }) => r.name === 'index' ? stub : null : undefined }) });
	app.component('MkLoading', { render: () => null });
	app.mount(root);
	unmount = () => app.unmount();
	const go = async (to: keyof typeof routes) => {
		route = to;
		onChange({ resolved: { route: routes[to], props: new Map() } });
		await nextTick();
		await nextTick();
	};
	return { root, started, go };
}

test('代わりの部品がある route では、元のページを一度も動かさない', async () => {
	const { root, started, go } = setup(true);
	await nextTick();
	expect(root.textContent).toBe('stub');
	await go('settings');
	expect(root.textContent).toBe('settings');
	await go('home');
	expect(root.textContent).toBe('stub');
	expect(started).not.toContain('timeline');
});

test('指定が無ければ、今までどおり route の部品を出す', async () => {
	const { root } = setup(false);
	await nextTick();
	expect(root.textContent).toBe('timeline');
});

test('無印の UI は、トップの route を代わりの部品にする', () => {
	expect(readFileSync('src/ui/simple.vue', 'utf8')).toContain('<RouterView :substitute="homeRouteSubstitute"/>');
});
