/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/* eslint-disable vue/one-component-per-file, vue/require-prop-types -- These lightweight test stubs isolate the page's state and API behavior. */

import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { App } from 'vue';

const { api, confirm, alert, choose, selectUser, preview } = vi.hoisted(() => ({ api: vi.fn(), confirm: vi.fn(), alert: vi.fn(), choose: vi.fn(), selectUser: vi.fn(), preview: { goTo: vi.fn(), last: null as unknown } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ confirm, alert, selectUser }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: choose }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({ emits: ['click'], setup: (_, { emit, slots }) => () => h('button', { type: 'button', onClick: () => emit('click') }, slots.default?.()) }) }));
vi.mock('@/components/hatagoes/HatagoesTodayWindow.vue', () => ({ default: defineComponent({
	props: ['theme', 'layout', 'userName', 'carousel'],
	setup(props, { expose }) {
		expose({ goTo: preview.goTo });
		return () => { preview.last = props.carousel; return h('section', { 'data-preview': props.layout }); };
	},
}) }));
import Page from './hatagoes-carousel.vue';

const stored = () => ({
	settings: { auto: true, loop: true, arrows: true, dots: true, pauseHover: true, interval: 8, transition: 'slide' },
	greeting: { bg: 'tree', image: null, color: '#22304A', pos: 'left', blur: 14, mascot: true },
	slides: [
		{ id: 'maint', on: true, kind: 'info', kicker: 'INFORMATION', title: '11月20日 2:00〜4:00、\nメンテナンスします。', button: 'くわしく', link: '/announcements', bg: 'solid', image: null, color: '#22304A', pos: 'left', blur: 0, start: '2026-11-14T15:00:00.000Z', end: '2026-11-19T19:00:00.000Z', audience: 'all' },
		{ id: 'emoji', on: false, kind: 'link', kicker: 'NEW EMOJI', title: '今月の新しい絵文字、\n12個とどきました。', button: '見てみる', link: '/emojis', bg: 'solid', image: null, color: '#3A2733', pos: 'left', blur: 0, start: null, end: null, audience: 'all' },
	],
});

const mounts: { app: App<Element>; container: HTMLDivElement }[] = [];

async function settle() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

async function mount() {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(Page);
	app.component('PageWithHeader', defineComponent({ setup: (_, { slots }) => () => h('main', slots.default?.()) }));
	app.component('MkLoading', defineComponent({ setup: () => () => h('div', { role: 'status' }, '読み込み中') }));
	app.mount(container);
	mounts.push({ app, container });
	await settle();
	return container;
}

const byText = (root: Element, selector: string, text: string) => [...root.querySelectorAll<HTMLElement>(selector)].find(el => el.textContent?.trim() === text)!;
const rowNames = (root: Element) => [...root.querySelectorAll('[aria-label="スライドと全体の設定"] [aria-pressed] span span:first-child')].map(el => el.textContent);
const rowButton = (root: Element, index: number) => root.querySelectorAll<HTMLButtonElement>('[aria-label="スライドと全体の設定"] button[aria-pressed]')[index];
const saveButton = (root: Element) => byText(root, 'button', '保存') as HTMLButtonElement;

beforeEach(() => {
	api.mockImplementation(async (endpoint: string, params: { config?: unknown }) => endpoint === 'admin/hatagoes/carousel/update' ? params.config : stored());
	confirm.mockResolvedValue({ canceled: false });
	alert.mockResolvedValue(undefined);
	preview.goTo.mockClear();
});

afterEach(() => {
	for (const { app, container } of mounts.splice(0)) { app.unmount(); container.remove(); }
	api.mockReset(); confirm.mockReset(); alert.mockReset(); choose.mockReset(); selectUser.mockReset();
});

