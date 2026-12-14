/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, h, nextTick, reactive } from 'vue';
// 2 段目は composer.js（concrntVisiblePins）を読み、composer.js は runtime.js を読む。ここでは通信の層を切り離す。
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return { concrntState: reactive({ settings: { profile: 'main' }, profiles: [], revision: 0, operations: [] }), runConcrntAction: vi.fn(), loadConcrntListSelection: vi.fn(), saveConcrntListSelection: vi.fn() };
});
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => false }));
const pref = vi.hoisted(() => ({ disableShowingAnimatedImages: false }));
vi.mock('@/preferences.js', () => ({ prefer: { s: pref } }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
import ConcrntCtlRow from './ConcrntCtlRow.vue';
import type { ConcrntCtlPanel, ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';

const list = (uri: string, name: string, extra: Partial<ConcrntList> = {}): ConcrntList => ({ uri, name, timelines: [], communities: [], pinned: false, excludeSelf: false, defaultPostHome: false, defaultPostTimelines: [], ...extra });
const pin = (uri: string, extra: Partial<ConcrntPinnedList> = {}): ConcrntPinnedList => ({ uri, defaultPostHome: true, defaultPostTimelines: [], ...extra });

const lists = [
	list('cckv://c/l/photo', '写真部', { pinned: true, iconUrl: 'https://emoji.example/camera.png' }),
	list('cckv://c/l/friends', '友だち', { pinned: true }),
	list('cckv://c/l/night', '夜空'),
];

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.unstubAllGlobals(); });

async function flush() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

type Props = { lists: ConcrntList[]; pins: ConcrntPinnedList[]; selected: string | null; fresh: string[]; pendingCount: number; openPanel: ConcrntCtlPanel | null; narrow?: boolean; withoutExplore?: boolean; community?: { uri: string; name: string; iconUrl?: string } | null };

async function mountRow(initial: Partial<Props> = {}) {
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	const props = reactive<Props>({ lists, pins: [pin(lists[1].uri), pin(lists[0].uri)], selected: null, fresh: [], pendingCount: 0, openPanel: null, ...initial });
	const select = vi.fn();
	const toggle = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntCtlRow, { ...props, onSelect: select, onToggle: toggle }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await flush();
	const tabs = () => [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
	const tools = () => [...target.querySelectorAll<HTMLButtonElement>('[data-concrnt-panel-opener] button')];
	return { props, target, select, toggle, tabs, tools };
}

const iconOf = (button: Element) => [...button.querySelectorAll('i')].map(icon => icon.className).join(' ');

describe('CTL の 2 段目', () => {
	test('先頭はホーム（ti-home）、続けてピンの順に並ぶ', async () => {
		const { tabs } = await mountRow();
		expect(tabs().map(tab => tab.textContent?.trim())).toEqual(['ホーム', '友だち', '写真部']);
		expect(iconOf(tabs()[0])).toContain('ti-home');
		expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
	});

	test('ピンが 0 件ならタブはホームだけ。リストの消えたピンは黙って飛ばす', async () => {
		const { tabs, props } = await mountRow({ pins: [] });
		expect(tabs()).toHaveLength(1);
		props.pins = [pin('cckv://c/l/gone')];
		await flush();
		expect(tabs().map(tab => tab.textContent?.trim())).toEqual(['ホーム']);
	});

	test('ピンに無いリストを開くと、末尾に仮のタブが 1 つ出る', async () => {
		const { tabs } = await mountRow({ selected: lists[2].uri });
		expect(tabs().map(tab => tab.textContent?.trim())).toEqual(['ホーム', '友だち', '写真部', '夜空']);
		const temporary = tabs()[3];
		expect(temporary.getAttribute('aria-selected')).toBe('true');
		expect(temporary.hasAttribute('data-temporary')).toBe(true);
		expect(tabs().filter(tab => tab.hasAttribute('data-temporary'))).toHaveLength(1);
	});

	test('アイコンの無いリストは ti-list、アイコンのあるリストは絵を出す', async () => {
		const { tabs } = await mountRow();
		expect(iconOf(tabs()[1])).toContain('ti-list');
		expect(tabs()[2].querySelector('img')).not.toBeNull();
		expect(tabs()[2].querySelector('i.ti-list')).toBeNull();
	});

	test('アイコンだけのタブは名前を出さず、読み上げとツールチップに名前を持たせる（アイコンが無ければ名前を出す）', async () => {
		const { tabs } = await mountRow({ pins: [pin(lists[0].uri, { isIconTab: true }), pin(lists[1].uri, { isIconTab: true })] });
		expect(tabs()[1].textContent?.trim()).toBe('');
		expect(tabs()[1].getAttribute('aria-label')).toBe('写真部');
		expect(tabs()[1].getAttribute('title')).toBe('写真部');
		expect(tabs()[2].textContent?.trim()).toBe('友だち');
	});

	test('新着のあるリストの右上に点。開いているリストには出さない', async () => {
		const { tabs, props } = await mountRow({ fresh: [lists[0].uri, lists[1].uri], selected: lists[1].uri });
		expect(tabs()[1].querySelector('[data-concrnt-fresh]')).toBeNull();
		expect(tabs()[2].querySelector('[data-concrnt-fresh]')).not.toBeNull();
		props.selected = null;
		await flush();
		expect(tabs()[1].querySelector('[data-concrnt-fresh]')).not.toBeNull();
	});

	test('タブを押すと select。ホームは null', async () => {
		const { tabs, select } = await mountRow({ selected: lists[1].uri });
		tabs()[2].click();
		tabs()[0].click();
		expect(select.mock.calls).toEqual([[lists[0].uri], [null]]);
	});

	test('右の 4 つはスクロールの入れ物の外にあり、左から 探す・絵文字パック・リストを編集・送信履歴', async () => {
		const { target, tools } = await mountRow();
		expect(tools().map(iconOf)).toEqual(['ti ti-search', 'ti ti-mood-smile', 'ti ti-adjustments-horizontal', 'ti ti-history']);
		const scroller = target.querySelector('[role="tablist"]')!;
		for (const tool of tools()) expect(scroller.contains(tool)).toBe(false);
		for (const tool of tools()) expect(tool.getAttribute('aria-label')).toBeTruthy();
	});

	test('開いているボタンは ti-x に変わる。押すと toggle', async () => {
		const { tools, toggle, props } = await mountRow({ openPanel: 'lists' });
		expect(iconOf(tools()[2])).toBe('ti ti-x');
		expect(tools()[2].getAttribute('aria-expanded')).toBe('true');
		expect(tools()[0].getAttribute('aria-expanded')).toBe('false');
		tools()[2].click();
		tools()[0].click();
		expect(toggle.mock.calls).toEqual([['lists'], ['explore']]);
		props.openPanel = 'emoji';
		await flush();
		expect(iconOf(tools()[1])).toBe('ti ti-x');
		expect(iconOf(tools()[2])).toBe('ti ti-adjustments-horizontal');
	});

	test('探すを開いている間は、どのタブも選ばない', async () => {
		const { tabs } = await mountRow({ openPanel: 'explore', selected: lists[1].uri });
		expect(tabs().some(tab => tab.getAttribute('aria-selected') === 'true')).toBe(false);
	});

	test('確かめられていない送信があるときだけ送信履歴に札', async () => {
		const { tools, props } = await mountRow();
		expect(tools()[3].querySelector('[data-concrnt-badge]')).toBeNull();
		props.pendingCount = 2;
		await flush();
		expect(tools()[3].querySelector('[data-concrnt-badge]')?.textContent).toBe('2');
		expect(tools()[3].getAttribute('aria-label')).toContain('2');
	});

	test('タブの並びは左右の矢印で選びを動かし、押すまで切り替えない', async () => {
		const { tabs, select } = await mountRow();
		tabs()[0].focus();
		tabs()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
		expect(window.document.activeElement).toBe(tabs()[1]);
		tabs()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
		expect(window.document.activeElement).toBe(tabs()[2]);
		tabs()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
		expect(window.document.activeElement).toBe(tabs()[0]);
		expect(select).not.toHaveBeenCalled();
	});

	test('withoutExplore（デッキの列）のときは、「探す」のボタンだけを出さない', async () => {
		const { tools } = await mountRow({ withoutExplore: true });
		expect(tools().map(tool => tool.dataset.panel)).toEqual(['emoji', 'lists', 'history']);
	});

	test('narrow（デッキの狭い列）のときは、右のカプセルが絵文字パックと送信履歴だけになる', async () => {
		const { tools, props, toggle } = await mountRow({ narrow: true });
		expect(tools().map(tool => tool.dataset.panel)).toEqual(['emoji', 'history']);
		tools()[1].click();
		expect(toggle).toHaveBeenCalledWith('history');
		props.narrow = false;
		await flush();
		expect(tools().map(tool => tool.dataset.panel)).toEqual(['explore', 'emoji', 'lists', 'history']);
	});
	test('探すから開いたコミュニティは、開いている間だけ末尾に仮のタブ（点線）。リストのタブはどれも選ばない', async () => {
		const community = { uri: 'cckv://stars.example/concrnt.world/communities/stars', name: '夜空と星', iconUrl: 'https://cdn.example/stars.png' };
		const { tabs, props, select } = await mountRow({ selected: lists[1].uri, community });
		const last = tabs().at(-1)!;
		expect(last.textContent?.trim()).toBe('夜空と星');
		expect(last.hasAttribute('data-temporary')).toBe(true);
		expect(last.getAttribute('aria-selected')).toBe('true');
		expect(tabs().filter(tab => tab.getAttribute('aria-selected') === 'true')).toHaveLength(1);
		expect(last.querySelector('img')!.getAttribute('src')).toContain(`url=${encodeURIComponent('https://cdn.example/stars.png')}`);
		expect(last.querySelector('img')!.getAttribute('src')).not.toMatch(/^https:\/\/cdn\.example/);
		// 探すを開いている間は、仮のタブも選ばない。押すと（探すを閉じて）コミュニティに戻る知らせ。
		props.openPanel = 'explore';
		await flush();
		expect(tabs().at(-1)!.getAttribute('aria-selected')).toBe('false');
		tabs().at(-1)!.click();
		expect(select).toHaveBeenCalledWith(community.uri);
		props.community = null;
		await flush();
		expect(tabs().some(tab => tab.textContent?.includes('夜空と星'))).toBe(false);
	});

	test('リスト・コミュニティのアイコンは絵文字の大きさでプロキシを通し、動く画像を止める設定のときは静止画にする', async () => {
		const community = { uri: 'cckv://stars.example/concrnt.world/communities/stars', name: '夜空と星', iconUrl: 'https://cdn.example/stars.png' };
		const { tabs, props } = await mountRow({ community });
		const srcs = () => tabs().flatMap(tab => [...tab.querySelectorAll('img')].map(img => img.getAttribute('src')));
		expect(srcs()).toEqual([`https://proxy.example/emoji?url=${encodeURIComponent('https://emoji.example/camera.png')}`, `https://proxy.example/emoji?url=${encodeURIComponent('https://cdn.example/stars.png')}`]);
		pref.disableShowingAnimatedImages = true;
		props.pins = [...props.pins];
		props.community = { ...community };
		await flush();
		try {
			expect(srcs()).toEqual([`https://proxy.example/static?url=${encodeURIComponent(`https://proxy.example/emoji?url=${encodeURIComponent('https://emoji.example/camera.png')}`)}`, `https://proxy.example/static?url=${encodeURIComponent(`https://proxy.example/emoji?url=${encodeURIComponent('https://cdn.example/stars.png')}`)}`]);
		} finally { pref.disableShowingAnimatedImages = false; }
	});

	test('仮のタブの枠は点線', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/components/concrnt/ConcrntCtlRow.vue'), 'utf8');
		expect(source).toMatch(/&\[data-temporary\][^}]*dashed/);
	});
});
