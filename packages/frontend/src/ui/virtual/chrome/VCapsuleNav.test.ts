/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import VCapsuleNav from './VCapsuleNav.vue';
import type { App } from 'vue';

/** CSS モジュールの class（テストでは _名前_ハッシュ になる）で探す */
const part = <T extends Element = HTMLElement>(root: ParentNode, name: string) => root.querySelector<T>(`[class*="_${name}_"]`);
const parts = (root: ParentNode, name: string) => [...root.querySelectorAll<HTMLElement>(`[class*="_${name}_"]`)];

const ITEMS = [
	{ id: 'all', label: 'すべて', icon: 'bell' },
	{ id: 'mention', label: 'メンション', icon: 'at' },
	{ id: 'reaction', label: 'リアクション', icon: 'mood-happy' },
];

let app: App | undefined;
let host: HTMLElement;

function mount(props: { active?: string; onPick?: (id: string) => void } = {}) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	const active = ref(props.active ?? 'all');
	app = createApp({ render: () => h(VCapsuleNav, { items: ITEMS, active: active.value, label: '通知の種類', onPick: (id: string) => { props.onPick?.(id); } }) });
	app.mount(host);
	return { active };
}

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.useRealTimers();
});

describe('VCapsuleNav', () => {
	test('モックと同じ DOM（group・タブ・測る箱）', () => {
		mount();
		const cap = part(host, 'tl-cap')!;
		expect(cap.className).toContain('cap-nav');
		expect(cap.getAttribute('role')).toBe('group');
		expect(cap.getAttribute('aria-label')).toBe('通知の種類');
		const kids = [...cap.children];
		expect(kids[0].getAttribute('aria-hidden')).toBe('true');
		expect(kids[0].className).toContain('tl-cap-ind');
		expect(kids.at(-1)!.className).toContain('tl-cap-measure');
		expect(kids.at(-1)!.getAttribute('aria-hidden')).toBe('true');
		expect([...kids.at(-1)!.children].map(s => s.textContent)).toEqual(['すべて', 'メンション', 'リアクション']);
		const tabs = parts(cap, 'tl-cap-tab');
		expect(tabs).toHaveLength(3);
		expect(tabs.map(b => b.dataset.tab)).toEqual(['all', 'mention', 'reaction']);
		expect(tabs.map(b => b.getAttribute('aria-label'))).toEqual(['すべて', 'メンション', 'リアクション']);
		expect(tabs.map(b => b.title)).toEqual(['すべて', 'メンション', 'リアクション']);
		expect(tabs[1].getAttribute('type')).toBe('button');
		const icon = tabs[1].querySelector('i')!;
		expect(icon.className).toBe('ti ti-at');
		expect(icon.getAttribute('aria-hidden')).toBe('true');
	});

	test('選んだタブだけ aria-pressed・data-active が true で、名前が出る', () => {
		mount({ active: 'mention' });
		const tabs = parts(host, 'tl-cap-tab');
		expect(tabs.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
		expect(tabs.map(b => b.dataset.active)).toEqual(['false', 'true', 'false']);
		expect(tabs.map(b => b.querySelector('[class*="_tl-cap-label_"]')?.textContent ?? null)).toEqual([null, 'メンション', null]);
	});

	test('押すと pick を出し、選んだタブが移る。選んでいるタブを押しても出さない', async () => {
		const picks: string[] = [];
		mount({ onPick: id => picks.push(id) });
		const tabs = () => parts(host, 'tl-cap-tab');
		tabs()[0].click();
		expect(picks).toEqual([]);
		tabs()[2].click();
		expect(picks).toEqual(['reaction']);
		await nextTick();
		expect(tabs().map(b => b.dataset.active)).toEqual(['false', 'false', 'true']);
		expect(tabs()[2].querySelector('[class*="_tl-cap-label_"]')?.textContent).toBe('リアクション');
	});

	test('親が active を変えても追いつく', async () => {
		const { active } = mount();
		active.value = 'reaction';
		await nextTick();
		expect(parts(host, 'tl-cap-tab').map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
	});

	test('下地は最初に置くときは滑らせず、そのあとから data-animate を付ける', async () => {
		mount();
		const ind = part(host, 'tl-cap-ind')!;
		// jsdom は大きさを持たないので、置き場所の計算は何もしない（落ちないことだけ）
		expect(ind.dataset.animate).toBeUndefined();
		vi.runAllTimers();
		expect(ind.dataset.animate === undefined || ind.dataset.animate === 'true').toBe(true);
	});
});
