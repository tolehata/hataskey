/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { ConcrntCrosspostTarget } from '@/utility/concrnt/types.js';

// 旗鯖fork: modelValue を渡したとき（投稿フォームの同時投稿）は、その値だけを読み書きし、CTL の投稿欄の下書きは変えない。
vi.mock('@/os.js', () => ({ popup: vi.fn(), toast: vi.fn(), alert: vi.fn(), confirm: vi.fn() }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_, { slots, expose }) => { expose({ close: () => {} }); return () => h('div', slots.default?.({ type: 'popup', maxHeight: 600 })); } }) };
});
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ settings: { profile: 'main' }, profiles: [{ id: 'main', name: '旗茶', visibility: 'public' }, { id: 'club', name: '部', visibility: 'public' }] }),
		runConcrntAction: (action: (client: unknown) => Promise<unknown>) => action({ getTimelineInfo: async () => ({ name: '写真部', restricted: false }) }),
	};
});

const Picker = (await import('./ConcrntDestinationPicker.vue')).default;
const composer = await import('@/utility/concrnt/composer.js');
const roots: HTMLElement[] = [];
afterEach(() => { roots.splice(0).forEach(root => root.remove()); composer.resetConcrntDestinations(); });

function mount(props: Record<string, unknown>): HTMLElement {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	roots.push(root);
	createApp(defineComponent({ render: () => h(Picker, props) })).mount(root);
	return root;
}

describe('ConcrntDestinationPicker with modelValue', () => {
	test('toggling home, profile and a timeline emits the new value and leaves the CTL draft alone', async () => {
		const model: ConcrntCrosspostTarget = { profile: 'main', postHome: true, destinations: ['cckv://x/t1'] };
		const updates: ConcrntCrosspostTarget[] = [];
		const root = mount({ modelValue: model, 'onUpdate:modelValue': (value: ConcrntCrosspostTarget) => updates.push(value) });
		await nextTick();
		const rows = [...root.querySelectorAll<HTMLElement>('button[role="radio"], button[role="checkbox"]')];
		rows.find(row => row.getAttribute('role') === 'radio' && row.textContent!.includes('club'))!.click();
		rows.find(row => row.getAttribute('role') === 'checkbox' && row.textContent!.includes('自分のホーム'))!.click();
		rows.find(row => row.getAttribute('role') === 'checkbox' && !row.textContent!.includes('自分のホーム'))!.click();
		expect(updates).toEqual([
			{ profile: 'club', postHome: true, destinations: ['cckv://x/t1'] },
			{ profile: 'main', postHome: false, destinations: ['cckv://x/t1'] },
			{ profile: 'main', postHome: true, destinations: [] },
		]);
		expect(composer.concrntDraft).toMatchObject({ profile: null, postHome: null, destinations: null });
	});

	test('without modelValue it still edits the CTL draft', async () => {
		const root = mount({});
		await nextTick();
		root.querySelector<HTMLElement>('button[role="checkbox"]')!.click();
		expect(composer.concrntDraft.postHome).toBe(false);
	});

	test('the reset-to-list button is only for the CTL draft', async () => {
		composer.concrntDraft.postHome = false;
		const withModel = mount({ modelValue: { profile: 'main', postHome: true, destinations: [] } });
		await nextTick();
		expect(withModel.textContent).not.toContain('リストの既定に戻す');
		expect(mount({}).textContent).toContain('リストの既定に戻す');
	});
});
