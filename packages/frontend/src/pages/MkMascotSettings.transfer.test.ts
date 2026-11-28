/* SPDX-License-Identifier: AGPL-3.0-only */

import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkMascotSettings from './MkMascotSettings.vue';
import { MascotTransferError } from '@/utility/mascot-transfer.js';

const fixture = vi.hoisted(() => ({
	character: null as any,
	saved: null as any,
	exportImages: vi.fn(),
	importImages: vi.fn(),
	createDeps: vi.fn((signal: AbortSignal) => ({ signal, origin: 'https://mascot.example' })),
	toast: vi.fn(),
	alert: vi.fn(),
	saveDisplaySettings: vi.fn(),
	maxExpressions: 5,
	popup: vi.fn(),
	disposeSelection: vi.fn(),
}));

vi.mock('@/i.js', () => ({ $i: { policies: { canUseMascot: true } } }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => String(key) }) } },
	tsx: { _hata: { _mascotSettings: new Proxy({}, { get: (_, key) => (value: unknown) => `${String(key)}:${JSON.stringify(value)}` }) } },
} }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: vi.fn() }));
vi.mock('@/utility/mascot-transfer-client.js', () => ({ createMascotTransferDeps: fixture.createDeps }));
vi.mock('@/utility/mascot-transfer.js', async (importOriginal) => ({
	...await importOriginal<typeof import('@/utility/mascot-transfer.js')>(),
	exportMascotImages: fixture.exportImages,
	importMascotImages: fixture.importImages,
}));
vi.mock('@/os.js', () => ({ toast: fixture.toast, alert: fixture.alert, confirm: vi.fn(), popup: fixture.popup }));
vi.mock('@/components/settings-redesign/SettingsControlRelated.vue', () => ({ default: defineComponent({ setup: () => () => null }) }));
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
vi.mock('@/utility/mascot-store.js', () => ({
	displaySettings: ref({ floatingX: 40, floatingY: 50, floatingBackdropOpacity: 0.25, floatingBackdropColor: '#000000', floatingEnabledDesktop: true, floatingEnabledMobile: false, idleMinSec: 5, idleMaxSec: 12 }),
	loadDisplaySettings: vi.fn(), loadMascot: vi.fn(), saveDisplaySettings: fixture.saveDisplaySettings,
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async (endpoint: string, data: unknown) => {
	if (endpoint === 'hata/mascot/update') { fixture.saved = JSON.parse(JSON.stringify(data)); return { ok: true }; }
	return { consented: true, limits: { maxExpressions: fixture.maxExpressions }, data: { activeCharacterId: fixture.character.id, showName: true, characters: [JSON.parse(JSON.stringify(fixture.character))] } };
}) }));

const mounted: { app: ReturnType<typeof createApp>; element: HTMLElement }[] = [];
const pickers: HTMLInputElement[] = [];
const downloads: { href: string; name: string }[] = [];
const blobs: Blob[] = [];
const tails = ['left', 'right', 'top', 'bottom'] as const;
const specialSlots = ['notifyExpression', 'notifyExpression2', 'birthdayExpression', 'charBirthdayExpression'] as const;

function character(name: string) {
	const image = (id: string, index: number) => ({
		id, label: id, url: `https://old.example/${id}.png`, driveFileId: `old-${id}`,
		bubbleX: 0.4, bubbleY: index % 2 ? 0.9 : 0.1, bubbleTail: tails[index], bubbleScale: 1,
		motion: 'none', motionIntensity: 1,
	});
	return {
		id: name, name,
		expressions: tails.map((_, index) => ({ ...image(`normal-${index}`, index), questionEnabled: true, qBubbleTail: tails[index] })),
		phrases: tails.map((_, index) => ({ id: `phrase-${index}`, text: `台詞${index}`, expressionId: `normal-${index}` })),
		notifyExpression: { ...image('notify', 0), text: '通知', exclaimEnabled: true, eBubbleTail: 'top' },
		notifyExpression2: { ...image('notify2', 1), text: '通知2', exclaimEnabled: true, eBubbleTail: 'bottom' },
		birthdayExpression: { ...image('birthday', 2), text: '誕生日' },
		charBirthdayEnabled: true, charBirthdayMonth: 1, charBirthdayDay: 2,
		charBirthdayExpression: { ...image('char-birthday', 3), text: 'キャラ誕生日' },
	};
}

