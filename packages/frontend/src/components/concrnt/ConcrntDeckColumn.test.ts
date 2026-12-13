/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: デッキの CTL の列（列の頭のリストのタブと、列ごとの選び）を確かめる
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

const calls = vi.hoisted(() => ({
	consent: { value: true },
	saved: {} as Record<string, string | null>,
	loadSelection: vi.fn(),
	saveSelection: vi.fn(),
	client: { getPinnedLists: vi.fn() },
	timelines: [] as Array<{ reload: ReturnType<typeof vi.fn>; compose: ReturnType<typeof vi.fn> }>,
}));
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => calls.consent.value }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ status: 'connected', settings: { profile: 'main' }, profiles: [], revision: 0, operations: [] }),
		runConcrntAction: (action: (client: typeof calls.client) => Promise<unknown>) => action(calls.client),
		loadConcrntListSelection: calls.loadSelection,
		saveConcrntListSelection: calls.saveSelection,
	};
});
// 列の本体の TL は、渡された選び（listUri）と動いているか（active）だけを見る。
vi.mock('@/components/concrnt/ConcrntTimeline.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return {
		default: defineComponent({
			props: ['listUri', 'active', 'embedded', 'hataskeyUi', 'glassBg'],
			setup(props, { expose }) {
				const entry = { reload: vi.fn(), compose: vi.fn() };
				calls.timelines.push(entry);
				expose({ reloadTimeline: entry.reload, refreshFromPull: entry.reload, focusComposer: entry.compose });
				return () => h('div', { 'data-timeline': '', 'data-list': props.listUri ?? 'none', 'data-active': String(props.active) });
			},
		}),
	};
});
vi.mock('@/components/concrnt/ConcrntEmojiPackPanel.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: () => () => h('div', { 'data-emoji-panel': '' }) }) };
});
vi.mock('@/components/concrnt/ConcrntListEditor.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['open', 'close'], setup: (_p, { emit }) => () => h('button', { 'data-list-editor': '', onClick: () => emit('open', 'cckv://c/l/night') }) }) };
});

vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url, getStaticImageUrl: (url: string) => url }));
// 2 段目のアイコンは concrnt/media.ts（動く画像を止める設定を読む）を通る。
vi.mock('@/preferences.js', () => ({ prefer: { s: { disableShowingAnimatedImages: false, dataSaver: {} } } }));
import ConcrntDeckColumn from './ConcrntDeckColumn.vue';
import { concrntState } from '@/utility/concrnt/runtime.js';
import { concrntListState, concrntPinState } from '@/utility/concrnt/composer.js';
import type { ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';

const list = (uri: string, name: string): ConcrntList => ({ uri, name, timelines: [], communities: [], pinned: false, excludeSelf: false, defaultPostHome: false, defaultPostTimelines: [] });
const pin = (uri: string): ConcrntPinnedList => ({ uri, defaultPostHome: true, defaultPostTimelines: [] });
const lists = [list('cckv://c/l/photo', '写真部'), list('cckv://c/l/friends', '友だち'), list('cckv://c/l/night', '夜空')];

const cleanups: Array<() => void> = [];
let observers: Array<{ target: Element | null; callback: (entries: unknown[]) => void }> = [];

async function flush() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

beforeEach(() => {
	calls.consent.value = true;
	calls.saved = {};
	calls.timelines.length = 0;
	observers = [];
	calls.loadSelection.mockReset();
	calls.saveSelection.mockReset();
	calls.client.getPinnedLists.mockReset();
	calls.loadSelection.mockImplementation(async (column?: string) => calls.saved[column ?? ''] ?? null);
	calls.saveSelection.mockResolvedValue(undefined);
	calls.client.getPinnedLists.mockResolvedValue([pin(lists[1].uri), pin(lists[0].uri)]);
	concrntState.status = 'connected';
	Object.assign(concrntListState, { items: lists, ready: true, selectionReady: true, uri: '', loading: false, pending: false, error: '' });
	Object.assign(concrntPinState, { items: [], ready: false, loading: false, saving: false });
	vi.stubGlobal('ResizeObserver', class {
		target: Element | null = null;
		constructor(private callback: (entries: unknown[]) => void) {}
		observe(target: Element) { this.target = target; observers.push({ target, callback: this.callback }); }
		disconnect() {}
	});
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.unstubAllGlobals(); });

async function mountColumn(columnId: string, extra: Record<string, unknown> = {}, host = window.document.createElement('div')) {
	const props = reactive({ columnId, active: true, embedded: true, hataskeyUi: true, ...extra });
	window.document.body.append(host);
	const exposed: { value: any } = { value: null };
	const app = createApp({ render: () => h(ConcrntDeckColumn, { ...props, ref: (value: unknown) => { exposed.value = value; } }) });
	app.directive('tooltip', {});
	app.mount(host);
	cleanups.push(() => { app.unmount(); host.remove(); });
	await flush();
	const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
	const tools = () => [...host.querySelectorAll<HTMLButtonElement>('[data-concrnt-panel-opener] button')];
	const timeline = () => host.querySelector<HTMLElement>('[data-timeline]');
	return { host, props, tabs, tools, timeline, exposed };
}

/** 列の幅を ResizeObserver で知らせる（happy-dom には配置が無い）。 */
async function resize(width: number) {
	const own = observers.filter(observer => (observer.target as HTMLElement).dataset.concrntDeckColumn !== undefined).at(-1)!;
	own.callback([{ target: own.target, contentRect: { width } }]);
	await flush();
}

describe('デッキの CTL の列', () => {
	test('列の頭に、ホームとピンのリストのタブを置く（本体の TL はそのまま）', async () => {
		const { tabs, timeline } = await mountColumn('col-a');
		expect(tabs().map(tab => tab.textContent?.trim())).toEqual(['ホーム', '友だち', '写真部']);
		expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
		expect(timeline()?.dataset.list).toBe('');
	});

	test('保存した列の選びを読み、その列の TL をそのリストに向ける', async () => {
		calls.saved['col-a'] = 'cckv://c/l/friends';
		const { tabs, timeline } = await mountColumn('col-a');
		expect(calls.loadSelection).toHaveBeenCalledWith('col-a');
		expect(tabs().map(tab => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
		expect(timeline()?.dataset.list).toBe('cckv://c/l/friends');
	});

	test('選びを読み終えるまで TL は動かさない（ナビバーの選びで一度読んでしまわない）', async () => {
		let release!: (value: string | null) => void;
		calls.loadSelection.mockImplementationOnce(() => new Promise<string | null>(resolve => { release = resolve; }));
		const { timeline } = await mountColumn('col-a');
		expect(timeline()?.dataset.active).toBe('false');
		release('cckv://c/l/photo');
		await flush();
		expect(timeline()?.dataset.active).toBe('true');
		expect(timeline()?.dataset.list).toBe('cckv://c/l/photo');
	});

	test('タブを押すと、その列の選びだけを（列の鍵つきで）保存して向け直す。ナビバーの選びは変えない', async () => {
		concrntListState.uri = 'cckv://c/l/night';
		const { tabs, timeline } = await mountColumn('col-a');
		tabs()[2].click();
		await flush();
		expect(calls.saveSelection).toHaveBeenCalledWith('cckv://c/l/photo', 'col-a');
		expect(timeline()?.dataset.list).toBe('cckv://c/l/photo');
		tabs()[0].click();
		await flush();
		expect(calls.saveSelection).toHaveBeenLastCalledWith(null, 'col-a');
		expect(timeline()?.dataset.list).toBe('');
		expect(calls.saveSelection.mock.calls.every(call => call[1] === 'col-a')).toBe(true);
		expect(concrntListState.uri).toBe('cckv://c/l/night');
	});

	test('2 つの列は選びを分けて持つ', async () => {
		calls.saved['col-b'] = 'cckv://c/l/photo';
		const a = await mountColumn('col-a');
		const b = await mountColumn('col-b');
		a.tabs()[1].click();
		await flush();
		expect(a.timeline()?.dataset.list).toBe('cckv://c/l/friends');
		expect(b.timeline()?.dataset.list).toBe('cckv://c/l/photo');
		expect(calls.saveSelection).toHaveBeenCalledWith('cckv://c/l/friends', 'col-a');
		expect(calls.saveSelection).not.toHaveBeenCalledWith(expect.anything(), 'col-b');
	});

	test('保存できなかったら選びは動かさない', async () => {
		calls.saveSelection.mockRejectedValueOnce(new Error('failed'));
		const { tabs, timeline } = await mountColumn('col-a');
		tabs()[1].click();
		await flush();
		expect(timeline()?.dataset.list).toBe('');
		expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
	});

	test('選んだリストが消えていたら、ホームのタブを選んだものとして渡す', async () => {
		calls.saved['col-a'] = 'cckv://c/l/gone';
		const { tabs } = await mountColumn('col-a');
		expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
	});

	test('つながっていない間はタブを出さず、何も読まない（TL の案内はそのまま）', async () => {
		concrntState.status = 'offline';
		const { tabs, timeline } = await mountColumn('col-a');
		expect(tabs()).toEqual([]);
		expect(timeline()).not.toBeNull();
		expect(calls.loadSelection).not.toHaveBeenCalled();
		expect(calls.client.getPinnedLists).not.toHaveBeenCalled();
	});

	test('同意が無い間は、つながっていてもタブの元のピンも選びも読まない', async () => {
		calls.consent.value = false;
		const { tabs } = await mountColumn('col-a');
		expect(calls.client.getPinnedLists).not.toHaveBeenCalled();
		expect(calls.loadSelection).not.toHaveBeenCalled();
		expect(tabs().map(tab => tab.textContent?.trim())).toEqual(['ホーム']);
	});

	test('つながったあとでタブを出し、そこで初めて読む', async () => {
		concrntState.status = 'offline';
		const { tabs } = await mountColumn('col-a');
		concrntState.status = 'connected';
		await flush();
		expect(tabs().length).toBe(3);
		expect(calls.client.getPinnedLists).toHaveBeenCalledTimes(1);
	});

	test('列には「探す」を出さない（押しても開く板が無い）。狭い（360px 未満）ときは、絵文字パックと送信履歴だけにする', async () => {
		const { tools } = await mountColumn('col-a');
		await resize(500);
		expect(tools().map(tool => tool.dataset.panel)).toEqual(['emoji', 'lists', 'history']);
		await resize(359);
		expect(tools().map(tool => tool.dataset.panel)).toEqual(['emoji', 'history']);
		await resize(360);
		expect(tools().map(tool => tool.dataset.panel)).toEqual(['emoji', 'lists', 'history']);
	});

	test('開いたボタンは × に変わり、列ごとに独立している。もう一度押すと閉じる', async () => {
		const a = await mountColumn('col-a');
		const b = await mountColumn('col-b');
		a.tools().find(tool => tool.dataset.panel === 'emoji')!.click();
		await flush();
		const opened = a.tools().find(tool => tool.dataset.panel === 'emoji')!;
		expect(opened.getAttribute('aria-expanded')).toBe('true');
		expect(opened.querySelector('i')?.className).toContain('ti-x');
		expect(a.host.querySelector('[data-emoji-panel]')).not.toBeNull();
		expect(b.host.querySelector('[data-emoji-panel]')).toBeNull();
		opened.click();
		await flush();
		expect(a.host.querySelector('[data-emoji-panel]')).toBeNull();
	});

	test('リストの板から開くと、その列がそのリストを選ぶ', async () => {
		const { tools, host, timeline } = await mountColumn('col-a');
		tools().find(tool => tool.dataset.panel === 'lists')!.click();
		await flush();
		host.querySelector<HTMLElement>('[data-list-editor]')!.click();
		await flush();
		expect(calls.saveSelection).toHaveBeenCalledWith('cckv://c/l/night', 'col-a');
		expect(timeline()?.dataset.list).toBe('cckv://c/l/night');
		expect(host.querySelector('[data-list-editor]')).toBeNull();
	});

	test('列が狭くなったら、開いていた「リストを編集」の板は閉じる（絵文字パックの板は残る）', async () => {
		const { tools, host } = await mountColumn('col-a');
		await resize(500);
		tools().find(tool => tool.dataset.panel === 'lists')!.click();
		await flush();
		expect(host.querySelector('[data-list-editor]')).not.toBeNull();
		await resize(300);
		expect(host.querySelector('[data-list-editor]')).toBeNull();
		tools().find(tool => tool.dataset.panel === 'emoji')!.click();
		await flush();
		await resize(250);
		expect(host.querySelector('[data-emoji-panel]')).not.toBeNull();
	});

	test('頭の鉛筆で、その列の本体の TL の投稿欄を開く', async () => {
		const { host } = await mountColumn('col-a');
		host.querySelector<HTMLButtonElement>('button[aria-label="コンカレントに投稿"]')!.click();
		expect(calls.timelines[0].compose).toHaveBeenCalledTimes(1);
	});

	test('列の更新・投稿欄を、本体の TL へそのまま渡す', async () => {
		const { exposed } = await mountColumn('col-a');
		await exposed.value.reloadTimeline();
		exposed.value.focusComposer();
		expect(calls.timelines[0].reload).toHaveBeenCalledTimes(1);
		expect(calls.timelines[0].compose).toHaveBeenCalledTimes(1);
	});
});