// 旗鯖fork(2026-11-29 利用者の指示): 見せる人の出し分け（新規・支援者・選んだ人たち、それぞれ「だけ」と「以外」）
describe('control panel: HataGoes carousel audiences', () => {
	const audience = (root: Element) => root.querySelector<HTMLSelectElement>('#hgc-audience')!;

	async function pickAudience(root: Element, value: string) { audience(root).value = value; audience(root).dispatchEvent(new Event('change')); await settle(); }

	const sent = () => (api.mock.calls.find(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')![1] as { config: { slides: { id: string; audience: string; userIds: string[] }[] } }).config.slides;

	test('offers every audience; the supporter ones need no user list', async () => {
		const root = await mount();
		rowButton(root, 1).click();
		await settle();
		expect([...audience(root).options].map(option => [option.value, option.textContent])).toEqual([
			['all', '全員'], ['new', '登録から30日以内の人'], ['notNew', '登録から30日以内の人以外'],
			['supporter', '支援者のみ'], ['notSupporter', '支援者以外'], ['users', '選んだ人たちだけ'], ['notUsers', '選んだ人たち以外'],
		]);
		expect(root.querySelector('[data-audience-users]')).toBeNull();
		await pickAudience(root, 'notSupporter');
		expect(root.querySelector('[data-audience-users]')).toBeNull();
		expect(root.querySelector('[data-fact-audience]')?.textContent).toBe('支援者以外');
		saveButton(root).click();
		await settle();
		expect(sent().map(s => [s.id, s.audience, s.userIds])).toEqual([['maint', 'notSupporter', []], ['emoji', 'all', []]]);
	});

	test('"everyone but the chosen users": users are picked, shown by name, removable, and saved as ids', async () => {
		const root = await mount();
		rowButton(root, 1).click();
		await settle();
		await pickAudience(root, 'notUsers');
		const users = () => [...root.querySelectorAll<HTMLElement>('[data-audience-users] [data-user]')].map(el => el.textContent?.trim());
		expect(root.querySelector('[data-audience-users]')?.textContent).toContain('見せない人たち（0 / 50人）');
		expect(root.querySelector('[data-audience-users]')?.textContent).toContain('全員に見せます');
		selectUser.mockResolvedValueOnce({ id: 'u1', username: 'aoi' }).mockResolvedValueOnce({ id: 'u2', username: 'nagisa' }).mockResolvedValueOnce({ id: 'u1', username: 'aoi' });
		for (let i = 0; i < 3; i++) { root.querySelector<HTMLButtonElement>('[data-action="add-audience-user"]')!.click(); await settle(); }
		expect(selectUser).toHaveBeenCalledWith({ includeSelf: true, localOnly: true });
		expect(users()).toEqual(['@aoi', '@nagisa']); // 同じ人は2回入らない
		expect(root.querySelector('[data-fact-audience]')?.textContent).toBe('選んだ人たち以外（2人）');
		root.querySelector<HTMLButtonElement>('[data-user="u1"] button')!.click();
		await settle();
		expect(users()).toEqual(['@nagisa']);
		saveButton(root).click();
		await settle();
		expect(sent()[0]).toMatchObject({ id: 'maint', audience: 'notUsers', userIds: ['u2'] });
	});

	test('"only the chosen users" with nobody chosen is stopped before saving; saved users are shown by name', async () => {
		api.mockImplementation(async (endpoint: string, params: { config?: unknown; userIds?: string[] }) => {
			if (endpoint === 'admin/hatagoes/carousel/update') return params.config;
			if (endpoint === 'users/show') return (params.userIds ?? []).filter(id => id === 'u9').map(id => ({ id, username: 'minato' }));
			const config = stored();
			return { ...config, slides: [{ ...config.slides[0], audience: 'users', userIds: ['u9', 'gone'] }, config.slides[1]] };
		});
		const root = await mount();
		expect(api).toHaveBeenCalledWith('users/show', { userIds: ['u9', 'gone'] });
		rowButton(root, 1).click();
		await settle();
		// 名前を引けた人は名前で、引けなかった人（消えたアカウントなど）は ID のまま出す
		expect([...root.querySelectorAll<HTMLElement>('[data-audience-users] [data-user]')].map(el => el.textContent?.trim())).toEqual(['@minato', 'gone']);
		for (const id of ['u9', 'gone']) { root.querySelector<HTMLButtonElement>(`[data-user="${id}"] button`)!.click(); await settle(); }
		expect(root.querySelector('[data-audience-users]')?.textContent).toContain('このままでは保存できません');
		saveButton(root).click();
		await settle();
		expect(alert).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('1人も選ばれていません') }));
		expect(api.mock.calls.some(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')).toBe(false);
	});
});

describe('control panel: HataGoes carousel', () => {
	test('lists the greeting first (always shown) and the slides from the server', async () => {
		const root = await mount();
		expect(api).toHaveBeenCalledWith('admin/hatagoes/carousel/show', {});
		expect(rowNames(root)).toEqual(['1. あいさつ（季節の木）', '2. 11月20日 2:00〜4:00、メンテナンスします。', '3. 今月の新しい絵文字、12個とどきました。']);
		const switches = root.querySelectorAll<HTMLButtonElement>('[aria-label="スライドと全体の設定"] [role="switch"][aria-label$="見せる"], [aria-label="スライドと全体の設定"] [role="switch"][aria-label*="いつも見せます"]');
		expect([...switches].map(el => `${el.getAttribute('aria-checked')}/${el.disabled}`)).toEqual(['true/true', 'true/false', 'false/false']);
		expect(saveButton(root).disabled).toBe(true);
		expect(root.textContent).toContain('保存しました');
	});

	test('the greeting only offers its look; slides offer every field, and the preview shows the chosen one', async () => {
		const root = await mount();
		expect(root.querySelector('#hgc-title')).toBeNull();
		expect(root.querySelector('#hgc-start')).toBeNull();
		expect(root.textContent).toContain('いつも先頭');
		expect(root.querySelector('[aria-label="マスコットの○を出す"]')).not.toBeNull();
		expect((preview.last as { slides: unknown[] }).slides).toEqual([]);
		rowButton(root, 1).click();
		await settle();
		expect(root.querySelector<HTMLTextAreaElement>('#hgc-title')!.value).toBe('11月20日 2:00〜4:00、\nメンテナンスします。');
		expect(root.querySelector('[aria-label="マスコットの○を出す"]')).toBeNull();
		const shown = preview.last as { settings: { auto: boolean }; slides: { id: string; start: string | null }[] };
		expect(shown.settings.auto).toBe(false);
		expect(shown.slides.map(s => [s.id, s.start])).toEqual([['maint', null]]);
		expect(preview.goTo).toHaveBeenLastCalledWith(1);
	});

	test('editing marks unsaved changes; saving sends the whole config and clears the mark', async () => {
		const root = await mount();
		root.querySelector<HTMLButtonElement>('[role="switch"][aria-label="3. 今月の新しい絵文字、12個とどきました。 を見せる"]')!.click();
		byText(root, '[aria-labelledby="hgc-transition"] button', 'フェード').click();
		await settle();
		expect(root.textContent).toContain('保存していない変更があります');
		saveButton(root).click();
		await settle();
		const call = api.mock.calls.find(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')!;
		const config = (call[1] as { config: ReturnType<typeof stored> }).config;
		expect(config.slides.map(s => [s.id, s.on])).toEqual([['maint', true], ['emoji', true]]);
		expect(config.settings.transition).toBe('fade');
		expect(root.textContent).toContain('保存しました');
	});

	test('a new slide is added hidden and selected; deleting asks first', async () => {
		const root = await mount();
		byText(root, 'button', '追加').click();
		await settle();
		expect(rowNames(root)).toHaveLength(4);
		expect(rowNames(root)[3]).toBe('4. 新しいお知らせ');
		expect(root.querySelector<HTMLTextAreaElement>('#hgc-title')!.value).toBe('新しいお知らせ');
		confirm.mockResolvedValueOnce({ canceled: true });
		byText(root, 'button', '削除').click();
		await settle();
		expect(rowNames(root)).toHaveLength(4);
		byText(root, 'button', '削除').click();
		await settle();
		expect(rowNames(root)).toHaveLength(3);
	});

	test('the arrow keys on the handle reorder slides (the greeting stays first)', async () => {
		const root = await mount();
		const handle = root.querySelector<HTMLButtonElement>('[title="ドラッグで並べ替え"]')!;
		handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
		await settle();
		expect(rowNames(root)).toEqual(['1. あいさつ（季節の木）', '2. 今月の新しい絵文字、12個とどきました。', '3. 11月20日 2:00〜4:00、メンテナンスします。']);
	});

	test('problems are shown before saving and nothing is sent', async () => {
		const root = await mount();
		rowButton(root, 1).click();
		await settle();
		const link = root.querySelector<HTMLInputElement>('#hgc-link')!;
		link.value = 'javascript:alert(1)';
		link.dispatchEvent(new Event('input'));
		await settle();
		saveButton(root).click();
		await settle();
		expect(alert).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('ボタンのリンク') }));
		expect(api.mock.calls.some(([endpoint]) => endpoint === 'admin/hatagoes/carousel/update')).toBe(false);
	});

	test('an image background is picked from the drive', async () => {
		const root = await mount();
		byText(root, '[aria-labelledby="hgc-bg"] button', '画像').click();
		await settle();
		choose.mockResolvedValueOnce([{ type: 'image/webp', url: 'https://example.invalid/files/tree.webp' }]);
		byText(root, 'button', '画像をえらぶ（ドライブから）').click();
		await settle();
		expect(root.querySelector<HTMLImageElement>('img')!.getAttribute('src')).toBe('https://example.invalid/files/tree.webp');
		expect((preview.last as { greeting: { bg: string; image: string } }).greeting).toMatchObject({ bg: 'image', image: 'https://example.invalid/files/tree.webp' });
	});

	test('the preview is drawn at the real size (PC 640px / phone 390px) and scaled to fit', async () => {
		const root = await mount();
		const frame = root.querySelector<HTMLElement>('[data-preview-frame]')!;
		expect(frame.style.width).toBe('640px');
		expect(root.querySelector('[data-preview="desktop"]')).not.toBeNull();
		byText(root, '[aria-label="見え方"] button', 'スマホ').click();
		await settle();
		expect(root.querySelector<HTMLElement>('[data-preview-frame]')!.style.width).toBe('390px');
		expect(root.querySelector('[data-preview="mobile"]')).not.toBeNull();
	});

	test('a failed load offers a retry', async () => {
		api.mockRejectedValueOnce(new Error('nope'));
		const root = await mount();
		expect(root.querySelector('[role="alert"]')?.textContent).toBe('読み込めませんでした。');
		byText(root, 'button', '再試行').click();
		await settle();
		expect(rowNames(root)).toHaveLength(3);
	});
});
