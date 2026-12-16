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

function mount(props: { service: 'misskey' | 'concrnt'; sub: string; status: string; muted?: boolean; titleId: string }): HTMLElement {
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
		expect(title?.textContent).toContain('BETA');
		expect(root.querySelector('.connection-status')?.getAttribute('data-muted')).toBe('true');
		expect(root.textContent).toContain(copy.concrntSummary);
	});

	test('misskey shows its name without BETA', () => {
		const root = mount({ service: 'misskey', sub: copy.misskeySummary, status: copy.statusLinked, titleId: 't-mi' });
		const title = root.querySelector('#t-mi');
		expect(title?.textContent).toContain(copy.serviceMisskey);
		expect(root.textContent).not.toContain('BETA');
		expect(root.querySelector('.connection-status')?.hasAttribute('data-muted')).toBe(false);
		expect(root.querySelector('.connection-status')?.textContent).toContain(copy.statusLinked);
	});
});