const assets = [{ mimeType: 'image/png', base64: 'iVBORw0KGgo=', references: [{ url: 'https://old.example/normal-0.png', driveFileId: 'old-normal-0' }] }];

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

function button(element: HTMLElement, label: string): HTMLButtonElement {
	const result = [...element.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === label);
	if (!result) throw new Error(`Button not found: ${label}`);
	return result;
}

async function chooseFile(element: HTMLElement, data: unknown): Promise<HTMLInputElement> {
	button(element, 'importFile').click();
	const picker = pickers.at(-1);
	if (!picker) throw new Error('File picker was not opened');
	const text = JSON.stringify(data);
	Object.defineProperty(picker, 'files', { configurable: true, value: [{ size: text.length, text: async () => text }] });
	picker.dispatchEvent(new Event('change'));
	await settle();
	return picker;
}

function importPayload() {
	return { format: 'hmtk', version: 2, character: character('Imported'), assets, showName: false, floating: { floatingX: 80, floatingY: 90 } };
}

function remapImages(source: any) {
	const result = JSON.parse(JSON.stringify(source));
	result.expressions.forEach((image: any, index: number) => { image.url = `/restored/normal-${index}.png`; image.driveFileId = `restored-normal-${index}`; });
	for (const slot of specialSlots) { result[slot].url = `/restored/${slot}.png`; result[slot].driveFileId = `restored-${slot}`; }
	return result;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	fixture.character = character('Existing');
	fixture.saved = null;
	fixture.maxExpressions = 5;
	fixture.popup.mockReset().mockReturnValue({ dispose: fixture.disposeSelection });
	fixture.exportImages.mockReset().mockImplementation(async (source: unknown) => ({ character: JSON.parse(JSON.stringify(source)), assets }));
	fixture.importImages.mockReset().mockImplementation(async (source: unknown) => remapImages(source));
	fixture.saveDisplaySettings.mockResolvedValue(undefined);
	pickers.length = 0;
	downloads.length = 0;
	blobs.length = 0;
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { blobs.push(blob as Blob); return `blob:mascot-test-${blobs.length}`; });
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
	vi.spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloads.push({ href: this.href, name: this.download }); });
	vi.spyOn(window.HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) { if (this.type === 'file') pickers.push(this); });
});

