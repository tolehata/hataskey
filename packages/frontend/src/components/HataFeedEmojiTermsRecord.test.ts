/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
import HataFeedEmojiTermsRecord from './HataFeedEmojiTermsRecord.vue';

describe('申請ごとの同意履歴表示', () => {
	test.each([
		[{ termsRequired: true, termsUrl: 'https://example.test/terms', termsAcceptedAt: '2026-11-12T00:00:00Z' }, '利用規約に同意済み', true],
		[{ termsRequired: false }, '申請時は利用規約URLが未設定', false],
		[{ termsRequired: null }, '利用規約の同意記録なし', false],
		[{ termsRequired: true, termsUrl: 'javascript:alert(1)', termsAcceptedAt: '2026-11-12T00:00:00Z' }, '利用規約の同意記録なし', false],
	] as const)('古い記録・スキップ・実際の同意を区別する', (request, label, hasLink) => {
		const target = window.document.createElement('div');
		const app = createApp({ render: () => h(HataFeedEmojiTermsRecord, { request: request as HataFeedEmojiRequest }) });
		app.component('MkTime', { props: ['time'], template: '<time>{{ time }}</time>' });
		try {
			app.mount(target);
			expect(target.textContent).toContain(label);
			expect(target.querySelector('a') != null).toBe(hasLink);
			if (hasLink) expect(target.querySelector('time')?.textContent).toBe('2026-11-12T00:00:00Z');
		} finally { app.unmount(); }
	});
});
