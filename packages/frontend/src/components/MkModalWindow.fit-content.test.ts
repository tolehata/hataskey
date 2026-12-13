/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 窓の高さを中身に合わせる fitContent（コンカレの新しいリストの窓で、下が大きく空いていた。V2）。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';

const modal = vi.hoisted(() => ({ type: 'dialog' as 'dialog' | 'drawer' }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent: define } = await import('vue');
	return { default: define({ setup: (_, { slots, expose }) => {
		expose({ close: () => {} });
		return () => slots.default?.({ type: modal.type });
	} }) };
});
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('button', slots.default?.()) }) }));

import MkModalWindow from './MkModalWindow.vue';

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); modal.type = 'dialog'; });

async function mountWindow(props: Record<string, unknown>) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(MkModalWindow, props, { default: () => h('p', '中身'), footer: () => h('span', '下') }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await nextTick();
	const root = target.firstElementChild as HTMLElement;
	const style = (name: string) => (root.getAttribute('style') ?? '').split(';').map(item => item.trim()).find(item => item.startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? '';
	return { root, style };
}

describe('MkModalWindow の fitContent', () => {
	test('既定では今どおり高さを決める', async () => {
		const { root, style } = await mountWindow({ width: 560, height: 760 });
		// happy-dom は height の min() を捨てるので、高さの式は元の字で見る。
		expect(readFileSync(resolve(process.cwd(), 'src/components/MkModalWindow.vue'), 'utf8')).toContain("height: type === 'drawer' || fitContent ? '' : `min(${height}px, 100%)`");
		expect(style('max-height')).toBe('');
		expect(root.className).not.toMatch(/fit/);
	});

	test('fitContent なら高さを中身に任せ、height は上限にする', async () => {
		const { root, style } = await mountWindow({ width: 560, height: 760, fitContent: true });
		expect(style('height')).toBe('');
		expect(style('max-height')).toBe('min(760px, 100%)');
		expect(root.className).toMatch(/fit/);
	});

	test('引き出し（スマートフォン）の形では fitContent を使わない', async () => {
		modal.type = 'drawer';
		const { root, style } = await mountWindow({ width: 560, height: 760, fitContent: true });
		expect(style('height')).toBe('');
		expect(style('max-height')).toBe('');
		expect(root.className).not.toMatch(/fit/);
	});

	test('fitContent の中身の枠は、中身の高さで伸び縮みする（container-type: size のままだと高さが 0 になる）', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/components/MkModalWindow.vue'), 'utf8');
		const fit = source.slice(source.indexOf('.fit {'));
		expect(fit).toMatch(/\.body\s*\{[^}]*flex:\s*0 1 auto;[^}]*container-type:\s*normal;/);
	});
});
