/* SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import type { Component } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkMascotSettings from '../pages/MkMascotSettings.vue';
import MascotPage from '../pages/mascot.vue';
import MkMascotFloating from './MkMascotFloating.vue';
import MkMascotRestoreButton from './MkMascotRestoreButton.vue';

const state = vi.hoisted(() => ({
	store: {} as any,
	saved: null as any,
	character: null as any,
	resize: null as any,
	deviceKind: 'desktop',
	animation: null as any,
	route: null as any,
	suppressed: null as any,
	reducedMotion: false,
}));

vi.mock('@/utility/device-kind.js', () => ({ get deviceKind() { return state.deviceKind; } }));
vi.mock('@/router.js', () => {
	state.route = ref({ _parsedRoute: { fullPath: '/timeline' } });
	return { mainRouter: { currentRef: state.route } };
});
vi.mock('@/preferences.js', () => {
	state.animation = ref(true);
	return { prefer: { r: { animation: state.animation } } };
});
vi.mock('@/utility/hata-mascot-suppression.js', () => {
	state.suppressed = ref(false);
	return { hataMascotSuppressed: state.suppressed };
});
vi.mock('@/i.js', () => ({ $i: { policies: { canUseMascot: true } } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i18n.js', () => ({
	i18n: {
		ts: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => String(key) }), _mascotFloating: new Proxy({}, { get: (_, key) => String(key) }), _mascotPage: {} } },
		tsx: { _hata: { _mascotSettings: new Proxy({}, { get: () => () => '' }) } },
	},
}));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: vi.fn() }));
vi.mock('@/utility/mascot-transfer-client.js', () => ({ createMascotTransferDeps: vi.fn(() => ({})) }));
vi.mock('@/os.js', () => ({ toast: vi.fn(), alert: vi.fn() }));
vi.mock('@/components/settings-redesign/SettingsControlRelated.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/SettingsEmbeddedWindow.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/MkMascotImportSelectDialog.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('button', slots.default?.()) }) }));
vi.mock('@/components/MkModalWindow.vue', () => ({
	default: defineComponent({
		emits: ['ok'],
		setup: (_, { slots, emit }) => () => h('div', [
			h('button', { 'data-save': true, onClick: () => emit('ok') }, 'save'),
			slots.default?.(),
		]),
	}),
}));
vi.mock('@/utility/mascot-store.js', () => {
	state.store = {
		mascotLoaded: ref(true), displaySettingsLoaded: ref(true),
		mascotData: ref({ showName: false }), activeCharacter: ref({ id: 'cat', name: 'cat' }),
		currentExpression: ref(null), displayText: ref('ねむいにゃ'), announceMessage: ref(null),
		mascotVisible: ref(false), hatakMascotActive: ref(false), floatingMascotShown: ref(false),
		displaySettings: ref({ floatingEnabledDesktop: true, floatingOpacity: 1, floatingX: 40, floatingY: 40 }),
		loadMascot: vi.fn(async (force?: boolean) => {
			if (force) state.store.currentExpression.value = { ...state.saved.characters[0].expressions[0] };
		}),
		loadDisplaySettings: vi.fn(), saveDisplaySettings: vi.fn(), saveFloatingPosition: vi.fn(),
		pickRandomPhrase: vi.fn(), clearAnnounce: vi.fn(), nextIdleDelayMs: () => 60000,
		announceBirthday: vi.fn(), announceUnread: vi.fn(), announceCharBirthday: vi.fn(), isCharBirthdayToday: () => false,
		expressionDisplayUrl: (e: { url: string } | null) => e?.url ?? '', escapeText: (text: string) => text,
	};
	return state.store;
});
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: vi.fn(async (endpoint: string, data: unknown) => {
		if (endpoint === 'hata/mascot/update') { state.saved = JSON.parse(JSON.stringify(data)); return { ok: true }; }
		const character = state.saved?.characters[0] ?? state.character ?? {
			id: 'cat', name: 'cat', expressions: [{ ...state.store.currentExpression.value }],
			phrases: [{ id: 'sleep', text: 'ねむいにゃ', expressionId: 'sleep' }],
		};
		return {
			consented: true,
			data: { activeCharacterId: 'cat', characters: [JSON.parse(JSON.stringify(character))] },
		};
	}),
}));

const mounted: { app: ReturnType<typeof createApp>; element: HTMLElement }[] = [];
const reducedListeners = new Set<() => void>();
let originalAnimate: PropertyDescriptor | undefined;

async function settle() {
	for (let i = 0; i < 10; i++) await nextTick();
}

async function mount(component: Component) {
	const element = window.document.createElement('div');
	window.document.body.append(element);
	const app = createApp(component);
	const container = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.component('MkStickyContainer', container);
	app.component('MkSpacer', container);
	app.component('MkPageHeader', container);
	app.mount(element);
	mounted.push({ app, element });
	await settle();
	// The dedicated page swaps its initial empty scene through Vue Transition.
	// Flush its two animation frames before asserting the decoded portrait.
	await vi.advanceTimersByTimeAsync(40);
	await settle();
	return element;
}

beforeEach(() => {
	vi.useFakeTimers();
	originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	reducedListeners.clear();
	state.deviceKind = 'desktop';
	state.animation.value = true;
	state.reducedMotion = false;
	state.route.value = { _parsedRoute: { fullPath: '/timeline' } };
	state.suppressed.value = false;
	vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
		media: query, get matches() { return state.reducedMotion; }, onchange: null,
		addEventListener: (_type: string, listener: () => void) => reducedListeners.add(listener),
		removeEventListener: (_type: string, listener: () => void) => reducedListeners.delete(listener),
		addListener: () => {}, removeListener: () => {}, dispatchEvent: () => true,
	}) as unknown as MediaQueryList);
	vi.stubGlobal('Image', class { src = ''; decode() { return Promise.resolve(); } });
	vi.stubGlobal('ResizeObserver', class {
		constructor(callback: ResizeObserverCallback) { state.resize = callback; }
		observe() {}
		disconnect() {}
	});
	state.saved = null;
	state.character = null;
	state.store.displaySettings.value = { floatingEnabledDesktop: true, floatingEnabledMobile: true, floatingOpacity: 1, floatingX: 40, floatingY: 40, floatingFlip: false };
	state.store.hatakMascotActive.value = false;
	state.store.announceMessage.value = null;
	state.store.displayText.value = 'ねむいにゃ';
	state.store.loadMascot.mockClear();
	state.store.saveFloatingPosition.mockClear();
	state.store.currentExpression.value = { id: 'sleep', label: 'sleep', url: '/cat.png', driveFileId: null, bubbleX: 0.5, bubbleY: 0.1, bubbleScale: 1 };
});

afterEach(() => {
	for (const { app, element } of mounted.splice(0)) { app.unmount(); element.remove(); }
	vi.restoreAllMocks();
	if (originalAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', originalAnimate);
	else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('再取得した端末の座標を表示に反映するが、ドラッグ中の座標は巻き戻さない', async () => {
	const element = await mount(MkMascotFloating);
	const portrait = element.querySelector<HTMLImageElement>('img')!;
	const stage = portrait.parentElement!.parentElement!;
	const root = stage.parentElement!;
	state.store.displaySettings.value = { ...state.store.displaySettings.value, floatingX: 60, floatingY: 70 };
	await settle();
	expect([root.style.left, root.style.top]).toEqual(['60px', '70px']);
	stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 60, clientY: 70, bubbles: true }));
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 90, clientY: 110 }));
	state.store.displaySettings.value = { ...state.store.displaySettings.value, floatingX: 20, floatingY: 30 };
	await settle();
	expect([root.style.left, root.style.top]).toEqual(['90px', '110px']);
	window.dispatchEvent(new PointerEvent('pointerup'));
	expect(state.store.saveFloatingPosition).toHaveBeenCalledExactlyOnceWith(90, 110);
});

test('同じ画像・文言でも再取得した表情の吹き出し位置とサイズを反映する', async () => {
	const element = await mount(MkMascotFloating);
	state.store.currentExpression.value = { ...state.store.currentExpression.value, bubbleX: 0.9, bubbleY: 0.6, bubbleScale: 1.4 };
	await settle();
	const bubble = [...element.querySelectorAll('div')].find(el => el.textContent === 'ねむいにゃ' && el.style.fontSize);
	expect(bubble?.style.left).toBe('90%');
	expect(bubble?.style.top).toBe('60%');
	expect(bubble?.style.fontSize).toBe('1.19rem');
});

test.each([
	['フローティング', MkMascotFloating],
	['専用ページ', MascotPage],
] as const)('%s は保存し直した上下左右の口と吹き出し位置を同じ画像のまま反映する', async (_label, component) => {
	const element = await mount(component);
	expect(element.querySelector('[data-tail]')?.getAttribute('data-tail')).toBe('left');
	for (const tail of ['top', 'bottom', 'right', 'left'] as const) {
		state.store.currentExpression.value = {
			...state.store.currentExpression.value,
			bubbleY: tail === 'top' ? 0.9 : 0.1,
			bubbleTail: tail,
			questionEnabled: true,
			qBubbleTail: tail,
		};
		await settle();
		const bubbles = element.querySelectorAll<HTMLElement>('[data-tail]');
		expect(bubbles).toHaveLength(2);
		expect([...bubbles].map(bubble => bubble.getAttribute('data-tail'))).toEqual([tail, tail]);
		expect(bubbles[0].style.top).toBe(tail === 'top' ? '90%' : '10%');
	}
});

test.each([1, 1.6, 2.1])('拡大率 %s のプレビューでドラッグして保存した位置が TL に反映される', async (scale) => {
	const floating = await mount(MkMascotFloating);
	const settings = await mount(MkMascotSettings);
	state.resize([{ contentRect: { width: 200 * scale, height: 150 * scale } }]);
	await settle();
	const stage = settings.querySelector<HTMLElement>('[style*="scale("]')!;
	expect(stage.style.transform).toBe(`scale(${scale})`);
	vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, width: 200 * scale, height: 150 * scale } as DOMRect);
	const bubble = [...stage.querySelectorAll('div')].find(el => el.style.left === '50%')!;
	bubble.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 10 + 180 * scale, clientY: 20 + 90 * scale }));
	window.dispatchEvent(new PointerEvent('pointerup'));
	await settle();
	settings.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	expect(state.saved.characters[0].expressions[0]).toMatchObject({ bubbleX: 0.9, bubbleY: 0.6 });
	expect(state.store.loadMascot).toHaveBeenCalledWith(true);
	const shown = [...floating.querySelectorAll('div')].find(el => el.textContent === 'ねむいにゃ' && el.style.fontSize);
	expect(shown?.style.left).toBe('90%');
	expect(shown?.style.top).toBe('60%');
});

type SpecialSlot = 'notifyExpression' | 'notifyExpression2' | 'birthdayExpression' | 'charBirthdayExpression';
const slots: { slot: SpecialSlot | 'normal'; chip: string | null; smallGroup?: 'questionTail' | 'exclaimTail'; smallGroupIndex?: number; smallField?: 'qBubbleTail' | 'eBubbleTail' }[] = [
	{ slot: 'normal', chip: null, smallGroup: 'questionTail', smallGroupIndex: 0, smallField: 'qBubbleTail' },
	{ slot: 'notifyExpression', chip: 'notificationChip', smallGroup: 'exclaimTail', smallGroupIndex: 0, smallField: 'eBubbleTail' },
	{ slot: 'notifyExpression2', chip: 'notificationSecondChip', smallGroup: 'exclaimTail', smallGroupIndex: 1, smallField: 'eBubbleTail' },
	{ slot: 'birthdayExpression', chip: 'birthdayChip' },
	{ slot: 'charBirthdayExpression', chip: 'characterBirthdayChip' },
];

function buttonByText(element: HTMLElement, text: string): HTMLButtonElement {
	const button = [...element.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === text);
	if (!button) throw new Error(`Button not found: ${text}`);
	return button;
}

function tailGroup(element: HTMLElement, label: string, index = 0): HTMLElement {
	const group = element.querySelectorAll<HTMLElement>(`[role="group"][aria-label="${label}"]`)[index];
	if (!group) throw new Error(`Tail group not found: ${label} ${index}`);
	return group;
}

function unmount(element: HTMLElement): void {
	const index = mounted.findIndex(item => item.element === element);
	if (index < 0) throw new Error('Mounted component not found');
	const [item] = mounted.splice(index, 1);
	item.app.unmount();
	item.element.remove();
}

test.each(slots)('$slot の上下配置と4方向の口をUIから保存し、設定を開き直しても保持する', async (entry) => {
	const special = { url: '/special.png', driveFileId: null, label: '', text: 'お知らせ', motion: 'none', motionIntensity: 1, bubbleX: 0.4, bubbleY: 0.1, bubbleScale: 1, bubbleTail: 'left' };
	state.character = {
		id: 'cat', name: 'cat',
		expressions: [{ ...state.store.currentExpression.value, bubbleX: 0.4, questionEnabled: true, qBubbleTail: 'left' }],
		phrases: [{ id: 'sleep', text: 'ねむいにゃ', expressionId: 'sleep' }],
		notifyExpression: { ...special, exclaimEnabled: true, eBubbleTail: 'left' },
		notifyExpression2: { ...special, exclaimEnabled: true, eBubbleTail: 'left' },
		birthdayExpression: { ...special },
		charBirthdayEnabled: true, charBirthdayMonth: 1, charBirthdayDay: 2,
		charBirthdayExpression: { ...special },
	};
	let settings = await mount(MkMascotSettings);
	if (entry.chip) { buttonByText(settings, entry.chip).click(); await settle(); }
	for (const [index, tail] of (['left', 'right', 'top', 'bottom'] as const).entries()) {
		const position = index % 2 === 0 ? 'bottom' : 'top';
		const expectedY = position === 'top' ? 0.1 : 0.9;
		settings.querySelector<HTMLButtonElement>(`[data-bubble-position="${position}"]`)!.click();
		await settle();
		expect(tailGroup(settings, 'tailDirection').querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe(position === 'top' ? 'bottom' : 'top');
		buttonByText(tailGroup(settings, 'tailDirection'), tail).click();
		if (entry.smallGroup) buttonByText(tailGroup(settings, entry.smallGroup, entry.smallGroupIndex), tail).click();
		await settle();
		settings.querySelector<HTMLButtonElement>('[data-save]')!.click();
		await settle();
		const savedCharacter = state.saved.characters[0];
		const savedExpression = entry.slot === 'normal' ? savedCharacter.expressions[0] : savedCharacter[entry.slot];
		expect(savedExpression).toMatchObject({ bubbleX: 0.4, bubbleY: expectedY, bubbleTail: tail });
		if (entry.smallField) expect(savedExpression[entry.smallField]).toBe(tail);
		expect(state.store.loadMascot).toHaveBeenCalledWith(true);

		unmount(settings);
		settings = await mount(MkMascotSettings);
		if (entry.chip) { buttonByText(settings, entry.chip).click(); await settle(); }
		expect(settings.querySelector(`[data-bubble-position="${position}"]`)?.getAttribute('aria-pressed')).toBe('true');
		expect(tailGroup(settings, 'tailDirection').querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe(tail);
		if (entry.smallGroup) expect(tailGroup(settings, entry.smallGroup, entry.smallGroupIndex).querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe(tail);
		const previewBubble = settings.querySelector<HTMLElement>('[data-tail]')!;
		expect(previewBubble.style.left).toBe('40%');
		expect(previewBubble.style.top).toBe(`${expectedY * 100}%`);
		expect(previewBubble.getAttribute('data-tail')).toBe(tail);
	}
});

function mockMinimizeAnimations() {
	const animations: { frames: Keyframe[]; finish: () => void; cancel: ReturnType<typeof vi.fn> }[] = [];
	Object.defineProperty(HTMLElement.prototype, 'animate', {
		configurable: true,
		value: vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => {
			let finish!: () => void;
			let reject!: () => void;
			const finished = new Promise<void>((resolve, rejectPromise) => {
				finish = resolve;
				reject = () => rejectPromise(new Error('canceled'));
			});
			const cancel = vi.fn(reject);
			animations.push({ frames: _frames, finish, cancel });
			return { finished, cancel } as unknown as Animation;
		}),
	});
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
		if (this.hasAttribute('data-mascot-transition')) return new DOMRect(160, 24, 116, 91);
		if (this.closest('[data-mascot-restore="navbar"]')) return new DOMRect(300, 12, 32, 32);
		if (this.closest('[data-mascot-restore="desktop"]')) return new DOMRect(400, 550, 36, 36);
		return new DOMRect(40, 40, 200, 150);
	});
	return animations;
}

function floatingRoot(element: HTMLElement): HTMLElement | undefined {
	return [...element.querySelectorAll<HTMLElement>('div')].find(item => item.style.left === '40px' && item.style.top === '40px');
}

function minimizeButton(element: HTMLElement): HTMLButtonElement {
	const button = element.querySelector<HTMLButtonElement>('button[title="minimize"]');
	if (!button) throw new Error('Minimize button not found');
	return button;
}

function navbarRestore(): HTMLButtonElement | null {
	return window.document.querySelector('[data-mascot-restore="navbar"]');
}

const motionOverlays = () => window.document.querySelectorAll('[data-mascot-transition]');

async function mountNavbar(active = ref(true)) {
	return mount(defineComponent({ setup: () => () => h('nav', [h(MkMascotRestoreButton, { active: active.value })]) }));
}

test('モバイルで最小化すると上部ナビに画像を移し、タップで元の位置へ戻る', async () => {
	state.deviceKind = 'smartphone';
	state.store.displaySettings.value.floatingFlip = true;
	const animations = mockMinimizeAnimations();
	await mountNavbar();
	const floating = await mount(MkMascotFloating);
	expect(floatingRoot(floating)).toBeDefined();
	minimizeButton(floating).click();
	await settle();
	expect(floating.querySelector('[data-mascot-restore="desktop"]')).toBeNull();
	expect(floatingRoot(floating)).toBeUndefined();
	expect(navbarRestore()?.querySelector('img')?.getAttribute('src')).toBe('/cat.png');
	expect(navbarRestore()?.querySelector('img')?.style.transform).toBe('scaleX(-1)');
	expect(animations).toHaveLength(1);
	expect(motionOverlays()).toHaveLength(1);
	animations[0].finish();
	await settle();
	expect(navbarRestore()?.querySelector('img')?.style.visibility).toBe('');
	navbarRestore()!.click();
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(floatingRoot(floating)?.style.left).toBe('40px');
	expect(floatingRoot(floating)?.style.top).toBe('40px');
	expect(animations).toHaveLength(2);
	animations[1].finish();
	await settle();
	expect(motionOverlays()).toHaveLength(0);
	expect(floating.querySelector('[style*="visibility: hidden"]')).toBeNull();
});

test('上部ナビの受け口が無効になるとモバイルのマスコットを自動で戻す', async () => {
	state.deviceKind = 'smartphone';
	const active = ref(true);
	await mountNavbar(active);
	const floating = await mount(MkMascotFloating);
	minimizeButton(floating).click();
	await settle();
	expect(navbarRestore()).not.toBeNull();
	active.value = false;
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(floatingRoot(floating)).toBeDefined();
	active.value = true;
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(floatingRoot(floating)).toBeDefined();
});

test('上部ナビのないモバイル画面では最小化したまま見失わない', async () => {
	state.deviceKind = 'smartphone';
	const floating = await mount(MkMascotFloating);
	minimizeButton(floating).click();
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(floatingRoot(floating)).toBeDefined();
});

test('HataGoesなど表示抑制中の画面には復元ボタンと移動中画像を残さない', async () => {
	state.deviceKind = 'smartphone';
	const animations = mockMinimizeAnimations();
	await mountNavbar();
	const floating = await mount(MkMascotFloating);
	minimizeButton(floating).click();
	await settle();
	expect(navbarRestore()).not.toBeNull();
	expect(motionOverlays()).toHaveLength(1);
	state.route.value = { _parsedRoute: { fullPath: '/hatagoes?view=notifications' } };
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(floatingRoot(floating)).toBeUndefined();
	expect(motionOverlays()).toHaveLength(0);
	expect(animations[0].cancel).toHaveBeenCalled();
	state.route.value = { _parsedRoute: { fullPath: '/timeline' } };
	await settle();
	expect(navbarRestore()).not.toBeNull();
	state.suppressed.value = true;
	await settle();
	expect(navbarRestore()).toBeNull();
});

test('狭いPC画面では最小化画像を上部ナビへ移し、幅を切り替えても復元先を失わない', async () => {
	// 画面を狭くしても、端末別の表示ON/OFFはPC用の設定を使う。
	state.store.displaySettings.value.floatingEnabledMobile = false;
	const compact = ref(true);
	const animations = mockMinimizeAnimations();
	await mountNavbar(compact);
	const floating = await mount(MkMascotFloating);
	minimizeButton(floating).click();
	await settle();
	expect(navbarRestore()?.querySelector('img')?.getAttribute('src')).toBe('/cat.png');
	expect(floating.querySelector('[data-mascot-restore="desktop"]')).toBeNull();
	expect(animations).toHaveLength(1);
	compact.value = false;
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(floating.querySelector('[data-mascot-restore="desktop"]')).not.toBeNull();
	expect(floatingRoot(floating)).toBeUndefined();
	expect(motionOverlays()).toHaveLength(0);
	expect(animations[0].cancel).toHaveBeenCalledOnce();
	compact.value = true;
	await settle();
	expect(floating.querySelector('[data-mascot-restore="desktop"]')).toBeNull();
	expect(navbarRestore()).not.toBeNull();
	navbarRestore()!.click();
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(floatingRoot(floating)).toBeDefined();
});

test('広いPC画面で最小化してから幅を狭めても、上部ナビから元へ戻せる', async () => {
	const compact = ref(false);
	await mountNavbar(compact);
	const floating = await mount(MkMascotFloating);
	minimizeButton(floating).click();
	await settle();
	expect(floating.querySelector('[data-mascot-restore="desktop"]')).not.toBeNull();
	compact.value = true;
	await settle();
	expect(floating.querySelector('[data-mascot-restore="desktop"]')).toBeNull();
	navbarRestore()!.click();
	await settle();
	expect(floatingRoot(floating)).toBeDefined();
});

test('広いPC画面の最小化は既存の右下の復元ボタンを使う', async () => {
	await mountNavbar(ref(false));
	const floating = await mount(MkMascotFloating);
	minimizeButton(floating).click();
	await settle();
	expect(navbarRestore()).toBeNull();
	const restore = floating.querySelector<HTMLButtonElement>('[data-mascot-restore="desktop"]');
	expect(restore?.querySelector('img')?.getAttribute('src')).toBe('/cat.png');
	restore!.click();
	await settle();
	expect(floatingRoot(floating)).toBeDefined();
});

test.each(['preference', 'reduced-motion'] as const)('%s の変更で移動を中断し、その後は即時で縮小・復元する', async mode => {
	state.deviceKind = 'smartphone';
	const animations = mockMinimizeAnimations();
	await mountNavbar();
	const floating = await mount(MkMascotFloating);
	minimizeButton(floating).click();
	await settle();
	expect(motionOverlays()).toHaveLength(1);
	if (mode === 'preference') state.animation.value = false;
	else { state.reducedMotion = true; for (const listener of reducedListeners) listener(); }
	await settle();
	expect(motionOverlays()).toHaveLength(0);
	expect(navbarRestore()?.querySelector('img')?.style.visibility).toBe('');
	expect(animations[0].cancel).toHaveBeenCalled();
	navbarRestore()!.click();
	await settle();
	expect(floatingRoot(floating)).toBeDefined();
	minimizeButton(floating).click();
	await settle();
	expect(navbarRestore()).not.toBeNull();
	expect(animations).toHaveLength(1);
});

test('縮小途中の連打・復元・リサイズ・アンマウントで画像やhidden状態を残さない', async () => {
	state.deviceKind = 'smartphone';
	const animations = mockMinimizeAnimations();
	await mountNavbar();
	const floating = await mount(MkMascotFloating);
	const minimize = minimizeButton(floating);
	minimize.click();
	minimize.click();
	await settle();
	expect(animations).toHaveLength(1);
	navbarRestore()!.click();
	await settle();
	expect(animations[0].cancel).toHaveBeenCalledTimes(1);
	expect(animations).toHaveLength(2);
	expect(motionOverlays()).toHaveLength(1);
	expect(animations[1].frames[0]).toMatchObject({ width: '116px', height: '91px' });
	window.dispatchEvent(new Event('resize'));
	await settle();
	expect(motionOverlays()).toHaveLength(0);
	expect(floating.querySelector('[style*="visibility: hidden"]')).toBeNull();
	minimizeButton(floating).click();
	await settle();
	expect(motionOverlays()).toHaveLength(1);
	unmount(floating);
	await settle();
	expect(navbarRestore()).toBeNull();
	expect(motionOverlays()).toHaveLength(0);
});
