/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): 設定画面の新しい操作(吹き出しの形・見た目・目の追従・くっきり縁・投稿フォームの装飾)。

import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkMascotSettings from './MkMascotSettings.vue';
import { mascotDecoAdjustSession } from '@/utility/mascot-postform-deco.js';

const fixture = vi.hoisted(() => ({
	character: null as any,
	saved: null as any,
	chooseDriveFile: vi.fn(),
	saveDisplaySettings: vi.fn(),
	displaySettings: null as any,
	toast: vi.fn(),
	alert: vi.fn(),
	post: vi.fn(),
	postDirect: vi.fn(),
	ui: 'simple' as string | null,
	deckMode: false,
}));

vi.mock('@/i.js', () => ({ $i: { policies: { canUseMascot: true } } }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => String(key) }) } },
	tsx: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => (value: unknown) => `${String(key)}:${JSON.stringify(value)}` }) } },
} }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: fixture.chooseDriveFile }));
vi.mock('@/utility/mascot-transfer-client.js', () => ({ createMascotTransferDeps: vi.fn() }));
vi.mock('@/os.js', () => ({ toast: fixture.toast, alert: fixture.alert, confirm: vi.fn(), popup: vi.fn(), post: fixture.post, postDirect: fixture.postDirect }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: (key: string) => key === 'ui' ? fixture.ui : null } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: new Proxy({}, { get: (_, key) => key === 'simpleUi.deckMode' ? fixture.deckMode : undefined }) } }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/components/SettingsEmbeddedWindow.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/MkMascotImportSelectDialog.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('button', slots.default?.()) }) }));
vi.mock('@/components/MkModalWindow.vue', () => ({ default: defineComponent({
	props: { okButtonDisabled: Boolean },
	emits: ['ok'],
	setup: (props, { slots, emit }) => () => h('div', [
		h('button', { 'data-save': true, disabled: props.okButtonDisabled, onClick: () => emit('ok') }, 'save'),
		slots.default?.(),
	]),
}) }));
vi.mock('@/utility/mascot-store.js', () => {
	fixture.displaySettings = ref({});
	return {
		displaySettings: fixture.displaySettings,
		loadDisplaySettings: vi.fn(), loadMascot: vi.fn(), saveDisplaySettings: fixture.saveDisplaySettings,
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
		phrases: [{ id: 'p0', text: 'こんにちは', expressionId: 'normal' }, { id: 'p1', text: 'やあ', expressionId: 'smile' }],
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

function q<T extends HTMLElement>(element: HTMLElement, selector: string): T {
	const found = element.querySelector<T>(selector);
	if (!found) throw new Error(`Not found: ${selector}`);
	return found;
}

function input(el: HTMLInputElement, value: string) {
	el.value = value;
	el.dispatchEvent(new Event('input'));
}

beforeEach(() => {
	vi.clearAllMocks();
	fixture.character = character();
	fixture.saved = null;
	fixture.displaySettings.value = { floatingX: 40, floatingY: 50, floatingBackdropOpacity: 0.25, floatingBackdropColor: '#000000', floatingEnabledDesktop: true, floatingEnabledMobile: false, idleMinSec: 5, idleMaxSec: 12, floatingOutlineWidth: 0, floatingOutlineColor: '#ffffff', eyeFollowDesktop: true, eyeFollowMobile: true, eyeReturnSec: 3, postFormDecoDesktop: true, postFormDecoMobile: false };
	fixture.saveDisplaySettings.mockImplementation(async (next: unknown) => { fixture.displaySettings.value = next; });
	fixture.chooseDriveFile.mockResolvedValue([{ id: 'picked', url: '/files/picked.png', type: 'image/png', size: 1000 }]);
	fixture.ui = 'simple';
	fixture.deckMode = false;
	mascotDecoAdjustSession.value = null;
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
	for (const item of mounted.splice(0)) { item.app.unmount(); item.element.remove(); }
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test('吹き出しの形を選ぶと、プレビュー中の表情だけその形で保存される', async () => {
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-bubble-shape="cloud"]').click();
	await settle();
	expect(q(element, '[data-bubble-shape="cloud"]').getAttribute('aria-pressed')).toBe('true');
	const saved = await save(element);
	expect(saved.expressions.map((e: any) => e.bubbleShape)).toEqual(['cloud', 'round']);
});

test('「この形をすべての表情に使う」で全部の表情が同じ形になる', async () => {
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-bubble-shape="burst"]').click();
	q<HTMLButtonElement>(element, '[data-apply-shape-all]').click();
	await settle();
	const saved = await save(element);
	expect(saved.expressions.map((e: any) => e.bubbleShape)).toEqual(['burst', 'burst']);
});

test('目の追従をオンにすると瞳の画像を選び、既定値つきで保存される', async () => {
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-eye-toggle]').click();
	await settle();
	expect(fixture.chooseDriveFile).toHaveBeenCalledOnce();
	q<HTMLButtonElement>(element, '[data-eye-order="back"]').click();
	input(q<HTMLInputElement>(element, '[data-eye-range="x"]'), '0.5');
	input(q<HTMLInputElement>(element, '[data-eye-smooth]'), '0.8');
	await settle();
	const saved = await save(element);
	// 旗鯖fork(マスコットの瞳を増やす): 新しく作る瞳は、瞳ごとに位置・大きさを持つ形で保存する
	expect(saved.expressions[0].eye).toEqual({ pupils: [{ url: '/files/picked.png', driveFileId: 'picked', x: 0.42, y: 0.44, size: 0.14, flip: false, order: 'back', rangeX: 0.15, rangeY: 0.03, smooth: 0.8, gx: null, gy: null }] });
	expect(saved.expressions[1].eye).toBeNull();
});

test('瞳の画像を選ぶのをやめたら目の追従はオフのまま', async () => {
	fixture.chooseDriveFile.mockResolvedValue([]);
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-eye-toggle]').click();
	await settle();
	expect(element.querySelector('[data-eye-order]')).toBeNull();
	expect((await save(element)).expressions[0].eye).toBeNull();
});

test('目の追従をオフにすると瞳の設定を外す', async () => {
	fixture.character.expressions[0].eye = { url: '/files/eye.png', driveFileId: 'eye', order: 'front' };
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-eye-toggle]').click();
	await settle();
	expect((await save(element)).expressions[0].eye).toBeNull();
});

