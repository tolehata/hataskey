/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/* eslint-disable vue/one-component-per-file, vue/require-prop-types -- ページのタブと状態だけを見るための軽い代わりの部品。 */

import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { RouteDef } from '@/lib/nirax.js';
import { Nirax } from '@/lib/nirax.js';

const { panel } = vi.hoisted(() => ({
	panel: async (name: string) => {
		const { defineComponent: define, h: create, ref: state } = await import('vue');
		return { default: define({
			emits: ['update:dirty'],
			setup: (_, { emit }) => {
				const text = state('');
				return () => create('div', [create('input', {
					'data-field': name,
					value: text.value,
					onInput: (event: Event) => { text.value = (event.target as HTMLInputElement).value; emit('update:dirty', text.value !== ''); },
				})]);
			},
		}) };
	},
}));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: null, iAmAdmin: true, iAmModerator: true }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false }, r: { animation: { value: false } } } }));
// ルートの定義を読み込んだときに、最初の画面の部品まで連れて読み込まないようにする。
vi.mock('@/pages/timeline.vue', () => ({ default: {} }));
vi.mock('@/pages/_loading_.vue', () => ({ default: {} }));
vi.mock('@/pages/_error_.vue', () => ({ default: {} }));
vi.mock('./hatagoes-carousel.vue', () => panel('home'));
vi.mock('./hatask-apps-carousel.vue', () => panel('apps'));
vi.mock('./ui-c-highlight.vue', () => panel('ui-c'));
import Page from './carousel-highlight.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function mount(tab?: string) {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(Page, { tab });
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	app.component('SearchMarker', defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }));
	app.mount(container);
	cleanup = () => { app.unmount(); container.remove(); };
	await nextTick();
	return container;
}

const titles = (root: Element) => [...root.querySelectorAll('nav button')].map(el => el.textContent?.trim());
const shown = (root: Element) => [...root.querySelectorAll<HTMLElement>('[data-panel]')].filter(el => el.style.display !== 'none').map(el => el.dataset.panel);
const field = (root: Element, name: string) => root.querySelector<HTMLInputElement>(`[data-field="${name}"]`);

async function open(root: Element, index: number) { root.querySelectorAll<HTMLButtonElement>('nav button')[index].click(); await nextTick(); }

async function type(el: HTMLInputElement, value: string) { el.value = value; el.dispatchEvent(new Event('input')); await nextTick(); }

describe('コンパネの「カルーセルとハイライト」', () => {
	test.each([[undefined, 'home'], ['home', 'home'], ['apps', 'apps'], ['ui-c', 'ui-c'], ['unknown', 'home']])('tab=%s で %s のタブを開き、ほかのタブはまだ読み込まない', async (tab, expected) => {
		const root = await mount(tab);
		expect(titles(root)).toEqual(['Hatask ホーム', 'Apps', 'UI C ハイライト']);
		expect(shown(root)).toEqual([expected]);
		expect(root.querySelectorAll('[data-panel]')).toHaveLength(1);
	});

	test('タブを切り替えても編集中の内容を残し、未保存のタブだけに印を付ける', async () => {
		const root = await mount();
		await type(field(root, 'home')!, '編集中');
		expect(titles(root)).toEqual(['Hatask ホーム（未保存）', 'Apps', 'UI C ハイライト']);
		await open(root, 2);
		expect(shown(root)).toEqual(['ui-c']);
		await type(field(root, 'ui-c')!, '案内');
		expect(titles(root)).toEqual(['Hatask ホーム（未保存）', 'Apps', 'UI C ハイライト（未保存）']);
		await open(root, 0);
		expect(shown(root)).toEqual(['home']);
		expect(field(root, 'home')!.value).toBe('編集中');
		await type(field(root, 'home')!, '');
		expect(titles(root)[0]).toBe('Hatask ホーム');
	});

	test('以前の3つの URL は、query が付いていても該当するタブを開く', async () => {
		const { ROUTE_DEF } = await import('@/router.definition.js');
		for (const [from, tab] of [['hatagoes-carousel', 'home'], ['hatask-apps-carousel', 'apps'], ['ui-c-highlight', 'ui-c']]) {
			const router = new Nirax(ROUTE_DEF as unknown as RouteDef[], `/admin/${from}?a=1`, true, defineComponent({}));
			router.init();
			expect(router.getCurrentFullPath()).toBe(`/admin/carousel-highlight?tab=${tab}`);
			expect(router.current.child?.route.name).toBe('carousel-highlight');
			expect(router.current.child?.props.get('tab')).toBe(tab);
		}
	});
});
