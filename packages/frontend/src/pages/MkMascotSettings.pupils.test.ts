/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットの瞳を増やす): 設定画面で瞳を増やし(そのまま・左右反転でコピー)、瞳ごとに大きさ・可動域を変える。

import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkMascotSettings from './MkMascotSettings.vue';

const fixture = vi.hoisted(() => ({
	character: null as any,
	saved: null as any,
	displaySettings: null as any,
	chooseDriveFile: vi.fn(),
}));

vi.mock('@/i.js', () => ({ $i: { policies: { canUseMascot: true } } }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => String(key) }) } },
	tsx: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => (value: unknown) => `${String(key)}:${JSON.stringify(value)}` }) } },
} }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: fixture.chooseDriveFile }));
vi.mock('@/utility/mascot-transfer-client.js', () => ({ createMascotTransferDeps: vi.fn() }));
vi.mock('@/os.js', () => ({ toast: vi.fn(), alert: vi.fn(), confirm: vi.fn(), popup: vi.fn(), post: vi.fn(), postDirect: vi.fn(), claimZIndex: vi.fn(() => 1000) }));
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

const defaultPupil = { url: '/files/picked.png', driveFileId: 'picked', x: 0.42, y: 0.44, size: 0.14, flip: false, order: 'front', rangeX: 0.035, rangeY: 0.03, smooth: 0.5, gx: null, gy: null };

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

function input(el: HTMLInputElement, value: string) {
	el.value = value;
	el.dispatchEvent(new Event('input'));
}

async function click(element: HTMLElement, selector: string) {
	q<HTMLButtonElement>(element, selector).click();
	await settle();
}

async function turnOn(element: HTMLElement) {
	await click(element, '[data-eye-toggle]');
}

const tabs = (element: HTMLElement) => [...element.querySelectorAll<HTMLButtonElement>('[data-pupil-tab]')];
const selectedTab = (element: HTMLElement) => tabs(element).findIndex(tab => tab.getAttribute('aria-pressed') === 'true');

beforeEach(() => {
	vi.clearAllMocks();
	fixture.character = character();
	fixture.saved = null;
	fixture.displaySettings.value = { floatingX: 40, floatingY: 50, floatingBackdropOpacity: 0.25, floatingBackdropColor: '#000000', floatingEnabledDesktop: true, floatingEnabledMobile: false, idleMinSec: 5, idleMaxSec: 12, floatingOutlineWidth: 0, floatingOutlineColor: '#ffffff', eyeFollowDesktop: true, eyeFollowMobile: true, eyeReturnSec: 3, postFormDecoDesktop: true, postFormDecoMobile: false };
	fixture.chooseDriveFile.mockResolvedValue([{ id: 'picked', url: '/files/picked.png', type: 'image/png', size: 1000 }]);
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
	for (const item of mounted.splice(0)) { item.app.unmount(); item.element.remove(); }
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test('目の追従をオンにすると、選んだ絵で瞳が1つでき、新しい形で保存される', async () => {
	const element = await mount();
	await turnOn(element);
	expect(tabs(element)).toHaveLength(1);
	expect(selectedTab(element)).toBe(0);
	const saved = await save(element);
	expect(saved.expressions[0].eye).toEqual({ pupils: [defaultPupil] });
	expect(saved.expressions[1].eye).toBeNull();
});

test('「そのままコピー」で同じ絵・同じ向きの瞳が瞳1つ分右に並び、増えた瞳を選ぶ', async () => {
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-pupil-copy="plain"]');
	expect(tabs(element)).toHaveLength(2);
	expect(selectedTab(element)).toBe(1);
	const saved = await save(element);
	expect(saved.expressions[0].eye.pupils).toEqual([defaultPupil, { ...defaultPupil, x: 0.56 }]);
});

test('「左右反転してコピー」で真ん中を挟んだ反対側に反転した瞳が増える', async () => {
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-pupil-copy="mirror"]');
	const saved = await save(element);
	expect(saved.expressions[0].eye.pupils).toEqual([defaultPupil, { ...defaultPupil, x: 0.58, flip: true }]);
});

test('瞳は4つまで。4つになるとコピーと追加はできない', async () => {
	const element = await mount();
	await turnOn(element);
	for (let i = 0; i < 3; i++) await click(element, '[data-pupil-copy="plain"]');
	expect(tabs(element)).toHaveLength(4);
	expect(q<HTMLButtonElement>(element, '[data-pupil-copy="plain"]').disabled).toBe(true);
	expect(q<HTMLButtonElement>(element, '[data-pupil-copy="mirror"]').disabled).toBe(true);
	expect(q<HTMLButtonElement>(element, '[data-pupil-add]').disabled).toBe(true);
});

