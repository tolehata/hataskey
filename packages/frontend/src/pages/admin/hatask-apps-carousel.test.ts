/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: Hatask 統合の段階④。コントロールパネル「Apps のカルーセル」。
import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import AppsCarouselAdmin from './hatask-apps-carousel.vue';

const { api, alert, confirm } = vi.hoisted(() => ({ api: vi.fn(), alert: vi.fn(async () => ({})), confirm: vi.fn(async () => ({ canceled: false })) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ alert, confirm }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/hatagoes/HatagoesAppsCarousel.vue', () => ({ default: defineComponent({ props: ['slides'], setup: props => () => h('div', { 'data-preview': (props.slides as { app: string }[]).map(slide => slide.app).join(',') }) }) }));
vi.mock('@/components/MkInput.vue', () => ({ default: defineComponent({
	inheritAttrs: false, props: ['modelValue', 'type'], emits: ['update:modelValue'],
	setup: (props, { emit, attrs }) => () => h('input', { ...attrs, type: props.type ?? 'text', value: props.modelValue, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) }),
}) }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: defineComponent({
	inheritAttrs: false, props: ['modelValue'], emits: ['update:modelValue'],
	setup: (props, { emit, attrs }) => () => h('textarea', { ...attrs, value: props.modelValue, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLTextAreaElement).value) }),
}) }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: defineComponent({
	inheritAttrs: false, props: ['modelValue'], emits: ['update:modelValue'],
	setup: (props, { emit, attrs, slots }) => () => h('label', attrs, [h('input', { type: 'checkbox', checked: props.modelValue, onChange: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).checked) }), slots.label?.()]),
}) }));
vi.mock('@/components/MkSelect.vue', () => ({ default: defineComponent({
	inheritAttrs: false, props: ['modelValue', 'items'], emits: ['update:modelValue'],
	setup: (props, { emit, attrs }) => () => h('select', { ...attrs, value: props.modelValue, onChange: (event: Event) => emit('update:modelValue', (event.target as HTMLSelectElement).value) },
		(props.items as { value: string; label: string }[]).map(item => h('option', { value: item.value }, item.label))),
}) }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({
	inheritAttrs: false, props: { disabled: Boolean }, emits: ['click'],
	setup: (props, { emit, attrs, slots }) => () => h('button', { ...attrs, type: 'button', disabled: props.disabled, onClick: (event: MouseEvent) => emit('click', event) }, slots.default?.()),
}) }));

