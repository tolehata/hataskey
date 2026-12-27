/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

const settings = vi.hoisted(() => ({ animation: true }));
vi.mock('@/preferences.js', () => ({ prefer: { s: settings } }));

import HataskNextDog from '@/components/hatask/HataskNextDog.vue';

let cleanup: (() => void) | undefined;
let reducedMotion = false;
beforeEach(() => {
	vi.useFakeTimers();
	reducedMotion = false;
	settings.animation = true;
	vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') ? reducedMotion : false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

function mount(props: Record<string, unknown> = {}) {
	const play = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HataskNextDog, { ...props, onPlay: play }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	const root = target.querySelector<HTMLElement>('[data-next-dog]')!;
	root.getBoundingClientRect = () => ({ left: 100, top: 200, width: 168, height: 44, right: 268, bottom: 244, x: 100, y: 200, toJSON: () => ({}) }) as DOMRect;
	return { root, play, target };
}

// 旗鯖fork(2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md): 犬の隠しゲームの入口
describe('Next Task の犬（隠しゲームの入口）', () => {
	test('playable でないと押しても何も起きない（play も吹き出しも出ない）', async () => {
		const { root, play, target } = mount();
		root.click();
		await nextTick();
		expect(play).not.toHaveBeenCalled();
		expect(target.textContent).not.toContain('また今度ね');
	});

	test('playable で動きを減らす設定なら「また今度ね」を 2 秒出し、play は出さない', async () => {
		settings.animation = false;
		const { root, play, target } = mount({ playable: true });
		root.click();
		await nextTick();
		expect(play).not.toHaveBeenCalled();
		expect(target.textContent).toContain('また今度ね（動きを減らす設定がオン）');
		vi.advanceTimersByTime(2000);
		await nextTick();
		expect(target.textContent).not.toContain('また今度ね');
	});

	test('OS の「視差効果を減らす」でも「また今度ね」', async () => {
		reducedMotion = true;
		const { root, play, target } = mount({ playable: true });
		root.click();
		await nextTick();
		expect(play).not.toHaveBeenCalled();
		expect(target.textContent).toContain('また今度ね');
	});

	test('画面の外にあるあいだは動きを止める', async () => {
		let notify: (entries: { isIntersecting: boolean }[]) => void = () => {};
		vi.stubGlobal('IntersectionObserver', class {
			constructor(callback: typeof notify) { notify = callback; }
			observe() {}
			disconnect() {}
		});
		const { root } = mount();
		await nextTick();
		expect(root.hasAttribute('data-offscreen')).toBe(false);
		notify([{ isIntersecting: false }]);
		await nextTick();
		expect(root.hasAttribute('data-offscreen')).toBe(true);
		notify([{ isIntersecting: true }]);
		await nextTick();
		expect(root.hasAttribute('data-offscreen')).toBe(false);
	});

	test('playable で遊べるなら、犬のまん中の位置で play を出す。見た目の読み上げは今のまま', async () => {
		const { root, play } = mount({ playable: true });
		expect(root.getAttribute('role')).toBe('img');
		expect(root.getAttribute('aria-label')).toBe('次の予定はありません');
		root.click();
		expect(play).toHaveBeenCalledWith({ x: 184, y: 222 });
	});
});