afterEach(() => {
	for (const item of mounted.splice(0)) { item.app.unmount(); item.element.remove(); }
	vi.clearAllTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('書き出し操作は通常・特別表情をhelperへ渡し、画像同梱のversion 2ファイルを生成する', async () => {
	const element = await mount();
	button(element, 'exportCharacter').click();
	await settle();
	expect(fixture.exportImages).toHaveBeenCalledOnce();
	const source = fixture.exportImages.mock.calls[0][0];
	expect(source.expressions.map((image: any) => image.bubbleTail)).toEqual(tails);
	expect(specialSlots.map(slot => source[slot].bubbleTail)).toEqual(tails);
	expect(fixture.createDeps).toHaveBeenCalledWith(expect.any(AbortSignal));
	expect(blobs).toHaveLength(1);
	const payload = JSON.parse(await blobs[0].text());
	expect(payload).toMatchObject({ format: 'hmtk', version: 2, assets, showName: true });
	expect(payload.floating).not.toHaveProperty('floatingX');
	expect(payload.floating).not.toHaveProperty('floatingY');
	expect(payload.character).toEqual(JSON.parse(JSON.stringify(source)));
	expect(downloads).toEqual([{ href: 'blob:mascot-test-1', name: 'Existing.hmtk' }]);
	expect(fixture.toast).toHaveBeenCalledExactlyOnceWith('exported');
});

test('ファイル選択でassetsをhelperへ渡し、復元した通常・特別画像と4方向を保存する', async () => {
	const element = await mount();
	await chooseFile(element, importPayload());
	expect(fixture.importImages).toHaveBeenCalledOnce();
	const [source, passedAssets, deps] = fixture.importImages.mock.calls[0];
	expect(passedAssets).toEqual(assets);
	expect(deps.signal).toBeInstanceOf(AbortSignal);
	expect(source.expressions.map((image: any) => image.bubbleTail)).toEqual(tails);
	expect(source.expressions.map((image: any) => image.qBubbleTail)).toEqual(tails);
	expect(specialSlots.map(slot => source[slot].bubbleTail)).toEqual(tails);
	expect(fixture.toast).toHaveBeenCalledExactlyOnceWith('importedReview');
	// 旧ファイルに別端末の座標が含まれていても、現在の端末の位置を保つ。
	expect(fixture.saveDisplaySettings).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ floatingX: 40, floatingY: 50 }));
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	expect(fixture.saved.characters).toHaveLength(2);
	const imported = fixture.saved.characters[1];
	expect(imported.expressions.map((image: any) => [image.url, image.driveFileId, image.bubbleTail, image.qBubbleTail])).toEqual(tails.map((tail, index) => [`/restored/normal-${index}.png`, `restored-normal-${index}`, tail, tail]));
	for (const [index, slot] of specialSlots.entries()) expect(imported[slot]).toMatchObject({ url: `/restored/${slot}.png`, driveFileId: `restored-${slot}`, bubbleTail: tails[index] });
	expect(imported.notifyExpression.eBubbleTail).toBe('top');
	expect(imported.notifyExpression2.eBubbleTail).toBe('bottom');
	expect(imported.phrases.map((phrase: any) => phrase.expressionId)).toEqual(imported.expressions.map((image: any) => image.id));
	expect(fixture.saved.activeCharacterId).toBe(imported.id);
	expect(fixture.saved.showName).toBe(false);
});

test('画像復元が失敗した場合はキャラや表示設定を追加せず、成功を通知しない', async () => {
	fixture.importImages.mockRejectedValueOnce(new MascotTransferError('IMAGE_FETCH_FAILED', 'notifyExpression', '通知画像'));
	const element = await mount();
	await chooseFile(element, importPayload());
	expect(fixture.alert).toHaveBeenCalledWith({ type: 'error', text: expect.stringContaining('通知画像') });
	expect(fixture.toast).not.toHaveBeenCalled();
	expect(fixture.saveDisplaySettings).not.toHaveBeenCalled();
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	expect(fixture.saved.characters.map((item: any) => item.name)).toEqual(['Existing']);
	expect(fixture.saved.activeCharacterId).toBe('Existing');
	expect(fixture.saved.showName).toBe(true);
});

test('画像書き出しが失敗した場合は不完全なファイルや成功通知を作らない', async () => {
	fixture.exportImages.mockRejectedValueOnce(new MascotTransferError('IMAGE_FETCH_FAILED', 'birthdayExpression'));
	const element = await mount();
	button(element, 'exportCharacter').click();
	await settle();
	expect(fixture.alert).toHaveBeenCalledWith({ type: 'error', text: expect.stringContaining('birthdayChip') });
	expect(blobs).toHaveLength(0);
	expect(downloads).toHaveLength(0);
	expect(fixture.toast).not.toHaveBeenCalled();
});

