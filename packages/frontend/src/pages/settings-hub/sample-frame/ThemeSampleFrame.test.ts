/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import type { HataTheme } from '@/theme/hata-theme.js';

const counts = vi.hoisted(() => ({ mounted: 0, unmounted: 0 }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('./scenes/index.js', async () => {
	const { defineComponent: dc, h: hh, onMounted: om, onUnmounted: ou } = await import('vue');
	const Scene = dc({ props: { device: String }, setup(p) { om(() => { counts.mounted++; }); ou(() => { counts.unmounted++; }); return () => hh('p', { class: 'scene', 'data-device': p.device }, 'scene'); } });
	return {
		SAMPLE_SCENE_IDS: ['timeline', 'misskey', 'hatask'],
		SAMPLE_SIZES: { pc: { w: 1000, h: 640 }, phone: { w: 375, h: 720 } },
		sampleScenes: { timeline: async () => Scene, misskey: async () => Scene, hatask: async () => Scene },
	};
});

const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');
const { default: ThemeSampleFrame } = await import('./ThemeSampleFrame.vue');

// happy-dom は iframe の中身を読み込まないので、別の文書を iframe の中身として渡す
let frameDoc: Document;
beforeEach(() => {
	counts.mounted = 0;
	counts.unmounted = 0;
	frameDoc = window.document.implementation.createHTMLDocument('');
	vi.spyOn(HTMLIFrameElement.prototype, 'contentDocument', 'get').mockImplementation(() => frameDoc);
	window.document.documentElement.removeAttribute('style');
});
afterEach(() => { vi.restoreAllMocks(); });

const sakura = hataBuiltinTheme('sakura');
const night = hataBuiltinTheme('night');

const flushPromises = async () => {
	for (let i = 0; i < 5; i++) {
		await new Promise(r => window.setTimeout(r, 0));
		await nextTick();
	}
};

async function open(theme: HataTheme = sakura) {
	const state = reactive({ scene: 'timeline', device: 'pc', theme, selected: null as string | null, readonly: false });
	const picks: string[] = [];
	const root = window.document.createElement('div');
	window.document.body.appendChild(root);
	const app = createApp({ render: () => h(ThemeSampleFrame, { ...state, onPick: (k: string) => picks.push(k) } as never) });
	app.mount(root);
	await flushPromises();
	return {
		async setProps(p: Partial<typeof state>) {
			Object.assign(state, p);
			await flushPromises();
		},
		unmount() {
			app.unmount();
			root.remove();
		},
		frame: () => root.querySelector('iframe')!,
		pad: () => root.querySelector<HTMLElement>('[data-sample-pick]'),
		picks,
	};
}

describe('ThemeSampleFrame', () => {
	test('writes theme variables only inside the frame', async () => {
		const w = await open();
		const inner = frameDoc.documentElement.style;
		expect(inner.getPropertyValue('--MI_THEME-accent')).not.toBe('');
		expect(inner.getPropertyValue('--hl-accent')).not.toBe('');
		expect(frameDoc.documentElement.dataset.colorScheme).toBe('light');
		expect(window.document.documentElement.style.getPropertyValue('--MI_THEME-accent')).toBe('');
		expect(window.document.documentElement.style.getPropertyValue('--hl-accent')).toBe('');
		expect(frameDoc.body.querySelector('.scene')).not.toBeNull();
		w.unmount();
	});

	test('changing the theme does not remount', async () => {
		const w = await open();
		const before = frameDoc.documentElement.style.getPropertyValue('--hl-bg');
		await w.setProps({ theme: night });
		await flushPromises();
		expect(counts.mounted).toBe(1);
		expect(frameDoc.documentElement.style.getPropertyValue('--hl-bg')).not.toBe(before);
		expect(frameDoc.documentElement.dataset.colorScheme).toBe('dark');
		w.unmount();
	});

	test('changing the device remounts the scene', async () => {
		const w = await open();
		await w.setProps({ device: 'phone' });
		await flushPromises();
		expect(counts.mounted).toBe(2);
		expect(counts.unmounted).toBe(1);
		expect(frameDoc.body.querySelector('.scene')?.getAttribute('data-device')).toBe('phone');
		w.unmount();
	});

	test('copies parent styles', async () => {
		const style = window.document.createElement('style');
		style.textContent = '.a { color: red; }';
		window.document.head.appendChild(style);
		const w = await open();
		expect([...frameDoc.head.querySelectorAll('style')].some(s => s.textContent === '.a { color: red; }')).toBe(true);
		const later = window.document.createElement('style');
		later.textContent = '.b { color: blue; }';
		window.document.head.appendChild(later);
		await new Promise(r => window.setTimeout(r, 0));
		expect([...frameDoc.head.querySelectorAll('style')].some(s => s.textContent === '.b { color: blue; }')).toBe(true);
		style.remove();
		later.remove();
		w.unmount();
	});

	test('unmounts with the frame', async () => {
		const w = await open();
		w.unmount();
		expect(counts.unmounted).toBe(1);
		expect(frameDoc.body.querySelector('.scene')).toBeNull();
	});

	test('pressing a sample emits pick and never navigates', async () => {
		const w = await open();
		const p = frameDoc.body.querySelector<HTMLElement>('.scene')!;
		p.style.color = sakura.hataLook.tokens.text;
		frameDoc.elementFromPoint = () => p;
		const href = window.location.href;
		w.pad()!.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
		await flushPromises();
		expect(w.picks).toEqual(['text']);
		expect(window.location.href).toBe(href);
		// 押した所を調べたあとは、枠をまた触れない形に戻す
		expect(w.frame().hasAttribute('inert')).toBe(true);
		w.unmount();
	});

	test('a read-only sample does not pick', async () => {
		const w = await open();
		await w.setProps({ readonly: true });
		expect(w.pad()).toBeNull();
		w.unmount();
	});

	test('the uses of the chosen color are outlined once', async () => {
		const w = await open();
		const p = frameDoc.body.querySelector<HTMLElement>('.scene')!;
		p.style.color = sakura.hataLook.tokens.text;
		await w.setProps({ selected: 'text' });
		expect(p.hasAttribute('data-theme-sample-hit')).toBe(true);
		await new Promise(r => window.setTimeout(r, 1000));
		expect(p.hasAttribute('data-theme-sample-hit')).toBe(false);
		w.unmount();
	});

	test('the frame cannot be focused or read', async () => {
		const w = await open();
		const f = w.frame();
		expect(f.getAttribute('aria-hidden')).toBe('true');
		expect(f.getAttribute('tabindex')).toBe('-1');
		expect(f.hasAttribute('inert')).toBe(true);
		w.unmount();
	});
});
