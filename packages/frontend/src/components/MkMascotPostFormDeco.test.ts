/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): 投稿フォーム用の装飾(ふだんの表示と位置調整モード)。

import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkMascotPostFormDeco from './MkMascotPostFormDeco.vue';
import { mascotDecoAdjustSession } from '@/utility/mascot-postform-deco.js';
import { DEFAULT_DECO_PLACEMENT, normalizePostFormDeco } from '@/utility/mascot-options.js';

const state = vi.hoisted(() => ({
	ui: 'simple' as string | null,
	deckMode: false,
	animation: true,
	desktop: true,
	deco: null as any,
	display: null as any,
	reduced: false,
}));

vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: (key: string) => key === 'ui' ? state.ui : null } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: new Proxy({}, { get: (_, key) => key === 'animation' ? state.animation : key === 'simpleUi.deckMode' ? state.deckMode : undefined }) } }));
vi.mock('@/utility/device-kind.js', () => ({ get deviceKind() { return state.desktop ? 'desktop' : 'smartphone'; } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => String(key) }) } } } }));
vi.mock('@/utility/mascot-store.js', () => {
	state.deco = ref(null);
	state.display = ref({ postFormDecoDesktop: true, postFormDecoMobile: false });
	return {
		activePostFormDeco: state.deco,
		displaySettings: state.display,
		decoDisplayUrl: (d: { url?: string | null } | null) => d?.url ?? '',
	};
});

const mounted: { unmount(): void; el: HTMLElement }[] = [];
const pushes: number[] = [];
const dones: unknown[] = [];

function mount() {
	const el = window.document.createElement('div');
	window.document.body.append(el);
	const app = createApp({
		render: () => h('div', { class: 'shell' }, [
			h(MkMascotPostFormDeco, { onPush: (v: number) => pushes.push(v), onDone: () => dones.push('closed') }),
			h('button', { 'data-cy-open-post-form-submit': '' }, '↑'),
		]),
	});
	app.mount(el);
	mounted.push({ unmount: () => app.unmount(), el });
	return el;
}

async function settle() {
	for (let i = 0; i < 6; i++) await nextTick();
}

const root = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-mascot-postform-deco]');

beforeEach(() => {
	state.ui = 'simple';
	state.deckMode = false;
	state.animation = true;
	state.desktop = true;
	state.reduced = false;
	state.deco.value = normalizePostFormDeco({ url: '/files/deco.png' });
	state.display.value = { postFormDecoDesktop: true, postFormDecoMobile: false };
	pushes.length = 0;
	dones.length = 0;
	mascotDecoAdjustSession.value = null;
	vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: query.includes('reduce') ? state.reduced : false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
});

afterEach(() => {
	for (const m of mounted.splice(0)) { m.unmount(); m.el.remove(); }
	vi.restoreAllMocks();
	mascotDecoAdjustSession.value = null;
});

test.each([['hataskey3', false], ['deck', false], ['default', false], ['simple', true]] as const)('ui %s では出さない', async (ui, deckMode) => {
	state.ui = ui;
	state.deckMode = deckMode;
	const el = mount();
	await settle();
	expect(root(el)).toBeNull();
	expect(pushes.at(-1) ?? 0).toBe(0);
});

test('Hataskey UI の通常表示では投稿ボタンの真上に出し、フォームを下げる量を伝える', async () => {
	const el = mount();
	await settle();
	const r = root(el)!;
	expect(r.getAttribute('data-adjust')).toBe('false');
	expect(r.style.height).toBe('84px');
	expect(r.style.right).toBe('-2px');
	expect(r.style.transform).toBe('translateY(calc(-100% + 8px))');
	expect(r.querySelector('img')!.getAttribute('src')).toBe('/files/deco.png');
	expect(pushes.at(-1)).toBe(50);
});

test('絵が無い・端末の表示設定がオフなら出さない', async () => {
	state.deco.value = null;
	let el = mount();
	await settle();
	expect(root(el)).toBeNull();
	state.deco.value = normalizePostFormDeco({ url: '/files/deco.png' });
	state.desktop = false;
	el = mount();
	await settle();
	expect(root(el)).toBeNull();
});

