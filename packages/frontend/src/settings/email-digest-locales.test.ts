/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
import { describe, expect, test } from 'vitest';

// 通知のメールの画面で使う訳が、4 つの言語とも正しい置き場（_hata._emailDigest など）にあるか。
// 置き場を間違えると、画面を描く所で落ちる
type Tree = { _serverSettings?: { _hataskFestivalBoost?: Record<string, unknown> }; _hata: { _emailDigest?: Record<string, unknown>; _settingsHub: { _notify: { _mail: Record<string, unknown> } } } };

describe.each(['ja-JP', 'en-US', 'zh-CN', 'zh-TW'])('%s', lang => {
	const tree = load(readFileSync(`${process.cwd()}/../../locales/${lang}.yml`, 'utf8')) as Tree;

	test('_hata._emailDigest に、ロールの理由・時刻の説明・見本の件名がある', () => {
		const digest = tree._hata._emailDigest ?? {};
		for (const key of ['lockedByRole', 'schedule', 'sampleSubject']) {
			expect(typeof digest[key], key).toBe('string');
		}
		expect(digest.sampleSubject).toContain('{n}');
	});

	test('メールアドレスの案内は、登録と確認の 2 つが _settingsHub._notify._mail にある', () => {
		const mail = tree._hata._settingsHub._notify._mail;
		expect(typeof mail.register).toBe('string');
		expect(typeof mail.verify).toBe('string');
	});

	test('メールの 6 種類の名前と、場面の時刻の説明の文節 3 つがある', () => {
		const digest = tree._hata._emailDigest ?? {};
		for (const key of ['sceneScheduleA', 'sceneScheduleB', 'sceneScheduleC']) {
			expect(typeof digest[key], key).toBe('string');
		}
		const types = (digest._types ?? {}) as Record<string, unknown>;
		for (const key of ['mention', 'reply', 'quote', 'follow', 'receiveFollowRequest', 'groupInvited']) {
			expect(typeof types[key], key).toBe('string');
		}
	});

	test('別の組（_hataskFestivalBoost）に、見本の件名が紛れていない', () => {
		expect(tree._serverSettings?._hataskFestivalBoost ?? {}).not.toHaveProperty('sampleSubject');
	});
});

// 利用者の決め（2026-12-19）：メールの種類の名前は、メールの見出しやロールの設定と同じ「返信」「フォロー申請」「グループへの招待」
test('日本語のメールの種類の名前は、返信・フォロー申請・グループへの招待', () => {
	const tree = load(readFileSync(`${process.cwd()}/../../locales/ja-JP.yml`, 'utf8')) as Tree;
	expect(tree._hata._emailDigest?._types).toEqual({
		mention: 'メンション', reply: '返信', quote: '引用', follow: 'フォロー', receiveFollowRequest: 'フォロー申請', groupInvited: 'グループへの招待',
	});
});