test('書き出し中の連打では書き出し・読み込み・保存を重ねて開始しない', async () => {
	let complete!: (result: unknown) => void;
	fixture.exportImages.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
	const element = await mount();
	const exportButton = button(element, 'exportCharacter');
	exportButton.click();
	exportButton.click();
	button(element, 'importFile').click();
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	expect(fixture.exportImages).toHaveBeenCalledOnce();
	expect(pickers).toHaveLength(0);
	expect(fixture.saved).toBeNull();
	expect(exportButton.disabled).toBe(true);
	expect(element.querySelector('[role="status"]')?.textContent).toBe('exporting');
	complete({ character: fixture.character, assets });
	await settle();
	expect(blobs).toHaveLength(1);
	expect(exportButton.disabled).toBe(false);
});

test('読み込み中のchange再送や他の操作で復元・キャラ追加が重複しない', async () => {
	let complete!: (result: unknown) => void;
	fixture.importImages.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
	const element = await mount();
	const picker = await chooseFile(element, importPayload());
	picker.dispatchEvent(new Event('change'));
	button(element, 'exportCharacter').dispatchEvent(new MouseEvent('click'));
	button(element, 'importFile').dispatchEvent(new MouseEvent('click'));
	element.querySelector<HTMLButtonElement>('[data-save]')!.dispatchEvent(new MouseEvent('click'));
	await settle();
	expect(fixture.importImages).toHaveBeenCalledOnce();
	expect(fixture.exportImages).not.toHaveBeenCalled();
	expect(pickers).toHaveLength(1);
	expect(fixture.saved).toBeNull();
	expect(element.querySelector('[role="status"]')?.textContent).toBe('importing');
	complete(remapImages(fixture.importImages.mock.calls[0][0]));
	await settle();
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	expect(fixture.saved.characters).toHaveLength(2);
	expect(fixture.toast.mock.calls.filter(([message]) => message === 'importedReview')).toHaveLength(1);
});

function selectionPayload() {
	const payload = importPayload();
	payload.assets = [{
		...assets[0],
		references: payload.character.expressions.map(image => ({ url: image.url, driveFileId: image.driveFileId })),
	}];
	return payload;
}

test.each(['done', 'cancel', 'closed', 'unmount'] as const)('画像同梱ファイルの上限選択は元URLなしでプレビューし、%s時に解放する', async action => {
	fixture.maxExpressions = 2;
	const element = await mount();
	const payload = selectionPayload();
	await chooseFile(element, payload);
	expect(fixture.popup).toHaveBeenCalledOnce();
	const [, props, events] = fixture.popup.mock.calls[0];
	expect(props.expressions.map((image: { url: string }) => image.url)).toEqual(Array(4).fill('blob:mascot-test-1'));
	expect(blobs).toHaveLength(1);
	expect(new Uint8Array(await blobs[0].arrayBuffer())).toEqual(Uint8Array.from(atob(assets[0].base64), char => char.charCodeAt(0)));
	expect(fixture.importImages).not.toHaveBeenCalled();
	expect(URL.revokeObjectURL).not.toHaveBeenCalled();

	if (action === 'done') {
		events.done({ canceled: false, expressionIds: ['0', '2'], phraseIds: ['0', '2'] });
		expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:mascot-test-1');
		events.closed();
	} else if (action === 'cancel') {
		events.done({ canceled: true });
		expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:mascot-test-1');
		events.closed();
	} else if (action === 'closed') {
		events.closed();
	} else {
		const item = mounted.pop()!;
		item.app.unmount();
		item.element.remove();
	}
	await settle();
	expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:mascot-test-1');
	expect(fixture.disposeSelection).toHaveBeenCalledOnce();
	expect(fixture.alert).not.toHaveBeenCalled();
	if (action === 'done') {
		expect(fixture.importImages).toHaveBeenCalledOnce();
		const normalized = fixture.importImages.mock.calls[0][0];
		expect(normalized.expressions.map((image: { url: string }) => image.url)).toEqual([payload.character.expressions[0].url, payload.character.expressions[2].url]);
		expect(fixture.toast).toHaveBeenCalledExactlyOnceWith('importedReview');
	} else {
		expect(fixture.importImages).not.toHaveBeenCalled();
		expect(fixture.saveDisplaySettings).not.toHaveBeenCalled();
		expect(fixture.toast).not.toHaveBeenCalled();
	}
});