test('登場の動きは、動きを減らす設定やアニメーション OFF では付けない', async () => {
	let el = mount();
	await settle();
	expect(el.querySelector('[data-deco-motion]')?.getAttribute('data-deco-motion')).toBe('peek');
	for (const off of ['animation', 'reduced'] as const) {
		for (const m of mounted.splice(0)) { m.unmount(); m.el.remove(); }
		state.animation = off !== 'animation';
		state.reduced = off === 'reduced';
		el = mount();
		await settle();
		expect(el.querySelector('[data-deco-motion]')).toBeNull();
	}
});

test('保存した位置が投稿ボタンに被るときは、表示のときに押し戻す', async () => {
	state.deco.value = normalizePostFormDeco({ url: '/files/deco.png', pc: { x: -2, y: 60, size: 84 } });
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
		if (this.hasAttribute('data-cy-open-post-form-submit')) return { left: 564, top: 20, right: 616, bottom: 54, width: 52, height: 34 } as DOMRect;
		if (this.hasAttribute('data-mascot-postform-deco')) {
			const y = Number(/([-\d]+)px/.exec(this.style.transform)?.[1] ?? 0);
			return { left: 537, top: y - 84, right: 642, bottom: y, width: 105, height: 84 } as DOMRect;
		}
		return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } as DOMRect;
	});
	const el = mount();
	await settle();
	expect(root(el)!.style.transform).toBe('translateY(calc(-100% + 18px))');
});

test('位置調整モードでは操作でき、保存で新しい位置を返す', async () => {
	const done = vi.fn();
	mascotDecoAdjustSession.value = { deco: normalizePostFormDeco({ url: '/files/new.png' })!, device: 'pc', done };
	const el = mount();
	await settle();
	const r = root(el)!;
	expect(r.getAttribute('data-adjust')).toBe('true');
	expect(r.querySelector('img')!.getAttribute('src')).toBe('/files/new.png');
	r.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
	r.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
	el.querySelector<HTMLButtonElement>('[data-deco-step="size,2"]')!.click();
	el.querySelector<HTMLButtonElement>('[data-deco-layer="clip"]')!.click();
	el.querySelector<HTMLButtonElement>('[data-deco-flip]')!.click();
	await settle();
	expect(r.style.height).toBe('86px');
	el.querySelector<HTMLButtonElement>('[data-deco-save]')!.click();
	await settle();
	expect(done).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ url: '/files/new.png', pc: { x: -1, y: 18, size: 86, layer: 'clip', flip: true }, sp: DEFAULT_DECO_PLACEMENT.sp }));
	expect(mascotDecoAdjustSession.value).toBeNull();
	expect(dones).toEqual(['closed']);
});

test('ドラッグで動かし、左上の丸で大きさを変える', async () => {
	const done = vi.fn();
	mascotDecoAdjustSession.value = { deco: normalizePostFormDeco({ url: '/files/new.png' })!, device: 'pc', done };
	const el = mount();
	await settle();
	const r = root(el)!;
	r.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, bubbles: true }));
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 70, clientY: 112 }));
	window.dispatchEvent(new PointerEvent('pointerup'));
	el.querySelector<HTMLElement>('[data-deco-resize]')!.dispatchEvent(new PointerEvent('pointerdown', { clientX: 0, clientY: 0, bubbles: true }));
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 0, clientY: -20 }));
	window.dispatchEvent(new PointerEvent('pointerup'));
	el.querySelector<HTMLButtonElement>('[data-deco-save]')!.click();
	await settle();
	expect(done.mock.calls[0][0].pc).toMatchObject({ x: 28, y: 20, size: 104 });
});

test('やめると元のままで、閉じても(調整中のまま)元のまま', async () => {
	const done = vi.fn();
	mascotDecoAdjustSession.value = { deco: normalizePostFormDeco({ url: '/files/new.png' })!, device: 'sp', done };
	let el = mount();
	await settle();
	el.querySelector<HTMLButtonElement>('[data-deco-cancel]')!.click();
	await settle();
	expect(done).toHaveBeenCalledExactlyOnceWith(null);
	const done2 = vi.fn();
	mascotDecoAdjustSession.value = { deco: normalizePostFormDeco({ url: '/files/new.png' })!, device: 'sp', done: done2 };
	el = mount();
	await settle();
	for (const m of mounted.splice(0)) { m.unmount(); m.el.remove(); }
	expect(done2).toHaveBeenCalledExactlyOnceWith(null);
	expect(mascotDecoAdjustSession.value).toBeNull();
});