function stored() {
	return {
		settings: { auto: true, loop: true, arrows: true, dots: true, pauseHover: true, interval: 8, transition: 'slide' },
		greeting: { bg: 'tree', image: null, color: '#22304A', pos: 'left', blur: 14, mascot: true },
		slides: [{ id: 'info', on: true, kind: 'info', kicker: 'INFORMATION', title: 'メンテナンスします。', button: '', link: '', bg: 'solid', image: null, color: '#22304A', pos: 'left', blur: 0, start: null, end: null, audience: 'all' }],
		apps: [{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん、みんなのレシピから。', color: 'green', shape: 'circle' }],
		support: { visible: false, community: [], showStatus: true, benefitsButton: true },
	};
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });
beforeEach(() => {
	api.mockReset();
	alert.mockClear();
	api.mockImplementation(async (endpoint: string, params: { config?: unknown }) => endpoint === 'admin/hatagoes/carousel/update' ? params.config : stored());
});

async function settle() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

async function mount() {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(AppsCarouselAdmin);
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	app.component('MkLoading', defineComponent({ setup: () => () => h('div', { role: 'status' }, '読み込み中') }));
	app.mount(container);
	cleanup = () => { app.unmount(); container.remove(); };
	await settle();
	return container;
}

const input = (el: Element | null, value: string) => { (el as HTMLInputElement).value = value; el!.dispatchEvent(new Event('input')); };

describe('control panel: Apps carousel (Hatask integration step 4)', () => {
	test('edits the Apps slides and the home support column, and saves them with the HataGoes carousel unchanged', async () => {
		const root = await mount();
		expect(root.querySelector('[data-apps-save]')?.hasAttribute('disabled')).toBe(true);
		expect(root.querySelector('[data-preview]')?.getAttribute('data-preview')).toBe('hatask.recipe');
		(root.querySelector('[data-apps-add]') as HTMLButtonElement).click();
		await settle();
		const select = root.querySelector<HTMLSelectElement>('[data-apps-field="app"]')!;
		select.value = 'hatask.earthquake';
		select.dispatchEvent(new Event('change'));
		input(root.querySelector('[data-apps-field="text"]'), '地震・津波の情報を、すぐ確かめる。');
		(root.querySelector('[role="radio"][aria-label="赤"]') as HTMLButtonElement).click();
		const visible = root.querySelector<HTMLInputElement>('[data-support-column="visible"] input')!;
		visible.checked = true;
		visible.dispatchEvent(new Event('change'));
		(root.querySelector('[data-community-add]') as HTMLButtonElement).click();
		await settle();
		input(root.querySelector('[data-community-field="label"]'), ' Discord ');
		input(root.querySelector('[data-community-field="url"]'), 'https://discord.gg/abc');
		await settle();
		expect(root.querySelector('.ti-brand-discord')).not.toBeNull();
		(root.querySelector('[data-apps-save]') as HTMLButtonElement).click();
		await settle();
		const update = api.mock.calls.find(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')!;
		const config = (update[1] as { config: ReturnType<typeof stored> }).config;
		expect(config.slides.map(slide => slide.id)).toEqual(['info']);
		expect(config.settings.interval).toBe(8);
		expect(config.apps).toEqual([
			{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん、みんなのレシピから。', color: 'green', shape: 'circle' },
			{ id: 'app2', app: 'hatask.earthquake', text: '地震・津波の情報を、すぐ確かめる。', color: 'red', shape: 'wave' },
		]);
		expect(config.support).toEqual({ visible: true, community: [{ label: 'Discord', url: 'https://discord.gg/abc' }], showStatus: true, benefitsButton: true });
		expect(root.querySelector('[role="status"]')?.textContent).toBe('保存しました');
	});

	// 旗鯖fork: 「カルーセルとハイライト」で1ページになり、開いたまま隣のタブでホームのカルーセルを保存できる。
	test('keeps the home carousel changes saved after this tab was opened', async () => {
		const root = await mount();
		const changed = { ...stored(), settings: { ...stored().settings, interval: 15 } };
		api.mockImplementation(async (endpoint: string, params: { config?: unknown }) => endpoint === 'admin/hatagoes/carousel/update' ? params.config : changed);
		input(root.querySelector('[data-apps-field="text"]'), '新しい紹介文');
		await settle();
		(root.querySelector('[data-apps-save]') as HTMLButtonElement).click();
		await settle();
		const config = (api.mock.calls.find(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')![1] as { config: ReturnType<typeof stored> }).config;
		expect(config.settings.interval).toBe(15);
		expect(config.apps[0].text).toBe('新しい紹介文');
	});

	test('does not save when the latest settings cannot be read', async () => {
		const root = await mount();
		input(root.querySelector('[data-apps-field="text"]'), '新しい紹介文');
		await settle();
		api.mockRejectedValue(new Error('offline'));
		(root.querySelector('[data-apps-save]') as HTMLButtonElement).click();
		await settle();
		expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', text: 'offline' }));
		expect(api.mock.calls.some(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')).toBe(false);
		expect(root.querySelector<HTMLTextAreaElement>('[data-apps-field="text"]')!.value).toBe('新しい紹介文');
	});

	test('refuses to save an in-app path as a community link', async () => {
		const root = await mount();
		(root.querySelector('[data-community-add]') as HTMLButtonElement).click();
		await settle();
		input(root.querySelector('[data-community-field="label"]'), 'お知らせ');
		input(root.querySelector('[data-community-field="url"]'), '/announcements');
		await settle();
		(root.querySelector('[data-apps-save]') as HTMLButtonElement).click();
		await settle();
		expect(alert).toHaveBeenCalledWith(expect.objectContaining({ text: 'コミュニティのアドレスは http(s) で始まるものにしてください。' }));
		expect(api.mock.calls.some(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')).toBe(false);
	});

	test('reorders and removes slides before saving', async () => {
		const root = await mount();
		(root.querySelector('[data-apps-add]') as HTMLButtonElement).click();
		await settle();
		const ups = [...root.querySelectorAll<HTMLButtonElement>('[aria-label="上へ"]')];
		ups[1].click();
		await settle();
		expect([...root.querySelectorAll('b')].map(el => el.textContent)).toEqual(['ToDo', 'レシピ']);
		(root.querySelector('[data-apps-remove]') as HTMLButtonElement).click();
		await settle();
		expect(confirm).toHaveBeenCalled();
		expect([...root.querySelectorAll('b')].map(el => el.textContent)).toEqual(['レシピ']);
	});
});
