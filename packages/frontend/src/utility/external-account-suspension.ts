/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref } from 'vue';

/**
 * 旗鯖fork: 外部アカウント連携で、連携先のアカウントが凍結されているかどうか。
 *
 * 凍結は解除されることがあるので、連携（token）は残したまま、案内を出して自動の通信だけを止める。
 * 状態はこの画面のメモリにだけ置く。読み込み直したときは、最初の通信でもう一度分かる。
 */

interface ExternalCredential {
	host: string;
	token: string;
}

export type ExternalAccountCheck = 'active' | 'suspended' | 'unknown';

/** 連携先が「アカウントは凍結されている」と答えた */
export class ExternalAccountSuspendedError extends Error {
	constructor() {
		super('External account is suspended');
		this.name = 'ExternalAccountSuspendedError';
	}
}

/** ログインが要る（凍結中は必ず断られる）API。通れば、凍結されていないと言える */
const CREDENTIAL_ENDPOINTS = new Set([
	'i/notifications', 'notifications/mark-all-as-read',
	'notes/timeline', 'notes/create', 'notes/delete', 'notes/reactions/create', 'notes/reactions/delete',
	'drive/files/create',
]);

/** 接続が切れたときの自動の確かめは、同じアカウントにつきこの間隔より詰めない */
const PROBE_INTERVAL_MS = 60_000;

// 接続先と token の組で覚えるので、連携し直せば前の凍結は引き継がない
const suspendedKey = ref<string | null>(null);
let lastProbe: { key: string; at: number } | null = null;

const keyOf = (account: ExternalCredential) => `${account.host}\n${account.token}`;

export function isExternalAccountSuspended(host: string | null | undefined, token: string | null | undefined): boolean {
	const key = suspendedKey.value; // 未連携のうちから監視できるように、先に読む
	return key != null && host != null && token != null && key === keyOf({ host, token });
}

export function clearExternalAccountSuspension(): void {
	suspendedKey.value = null;
	lastProbe = null;
}

/** 失敗の応答の本文を見る。凍結なら覚えて専用のエラーを返し、ほかの失敗なら null */
export function noteExternalFailure(account: ExternalCredential, body: string): ExternalAccountSuspendedError | null {
	let code: unknown;
	try {
		code = JSON.parse(body)?.error?.code;
	} catch {
		return null;
	}
	if (code !== 'YOUR_ACCOUNT_SUSPENDED') return null;
	suspendedKey.value = keyOf(account);
	return new ExternalAccountSuspendedError();
}

/** 成功した API を伝える。凍結中でも読める API（ローカルのタイムラインなど）では、状態を変えない */
export function noteExternalSuccess(account: ExternalCredential, endpoint: string): void {
	if (CREDENTIAL_ENDPOINTS.has(endpoint) && suspendedKey.value === keyOf(account)) suspendedKey.value = null;
}

/** 連携先に 1 回だけ問い合わせて、凍結されているかを確かめる（通知は既読にしない）。接続先は呼ぶ側で確かめておく */
export async function checkExternalAccount(account: ExternalCredential): Promise<ExternalAccountCheck> {
	try {
		const res = await window.fetch(`https://${account.host}/api/i/notifications`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ i: account.token, limit: 1, markAsRead: false }),
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
		});
		if (res.ok) {
			noteExternalSuccess(account, 'i/notifications');
			return 'active';
		}
		return noteExternalFailure(account, await res.text()) ? 'suspended' : 'unknown';
	} catch {
		return 'unknown';
	}
}

/** WebSocket は断られた理由が分からないので、切れたときに API で確かめる。間隔は詰めない */
export async function probeExternalAccount(account: ExternalCredential): Promise<void> {
	const key = keyOf(account);
	if (suspendedKey.value === key) return;
	const now = Date.now();
	if (lastProbe?.key === key && now - lastProbe.at < PROBE_INTERVAL_MS) return;
	lastProbe = { key, at: now };
	await checkExternalAccount(account);
}