test('旧形式の上限選択では元画像URLを使い、Blob URLを作らない', async () => {
	fixture.maxExpressions = 2;
	const element = await mount();
	const payload = { ...importPayload(), version: 1, assets: undefined };
	await chooseFile(element, payload);
	const [, props, events] = fixture.popup.mock.calls[0];
	expect(props.expressions.map((image: { url: string }) => image.url)).toEqual(payload.character.expressions.map(image => image.url));
	expect(blobs).toHaveLength(0);
	events.done({ canceled: true });
	events.closed();
	await settle();
	expect(URL.revokeObjectURL).not.toHaveBeenCalled();
	expect(fixture.importImages).not.toHaveBeenCalled();
});

test('同梱画像が不正なら上限選択と画像取り込みを始めない', async () => {
	fixture.maxExpressions = 2;
	const element = await mount();
	const payload = selectionPayload();
	payload.assets[0].base64 = 'AAAA';
	await chooseFile(element, payload);
	expect(fixture.popup).not.toHaveBeenCalled();
	expect(blobs).toHaveLength(0);
	expect(fixture.importImages).not.toHaveBeenCalled();
	expect(fixture.alert).toHaveBeenCalledOnce();
	expect(fixture.toast).not.toHaveBeenCalled();
});

test('選択画面の開始に失敗しても作成したプレビューを解放する', async () => {
	fixture.maxExpressions = 2;
	fixture.popup.mockImplementationOnce(() => { throw new Error('popup unavailable'); });
	const element = await mount();
	await chooseFile(element, selectionPayload());
	expect(blobs).toHaveLength(1);
	expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:mascot-test-1');
	expect(fixture.importImages).not.toHaveBeenCalled();
	expect(fixture.alert).toHaveBeenCalledOnce();
});

// 旗鯖fork(マスコットのパワーアップ): 既存の設定を壊さず、新しい項目を読み込み→保存・ファイル読み込みで落とさない。
const LEGACY_EXPRESSION_KEYS = ['id', 'label', 'url', 'driveFileId', 'bubbleX', 'bubbleY', 'bubbleScale', 'bubbleTail', 'motion', 'motionIntensity', 'questionEnabled', 'qBubbleX', 'qBubbleY', 'qBubbleScale', 'qBubbleTail', 'textColor', 'qTextColor'];
const DEFAULT_STYLE = { borderWidth: 1, borderColor: null, bgColor: null, shadow: true, enter: 'none', exit: 'none', speed: 'normal' };

function poweredCharacter(name: string) {
	const value: any = character(name);
	value.expressions[0].bubbleShape = 'cloud';
	value.expressions[0].eye = { url: '/files/eye.png', driveFileId: 'eye', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.4, cy: 0.45, smooth: 0.8 };
	value.notifyExpression.bubbleShape = 'burst';
	value.birthdayExpression.bubbleShape = 'wavy';
	value.bubbleStyle = { borderWidth: 3, borderColor: '#e98d7a', bgColor: '#fff7e6', shadow: false, enter: 'type', exit: 'float', speed: 'fast' };
	value.postFormDeco = { url: '/files/deco.png', driveFileId: 'deco', enter: 'pop', pc: { x: -2, y: 8, size: 84, layer: 'clip', flip: true }, sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false } };
	return value;
}

