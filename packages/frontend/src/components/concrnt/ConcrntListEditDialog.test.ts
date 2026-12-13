/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// リストを作る・直す窓（設計書 6.11）。service は切り離し、呼ばれ方だけを試す。

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';

const calls = vi.hoisted(() => ({
	consent: true,
	confirm: vi.fn(),
	alert: vi.fn(),
	toast: vi.fn(),
	popup: vi.fn(),
	popupMenu: vi.fn(),
	explore: [] as Array<Record<string, unknown>>,
	exploreClose: null as null | (() => void),
	/** 探すの escape()（「リストに足す」の小さな板が開いていれば閉じて true）。 */
	exploreEscape: vi.fn(() => false),
	client: {
		createList: vi.fn(), updateList: vi.fn(), deleteList: vi.fn(), updatePinnedListSettings: vi.fn(),
		getListEntries: vi.fn(), removeListItem: vi.fn(), getTimelineInfo: vi.fn(), getLists: vi.fn(), getPinnedLists: vi.fn(),
	},
}));
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => calls.consent }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ status: 'connected', settings: { profile: 'main', enabled: true }, profiles: [], revision: 0, operations: [], connection: { ccid: 'con1me', ckid: 'cck1', domain: 'me.example' }, currentOwner: 'owner' }),
		runConcrntAction: (action: (client: typeof calls.client) => Promise<unknown>) => action(calls.client),
		loadConcrntListSelection: vi.fn(async () => null),
		saveConcrntListSelection: vi.fn(async () => undefined),
	};
});
vi.mock('@/os.js', () => ({ confirm: calls.confirm, alert: calls.alert, toast: calls.toast, popup: calls.popup, popupMenu: calls.popupMenu }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { disableShowingAnimatedImages: false, dataSaver: {} }, r: {} } }));
vi.mock('@/components/MkModalWindow.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: ['width', 'height', 'withCloseButton', 'fitContent'],
		emits: ['closed', 'close', 'click', 'esc'],
		setup(props, { emit, expose, slots }) {
			expose({ close: () => emit('closed') });
			return () => h('section', { 'data-modal': '', 'data-with-close': String(props.withCloseButton), 'data-fit': String(Boolean(props.fitContent)) }, [
				h('header', slots.header?.()), slots.default?.(), h('footer', slots.footer?.()),
				h('button', { 'data-modal-esc': '', onClick: () => emit('esc') }),
			]);
		},
	}) };
});
vi.mock('@/components/MkSwitch.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: ['modelValue', 'disabled'],
		emits: ['update:modelValue'],
		setup: (props, { emit, slots }) => () => h('label', [
			h('input', { type: 'checkbox', checked: props.modelValue, disabled: props.disabled, onChange: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).checked) }),
			slots.label?.(), slots.caption?.(),
		]),
	}) };
});
vi.mock('@/components/concrnt/ConcrntExplore.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: ['addTo', 'initialTarget'],
		emits: ['close'],
		setup(props, { emit, expose }) {
			calls.explore.push({ ...props });
			calls.exploreClose = () => emit('close');
			expose({ escape: () => calls.exploreEscape() });
			return () => h('div', { 'data-explore': props.addTo });
		},
	}) };
});

vi.mock('@/components/concrnt/ConcrntEmojiPicker.vue', () => ({ default: { name: 'ConcrntEmojiPickerMock' } }));

import ConcrntListEditDialog from './ConcrntListEditDialog.vue';
import { ConcrntListGoneError } from '@/utility/concrnt/service.js';
import { concrntListState, concrntPinState } from '@/utility/concrnt/composer.js';

const URI = 'cckv://con1me/concrnt.world/profiles/main/lists/1700000000001';
const COMMUNITY = 'cckv://con1com/concrnt.world/communities/photo';
const USER = 'cckv://con1u/concrnt.world/profiles/main/home-timeline';
const SCHEMA_COMMUNITY = 'https://schema.concrnt.world/t/community.json';
const list = (patch: Partial<ConcrntList> = {}): ConcrntList => ({ uri: URI, name: '写真部', description: '写真まわり', timelines: [COMMUNITY, USER], communities: [COMMUNITY], pinned: true, excludeSelf: false, defaultPostHome: true, defaultPostTimelines: [], ...patch });
const pin = (patch: Partial<ConcrntPinnedList> = {}): ConcrntPinnedList => ({ uri: URI, defaultPostHome: true, defaultPostTimelines: [], ...patch });

