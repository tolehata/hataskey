/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { requestId } from '@/utility/hata-request-id.js';

// 内容や宛先は URL や履歴に入れず、同じタブでリンクを開いた本人にだけ引き渡す。
export type AgendaDraft = {
	title: string;
	date?: string;
	time?: string;
	end?: string;
	allDay?: boolean;
	rsvp?: boolean;
	visibility: 'public' | 'specified';
};

let handoff: { action: string; owner: string; expires: number; draft: AgendaDraft } | undefined;

export function prepareAgenda(owner: string, draft: AgendaDraft) {
	const action = 'hatabo-' + requestId();
	handoff = { action, owner, draft: { ...draft }, expires: Date.now() + 60000 };
	return '/hatask?tab=cal&action=' + action;
}

export function takeAgenda(owner: string, action: string) {
	const pending = handoff;
	if (!pending || pending.action !== action || pending.owner !== owner) return;
	handoff = undefined;
	return pending.expires > Date.now() ? pending.draft : undefined;
}
