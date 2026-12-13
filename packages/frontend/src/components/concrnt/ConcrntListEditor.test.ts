/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import type { ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';

const calls = vi.hoisted(() => ({
	consent: true,
	stored: [] as Array<Record<string, unknown>>,
	written: [] as Array<Array<Record<string, unknown>>>,
	client: { savePinnedLists: vi.fn(), getPinnedLists: vi.fn(), getLists: vi.fn() },
	drag: { reorder: null as null | ((value: unknown[]) => void) },
	popup: vi.fn(),
}));
vi.mock('@/os.js', () => ({ popup: calls.popup }));
vi.mock('@/components/concrnt/ConcrntListEditDialog.vue', () => ({ default: { name: 'ConcrntListEditDialogMock' } }));
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => calls.consent }));
const pref = vi.hoisted(() => ({ disableShowingAnimatedImages: false }));
vi.mock('@/preferences.js', () => ({ prefer: { s: pref } }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ settings: { profile: 'main' }, profiles: [], revision: 0, operations: [], connection: null, currentOwner: 'owner' }),
		runConcrntAction: (action: (client: typeof calls.client) => Promise<unknown>) => action(calls.client),
		loadConcrntListSelection: vi.fn(async () => null), saveConcrntListSelection: vi.fn(async () => undefined),
	};
});
// vuedraggable の代わり。並びはそのまま描き、ドラッグで並べ替えた結果は drag.reorder で送る。
vi.mock('vuedraggable', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: { modelValue: { type: Array, required: true }, itemKey: String, handle: String, animation: Number, tag: String, disabled: Boolean },
		emits: ['update:modelValue'],
		setup(props, { emit, slots }) {
			calls.drag.reorder = value => emit('update:modelValue', value);
			return () => h('ul', props.modelValue.map((element, index) => slots.item?.({ element, index })));
		},
	}) };
});

import ConcrntListEditor from './ConcrntListEditor.vue';

const list = (uri: string, name: string): ConcrntList => ({ uri, name, timelines: [], communities: [], pinned: false, excludeSelf: false, defaultPostHome: false, defaultPostTimelines: [] });
const pin = (uri: string, extra: Record<string, unknown> = {}): ConcrntPinnedList => ({ uri, defaultPostHome: true, defaultPostTimelines: [], ...extra });
const A = 'cckv://c/l/a';
const B = 'cckv://c/l/b';
const C = 'cckv://c/l/c';
const lists = [list(A, '写真部'), list(B, '友だち'), list(C, '夜空')];

const cleanups: Array<() => void> = [];
beforeEach(() => {
	calls.consent = true;
	calls.written.length = 0;
	// 文書には、ほかの端末で足された・リストの消えたピン（gone）と知らない欄も入っている。
	calls.stored = [pin(A, { extra: 1 }), pin('cckv://c/l/gone'), pin(B)];
	calls.client.savePinnedLists.mockReset().mockImplementation(async (_profile: string, change: (current: ConcrntPinnedList[]) => ConcrntPinnedList[]) => {
		const next = change(structuredClone(calls.stored) as ConcrntPinnedList[]);
		calls.written.push(next);
		calls.stored = next;
		return { status: 'complete' };
	});
	calls.client.getPinnedLists.mockReset().mockImplementation(async () => calls.stored);
	calls.client.getLists.mockReset().mockResolvedValue(lists);
	calls.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

// vuedraggable は非同期の部品なので、読み込みを 1 回のタイマーぶん待つ。
async function flush() { await new Promise(resolve => window.setTimeout(resolve, 0)); for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); } }

async function mountEditor(initial: Partial<{ lists: ConcrntList[]; pins: ConcrntPinnedList[] }> = {}) {
	const props = reactive({ lists, pins: [pin(A), pin(B)], ...initial });
	const events = { open: vi.fn(), edit: vi.fn(), create: vi.fn(), close: vi.fn() };
	const outside = window.document.createElement('button');
	const target = window.document.createElement('div');
	window.document.body.append(outside, target);
	const app = createApp({ render: () => h(ConcrntListEditor, { ...props, onOpen: events.open, onEdit: events.edit, onCreate: events.create, onClose: events.close }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); outside.remove(); });
	await flush();
	const sections = () => [...target.querySelectorAll<HTMLElement>('[data-concrnt-list-section]')];
	const rows = (section: number) => [...sections()[section].querySelectorAll<HTMLElement>('[data-concrnt-list-row]')];
	const names = (section: number) => rows(section).map(row => row.querySelector('[data-concrnt-list-name]')?.textContent?.trim());
	return { props, target, outside, events, sections, rows, names };
}