test('保存前のデータは何も触らずに保存しても、今の項目がすべて同じ値で送られる', async () => {
	const before = JSON.parse(JSON.stringify(fixture.character));
	const element = await mount();
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	const saved = fixture.saved.characters[0];
	saved.expressions.forEach((image: any, index: number) => {
		const expected = { questionEnabled: false, qBubbleX: 0.7, qBubbleY: 0.05, qBubbleScale: 1, qBubbleTail: 'left', textColor: null, qTextColor: null, ...before.expressions[index] };
		for (const key of LEGACY_EXPRESSION_KEYS) expect(image[key], `expressions[${index}].${key}`).toEqual(expected[key]);
		expect(image.bubbleShape).toBe('round');
		expect(image.eye).toBeNull();
	});
	for (const slot of specialSlots) {
		for (const [key, value] of Object.entries(before[slot])) {
			if (key === 'id') continue;
			expect(saved[slot][key], `${slot}.${key}`).toEqual(value);
		}
		expect(saved[slot].bubbleShape).toBe('round');
	}
	expect(saved.phrases).toEqual(before.phrases);
	expect(saved.bubbleStyle).toEqual(DEFAULT_STYLE);
	expect(saved.postFormDeco).toBeNull();
	expect([saved.charBirthdayEnabled, saved.charBirthdayMonth, saved.charBirthdayDay]).toEqual([true, 1, 2]);
});

test('新しい項目は読み込み→保存で落ちない', async () => {
	fixture.character = poweredCharacter('Powered');
	const element = await mount();
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	const saved = fixture.saved.characters[0];
	expect(saved.expressions[0].bubbleShape).toBe('cloud');
	expect(saved.expressions[0].eye).toEqual(fixture.character.expressions[0].eye);
	expect(saved.expressions[1].eye).toBeNull();
	expect(saved.notifyExpression.bubbleShape).toBe('burst');
	expect(saved.birthdayExpression.bubbleShape).toBe('wavy');
	expect(saved.bubbleStyle).toEqual(fixture.character.bubbleStyle);
	expect(saved.postFormDeco).toEqual(fixture.character.postFormDeco);
});

test('ファイルの新しい項目は取り込まれ、範囲外は丸められる', async () => {
	const payload: any = importPayload();
	payload.character = poweredCharacter('Imported');
	payload.character.expressions[0].eye.rangeX = 9;
	payload.character.bubbleStyle.borderWidth = 99;
	payload.character.postFormDeco.pc.size = 999;
	const element = await mount();
	await chooseFile(element, payload);
	const [source] = fixture.importImages.mock.calls[0];
	expect(source.expressions[0].eye).toMatchObject({ url: '/files/eye.png', driveFileId: 'eye', order: 'back', rangeX: 0.15 });
	expect(source.postFormDeco).toMatchObject({ url: '/files/deco.png', driveFileId: 'deco', pc: { size: 160 } });
	element.querySelector<HTMLButtonElement>('[data-save]')!.click();
	await settle();
	const imported = fixture.saved.characters[1];
	expect(imported.expressions[0].bubbleShape).toBe('cloud');
	expect(imported.bubbleStyle).toMatchObject({ borderWidth: 4, enter: 'type' });
	expect(imported.notifyExpression.bubbleShape).toBe('burst');
});

// 旗鯖fork(マスコットの瞳を増やす): 取り込む瞳ごとの画像参照も検証してから正規化する
test('ファイルの瞳ごとの値は取り込まれ、危険な画像参照の瞳は外される', async () => {
	const payload: any = importPayload();
	payload.character = poweredCharacter('Pupils');
	payload.character.expressions[0].eye = { pupils: [
		{ url: '/files/left.png', driveFileId: 'left', x: 0.4, size: 9, flip: false },
		{ url: 'javascript:alert(1)', driveFileId: null, x: 0.6 },
		{ url: '/files/right.png', driveFileId: 'right', x: 0.6, flip: true },
	] };
	const element = await mount();
	await chooseFile(element, payload);
	const [source] = fixture.importImages.mock.calls[0];
	expect(source.expressions[0].eye.pupils).toEqual([
		expect.objectContaining({ url: '/files/left.png', driveFileId: 'left', x: 0.4, size: 1 }),
		expect.objectContaining({ url: '/files/right.png', driveFileId: 'right', x: 0.6, flip: true }),
	]);
});
