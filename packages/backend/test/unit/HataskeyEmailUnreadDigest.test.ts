/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { PHRASE } from '@/core/email/render-hataskey-email.js';
import { createHataskeyEmail } from '@/core/email/hataskey-email-content.js';
import type { UnreadDigestItem, UnreadDigestSection } from '@/core/email/hataskey-email-content.js';
import { mfmToPlainExcerpt, noteExcerpt, toUnreadDigestSections } from '@/core/email/unread-digest-items.js';

const brand = { name: 'はたすきー', url: 'https://example.invalid' };
const jst = (s: string) => Date.parse(`${s}+09:00`);
const item = (over: Partial<UnreadDigestItem> = {}): UnreadDigestItem => ({ name: '次郎', account: '@jiro', createdAt: jst('2026-12-18T19:42:00'), ...over });
const input = (sections: UnreadDigestSection[]) => ({ kind: 'unread-digest' as const, since: jst('2026-12-18T12:00:00'), slot: jst('2026-12-18T20:00:00'), sections });

test('subject, title and counts follow the spec in Japanese', () => {
	const doc = createHataskeyEmail(input([
		{ type: 'mention', count: 4, items: [item(), item(), item(), item()] },
		{ type: 'follow', count: 0, items: [] },
		{ type: 'groupInvited', count: 1, items: [item({ excerpt: { kind: 'group', name: '週末の山歩き' } })] },
	]), brand, 'ja');
	expect(doc.subject).toBe('はたすきーの未読の通知（5件）');
	expect(doc.title).toBe('未読の通知が5件あります。');
	expect(doc.digest!.summary).toEqual([{ label: 'メンション', count: '4件' }, { label: 'グループへの招待', count: '1件' }]);
	expect(doc.digest!.sections[0].items).toHaveLength(3);
	expect(doc.digest!.sections[0].more).toBe('ほか1件');
	expect(doc.digest!.sections[1].items[0]).toMatchObject({ textLabel: 'グループ', text: '週末の山歩き', time: '19:42' });
	expect(doc.intro[0].replaceAll(PHRASE, '')).toBe('12月18日 12:00以降に届いた、まだ読んでいない通知です。');
	expect(doc.action).toEqual({ label: '通知を開く', url: 'https://example.invalid/my/notifications' });
	expect(doc.secondaryAction).toEqual({ label: 'メールの設定', url: 'https://example.invalid/settings/email' });
	expect(doc.notice!.text.replaceAll(PHRASE, '')).toBe('未読の通知があるときだけ、1日3回お送りします。時刻は8:00・12:00・20:00（日本時間）です。受け取る種類は、メールの設定で変更できます。');
});

test('English subject pluralizes and dates items from an earlier day', () => {
	const doc = createHataskeyEmail(input([{ type: 'reply', count: 1, items: [item({ createdAt: jst('2026-12-17T20:05:00') })] }]), brand, 'en');
	expect(doc.subject).toBe('[はたすきー] 1 unread notification');
	expect(doc.digest!.sections[0].items[0].time).toBe('Dec 17, 20:05');
});

test('direct posts hide body and CW; CW posts show only the CW', () => {
	expect(noteExcerpt({ visibility: 'specified', cw: '秘密', text: '本文' } as never)).toEqual({ kind: 'direct' });
	expect(noteExcerpt({ visibility: 'followers', cw: '写真展の感想', text: '本文' } as never)).toEqual({ kind: 'cw', text: '写真展の感想' });
	expect(noteExcerpt({ visibility: 'followers', cw: null, text: '鍵の投稿' } as never)).toEqual({ kind: 'text', text: '鍵の投稿' });
	const doc = createHataskeyEmail(input([{ type: 'mention', count: 1, items: [item({ excerpt: { kind: 'direct' } })] }]), brand, 'ja');
	expect(doc.digest!.sections[0].items[0]).toMatchObject({ text: 'ダイレクトの投稿です' });
	expect(doc.digest!.sections[0].items[0].textLabel).toBeUndefined();
});

test('omits the excerpt for notes without text', () => {
	expect(noteExcerpt({ visibility: 'public', cw: null, text: null } as never)).toBeUndefined();
	expect(noteExcerpt({ visibility: 'public', cw: null, text: '  \n ' } as never)).toBeUndefined();
});

test('mfmToPlainExcerpt flattens MFM and cuts at 80 code points', () => {
	expect(mfmToPlainExcerpt('$[tada **やった**] :hata: @a@b.invalid #旗\n[リンク](https://x.invalid)')).toBe('やった :hata: @a@b.invalid #旗 リンク');
	expect(mfmToPlainExcerpt('😀'.repeat(81))).toBe(`${'😀'.repeat(80)}…`);
	expect(mfmToPlainExcerpt('あ'.repeat(80))).toBe('あ'.repeat(80));
});

test('toUnreadDigestSections keeps the type order, newest three, and full counts', () => {
	const n = (type: string, id: string, createdAt: string, extra = {}) => ({ id, type, createdAt, user: { username: 'u', host: null, name: null, avatarUrl: 'https://example.invalid/a.webp' }, ...extra });
	const sections = toUnreadDigestSections([
		n('follow', '1', '2026-12-18T10:00:00.000Z'),
		n('mention', '2', '2026-12-18T09:00:00.000Z', { note: { visibility: 'public', cw: null, text: 'a' } }),
		n('mention', '3', '2026-12-18T09:30:00.000Z', { note: { visibility: 'public', cw: null, text: 'b' } }),
		n('reaction', '4', '2026-12-18T09:40:00.000Z'),
	] as never, ['mention', 'follow']);
	expect(sections.map(s => [s.type, s.count])).toEqual([['mention', 2], ['follow', 1]]);
	expect(sections[0].items.map(i => i.excerpt)).toEqual([{ kind: 'text', text: 'b' }, { kind: 'text', text: 'a' }]);
	expect(sections[1].items[0]).toMatchObject({ name: 'u', account: '@u', excerpt: undefined });
});

test('drops avatar urls that are not absolute http(s)', () => {
	const sections = toUnreadDigestSections([{ id: '1', type: 'follow', createdAt: '2026-12-18T10:00:00.000Z', user: { username: 'u', host: 'r.invalid', name: 'ユー', avatarUrl: '/identicon/u' } }] as never, ['follow']);
	expect(sections[0].items[0]).toEqual({ name: 'ユー', account: '@u@r.invalid', createdAt: Date.parse('2026-12-18T10:00:00.000Z'), avatarUrl: undefined, excerpt: undefined });
});

test('drops only the avatar that the template would reject, keeping the row', () => {
	const avatarOf = (avatarUrl: string) => {
		const items = toUnreadDigestSections([{ id: '1', type: 'follow', createdAt: '2026-12-18T10:00:00.000Z', user: { username: 'u', host: null, name: null, avatarUrl } }] as never, ['follow'])[0].items;
		expect(items).toHaveLength(1);
		return items[0].avatarUrl;
	};
	for (const bad of ['https://example.invalid/a b.webp', 'https://example.invalid/a\u0000.webp', 'https://example.invalid/a\n.webp', 'https://user:pass@example.invalid/a.webp', 'https://user@example.invalid/a.webp', 'ftp://example.invalid/a.webp']) {
		expect(avatarOf(bad)).toBeUndefined();
	}
	expect(avatarOf('https://example.invalid/ok.webp')).toBe('https://example.invalid/ok.webp');
});