describe('リストを編集の板', () => {
	test('「2段目に並べる」の先頭はホームで、ピンの順に続く。ピン留めしていないリストは下に分ける', async () => {
		const { names, sections } = await mountEditor();
		expect(sections()).toHaveLength(2);
		expect(names(0)).toEqual(['ホーム', '写真部', '友だち']);
		expect(names(1)).toEqual(['夜空']);
	});

	test('リストのアイコンは絵文字の大きさでプロキシを通し、動く画像を止める設定のときは静止画にする', async () => {
		const withIcon = [{ ...list(A, '写真部'), iconUrl: 'https://emoji.example/camera.png' }, list(B, '友だち'), { ...list(C, '夜空'), iconUrl: 'https://emoji.example/moon.png' }];
		const first = await mountEditor({ lists: withIcon });
		expect([...first.target.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual([
			`https://proxy.example/emoji?url=${encodeURIComponent('https://emoji.example/camera.png')}`, `https://proxy.example/emoji?url=${encodeURIComponent('https://emoji.example/moon.png')}`,
		]);
		pref.disableShowingAnimatedImages = true;
		try {
			const second = await mountEditor({ lists: withIcon });
			expect([...second.target.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual([`https://proxy.example/static?url=${encodeURIComponent(`https://proxy.example/emoji?url=${encodeURIComponent('https://emoji.example/camera.png')}`)}`, `https://proxy.example/static?url=${encodeURIComponent(`https://proxy.example/emoji?url=${encodeURIComponent('https://emoji.example/moon.png')}`)}`]);
		} finally { pref.disableShowingAnimatedImages = false; }
	});

	test('ホームは動かせない：つまみもカプセルも無く、先頭の行は上の矢印でも上がらない', async () => {
		const { rows } = await mountEditor();
		const home = rows(0)[0];
		expect(home.hasAttribute('data-fixed')).toBe(true);
		expect(home.querySelector('[data-concrnt-grip]')).toBeNull();
		expect(home.querySelector('button')).toBeNull();
		const firstGrip = rows(0)[1].querySelector<HTMLButtonElement>('[data-concrnt-grip]')!;
		firstGrip.focus();
		firstGrip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
		await flush();
		expect(calls.client.savePinnedLists).not.toHaveBeenCalled();
	});

	test('行を選んで下の矢印で動かすと、その順で savePinnedLists に渡る（消えたピンと知らない欄は残す）', async () => {
		const { rows } = await mountEditor();
		const grip = rows(0)[1].querySelector<HTMLButtonElement>('[data-concrnt-grip]')!;
		grip.focus();
		grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
		await flush();
		expect(calls.client.savePinnedLists).toHaveBeenCalledTimes(1);
		expect(calls.client.savePinnedLists.mock.calls[0][0]).toBe('main');
		expect(calls.written[0].map(item => item.uri)).toEqual([B, 'cckv://c/l/gone', A]);
		expect(calls.written[0].find(item => item.uri === A)).toMatchObject({ extra: 1 });
	});

	test('矢印で動かすと、保存中も保存後も動かした行のつまみに選びが残り、新しい位置を読み上げる', async () => {
		let finish!: () => void;
		calls.client.savePinnedLists.mockImplementationOnce(async (_profile: string, change: (current: ConcrntPinnedList[]) => ConcrntPinnedList[]) => {
			const next = change(structuredClone(calls.stored) as ConcrntPinnedList[]);
			calls.written.push(next);
			await new Promise<void>(resolve => { finish = resolve; });
			calls.stored = next;
			return { status: 'complete' };
		});
		const { target, props } = await mountEditor();
		const gripOf = (uri: string) => target.querySelector<HTMLButtonElement>(`[data-concrnt-grip="${uri}"]`);
		gripOf(A)!.focus();
		gripOf(A)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
		await flush();
		// 保存中：動かした行（写真部）は 3 番目（ホーム・友だち・写真部）にあり、そのつまみに選びがある。
		expect([...target.querySelectorAll('[data-concrnt-grip]')].map(grip => grip.getAttribute('data-concrnt-grip'))).toEqual([B, A]);
		expect(window.document.activeElement).toBe(gripOf(A));
		expect(gripOf(A)!.disabled).toBe(false);
		expect(target.querySelector('[role="status"]')?.textContent).toContain('写真部を3番目に移動しました');
		// 親が読み直したピンを渡してから保存が終わる。
		props.pins = [pin(B), pin(A)];
		finish();
		await flush();
		expect(window.document.activeElement).toBe(gripOf(A));
	});

	test('ドラッグで並べ替えても、その順で savePinnedLists に渡る', async () => {
		await mountEditor();
		calls.drag.reorder!([{ uri: B }, { uri: A }]);
		await flush();
		expect(calls.written[0].map(item => item.uri)).toEqual([B, 'cckv://c/l/gone', A]);
	});

	test('ピン留めする・外すも savePinnedLists を通す', async () => {
		const { rows } = await mountEditor();
		rows(1)[0].querySelector<HTMLButtonElement>('[data-concrnt-pin]')!.click();
		await flush();
		expect(calls.written[0].map(item => item.uri)).toEqual([A, 'cckv://c/l/gone', B, C]);
		const { rows: rows2 } = await mountEditor();
		rows2(0)[1].querySelector<HTMLButtonElement>('[data-concrnt-pin]')!.click();
		await flush();
		expect(calls.written[1].map(item => item.uri)).not.toContain(A);
	});

	test('直す・新しいリストはリストの窓を開き、開くは emit だけ', async () => {
		const { target, rows, events } = await mountEditor();
		rows(0)[2].querySelector<HTMLButtonElement>('[data-concrnt-edit]')!.click();
		await flush();
		expect(events.edit).toHaveBeenCalledWith(B);
		expect(calls.popup).toHaveBeenCalledTimes(1);
		expect(calls.popup.mock.calls[0][0]).toMatchObject({ name: 'ConcrntListEditDialogMock' });
		expect(calls.popup.mock.calls[0][1]).toEqual({ mode: 'edit', uri: B, profile: 'main' });
		calls.popup.mock.calls[0][2].closed();
		target.querySelector<HTMLButtonElement>('[data-concrnt-create]')!.click();
		await flush();
		expect(events.create).toHaveBeenCalledOnce();
		expect(calls.popup.mock.calls[1][1]).toEqual({ mode: 'create', profile: 'main' });
		calls.popup.mock.calls[1][2].closed();
		rows(1)[0].querySelector<HTMLButtonElement>('[data-concrnt-open]')!.click();
		expect(events.open).toHaveBeenCalledWith(C);
		expect(calls.client.savePinnedLists).not.toHaveBeenCalled();
	});

	test('リストの窓を開いている間は、窓の中を押しても Esc でも板を閉じない（窓を閉じたら元どおり）', async () => {
		const { target, events } = await mountEditor();
		target.querySelector<HTMLButtonElement>('[data-concrnt-create]')!.click();
		await flush();
		const dialog = window.document.createElement('div');
		dialog.setAttribute('data-concrnt-list-dialog', '');
		const field = window.document.createElement('input');
		dialog.append(field);
		window.document.body.append(dialog);
		cleanups.push(() => dialog.remove());
		field.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(events.close).not.toHaveBeenCalled();
		// 2 度押しても窓は 1 つだけ。
		target.querySelector<HTMLButtonElement>('[data-concrnt-create]')!.click();
		await flush();
		expect(calls.popup).toHaveBeenCalledTimes(1);
		calls.popup.mock.calls[0][2].closed();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(events.close).toHaveBeenCalledTimes(1);
	});

	test('日本語の変換中の Esc では閉じない（isComposing・keyCode 229）', async () => {
		const { events } = await mountEditor();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true }));
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, keyCode: 229 }));
		expect(events.close).not.toHaveBeenCalled();
	});

	test('板の中に × は置かず、Esc と外を押すと閉じる', async () => {
		const { target, outside, events } = await mountEditor();
		expect(target.querySelector('.ti-x')).toBeNull();
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(events.close).toHaveBeenCalledTimes(1);
		outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(events.close).toHaveBeenCalledTimes(2);
		target.querySelector<HTMLElement>('[data-concrnt-list-row]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(events.close).toHaveBeenCalledTimes(2);
	});

	test('開いたボタン（2段目の右のカプセル）を押しても、外として閉じない', async () => {
		const { events } = await mountEditor();
		const opener = window.document.createElement('span');
		opener.setAttribute('data-concrnt-panel-opener', '');
		const button = window.document.createElement('button');
		opener.append(button);
		window.document.body.append(opener);
		cleanups.push(() => opener.remove());
		button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(events.close).not.toHaveBeenCalled();
	});

	test('同意が無い間はピンを書かない', async () => {
		calls.consent = false;
		const { rows } = await mountEditor();
		rows(1)[0].querySelector<HTMLButtonElement>('[data-concrnt-pin]')!.click();
		await flush();
		expect(calls.client.savePinnedLists).not.toHaveBeenCalled();
	});
});
