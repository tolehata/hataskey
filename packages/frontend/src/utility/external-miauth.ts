/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { isAllowedExternalHost } from '@/utility/external-api.js';
import { genId } from '@/utility/id.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// 外部アカウント（Misskey）と MiAuth で連携する手順。以前は MisskeyConnection.vue の中にあった処理を、戻り先を変えられるように移した

/** 旗鯖同士の連携になる接続先。免責の文が変わる */
export const HATASABA_HOST = 'misskey.hatachanoima.net';

/** 以前の設定画面の、戻り先 */
export const MIAUTH_CALLBACK_DEFAULT = '/settings/external-account';

const SESSION_KEY = 'miauth_session';
const HOST_KEY = 'miauth_host';
// 投稿への添付には write:drive、通知をすべて既読にするには write:notifications が要る。増やしても、連携済みの人の権限は連携し直すまで変わらない
const PERMISSIONS = ['read:account', 'read:following', 'write:notes', 'write:reactions', 'read:notifications', 'write:notifications', 'write:drive'];

/** 接続先ごとの免責を見せる。進めるなら true */
async function agree(host: string): Promise<boolean> {
	const copy = i18n.ts._hata._externalAccount;
	if (host === HATASABA_HOST) {
		// 旗鯖同士の場合
		const { canceled, result } = await os.actions({
			type: 'info',
			title: copy.hataLinkTitle,
			text: copy.hataLinkDescription,
			actions: [
				{ value: 'ok', text: copy.startLink, primary: true },
				{ value: 'cancel', text: copy.cancel },
			],
		});
		return !canceled && result !== 'cancel';
	}
	// 旗鯖以外の外部サーバーの場合
	const { canceled, result } = await os.actions({
		type: 'warning',
		title: copy.externalDisclaimerTitle,
		text: i18n.tsx._hata._externalAccount.externalDisclaimer({ host }),
		actions: [
			{ value: 'ok', text: copy.understoodStart, primary: true },
			{ value: 'cancel', text: copy.notNow },
		],
	});
	return !canceled && result !== 'cancel';
}

/**
 * 免責の確認 → 接続先を保存 → 相手のサーバーへ画面ごと移る。callbackPath は、連携のあとに戻ってくる道筋。
 * beforeLeave は、移る前に片付けること（反映を待つ変更など）で、false なら移らない。移るなら true
 */
export async function startMiAuth(host: string, callbackPath: string = MIAUTH_CALLBACK_DEFAULT, beforeLeave?: () => Promise<boolean>): Promise<boolean> {
	if (!host || !isAllowedExternalHost(host)) return false;
	if (!await agree(host)) return false;
	if (beforeLeave != null && !await beforeLeave()) return false;

	try {
		const sessionId = genId();
		const callbackUrl = `${window.location.origin}${callbackPath}?miauth=${sessionId}`;
		const miAuthUrl = `https://${host}/miauth/${sessionId}?name=${encodeURIComponent(i18n.ts._hata._externalAccount.miAuthApplicationName)}&callback=${encodeURIComponent(callbackUrl)}&permission=${PERMISSIONS.join(',')}`;

		localStorage.setItem(SESSION_KEY, sessionId);
		localStorage.setItem(HOST_KEY, host);

		prefer.commit('external.host', host);
		window.location.href = miAuthUrl;
		return true;
	} catch (err) {
		console.error('MiAuth error:', err);
		os.alert({ type: 'error', text: i18n.ts._hata._externalAccount.startFailed });
		return false;
	}
}

let completing: Promise<boolean> | null = null;

/**
 * ?miauth= があれば連携を終える。この端末で始めた連携（保存してあるセッションと接続先）と合うときだけ受ける。
 * 連携できたら true。?miauth= が無いとき・合わないとき・失敗したときは false。URL の ?miauth= を消すのは呼ぶ側
 */
export function completeMiAuth(query: URLSearchParams): Promise<boolean> {
	const sessionParam = query.get('miauth');
	if (!sessionParam) return Promise.resolve(false);
	// 設定の画面と、以前の部品が同時に受けても、1 回だけ
	return completing ??= finish(sessionParam).finally(() => { completing = null; });
}

async function finish(sessionParam: string): Promise<boolean> {
	const savedSession = localStorage.getItem(SESSION_KEY);
	const savedHost = localStorage.getItem(HOST_KEY);

	if (!savedSession || !savedHost || sessionParam !== savedSession || !isAllowedExternalHost(savedHost)) {
		console.error('Invalid MiAuth session');
		localStorage.removeItem(SESSION_KEY);
		localStorage.removeItem(HOST_KEY);
		return false;
	}

	try {
		const res = await window.fetch(`https://${savedHost}/api/miauth/${savedSession}/check`, {
			method: 'POST',
		});

		if (!res.ok) {
			throw new Error('Failed to verify MiAuth');
		}

		const data = await res.json();

		if (!data.ok || !data.token || !data.user) {
			throw new Error('Invalid MiAuth response');
		}

		prefer.commit('external.host', savedHost);
		prefer.commit('external.token', data.token);
		prefer.commit('external.userId', data.user.id);
		prefer.commit('external.username', data.user.username);
		prefer.commit('external.avatarUrl', data.user.avatarUrl ?? null);
		// 連携が済んだので、利用もオンにする（失敗・途中でやめたときは変えない）
		prefer.commit('external.enabled', true);

		localStorage.removeItem(SESSION_KEY);
		localStorage.removeItem(HOST_KEY);

		// 外部TL同意をサーバーに記録
		prefer.commit('hataConsent.externalTl', true);
		prefer.commit('hataConsent.externalTlDate', new Date().toISOString());
		misskeyApi('hata/consent/update', { type: 'externalTl', agree: true }).catch(console.error);

		os.success();
		return true;
	} catch (err) {
		console.error('MiAuth callback error:', err);
		os.alert({ type: 'error', text: i18n.ts._hata._externalAccount.completeFailed });
		return false;
	}
}
