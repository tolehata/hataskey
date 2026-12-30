/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/i18n.js', () => ({ i18n: { ts: {
	_noteCharm: { consentImageRights: 'c1', consentProhibitedImages: 'c2', consentDisplay: 'c3', consentRecord: 'c4' },
	_hataTerms: { materialRights: 'm1', materialProhibited: 'm2', materialDisplay: 'm3', materialModeration: 'm4', materialRecord: 'm5' },
} } }));

import { defaultTerms, defaultTermsText } from './hata-terms.js';
import HataTermsBody from '@/components/HataTermsBody.vue';

const cleanup: (() => void)[] = [];
afterEach(() => { cleanup.splice(0).forEach(fn => fn()); });

function mount(kind: 'noteCharm' | 'towerMaterial', body: string | null) {
	const container = window.document.createElement('div');
	const app = createApp({ render: () => h(HataTermsBody, { kind, body }) });
	app.mount(container);
	cleanup.push(() => app.unmount());
	return container;
}

describe('規約の文章', () => {
	test('編集していなければ、種類ごとの初期の文章を箇条で表示する', () => {
		const items = (kind: 'noteCharm' | 'towerMaterial') => [...mount(kind, null).querySelectorAll('li')].map(li => li.textContent);
		expect(items('noteCharm')).toEqual(['c1', 'c2', 'c3', 'c4']);
		expect(items('towerMaterial')).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
		expect(defaultTerms('towerMaterial')).toHaveLength(5);
		expect(defaultTermsText('noteCharm').split('\n')).toEqual(['• c1', '• c2', '• c3', '• c4']);
	});

	test('編集した文章は、記号も改行もそのままの文字で表示する', () => {
		const body = '一行目\n\n<b>x</b> **y** $[tada z]';
		const target = mount('noteCharm', body);
		expect(target.querySelector('p')?.textContent).toBe(body);
		expect(target.querySelector('b, ul')).toBeNull();
	});
});
