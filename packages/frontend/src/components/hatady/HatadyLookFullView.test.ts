/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import HatadyLookFullView from '@/components/hatady/HatadyLookFullView.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

function mount() {
	const overlay = window.document.createElement('div');
	const target = window.document.createElement('div');
	window.document.body.append(overlay, target);
	const back = vi.fn();
	let actions: HTMLElement | null = null;
	const app = createApp({ render: () => h(HatadyLookFullView, { target: overlay, title: 'じぶん', onBack: back }, { default: (slot: { actionsTarget: HTMLElement | null }) => { actions = slot.actionsTarget; return h('p', { 'data-body': '' }, '中身'); } }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); overlay.remove(); };
	return { overlay, back, actions: () => actions };
}

// 旗鯖fork(2026-11-27 段階8g): スマホの じぶん・管理 は画面全体に開く（キャンバス HatadyMobile の me.open。← 戻る・題名・右の置き場）
describe('スマホの Hatady の画面全体の面', () => {
	test('シェルの重ねる面に、← 戻る・題名・中身を出す。中身には見出しの右の置き場を渡す', async () => {
		const { overlay, actions } = mount();
		await nextTick();
		await nextTick();
		const dialog = overlay.querySelector<HTMLElement>('section[role="dialog"]')!;
		expect(dialog.getAttribute('aria-modal')).toBe('true');
		expect(dialog.querySelector('h1')?.textContent).toBe('じぶん');
		expect(window.document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('じぶん');
		expect(dialog.querySelector('button[aria-label="戻る"]')).not.toBeNull();
		expect(dialog.querySelector('[data-body]')?.textContent).toBe('中身');
		expect(actions()).not.toBeNull();
		expect(dialog.contains(actions())).toBe(true);
	});

	test('← を押すか Esc で戻る（知らせる）。開いたら ← にフォーカス', async () => {
		const { overlay, back } = mount();
		await nextTick();
		await nextTick();
		const backButton = overlay.querySelector<HTMLButtonElement>('button[aria-label="戻る"]')!;
		expect(window.document.activeElement).toBe(backButton);
		backButton.click();
		expect(back).toHaveBeenCalledTimes(1);
		overlay.querySelector('section')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(back).toHaveBeenCalledTimes(2);
	});
});
