/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 参加申請ウィザードの段の並び・入力検査・送信エラーの戻り先（画面から切り離した純粋関数）

export type ApplicationRelation = 'new' | 'known';
export type ApplicationStep = 'agreements' | 'relation' | 'reason' | 'contacts' | 'username' | 'password' | 'email' | 'concrnt' | 'review';
export type ApplicationInputStep = Exclude<ApplicationStep, 'agreements' | 'review'>;
export type ApplicationDraft = {
	relation: ApplicationRelation | null;
	reason: string;
	additionalContacts: string;
	username: string;
	usernameState: null | 'wait' | 'ok' | 'unavailable' | 'error' | 'invalid-format';
	password: string;
	retypedPassword: string;
	email: string;
	/** 確認済みのコンカレントのアカウントの期限（ms）。連携していなければ null */
	concrntExpiresAt?: number | null;
};
/** concrnt は、コンカレントのアカウントと連携する段（任意）を出すか */
export type ApplicationStepOptions = { concrnt?: boolean };
export type ApplicationStepError = 'relation' | 'reason' | 'contacts' | 'contactsTooLong' | 'usernameFormat' | 'usernameChecking' | 'usernameUnavailable' | 'passwordLength' | 'passwordMismatch' | 'email' | 'concrntExpired';

/** 期限のこれだけ前から、期限切れとして扱う。送信が届くまでの時間と、時計のわずかなずれの分 */
export const CONCRNT_EXPIRY_MARGIN_MS = 5000;
const TEXT_LIMIT = 1024;
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{1,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function applicationSteps(relation: ApplicationRelation | null, options: ApplicationStepOptions = {}): ApplicationStep[] {
	return ['agreements', 'relation', relation === 'known' ? 'contacts' : 'reason', 'username', 'password', 'email', ...(options.concrnt ? ['concrnt' as const] : []), 'review'];
}

export function stepError(step: ApplicationInputStep, draft: ApplicationDraft, now = Date.now()): ApplicationStepError | null {
	switch (step) {
		case 'relation':
			return draft.relation == null ? 'relation' : null;
		case 'reason':
			if (draft.reason.trim().length === 0 || draft.reason.length > TEXT_LIMIT) return 'reason';
			return draft.additionalContacts.length > TEXT_LIMIT ? 'contactsTooLong' : null;
		case 'contacts':
			if (draft.additionalContacts.length > TEXT_LIMIT) return 'contactsTooLong';
			return draft.additionalContacts.trim().length === 0 ? 'contacts' : null;
		case 'username':
			if (!USERNAME_PATTERN.test(draft.username)) return 'usernameFormat';
			if (draft.usernameState === 'wait') return 'usernameChecking';
			return draft.usernameState === 'ok' ? null : 'usernameUnavailable';
		case 'password':
			if (draft.password.length < 8 || draft.password.length > 64) return 'passwordLength';
			return draft.password === draft.retypedPassword ? null : 'passwordMismatch';
		case 'email': {
			const email = draft.email.trim();
			return email.length <= 256 && EMAIL_PATTERN.test(email) ? null : 'email';
		}
		case 'concrnt':
			return draft.concrntExpiresAt != null && now >= draft.concrntExpiresAt - CONCRNT_EXPIRY_MARGIN_MS ? 'concrntExpired' : null;
	}
}

export function firstInvalidStep(draft: ApplicationDraft, options: ApplicationStepOptions = {}, now = Date.now()): ApplicationInputStep | null {
	for (const step of applicationSteps(draft.relation, options)) {
		if (step === 'agreements' || step === 'review') continue;
		if (stepError(step, draft, now) != null) return step;
	}
	return null;
}

export function stepForSubmitError(code: string | undefined): ApplicationStep {
	switch (code) {
		case 'USERNAME_ALREADY_EXISTS': return 'username';
		case 'EMAIL_ALREADY_EXISTS':
		case 'INVALID_EMAIL': return 'email';
		case 'ADDITIONAL_CONTACTS_REQUIRED': return 'contacts';
		case 'CONCRNT_TICKET_EXPIRED':
		case 'CONCRNT_ALREADY_LINKED':
		case 'CONCRNT_SIGNIN_UNAVAILABLE': return 'concrnt';
		default: return 'review';
	}
}