test('大きさ・可動域・なめらかさ・重ね順・左右反転は選んでいる瞳だけ変わる', async () => {
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-pupil-copy="plain"]');
	input(q<HTMLInputElement>(element, '[data-pupil-size]'), '0.3');
	input(q<HTMLInputElement>(element, '[data-eye-range="x"]'), '0.08');
	input(q<HTMLInputElement>(element, '[data-eye-range="y"]'), '0.06');
	input(q<HTMLInputElement>(element, '[data-eye-smooth]'), '0.9');
	await click(element, '[data-eye-order="back"]');
	await click(element, '[data-pupil-flip]');
	const saved = await save(element);
	expect(saved.expressions[0].eye.pupils).toEqual([defaultPupil, { ...defaultPupil, x: 0.56, size: 0.3, rangeX: 0.08, rangeY: 0.06, smooth: 0.9, order: 'back', flip: true }]);
});

test('瞳を切り替えると、その瞳の値が操作に出る', async () => {
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-pupil-copy="plain"]');
	input(q<HTMLInputElement>(element, '[data-pupil-size]'), '0.3');
	await settle();
	tabs(element)[0].click();
	await settle();
	expect(selectedTab(element)).toBe(0);
	expect(q<HTMLInputElement>(element, '[data-pupil-size]').value).toBe('0.14');
});

test('選んでいる瞳を消す。1つしか無いときは消せない(追従のオフで外す)', async () => {
	const element = await mount();
	await turnOn(element);
	expect(q<HTMLButtonElement>(element, '[data-pupil-remove]').disabled).toBe(true);
	await click(element, '[data-pupil-copy="mirror"]');
	await click(element, '[data-pupil-remove]');
	expect(tabs(element)).toHaveLength(1);
	expect(selectedTab(element)).toBe(0);
	expect((await save(element)).expressions[0].eye.pupils).toEqual([defaultPupil]);
});

test('別の絵で瞳を足せる', async () => {
	const element = await mount();
	await turnOn(element);
	fixture.chooseDriveFile.mockResolvedValue([{ id: 'other', url: '/files/other.png', type: 'image/png', size: 1000 }]);
	await click(element, '[data-pupil-add]');
	expect(tabs(element)).toHaveLength(2);
	expect(selectedTab(element)).toBe(1);
	expect((await save(element)).expressions[0].eye.pupils[1]).toEqual({ ...defaultPupil, url: '/files/other.png', driveFileId: 'other' });
});

test('選んでいる瞳の絵だけを差し替えられる', async () => {
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-pupil-copy="plain"]');
	fixture.chooseDriveFile.mockResolvedValue([{ id: 'other', url: '/files/other.png', type: 'image/png', size: 1000 }]);
	await click(element, '[data-pupil-image]');
	const pupils = (await save(element)).expressions[0].eye.pupils;
	expect(pupils.map((p: any) => p.driveFileId)).toEqual(['picked', 'other']);
});

test('プレビューに瞳を全部描き、つまみのドラッグで選んだ瞳を動かす', async () => {
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-pupil-copy="mirror"]');
	const stage = q<HTMLElement>(element, '[data-preview-stage]');
	expect(stage.querySelectorAll('[data-mascot-pupil]')).toHaveLength(2);
	const img = stage.querySelector<HTMLImageElement>('img')!;
	img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 200, right: 100, bottom: 200, x: 0, y: 0, toJSON: () => ({}) });
	const handles = stage.querySelectorAll<SVGElement>('[data-pupil-handle]');
	expect(handles).toHaveLength(2);
	// 瞳の中心(0.42, 0.44)を押してドラッグする
	handles[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 42, clientY: 88 }));
	window.dispatchEvent(new MouseEvent('pointermove', { clientX: 30, clientY: 80 }));
	window.dispatchEvent(new MouseEvent('pointerup'));
	await settle();
	expect(selectedTab(element)).toBe(0);
	const pupils = (await save(element)).expressions[0].eye.pupils;
	expect(pupils[0]).toMatchObject({ x: 0.3, y: 0.4 });
	expect(pupils[1]).toMatchObject({ x: 0.58, y: 0.44 });
});

// 互換性: 今までの1枚重ねの瞳は、触らなければ今の形のまま保存する
test('今までの瞳は、瞳の設定を触らなければ今の形のまま保存される', async () => {
	const legacy = { url: '/files/eye.png', driveFileId: 'eye', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.48, cy: 0.4, smooth: 0.7 };
	fixture.character.expressions[0].eye = legacy;
	const element = await mount();
	expect(tabs(element)).toHaveLength(1);
	expect((await save(element)).expressions[0].eye).toEqual(legacy);
});

test('今までの瞳を触ると、大きさ100%・真ん中・元の目線の基準の瞳1つとして新しい形になる', async () => {
	fixture.character.expressions[0].eye = { url: '/files/eye.png', driveFileId: 'eye', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.48, cy: 0.4, smooth: 0.7 };
	const element = await mount();
	input(q<HTMLInputElement>(element, '[data-eye-smooth]'), '0.2');
	await settle();
	expect((await save(element)).expressions[0].eye).toEqual({ pupils: [
		{ url: '/files/eye.png', driveFileId: 'eye', x: 0.5, y: 0.5, size: 1, flip: false, order: 'back', rangeX: 0.05, rangeY: 0.04, smooth: 0.2, gx: 0.48, gy: 0.4 },
	] });
});

