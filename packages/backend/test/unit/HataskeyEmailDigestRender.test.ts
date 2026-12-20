/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { PHRASE, renderHataskeyEmail } from '@/core/email/render-hataskey-email.js';
import { createHataskeyEmail } from '@/core/email/hataskey-email-content.js';
import type { HataskeyEmailInput } from '@/core/email/hataskey-email-content.js';

const brand = { name: 'はたすきー', url: 'https://example.invalid', iconUrl: 'https://example.invalid/icon.png' };
const base = createHataskeyEmail({ kind: 'reset-password', url: 'https://example.invalid/r/t' }, brand, 'ja');

test('omitting digest and secondaryAction keeps every existing email byte-for-byte', () => {
	// 足す前の出力をスナップショットに固定し、足したあとも 1 字も変わらないことを見る
	const inputs: HataskeyEmailInput[] = [
		{ kind: 'reset-password', url: 'https://example.invalid/r/t' }, { kind: 'login' },
		{ kind: 'moderator-inactive', remaining: 3, unit: 'days' }, { kind: 'admin-message', subject: 'お知らせ', text: '本文' },
		{ kind: 'follow', displayName: '次郎', account: '@jiro', profileUrl: 'https://example.invalid/@jiro' },
	];
	for (const input of inputs) for (const lang of ['ja', 'en'] as const) for (const theme of ['light', 'dark'] as const) {
		expect(renderHataskeyEmail(createHataskeyEmail(input, brand, lang), brand, { theme })).toMatchSnapshot();
	}
	expect(renderHataskeyEmail({ ...base, htmlBody: '<p>管理者の<b>本文</b></p>' }, brand)).toMatchSnapshot();
});

test('renders digest sections, the outline button, and strips PHRASE from text', () => {
	const out = renderHataskeyEmail({ ...base, intro: [`前回${PHRASE}以降`], digest: {
		summary: [{ label: 'メンション', count: '4件' }],
		sections: [{ label: 'メンション', count: '4件', more: 'ほか1件', items: [
			{ avatarUrl: 'https://example.invalid/a.webp', name: '<b>次郎</b>', account: '@jiro', time: '19:42', text: 'こんにちは' },
			{ name: '雲', account: '@kumo@remote.invalid', time: '15:08', textLabel: '注釈', text: '長いです' },
		] }],
	}, secondaryAction: { label: 'メールの設定', url: 'https://example.invalid/settings/email' } }, brand);
	expect(out.html).toContain('&lt;b&gt;次郎&lt;/b&gt;');
	expect(out.html).toContain('src="https://example.invalid/a.webp"');
	expect(out.html).toContain('class="email-outline"');
	expect(out.html).toContain('ほか1件');
	expect(out.html).toContain('<span style="display:inline-block;">前回</span><span style="display:inline-block;">以降</span>');
	expect(out.text).not.toContain(PHRASE);
	expect(out.text).toContain('■ メンション 4件');
	expect(out.text).toContain('注釈　長いです');
	expect(out.text).toContain('メールの設定\nhttps://example.invalid/settings/email');
	expect(renderHataskeyEmail({ ...base, digest: { summary: [], sections: [{ label: 'x', count: '1', items: [{ avatarUrl: 'https://example.invalid/a.webp', name: 'a', account: '@a', time: '1:00' }] }] } }, brand, { images: false }).html).not.toContain('a.webp');
});
