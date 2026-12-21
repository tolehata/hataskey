// SPDX-License-Identifier: AGPL-3.0-only

import fs from 'node:fs';
import { createApp, h, nextTick, ref } from 'vue';
import { expect, test, vi } from 'vitest';
import type { SetupContext } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { Locale } from '../../../../locales/index.js';
import MkAiUsageButton from './MkAiUsageButton.vue';
import MkNotePreview from './MkNotePreview.vue';
import { alert } from '@/os.js';

vi.mock('@/i18n.js', async () => {
	const { I18n } = await import('@@/js/i18n.js');
	const yaml = await import('js-yaml');
	return { i18n: new I18n<Locale>(yaml.load(fs.readFileSync('../../locales/ja-JP.yml', 'utf8')) as Locale) };
});
vi.mock('@/preferences.js', () => ({ prefer: { s: { hideAvatarsInNote: true } } }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/components/MkCwButton.vue', () => ({ default: () => null }));
const align = vi.hoisted(() => vi.fn());
vi.mock('@/components/MkModal.vue', () => ({ default: {
	props: { disableBgBlur: Boolean, transparentBg: Boolean },
	emits: ['click', 'closed', 'esc'],
	setup(props: { disableBgBlur: boolean; transparentBg: boolean }, { slots, expose, emit }: SetupContext) {
		expect(props.disableBgBlur).toBe(true);
		expect(props.transparentBg).toBe(true);
		expose({ align, close: () => emit('closed') });
		return () => h('div', slots.default?.({ type: 'popup', maxHeight: 210 }));
	},
} }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: (props: { modelValue: boolean }, { slots, emit }: SetupContext) =>
	h('button', { onClick: () => emit('update:modelValue', !props.modelValue) }, slots.label?.()) }));

test('⟨AI⟩から本文と画像を設定し、内外のプレビューとマークを確認できる', async () => {
	const usage = ref<Misskey.note.AiUsage | null>(null);
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const field = window.document.createElement('textarea');
	field.value = '読書会';
	field.selectionStart = 2;
	const files = [{ id: 'a', type: 'image/png', comment: '本' }] as Misskey.entities.DriveFile[];
	const localOnly = ref(false);
	const app = createApp({
		render: () => h('main', [
			h(MkAiUsageButton, { field, files, text: field.value, localOnly: localOnly.value, modelValue: usage.value, 'onUpdate:modelValue': v => { usage.value = v; } }),
			h(MkNotePreview, { files, text: field.value, aiUsage: usage.value, localOnly: localOnly.value, user: {} as Misskey.entities.User, useCw: false, cw: null }),
		]),
	});
	app.component('Mfm', (props: { text: string }) => h('span', props.text));
	app.component('MkAvatar', () => null);
	app.component('MkUserName', () => null);
	app.mount(host);
	try {
		const click = async (label: string, index = 0) => {
			const button = [...window.document.body.querySelectorAll('button')].filter(b => b.textContent === label)[index];
			button.click();
			await nextTick();
		};
		await click('⟨AI⟩');
		const panel = window.document.querySelector<HTMLElement>('[role=dialog]')!;
		expect(panel.style.maxHeight).toContain('210px');
		align.mockClear();
		window.dispatchEvent(new Event('resize'));
		field.dispatchEvent(new Event('scroll'));
		expect(align).toHaveBeenCalledOnce();
		host.dispatchEvent(new Event('scroll'));
		expect(align).toHaveBeenCalledTimes(2);
		await click('一部');
		await click('すべて', 1);
		await click('カーソル位置');
		expect(host.textContent?.match(/読書\n\[一部に生成AIを使用\]\n会/g)).toHaveLength(2);
		await click('Hataskey内でも追記する');
		const [here, away] = [...host.querySelectorAll('strong')].map(el => el.parentElement!.textContent!);
		expect(here).toContain('読書会');
		expect(here).not.toContain('生成AIを使用]');
		expect(away).toContain('読書\n[一部に生成AIを使用]\n会');
		expect(away).toContain('本\n[すべてに生成AIを使用]');
		await click('⟨AI⟩', 1);
		await vi.waitFor(() => expect(alert).toHaveBeenCalledWith(expect.objectContaining({ text: '本文　一部\n画像1　すべて' })));
		localOnly.value = true;
		await nextTick();
		expect(host.textContent).not.toContain('連合先');
		panel.querySelector('header button')!.dispatchEvent(new MouseEvent('click'));
		await nextTick();
		align.mockClear();
		window.dispatchEvent(new Event('resize'));
		expect(align).not.toHaveBeenCalled();
	} finally {
		app.unmount();
		host.remove();
	}
});
