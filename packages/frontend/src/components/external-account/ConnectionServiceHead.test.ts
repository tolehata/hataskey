/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, describe, expect, test } from 'vitest';
import { createApp, defineComponent, h } from 'vue';
import ConnectionServiceHead from './ConnectionServiceHead.vue';
import { i18n } from '@/i18n.js';

// 旗鯖fork: 連携先ごとのカードの見出し。
const copy = i18n.ts._hata._externalAccount;
const roots: HTMLElement[] = [];
afterEach(() => { roots.splice(0).forEach(root => root.remove()); });

function mount(props: { service: 'misskey' | 'concrnt'; sub: string; status: string; muted?: boolean; titleId: string; nested?: boolean }): HTMLElement {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	roots.push(root);
	createApp(defineComponent({ render: () => h(ConnectionServiceHead, props) })).mount(root);
	return root;
}

describe('ConnectionServiceHead', () => {
	test('concrnt shows its name and the BETA mark', () => {
		const root = mount({ service: 'concrnt', sub: copy.concrntSummary, status: copy.statusUnlinked, muted: true, titleId: 't-con' });
		const title = root.querySelector('#t-con');
		expect(title?.textContent).toContain(copy.serviceConcrnt);
		expect(title?.querySelector('.connection-beta')?.textContent).toBe('BETA');
		// 狭い幅で次の行に落ちても左に余白が残らないよう、BETA との間は余白でなく空白で空ける。
		expect(title?.textContent).toBe(`${copy.serviceConcrnt} BETA`);
		expect(title?.tagName).toBe('H2');
		expect(root.querySelector('.connection-status')?.getAttribute('data-muted')).toBe('true');
		expect(root.textContent).toContain(copy.concrntSummary);
	});

	// カードの見出しが別にあるとき（「ログイン」のタブ）。行の名前は一段下の見出しにし、ほかの機能の BETA は付けない。
	test('a nested row uses h3 and has no BETA', () => {
		const root = mount({ service: 'concrnt', sub: 'sub', status: 'status', titleId: 't-row', nested: true });
		const title = root.querySelector('#t-row');
		expect(title?.tagName).toBe('H3');
		expect(title?.textContent?.trim()).toBe(copy.serviceConcrnt);
		expect(root.querySelector('h2')).toBeNull();
	});

	test('misskey shows its name without BETA', () => {
		const root = mount({ service: 'misskey', sub: copy.misskeySummary, status: copy.statusLinked, titleId: 't-mi' });
		const title = root.querySelector('#t-mi');
		expect(title?.textContent?.trim()).toBe(copy.serviceMisskey);
		expect(title?.tagName).toBe('H2');
		// 「アカウント設定へ」から移ったときに、読み上げの位置を置ける。Tab の順には入れない。
		expect(title?.getAttribute('tabindex')).toBe('-1');
		expect(root.textContent).not.toContain('BETA');
		expect(root.querySelector('.connection-status')?.hasAttribute('data-muted')).toBe(false);
		expect(root.querySelector('.connection-status')?.textContent).toContain(copy.statusLinked);
	});
});