const cleanups: Array<() => void> = [];

async function flush() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick(); } }

beforeEach(() => {
	calls.consent = true;
	calls.explore.length = 0;
	calls.exploreClose = null;
	calls.exploreEscape.mockReset();
	calls.exploreEscape.mockReturnValue(false);
	for (const fn of [calls.confirm, calls.alert, calls.toast, calls.popup, calls.popupMenu, ...Object.values(calls.client)]) fn.mockReset();
	calls.confirm.mockResolvedValue({ canceled: false });
	calls.alert.mockResolvedValue(undefined);
	calls.popup.mockReturnValue({ dispose: vi.fn() });
	calls.client.getListEntries.mockResolvedValue([
		{ key: `${URI}/a`, href: COMMUNITY, schema: SCHEMA_COMMUNITY },
		{ key: `${URI}/b`, href: USER },
	]);
	calls.client.getTimelineInfo.mockImplementation(async (uri: string) => ({ uri, name: uri === COMMUNITY ? '写真部のコミュニティ' : 'ふゆ のホーム', restricted: false }));
	calls.client.getLists.mockImplementation(async () => concrntListState.items);
	calls.client.getPinnedLists.mockImplementation(async () => concrntPinState.items);
	calls.client.createList.mockResolvedValue({ uri: URI, result: { status: 'complete' } });
	calls.client.updateList.mockResolvedValue({ status: 'complete' });
	calls.client.updatePinnedListSettings.mockResolvedValue({ status: 'complete' });
	calls.client.deleteList.mockResolvedValue({ status: 'complete' });
	calls.client.removeListItem.mockResolvedValue({ status: 'complete' });
	concrntListState.items = [list()];
	concrntPinState.items = [pin()];
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

async function mountDialog(props: { mode: 'create' | 'edit'; uri?: string }) {
	const events = { done: vi.fn(), close: vi.fn(), closed: vi.fn() };
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntListEditDialog, { profile: 'main', ...props, onDone: events.done, onClose: events.close, onClosed: events.closed }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await flush();
	const $ = <T extends HTMLElement = HTMLElement>(selector: string) => target.querySelector<T>(selector);
	const $$ = (selector: string) => [...target.querySelectorAll<HTMLElement>(selector)];
	const type = async (selector: string, value: string) => {
		const input = $<HTMLInputElement>(selector)!;
		input.value = value;
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await flush();
	};
	return { target, events, $, $$, type };
}

describe('新しいリストの窓', () => {
	test('名前が空のあいだ「作る」は押せない。「作ったら 2 段目にピン留めする」ははじめから入っている', async () => {
		const { $, type } = await mountDialog({ mode: 'create' });
		expect($<HTMLButtonElement>('[data-concrnt-submit]')!.disabled).toBe(true);
		expect($<HTMLButtonElement>('[data-concrnt-submit]')!.textContent).toContain('作成');
		expect($<HTMLInputElement>('[data-concrnt-pin-on-create]')!.checked).toBe(true);
		await type('[data-concrnt-list-name]', '   ');
		expect($<HTMLButtonElement>('[data-concrnt-submit]')!.disabled).toBe(true);
		await type('[data-concrnt-list-name]', '写真部');
		expect($<HTMLButtonElement>('[data-concrnt-submit]')!.disabled).toBe(false);
	});

	// 旗鯖fork: 新しいリストの窓は中身が少ないので、窓の高さを中身に合わせる（下が大きく空いていた。V2）。直す窓は今の形のまま。
	test('新しいリストの窓は高さを中身に合わせ、直す窓は今の高さのまま', async () => {
		const create = await mountDialog({ mode: 'create' });
		expect(create.$('[data-modal]')!.dataset.fit).toBe('true');
		cleanups.splice(0).forEach(cleanup => cleanup());
		const edit = await mountDialog({ mode: 'edit', uri: URI });
		expect(edit.$('[data-modal]')!.dataset.fit).toBe('false');
	});

	test('作ると createList に名前と説明とピン留めを渡し、リストとピンを読み直して done で閉じる', async () => {
		const { $, events, type } = await mountDialog({ mode: 'create' });
		await type('[data-concrnt-list-name]', ' 写真部 ');
		await type('[data-concrnt-list-description]', '写真まわり');
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(calls.client.createList).toHaveBeenCalledWith('main', { name: '写真部', description: '写真まわり' }, true);
		expect(calls.client.getLists).toHaveBeenCalled();
		expect(calls.client.getPinnedLists).toHaveBeenCalled();
		expect(events.done).toHaveBeenCalledWith(URI);
		expect(events.closed).toHaveBeenCalled();
	});

	test('ピン留めだけ失敗したら、リストは作れたまま別に知らせる', async () => {
		calls.client.createList.mockResolvedValue({ uri: URI, result: { status: 'complete' }, pinError: 'x' });
		const { $, events, type } = await mountDialog({ mode: 'create' });
		await type('[data-concrnt-list-name]', '写真部');
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(calls.alert).toHaveBeenCalledOnce();
		expect(String(calls.alert.mock.calls[0][0].text)).toContain('ピン留め');
		expect(events.done).toHaveBeenCalledWith(URI);
	});

	test('作った結果が分からないときは、同じリストを 2 つ作らないよう「作る」を止める', async () => {
		calls.client.createList.mockResolvedValue({ uri: URI, result: { status: 'unknown', error: '結果を確認してください' } });
		const { $, events, type } = await mountDialog({ mode: 'create' });
		await type('[data-concrnt-list-name]', '写真部');
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(events.done).not.toHaveBeenCalled();
		expect($<HTMLButtonElement>('[data-concrnt-submit]')!.disabled).toBe(true);
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(calls.client.createList).toHaveBeenCalledOnce();
	});

	test('同意が無い間は、作るを押しても何も送らない', async () => {
		calls.consent = false;
		const { $, type } = await mountDialog({ mode: 'create' });
		await type('[data-concrnt-list-name]', '写真部');
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(calls.client.createList).not.toHaveBeenCalled();
		expect(calls.client.getLists).not.toHaveBeenCalled();
		expect(calls.client.getPinnedLists).not.toHaveBeenCalled();
	});

	test('窓の中に × は置かず、「やめる」と Esc で閉じる。IME で変換している間の Esc では閉じない', async () => {
		const first = await mountDialog({ mode: 'create' });
		expect(first.$('[data-modal]')!.dataset.withClose).toBe('false');
		expect(first.target.querySelector('.ti-x')).toBeNull();
		first.$('[data-concrnt-cancel]')!.click();
		await flush();
		expect(first.events.closed).toHaveBeenCalled();
		expect(calls.client.createList).not.toHaveBeenCalled();

		const second = await mountDialog({ mode: 'create' });
		const input = second.$<HTMLInputElement>('[data-concrnt-list-name]')!;
		input.focus();
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }));
		await flush();
		expect(second.events.closed).not.toHaveBeenCalled();
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await flush();
		expect(second.events.closed).toHaveBeenCalled();
	});
});

