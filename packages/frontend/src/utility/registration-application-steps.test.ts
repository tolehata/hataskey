/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { CONCRNT_EXPIRY_MARGIN_MS, applicationSteps, firstInvalidStep, stepError, stepForSubmitError } from './registration-application-steps.js';
import type { ApplicationDraft } from './registration-application-steps.js';

const ok: ApplicationDraft = {
	relation: 'new', reason: '交流したい', additionalContacts: '', username: 'aoi_hata', usernameState: 'ok',
	password: 'sample-pass', retypedPassword: 'sample-pass', email: 'aoi@example.test',
};

describe('参加申請の段の並び', () => {
	test('関係で3段目が理由か連絡先に分かれ、未選択は理由側', () => {
		expect(applicationSteps('new')).toEqual(['agreements', 'relation', 'reason', 'username', 'password', 'email', 'review']);
		expect(applicationSteps('known')).toEqual(['agreements', 'relation', 'contacts', 'username', 'password', 'email', 'review']);
		expect(applicationSteps(null)[2]).toBe('reason');
	});

	test('コンカレントと連携する段は、許可があるときだけメールアドレスと確認の間に入る', () => {
		expect(applicationSteps('new', { concrnt: true })).toEqual(['agreements', 'relation', 'reason', 'username', 'password', 'email', 'concrnt', 'review']);
		expect(applicationSteps('known', { concrnt: true }).slice(-3)).toEqual(['email', 'concrnt', 'review']);
		expect(applicationSteps('new', { concrnt: false })).toEqual(applicationSteps('new'));
	});
});

describe('参加申請の段ごとの入力検査', () => {
	test.each([
		['relation', { relation: null }, 'relation'],
		['reason', { reason: ' \n ' }, 'reason'],
		['reason', { reason: 'a'.repeat(1025) }, 'reason'],
		['reason', { additionalContacts: 'a'.repeat(1025) }, 'contactsTooLong'],
		['contacts', { relation: 'known', additionalContacts: ' ' }, 'contacts'],
		['contacts', { relation: 'known', additionalContacts: 'a'.repeat(1025) }, 'contactsTooLong'],
		['username', { username: 'bad!' }, 'usernameFormat'],
		['username', { username: 'a'.repeat(21) }, 'usernameFormat'],
		['username', { usernameState: 'wait' }, 'usernameChecking'],
		['username', { usernameState: 'unavailable' }, 'usernameUnavailable'],
		['username', { usernameState: 'error' }, 'usernameUnavailable'],
		['password', { password: 'a'.repeat(7), retypedPassword: 'a'.repeat(7) }, 'passwordLength'],
		['password', { password: 'a'.repeat(65), retypedPassword: 'a'.repeat(65) }, 'passwordLength'],
		['password', { retypedPassword: 'other-pass' }, 'passwordMismatch'],
		['email', { email: 'no-at-mark' }, 'email'],
		['email', { email: `${'a'.repeat(250)}@x.test` }, 'email'],
	] as const)('%s段は %o で %s を返す', (step, patch, error) => {
		const contactsOk = step === 'contacts' ? { relation: 'known' as const, additionalContacts: '@aoi@example.test' } : {};
		expect(stepError(step, { ...ok, ...contactsOk })).toBeNull();
		expect(stepError(step, { ...ok, ...patch })).toBe(error);
	});

	test('1024文字ちょうどの理由と連絡先は通す', () => {
		expect(stepError('reason', { ...ok, reason: 'a'.repeat(1024), additionalContacts: 'b'.repeat(1024) })).toBeNull();
		expect(stepError('contacts', { ...ok, relation: 'known', additionalContacts: 'b'.repeat(1024) })).toBeNull();
	});

	test('最初に直すべき段を関係に沿って返す', () => {
		expect(firstInvalidStep(ok)).toBeNull();
		expect(firstInvalidStep({ ...ok, relation: 'known' })).toBe('contacts');
		expect(firstInvalidStep({ ...ok, relation: 'known', reason: '', additionalContacts: '@a@b.test' })).toBeNull();
		expect(firstInvalidStep({ ...ok, username: '', email: 'x' })).toBe('username');
		expect(firstInvalidStep({ ...ok, relation: null })).toBe('relation');
	});
});

describe('コンカレントの確認の期限', () => {
	const now = 1_800_000_000_000;

	test('連携していなければ、いつでも通る（任意の段）', () => {
		expect(stepError('concrnt', ok, now)).toBeNull();
		expect(stepError('concrnt', { ...ok, concrntExpiresAt: null }, now)).toBeNull();
	});

	test('期限を過ぎたとき・数秒のうちに過ぎるときは、期限切れにする', () => {
		const at = (leftMs: number) => stepError('concrnt', { ...ok, concrntExpiresAt: now + leftMs }, now);
		expect(at(60_000)).toBeNull();
		expect(at(CONCRNT_EXPIRY_MARGIN_MS + 1)).toBeNull();
		expect(at(CONCRNT_EXPIRY_MARGIN_MS)).toBe('concrntExpired');
		expect(at(0)).toBe('concrntExpired');
		expect(at(-1)).toBe('concrntExpired');
		expect(CONCRNT_EXPIRY_MARGIN_MS).toBeGreaterThanOrEqual(2000);
		expect(CONCRNT_EXPIRY_MARGIN_MS).toBeLessThanOrEqual(10_000);
	});

	test('段があるときだけ調べ、ほかの入力より後に直す', () => {
		const expired = { ...ok, concrntExpiresAt: now };
		expect(firstInvalidStep(expired, { concrnt: true }, now)).toBe('concrnt');
		expect(firstInvalidStep({ ...expired, email: 'x' }, { concrnt: true }, now)).toBe('email');
		expect(firstInvalidStep(expired, {}, now)).toBeNull();
		expect(firstInvalidStep({ ...ok, concrntExpiresAt: now + 60_000 }, { concrnt: true }, now)).toBeNull();
	});
});

describe('送信エラーの戻り先', () => {
	test.each([
		['USERNAME_ALREADY_EXISTS', 'username'], ['EMAIL_ALREADY_EXISTS', 'email'], ['INVALID_EMAIL', 'email'],
		['ADDITIONAL_CONTACTS_REQUIRED', 'contacts'],
		['CONCRNT_TICKET_EXPIRED', 'concrnt'], ['CONCRNT_ALREADY_LINKED', 'concrnt'], ['CONCRNT_SIGNIN_UNAVAILABLE', 'concrnt'],
		['CAPTCHA_FAILED', 'review'], ['RATE_LIMIT_EXCEEDED', 'review'], [undefined, 'review'],
	] as const)('送信エラー %s は %s へ戻す', (code, step) => {
		expect(stepForSubmitError(code)).toBe(step);
	});
});
