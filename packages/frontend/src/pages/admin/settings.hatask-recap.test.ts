/* SPDX-FileCopyrightText: Tolehata and hatasaba-project */
/* SPDX-License-Identifier: AGPL-3.0-only */
/* eslint-disable vue/one-component-per-file, vue/require-prop-types -- 欄とボタンの軽い代役で、設定の形を確かめる。 */
import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HataskRecapSettings from './settings.hatask-recap.vue';
import type { App } from 'vue';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({
	props: ['disabled'],
	setup: (props, { slots }) => () => h('button', { disabled: props.disabled }, slots.default?.()),
}) }));
vi.mock('@/components/MkInput.vue', () => ({ default: defineComponent({
	props: ['type', 'modelValue', 'disabled'], emits: ['update:modelValue'],
	setup: (props, { slots, emit }) => () => h('label', [slots.label?.(), slots.caption?.(), h('input', {
		type: props.type, value: props.modelValue, disabled: props.disabled,
		onInput: (event: Event) => { const input = event.target as HTMLInputElement; emit('update:modelValue', props.type === 'number' ? input.valueAsNumber : input.value); },
	})]),
}) }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const messages = new Proxy({}, { get: (_, key) => String(key) });
	return { i18n: { ts: { somethingHappened: 'somethingHappened', _hata: { _admin: { _hataskRecap: messages } } } } };
})().i18n));

const show = 'admin/hatask/recap/show';
const update = 'admin/hatask/recap/update';
const saved = { startsAt: '2026-12-14T15:00:00.000Z', endsAt: '2027-01-15T15:00:00.000Z', year: 2026 };
const mounts: { app: App; element: HTMLDivElement }[] = [];

async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

async function mountSettings() {
	const app = createApp({ render: () => h(HataskRecapSettings) });
	const element = window.document.createElement('div');
	window.document.body.append(element);
	app.mount(element);
	mounts.push({ app, element });
	await settle();
	return element;
}

const year = (el: HTMLElement) => el.querySelector<HTMLInputElement>('input[type="number"]')!;
const times = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')];
const button = (el: HTMLElement, label: string) => [...el.querySelectorAll('button')].find(b => b.textContent === label)!;

async function edit(input: HTMLInputElement, value: string | number) {
	input.value = String(value);
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await settle();
}

async function click(el: HTMLElement, label: string) { button(el, label).click(); await settle(); }

beforeEach(() => { vi.useFakeTimers(); api.mockReset(); });
afterEach(() => { for (const { app, element } of mounts.splice(0)) { app.unmount(); element.remove(); } vi.useRealTimers(); });

describe('admin hatask recap settings', () => {
	it('設定が無ければ、年は今の Asia/Tokyo の年', async () => {
		vi.setSystemTime(new Date('2026-12-31T15:30:00.000Z'));
		api.mockResolvedValueOnce({ startsAt: null, endsAt: null, year: null });
		const el = await mountSettings();
		expect(api).toHaveBeenCalledExactlyOnceWith(show, {});
		expect(year(el).value).toBe('2027');
		expect(times(el).map(input => input.value)).toEqual(['', '']);
		expect(button(el, 'save').disabled).toBe(true); // 始まりと終わりが空
	});

	it('保存は ISO の字と年を送り、消すは 3 つとも null', async () => {
		vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
		api.mockResolvedValueOnce(saved);
		const el = await mountSettings();
		await edit(year(el), 2027);
		api.mockResolvedValueOnce(saved);
		await click(el, 'save');
		expect(api).toHaveBeenLastCalledWith(update, { ...saved, year: 2027 });
		expect(el.textContent).toContain('saved');
		api.mockResolvedValueOnce({ startsAt: null, endsAt: null, year: null });
		await click(el, 'clear');
		expect(api).toHaveBeenLastCalledWith(update, { startsAt: null, endsAt: null, year: null });
	});

	it('読んだままの値では保存を押せず、保存したあとに欄を変えると「保存しました」が消える', async () => {
		vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
		api.mockResolvedValueOnce(saved);
		const el = await mountSettings();
		expect(button(el, 'save').disabled).toBe(true); // 読んだまま
		await edit(year(el), 2027);
		expect(button(el, 'save').disabled).toBe(false);
		api.mockResolvedValueOnce(saved);
		await click(el, 'save');
		expect(el.textContent).toContain('saved');
		expect(button(el, 'save').disabled).toBe(true); // 保存した値が元になる
		await edit(year(el), 2028);
		expect(el.querySelector('[data-saved]')).toBeNull();
		expect(button(el, 'save').disabled).toBe(false);
	});

	it('年が 2000〜2100 の外か空なら、保存を押せない', async () => {
		vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
		api.mockResolvedValueOnce(saved);
		const el = await mountSettings();
		for (const bad of ['1999', '2101', '', '2026.5']) {
			await edit(year(el), bad);
			expect([bad, button(el, 'save').disabled]).toEqual([bad, true]);
		}
		await edit(year(el), 2027);
		expect(button(el, 'save').disabled).toBe(false);
		await edit(times(el)[0]!, '');
		expect(button(el, 'save').disabled).toBe(true);
	});

	it('正しくない設定は invalid を出し、ほかの失敗は一般の知らせを出す', async () => {
		vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
		api.mockResolvedValueOnce(saved).mockRejectedValueOnce({ id: '7cc3fb93-3d18-415d-a680-ba2e5f7bdf15' });
		const el = await mountSettings();
		await edit(year(el), 2027);
		await click(el, 'save');
		expect(el.querySelector('[role="alert"]')?.textContent).toBe('invalid');
		expect(year(el).value).toBe('2027'); // 入力は残す
		api.mockRejectedValueOnce(new Error('offline'));
		await click(el, 'save');
		expect(el.querySelector('[role="alert"]')?.textContent).toBe('somethingHappened');
	});

	it('読めなかったら loadFailed を出す', async () => {
		api.mockRejectedValueOnce(new Error('offline'));
		const el = await mountSettings();
		expect(el.querySelector('[role="alert"]')?.textContent).toBe('loadFailed');
	});
});
