/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットの吹き出し調整窓): 設定画面のプレビューを大きな窓に移して、吹き出しの位置を合わせる。

import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkMascotSettings from './MkMascotSettings.vue';

const fixture = vi.hoisted(() => ({
	character: null as any,
	saved: null as any,
	displaySettings: null as any,
	claimZIndex: vi.fn(() => 4321),
}));

vi.mock('@/i.js', () => ({ $i: { policies: { canUseMascot: true } } }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => String(key) }) } },
	tsx: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => (value: unknown) => `${String(key)}:${JSON.stringify(value)}` }) } },
} }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: vi.fn() }));
vi.mock('@/utility/mascot-transfer-client.js', () => ({ createMascotTransferDeps: vi.fn() }));
vi.mock('@/os.js', () => ({ toast: vi.fn(), alert: vi.fn(), confirm: vi.fn(), popup: vi.fn(), post: vi.fn(), postDirect: vi.fn(), claimZIndex: fixture.claimZIndex }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: () => null } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: new Proxy({}, { get: () => undefined }) } }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/components/SettingsEmbeddedWindow.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/MkMascotImportSelectDialog.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('button', slots.default?.()) }) }));
vi.mock('@/components/MkModalWindow.vue', () => ({ default: defineComponent({
	emits: ['ok'],
	setup: (_, { slots, emit }) => () => h('div', [
		h('button', { 'data-save': true, onClick: () => emit('ok') }, 'save'),
		slots.default?.(),
	]),
}) }));
vi.mock('@/utility/mascot-store.js', () => {
	fixture.displaySettings = ref({});
	return {
		displaySettings: fixture.displaySettings,
		loadDisplaySettings: vi.fn(), loadMascot: vi.fn(), saveDisplaySettings: vi.fn(),
		eyeDisplayUrl: (e: { url?: string | null } | null) => e?.url ?? '',
		decoDisplayUrl: (d: { url?: string | null } | null) => d?.url ?? '',
	};
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async (endpoint: string, data: unknown) => {
	if (endpoint === 'hata/mascot/update') { fixture.saved = JSON.parse(JSON.stringify(data)); return { ok: true }; }
	return { consented: true, limits: { maxExpressions: 5 }, data: { activeCharacterId: fixture.character.id, showName: false, characters: [JSON.parse(JSON.stringify(fixture.character))] } };
}) }));

const mounted: { app: ReturnType<typeof createApp>; element: HTMLElement }[] = [];

function character() {
	const expression = (id: string) => ({ id, label: id, url: `/files/${id}.png`, driveFileId: id, bubbleX: 0.5, bubbleY: 0.1, bubbleScale: 1, bubbleTail: 'left', motion: 'none', motionIntensity: 1 });
	return {
		id: 'cat', name: 'cat',
		expressions: [expression('normal'), expression('smile')],
		phrases: [{ id: 'p0', text: 'こんにちは', expressionId: 'normal' }],
		notifyExpression: null, notifyExpression2: null, birthdayExpression: null, charBirthdayExpression: null,
	};
}

async function settle(): Promise<void> {
	for (let i = 0; i < 15; i++) await nextTick();
}

async function mount(): Promise<HTMLElement> {
	const element = window.document.createElement('div');
	window.document.body.append(element);
	const app = createApp(MkMascotSettings);
	app.mount(element);
	mounted.push({ app, element });
	await settle();
	return element;
}

async function save(element: HTMLElement) {
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	return fixture.saved.characters[0];
}

function q<T extends HTMLElement>(root: ParentNode, selector: string): T {
	const found = root.querySelector<T>(selector);
	if (!found) throw new Error(`Not found: ${selector}`);
	return found;
}

async function openWindow(element: HTMLElement): Promise<HTMLElement> {
	q<HTMLButtonElement>(element, '[data-bubble-adjust-open]').click();
	await settle();
	return q<HTMLElement>(window.document.body, '[data-bubble-adjust-window]');
}

/** 舞台を 200 × 150 の位置に置いたことにして、吹き出しを (x, y) までドラッグする。 */
async function dragBubbleTo(root: ParentNode, x: number, y: number) {
	const stage = q<HTMLElement>(root, '[data-preview-stage]');
	stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 150, right: 200, bottom: 150, x: 0, y: 0, toJSON: () => ({}) });
	q<HTMLElement>(stage, '[data-tail]').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
	window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y }));
	window.dispatchEvent(new MouseEvent('pointerup'));
	await settle();
}