// 旗鯖fork(マスコットの瞳の編集を落ち着かせる): プレビューの一時停止(開いたときは止まっている)と、瞳そのものをつかむドラッグ。
const stageOf = (element: HTMLElement) => q<HTMLElement>(element, '[data-preview-stage]');
const pupilShift = (element: HTMLElement) => [...stageOf(element).querySelectorAll<HTMLElement>('[data-mascot-pupil]')].map(p => p.style.transform);

function stubPreviewPortrait(element: HTMLElement) {
	const img = stageOf(element).querySelector<HTMLImageElement>('img')!;
	img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
	Object.defineProperty(img, 'clientWidth', { configurable: true, value: 100 });
	return img;
}

test('開いたときはプレビューが一時停止していて、ボタンで再生と一時停止を切り替える', async () => {
	const element = await mount();
	const button = q<HTMLButtonElement>(element, '[data-preview-pause]');
	expect(button.getAttribute('aria-pressed')).toBe('true');
	expect(stageOf(element).getAttribute('data-preview-playing')).toBe('false');
	await click(element, '[data-preview-pause]');
	expect(button.getAttribute('aria-pressed')).toBe('false');
	expect(stageOf(element).getAttribute('data-preview-playing')).toBe('true');
});

test('一時停止中は瞳がポインターを追わず、再生すると追う', async () => {
	vi.useFakeTimers();
	const element = await mount();
	await turnOn(element);
	stubPreviewPortrait(element);
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 5000, clientY: 44 }));
	await vi.advanceTimersByTimeAsync(600);
	await settle();
	expect(pupilShift(element)).toEqual(['translate(-50%, -50%)']);
	await click(element, '[data-preview-pause]');
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 4000, clientY: 44 }));
	await vi.advanceTimersByTimeAsync(600);
	await settle();
	expect(pupilShift(element)[0]).toMatch(/^translate\(-50%, -50%\) translate\(3\.\d+px/);
	vi.useRealTimers();
});

test('一時停止中は吹き出しも動かないが、「動きを再生」を押したときだけ一度動く', async () => {
	vi.useFakeTimers();
	const element = await mount();
	await click(element, '[data-bubble-enter="fade"]');
	const box = () => stageOf(element).querySelector('[data-mascot-bubble-box]')!;
	await click(element, '[data-bubble-replay]');
	await vi.advanceTimersByTimeAsync(500);
	await settle();
	expect(box().getAttribute('data-motion')).toBe('in-fade');
	vi.useRealTimers();
});

test('瞳そのもの(点線の四角)をつかんで動かせ、選んでいる瞳が一番上でつかまれる', async () => {
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-pupil-copy="plain"]');
	const img = stubPreviewPortrait(element);
	void img;
	// 選んでいる瞳(2つ目)の四角が最後に描かれる＝重なったら上でつかまれる
	const handles = [...stageOf(element).querySelectorAll<SVGElement>('[data-pupil-handle]')];
	expect(handles.map(h => h.getAttribute('data-pupil-handle'))).toEqual(['0', '1']);
	expect(handles.every(h => h.tagName.toLowerCase() === 'rect')).toBe(true);
	tabs(element)[0].click();
	await settle();
	expect([...stageOf(element).querySelectorAll('[data-pupil-handle]')].map(h => h.getAttribute('data-pupil-handle'))).toEqual(['1', '0']);
});

test('瞳をドラッグしている間は、再生中でも瞳はポインターを追わない', async () => {
	vi.useFakeTimers();
	const element = await mount();
	await turnOn(element);
	await click(element, '[data-preview-pause]');
	stubPreviewPortrait(element);
	stageOf(element).querySelector<SVGElement>('[data-pupil-handle="0"]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 42, clientY: 44 }));
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 50 }));
	await vi.advanceTimersByTimeAsync(600);
	await settle();
	expect(pupilShift(element)).toEqual(['translate(-50%, -50%)']);
	window.dispatchEvent(new MouseEvent('pointerup'));
	await settle();
	const pupils = (await save(element)).expressions[0].eye.pupils;
	expect(pupils[0]).toMatchObject({ x: 0.6, y: 0.5 });
	vi.useRealTimers();
});

test('瞳の四角の端をつかんでも、瞳は手元へ飛ばずにつかんだ分だけ動く', async () => {
	const element = await mount();
	await turnOn(element);
	stubPreviewPortrait(element);
	// 瞳の中心(42, 44)から右へ 10px の所をつかみ、さらに右へ 10px 動かす
	stageOf(element).querySelector<SVGElement>('[data-pupil-handle="0"]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 52, clientY: 44 }));
	window.dispatchEvent(new PointerEvent('pointermove', { clientX: 62, clientY: 44 }));
	window.dispatchEvent(new MouseEvent('pointerup'));
	await settle();
	expect((await save(element)).expressions[0].eye.pupils[0]).toMatchObject({ x: 0.52, y: 0.44 });
});
