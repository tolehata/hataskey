/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import locales from '../../../../locales/index.js';
import { HATA_POST_ERROR_COPY, hataPostErrorDialog } from '@/utility/hata-post-error.js';
import { i18n, updateI18n } from '@/i18n.js';

// misskeyApi が投げるサーバーのエラー（body.error）の形
function apiError(code: string, message = 'Some English message.') {
	return { message, code, id: '3d81ceae-475f-4600-b2a8-2bc116157532', kind: 'client' };
}

describe('hataPostErrorDialog', () => {
	beforeAll(() => updateI18n(locales['ja-JP']));
	afterAll(() => updateI18n(locales['en-US']));

	test('a known server code gets its headline, body and a small error code (no UUID)', () => {
		const dialog = hataPostErrorDialog(apiError('RATE_LIMIT_EXCEEDED'));
		expect(dialog).toEqual({
			title: '短時間に投稿しすぎています',
			text: '少し時間をおいてから投稿してください。',
			caption: 'エラーコード：<plain>RATE_LIMIT_EXCEEDED</plain>',
		});
		expect(JSON.stringify(dialog)).not.toContain('3d81ceae');
	});

	test('every code that notes/create and the API layer can return has wording', () => {
		const codes = [
			'CONTAINS_PROHIBITED_WORDS', 'CONTAINS_TOO_MANY_MENTIONS', 'NO_SUCH_REPLY_TARGET', 'CANNOT_REPLY_TO_AN_INVISIBLE_NOTE',
			'CANNOT_REPLY_TO_A_PURE_RENOTE', 'CANNOT_REPLY_TO_SPECIFIED_VISIBILITY_NOTE_WITH_EXTENDED_VISIBILITY', 'NO_SUCH_RENOTE_TARGET',
			'CANNOT_RENOTE_TO_A_PURE_RENOTE', 'CANNOT_RENOTE_DUE_TO_VISIBILITY', 'CANNOT_RENOTE_OUTSIDE_OF_CHANNEL', 'NO_SUCH_CHANNEL',
			'INVALID_CHANNEL_VISIBILITY', 'YOU_HAVE_BEEN_BLOCKED', 'NO_SUCH_FILE', 'CANNOT_CREATE_ALREADY_EXPIRED_POLL',
			'CANNOT_CREATE_ALREADY_EXPIRED_EVENT', 'CANNOT_SCHEDULE_DELETE_EARLIER_THAN_NOW',
			'RATE_LIMIT_EXCEEDED', 'ROLE_PERMISSION_DENIED', 'PERMISSION_DENIED', 'CREDENTIAL_REQUIRED', 'AUTHENTICATION_FAILED',
			'YOUR_ACCOUNT_SUSPENDED', 'YOUR_ACCOUNT_MOVED', 'ACCESS_DENIED', 'INVALID_PARAM', 'INTERNAL_ERROR',
		];
		expect(codes).toHaveLength(27);
		for (const code of codes) {
			const dialog = hataPostErrorDialog(apiError(code));
			expect(dialog.title, code).toBe(i18n.ts._hata._postError[HATA_POST_ERROR_COPY[code][0]]);
			expect(dialog.title, code).not.toBe('投稿できませんでした');
		}
		// 「見れば分かること」は書かない（旗茶くんの指示）
		expect(Object.values(HATA_POST_ERROR_COPY).some(([, text]) => i18n.ts._hata._postError[text].includes('残っています'))).toBe(false);
	});

	test('a code not in the table falls back to the general wording, still showing the code', () => {
		expect(hataPostErrorDialog(apiError('SOMETHING_NEW'))).toEqual({
			title: '投稿できませんでした',
			text: '続く場合は、エラーコードを添えて HataFeed でお知らせください。',
			caption: 'エラーコード：<plain>SOMETHING_NEW</plain>',
		});
	});

	test('a failed fetch is a connection error; an unreadable response is a server error', () => {
		const network = hataPostErrorDialog(new TypeError('Failed to fetch'));
		expect(network.title).toBe('サーバーに接続できませんでした');
		expect(network.caption).toBe('エラーコード：<plain>NETWORK_ERROR</plain>');

		const badBody = hataPostErrorDialog(new SyntaxError('Unexpected token <'));
		expect(badBody.title).toBe('サーバーでエラーが発生しました');
		expect(badBody.caption).toBe('エラーコード：<plain>BAD_RESPONSE</plain>');

		expect(hataPostErrorDialog(undefined).caption).toBe('エラーコード：<plain>UNKNOWN</plain>');
	});

	test('a code that is not plain upper-case letters is not put into the MFM caption', () => {
		const dialog = hataPostErrorDialog({ code: 'X</plain>$[x2 BIG]' });
		expect(dialog.caption).toBe('エラーコード：<plain>UNKNOWN</plain>');
		expect(dialog.title).toBe('投稿できませんでした');
	});
});

describe('hataPostErrorDialog in English', () => {
	test('uses the English wording with the code instead of the UUID', () => {
		expect(hataPostErrorDialog(apiError('RATE_LIMIT_EXCEEDED', 'Rate limit exceeded. Please try again later.'))).toEqual({
			title: "You're posting too often",
			text: 'Wait a moment, then post again.',
			caption: 'Error code: <plain>RATE_LIMIT_EXCEEDED</plain>',
		});
	});
});