beforeEach(() => {
	vi.clearAllMocks();
	fixture.character = character();
	fixture.saved = null;
	fixture.displaySettings.value = { floatingX: 40, floatingY: 50, floatingBackdropOpacity: 0.25, floatingBackdropColor: '#000000', floatingEnabledDesktop: true, floatingEnabledMobile: false, idleMinSec: 5, idleMaxSec: 12, floatingOutlineWidth: 0, floatingOutlineColor: '#ffffff', eyeFollowDesktop: true, eyeFollowMobile: true, eyeReturnSec: 3, postFormDecoDesktop: true, postFormDecoMobile: false };
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
	for (const item of mounted.splice(0)) { item.app.unmount(); item.element.remove(); }
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test('ふだんは窓が無く、プレビューは設定画面の中にある', async () => {
	const element = await mount();
	expect(window.document.body.querySelector('[data-bubble-adjust-window]')).toBeNull();
	expect(element.querySelector('[data-preview-stage]')).not.toBeNull();
	expect(element.querySelector('[data-bubble-adjust-open]')).not.toBeNull();
});

test('「大きく開いて調整」でプレビューと吹き出しの操作が設定画面の外の窓へ移る', async () => {
	const element = await mount();
	const win = await openWindow(element);
	expect(element.contains(win)).toBe(false);
	expect(win.querySelector('[data-preview-stage] [data-tail]')).not.toBeNull();
	expect(win.querySelector('[data-bubble-shape="cloud"]')).not.toBeNull();
	expect(element.querySelector('[data-preview-stage]')).toBeNull();
	expect(element.querySelector('[data-bubble-adjust-open]')).toBeNull();
	expect(win.getAttribute('role')).toBe('dialog');
	expect(fixture.claimZIndex).toHaveBeenCalledTimes(1);
	expect(win.style.zIndex).toBe('4321');
});

test('窓の中で動かした位置は「決定」で残り、プレビューは設定画面へ戻る', async () => {
	const element = await mount();
	const win = await openWindow(element);
	await dragBubbleTo(win, 50, 120);
	q<HTMLButtonElement>(win, '[data-bubble-adjust-done]').click();
	await settle();
	expect(window.document.body.querySelector('[data-bubble-adjust-window]')).toBeNull();
	expect(element.querySelector('[data-preview-stage]')).not.toBeNull();
	const saved = await save(element);
	expect(saved.expressions[0].bubbleX).toBe(0.25);
	expect(saved.expressions[0].bubbleY).toBe(0.8);
});

test('「やめる」で窓を開いたときの位置・大きさ・形に戻る', async () => {
	const element = await mount();
	const win = await openWindow(element);
	await dragBubbleTo(win, 50, 120);
	q<HTMLButtonElement>(win, '[data-bubble-shape="cloud"]').click();
	await settle();
	q<HTMLButtonElement>(win, '[data-bubble-adjust-cancel]').click();
	await settle();
	expect(window.document.body.querySelector('[data-bubble-adjust-window]')).toBeNull();
	const saved = await save(element);
	expect(saved.expressions[0].bubbleX).toBe(0.5);
	expect(saved.expressions[0].bubbleY).toBe(0.1);
	expect(saved.expressions[0].bubbleShape).toBe('round');
});

test('窓を開く前に設定画面で変えた値は「やめる」でも消えない', async () => {
	const element = await mount();
	await dragBubbleTo(element, 100, 30);
	const win = await openWindow(element);
	await dragBubbleTo(win, 10, 10);
	q<HTMLButtonElement>(win, '[data-bubble-adjust-cancel]').click();
	await settle();
	const saved = await save(element);
	expect(saved.expressions[0].bubbleX).toBe(0.5);
	expect(saved.expressions[0].bubbleY).toBe(0.2);
});

test('Esc は「やめる」と同じで、設定画面の Esc には届かない', async () => {
	const element = await mount();
	const outer = vi.fn();
	element.addEventListener('keydown', outer);
	const win = await openWindow(element);
	await dragBubbleTo(win, 50, 120);
	element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	await settle();
	expect(window.document.body.querySelector('[data-bubble-adjust-window]')).toBeNull();
	expect(outer).not.toHaveBeenCalled();
	const saved = await save(element);
	expect(saved.expressions[0].bubbleX).toBe(0.5);
});

test('窓が閉じていれば Esc に何もしない', async () => {
	const element = await mount();
	const outer = vi.fn();
	element.addEventListener('keydown', outer);
	element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	await settle();
	expect(outer).toHaveBeenCalledTimes(1);
});