test('吹き出しの見た目(縁・背景・影・動き)はキャラ単位で保存される', async () => {
	const element = await mount();
	input(q<HTMLInputElement>(element, '[data-bubble-style="borderWidth"]'), '3');
	input(q<HTMLInputElement>(element, '[data-bubble-style="bgColor"]'), '#fff7e6');
	input(q<HTMLInputElement>(element, '[data-bubble-style="borderColor"]'), '#e98d7a');
	q<HTMLButtonElement>(element, '[data-bubble-style="shadow"]').click();
	q<HTMLButtonElement>(element, '[data-bubble-enter="type"]').click();
	q<HTMLButtonElement>(element, '[data-bubble-exit="float"]').click();
	q<HTMLButtonElement>(element, '[data-bubble-speed="fast"]').click();
	await settle();
	let saved = await save(element);
	expect(saved.bubbleStyle).toEqual({ borderWidth: 3, borderColor: '#e98d7a', bgColor: '#fff7e6', shadow: false, enter: 'type', exit: 'float', speed: 'fast' });
	q<HTMLButtonElement>(element, '[data-bubble-style-clear="bgColor"]').click();
	await settle();
	saved = await save(element);
	expect(saved.bubbleStyle.bgColor).toBeNull();
});

test('くっきり縁と目の追従(全体)と装飾の表示は端末共通の表示設定に保存される', async () => {
	const element = await mount();
	input(q<HTMLInputElement>(element, '[data-display="floatingOutlineWidth"]'), '3');
	expect(fixture.saveDisplaySettings).toHaveBeenLastCalledWith(expect.objectContaining({ floatingOutlineWidth: 3 }));
	input(q<HTMLInputElement>(element, '[data-display="floatingOutlineColor"]'), '#123456');
	expect(fixture.saveDisplaySettings).toHaveBeenLastCalledWith(expect.objectContaining({ floatingOutlineColor: '#123456' }));
	q<HTMLButtonElement>(element, '[data-display="eyeFollowDesktop"]').click();
	expect(fixture.saveDisplaySettings).toHaveBeenLastCalledWith(expect.objectContaining({ eyeFollowDesktop: false }));
	input(q<HTMLInputElement>(element, '[data-display="eyeReturnSec"]'), '99');
	expect(fixture.saveDisplaySettings).toHaveBeenLastCalledWith(expect.objectContaining({ eyeReturnSec: 30 }));
	fixture.character.postFormDeco = null;
});

