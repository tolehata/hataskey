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

	// お気に入りの保存先の窓（フッターあり）を、スマートフォンでも中身の高さにする。
	test('fitDrawer を併せると、引き出し（スマートフォン）でも中身に高さを合わせる', async () => {
		modal.type = 'drawer';
		const { root, style } = await mountWindow({ width: 460, height: 520, fitContent: true, fitDrawer: true });
		expect(root.className).toMatch(/asDrawer/);
		expect(root.className).toMatch(/fit/);
		// 高さと上限は CSS（.fit.asDrawer）が決める。
		expect(style('height')).toBe('');
		expect(style('max-height')).toBe('');
		expect(fitBlock()).toMatch(/&\.asDrawer\s*\{[^}]*height:\s*auto;[^}]*max-height:\s*calc\(100dvh - max\(30px, env\(safe-area-inset-top\)\)\);/);
	});

	test('fit の引き出しでフッターがあるとき、下の安全域を本文には入れない（中身とフッターの間が空く）', () => {
		expect(fitBlock()).toMatch(/&\.asDrawer\s*\{[^}]*\.body:not\(:last-child\)\s*\{[^}]*padding-bottom:\s*0;/);
	});

	test('fit の窓のフッターは縮めない（中身が上限を超えたら本文だけがスクロールする）', () => {
		expect(fitBlock()).toMatch(/\.footer\s*\{[^}]*flex-shrink:\s*0;/);
	});
});

// .fit { … } の中だけを取り出す（下に続く、fit でない窓の .footer などを拾わない）。
function fitBlock() {
	const source = readFileSync(resolve(process.cwd(), 'src/components/MkModalWindow.vue'), 'utf8');
	const start = source.indexOf('\n.fit {');
	expect(start).toBeGreaterThan(-1);
	return source.slice(start, source.indexOf('\n}\n', start));
}