describe('リストを直す窓', () => {
	test('はじめの値はリストのもの。ピン留めしているリストだけ「2 段目でのふるまい」が出る', async () => {
		const pinned = await mountDialog({ mode: 'edit', uri: URI });
		expect(pinned.$<HTMLInputElement>('[data-concrnt-list-name]')!.value).toBe('写真部');
		expect(pinned.$<HTMLInputElement>('[data-concrnt-list-description]')!.value).toBe('写真まわり');
		expect(pinned.$<HTMLButtonElement>('[data-concrnt-submit]')!.textContent).toContain('保存');
		expect(pinned.$('[data-concrnt-behaviour]')).not.toBeNull();
		cleanups.splice(0).forEach(cleanup => cleanup());
		concrntPinState.items = [];
		const unpinned = await mountDialog({ mode: 'edit', uri: URI });
		expect(unpinned.$('[data-concrnt-behaviour]')).toBeNull();
	});

	test('「アイコンだけのタブ」はアイコンがあるときだけ出す', async () => {
		const without = await mountDialog({ mode: 'edit', uri: URI });
		expect(without.$('[data-concrnt-icon-tab]')).toBeNull();
		cleanups.splice(0).forEach(cleanup => cleanup());
		concrntListState.items = [list({ iconUrl: 'https://cdn.example/camera.png' })];
		const withIcon = await mountDialog({ mode: 'edit', uri: URI });
		expect(withIcon.$('[data-concrnt-icon-tab]')).not.toBeNull();
		// 絵はメディアプロキシを通す。
		expect(withIcon.$<HTMLImageElement>('[data-concrnt-list-icon] img')!.src).toContain('https://proxy.example/');
	});

	test('中身はコミュニティ・ユーザーで切り替わり、ti-trash で removeListItem する', async () => {
		const { $, $$ } = await mountDialog({ mode: 'edit', uri: URI });
		expect(calls.client.getListEntries).toHaveBeenCalledWith(URI);
		expect($$('[data-concrnt-entry]').map(row => row.textContent)).toEqual([expect.stringContaining('写真部のコミュニティ')]);
		$('[data-concrnt-entries-tab="user"]')!.click();
		await flush();
		expect($$('[data-concrnt-entry]').map(row => row.textContent)).toEqual([expect.stringContaining('ふゆ のホーム')]);
		const remove = $('[data-concrnt-entry] [data-concrnt-entry-remove]')!;
		expect(remove.querySelector('.ti-trash')).not.toBeNull();
		remove.click();
		await flush();
		expect(calls.client.removeListItem).toHaveBeenCalledWith(URI, USER);
	});

	test('「探して足す」で、このリストを足す先にした ConcrntExplore が開く', async () => {
		const { $ } = await mountDialog({ mode: 'edit', uri: URI });
		$('[data-concrnt-explore-add]')!.click();
		await flush();
		expect(calls.explore.at(-1)).toMatchObject({ addTo: URI });
		calls.client.getListEntries.mockClear();
		calls.exploreClose!();
		await flush();
		expect($('[data-explore]')).toBeNull();
		// 探して足したものを並べ直す。
		expect(calls.client.getListEntries).toHaveBeenCalledWith(URI);
	});

	test('保存すると、変えた欄だけを updateList に、ふるまいを updatePinnedListSettings に渡す', async () => {
		const { $, events, type } = await mountDialog({ mode: 'edit', uri: URI });
		await type('[data-concrnt-list-name]', '写真の人たち');
		$<HTMLInputElement>('[data-concrnt-exclude-self] input')!.click();
		await flush();
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(calls.client.updateList).toHaveBeenCalledWith(URI, { name: '写真の人たち' });
		expect(calls.client.updatePinnedListSettings).toHaveBeenCalledWith('main', URI, expect.objectContaining({ excludeSelf: true }));
		expect(events.done).toHaveBeenCalledWith(URI);
	});

	test('https でないアイコンは保存の前に止めて知らせる', async () => {
		calls.popup.mockImplementation((_component: unknown, _props: unknown, events: { done: (emoji: { shortcode: string; imageUrl: string }) => void }) => {
			events.done({ shortcode: 'x', imageUrl: 'http://insecure.example/x.png' });
			return { dispose: vi.fn() };
		});
		const { $ } = await mountDialog({ mode: 'edit', uri: URI });
		$('[data-concrnt-list-icon]')!.click();
		await vi.waitFor(() => expect(calls.popup).toHaveBeenCalled());
		await flush();
		expect(calls.popup.mock.calls[0][0]).toMatchObject({ name: 'ConcrntEmojiPickerMock' });
		expect($('[data-concrnt-icon-error]')).not.toBeNull();
		expect($<HTMLButtonElement>('[data-concrnt-submit]')!.disabled).toBe(true);
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(calls.client.updateList).not.toHaveBeenCalled();
	});

	test('探すの中の Esc は、「リストに足す」の小さな板が開いていればそれだけを閉じ、無ければ探すを閉じて窓に戻る（変換中は閉じない）', async () => {
		const { $, events } = await mountDialog({ mode: 'edit', uri: URI });
		$('[data-concrnt-explore-add]')!.click();
		await flush();
		const root = $('[data-concrnt-list-dialog]')!;
		const press = (init: KeyboardEventInit = {}) => {
			const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
			$('[data-explore]')!.dispatchEvent(event);
			return event;
		};
		// 変換中の Esc は何もしない。
		press({ isComposing: true });
		await flush();
		expect(calls.exploreEscape).not.toHaveBeenCalled();
		expect($('[data-explore]')).not.toBeNull();
		// 小さな板が開いている：その板だけを閉じる（入力欄の中の Esc も、窓の Esc も同じ）。
		calls.exploreEscape.mockReturnValue(true);
		press();
		$('[data-modal-esc]')!.click();
		await flush();
		expect(calls.exploreEscape).toHaveBeenCalledTimes(2);
		expect($('[data-explore]')).not.toBeNull();
		expect(events.closed).not.toHaveBeenCalled();
		// この窓の外（上に開いたメニューなど）の Esc には触れない。
		const outside = window.document.createElement('div');
		window.document.body.append(outside);
		outside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		outside.remove();
		await flush();
		expect(calls.exploreEscape).toHaveBeenCalledTimes(2);
		// 板が無い：探すを閉じて窓に戻る（窓は閉じない）。
		calls.exploreEscape.mockReturnValue(false);
		press();
		await flush();
		expect($('[data-explore]')).toBeNull();
		expect(root.isConnected).toBe(true);
		expect(events.closed).not.toHaveBeenCalled();
	});

	test('「リストを消す」は、確かめの窓を待つ間も押せない', async () => {
		let answer: (value: { canceled: boolean }) => void = () => {};
		calls.confirm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
		const { $ } = await mountDialog({ mode: 'edit', uri: URI });
		$('[data-concrnt-delete]')!.click();
		await flush();
		expect($<HTMLButtonElement>('[data-concrnt-delete]')!.disabled).toBe(true);
		$('[data-concrnt-delete]')!.click();
		await flush();
		expect(calls.confirm).toHaveBeenCalledOnce();
		answer({ canceled: true });
		await flush();
		expect($<HTMLButtonElement>('[data-concrnt-delete]')!.disabled).toBe(false);
		expect(calls.client.deleteList).not.toHaveBeenCalled();
	});

	test('「リストを消す」は確かめてから deleteList する。確かめの字に「ほかのコンカレントのアプリからも消えます」', async () => {
		calls.confirm.mockResolvedValueOnce({ canceled: true });
		const { $, events } = await mountDialog({ mode: 'edit', uri: URI });
		$('[data-concrnt-delete]')!.click();
		await flush();
		expect(calls.confirm).toHaveBeenCalledOnce();
		expect(String(calls.confirm.mock.calls[0][0].text)).toContain('ほかのコンカレントのアプリからも削除され、元に戻せません');
		expect(calls.client.deleteList).not.toHaveBeenCalled();
		$('[data-concrnt-delete]')!.click();
		await flush();
		expect(calls.client.deleteList).toHaveBeenCalledWith('main', URI);
		expect(calls.client.getLists).toHaveBeenCalled();
		expect(events.done).toHaveBeenCalled();
		expect(events.closed).toHaveBeenCalled();
	});

	test('ナビバーで選んでいたリストを消すと、ナビバーの選びをホームに戻す。ほかのリストを選んでいたら触れない', async () => {
		const runtime = await import('@/utility/concrnt/runtime.js');
		const save = vi.mocked(runtime.saveConcrntListSelection);
		save.mockClear();
		concrntListState.uri = URI;
		const first = await mountDialog({ mode: 'edit', uri: URI });
		first.$('[data-concrnt-delete]')!.click();
		await flush();
		expect(calls.client.deleteList).toHaveBeenCalledWith('main', URI);
		expect(concrntListState.uri).toBe('');
		expect(save).toHaveBeenCalledWith(null);
		save.mockClear();
		concrntListState.uri = 'cckv://con1me/concrnt.world/profiles/main/lists/other';
		const second = await mountDialog({ mode: 'edit', uri: URI });
		second.$('[data-concrnt-delete]')!.click();
		await flush();
		expect(concrntListState.uri).toBe('cckv://con1me/concrnt.world/profiles/main/lists/other');
		expect(save).not.toHaveBeenCalled();
		concrntListState.uri = '';
	});

	test('ほかで消えていた（ConcrntListGoneError）ときは、窓を閉じて知らせる', async () => {
		calls.client.updateList.mockRejectedValue(new ConcrntListGoneError());
		const { $, events, type } = await mountDialog({ mode: 'edit', uri: URI });
		await type('[data-concrnt-list-name]', '新しい名前');
		$('[data-concrnt-submit]')!.click();
		await flush();
		expect(calls.alert).toHaveBeenCalledOnce();
		expect(events.closed).toHaveBeenCalled();
		expect(events.done).not.toHaveBeenCalled();
		expect(calls.client.getLists).toHaveBeenCalled();
	});

	test('開いたときにもうリストが無ければ、何も読まずに知らせて閉じる', async () => {
		concrntListState.items = [];
		const { events } = await mountDialog({ mode: 'edit', uri: URI });
		expect(calls.alert).toHaveBeenCalledOnce();
		expect(events.closed).toHaveBeenCalled();
		expect(calls.client.getListEntries).not.toHaveBeenCalled();
	});
});