test('投稿フォームの装飾は絵を選ぶと既定の位置で保存され、外すと無くなる', async () => {
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-deco-choose]').click();
	await settle();
	let saved = await save(element);
	expect(saved.postFormDeco).toEqual({ url: '/files/picked.png', driveFileId: 'picked', enter: 'peek', pc: { x: -2, y: 8, size: 84, layer: 'front', flip: false }, sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false } });
	q<HTMLButtonElement>(element, '[data-deco-enter="pop"]').click();
	q<HTMLButtonElement>(element, '[data-display="postFormDecoMobile"]').click();
	expect(fixture.saveDisplaySettings).toHaveBeenLastCalledWith(expect.objectContaining({ postFormDecoMobile: true }));
	await settle();
	saved = await save(element);
	expect(saved.postFormDeco.enter).toBe('pop');
	q<HTMLButtonElement>(element, '[data-deco-remove]').click();
	await settle();
	saved = await save(element);
	expect(saved.postFormDeco).toBeNull();
});

test('「投稿フォームを開いて位置を調整」で本物の投稿フォームを位置調整モードで開き、保存した位置を作業中のデータに戻す', async () => {
	fixture.character.postFormDeco = { url: '/files/deco.png', driveFileId: 'deco', enter: 'peek', pc: { x: -2, y: 8, size: 84, layer: 'front', flip: false }, sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false } };
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-deco-adjust]').click();
	await vi.waitFor(() => expect(fixture.postDirect).toHaveBeenCalledOnce());
	// Hatask などの横取りに渡さず、必ず本物の投稿フォームを開く
	expect(fixture.post).not.toHaveBeenCalled();
	const session = mascotDecoAdjustSession.value!;
	expect(session.device).toBe('pc');
	expect(session.deco.pc).toEqual({ x: -2, y: 8, size: 84, layer: 'front', flip: false });
	session.done({ ...session.deco, pc: { x: 10, y: 4, size: 90, layer: 'clip', flip: true } });
	await settle();
	expect(fixture.toast).toHaveBeenCalledWith('decoSavedToSettings');
	expect(q(element, '[data-deco-readout="pc"]').textContent).toContain('"size":90');
	const saved = await save(element);
	expect(saved.postFormDeco.pc).toEqual({ x: 10, y: 4, size: 90, layer: 'clip', flip: true });
});

test('やめたときは作業中のデータを変えない', async () => {
	fixture.character.postFormDeco = { url: '/files/deco.png', driveFileId: 'deco', enter: 'peek', pc: { x: -2, y: 8, size: 84, layer: 'front', flip: false }, sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false } };
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-deco-adjust]').click();
	await vi.waitFor(() => expect(mascotDecoAdjustSession.value).not.toBeNull());
	mascotDecoAdjustSession.value!.done(null);
	await settle();
	expect(fixture.toast).not.toHaveBeenCalledWith('decoSavedToSettings');
	expect((await save(element)).postFormDeco.pc).toEqual({ x: -2, y: 8, size: 84, layer: 'front', flip: false });
});

test.each([['hataskey3', false], ['deck', false], ['simple', true]] as const)('ui %s では位置を調整できないことを伝え、投稿フォームを開かない', async (ui, deckMode) => {
	fixture.ui = ui;
	fixture.deckMode = deckMode;
	fixture.character.postFormDeco = { url: '/files/deco.png', driveFileId: 'deco' };
	const element = await mount();
	q<HTMLButtonElement>(element, '[data-deco-adjust]').click();
	await vi.waitFor(() => expect(fixture.alert).toHaveBeenCalledWith(expect.objectContaining({ text: 'adjustOnlyHataskeyUi' })));
	expect(fixture.post).not.toHaveBeenCalled();
	expect(fixture.postDirect).not.toHaveBeenCalled();
	expect(mascotDecoAdjustSession.value).toBeNull();
});
