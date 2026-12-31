/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { isAllowedExternalHost } from './external-api.js';

vi.mock('@/preferences.js', () => ({ prefer: { s: {} } }));

function readFrontendFile(relativePath: string): string {
	return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');
}

describe('外部アカウント連携の接続先', () => {
	const settingsPage = readFrontendFile('src/components/external-account/MisskeyConnection.vue');
	const externalApi = readFrontendFile('src/utility/external-api.ts');
	// 旗鯖fork: 連携を始める処理は、新しい設定画面からも使うので utility に移した
	const miAuth = readFrontendFile('src/utility/external-miauth.ts');

	test('㐂五亭をSharkey互換の外部接続先として表示する', () => {
		expect(settingsPage).toContain('const KIGOTEI = \'ddoskey.com\'');
		expect(settingsPage).toContain('㐂五亭 (${KIGOTEI})');
		expect(settingsPage).toContain('currentHost !== KIGOTEI');
	});

	test('撤去したBearBearとJuice Serverを候補に出さない', () => {
		expect(settingsPage).not.toMatch(/BearBear|xiapopisland\.top/u);
		expect(settingsPage).not.toMatch(/Juice Server|mk-juice\.dev/u);
	});

	test('追加した外部サーバーにも一般向けの免責と共通MiAuth処理を適用する', () => {
		expect(settingsPage).toContain('const HATACHI_2 = HATASABA_HOST;');
		expect(miAuth).toContain('if (host === HATASABA_HOST) {');
		const authFlow = miAuth.slice(miAuth.indexOf('async function agree('), miAuth.indexOf('let completing'));
		const disclaimer = authFlow.indexOf('text: i18n.tsx._hata._externalAccount.externalDisclaimer({ host })');
		const validation = authFlow.indexOf('if (!host || !isAllowedExternalHost(host)) return false');
		const agreed = authFlow.indexOf('if (!await agree(host)) return false');
		const redirect = authFlow.indexOf('window.location.href = miAuthUrl');
		expect(disclaimer).toBeGreaterThan(-1);
		expect(validation).toBeGreaterThan(disclaimer);
		expect(agreed).toBeGreaterThan(validation);
		expect(redirect).toBeGreaterThan(agreed);
		expect(authFlow).toContain('return !canceled && result !== \'cancel\'');
		expect(authFlow).toContain('`https://${host}/miauth/${sessionId}?');
		const hardcodedDestination = /https:\/\/(?:mi\.les-requin\.net|ddoskey\.com)\//u;
		expect(hardcodedDestination.test('https://mi.les-requin.net/miauth/example')).toBe(true);
		expect(hardcodedDestination.test('https://ddoskey.com/miauth/example')).toBe(true);
		expect(hardcodedDestination.test(authFlow)).toBe(false);
	});

	test('追加先を許可しつつ不正な接続先や撤去済みホストは共通検証で拒否する', () => {
		expect(isAllowedExternalHost('mi.les-requin.net')).toBe(true);
		expect(isAllowedExternalHost('ddoskey.com')).toBe(true);
		for (const host of ['https://ddoskey.com', 'ddoskey.com/miauth', 'ddoskey.com@localhost', '127.0.0.1', 'o.hata.blog', 'xiapopisland.top', 'mk-juice.dev']) {
			expect(isAllowedExternalHost(host), host).toBe(false);
		}
	});

	test('追加先も既存のホスト検証と撤去先検査を通してからMiAuthへ進む', () => {
		expect(miAuth).toContain('if (!host || !isAllowedExternalHost(host)) return false');
		expect(externalApi).toContain('return isValidExternalHost(host) && !isRetiredExternalHost(host)');
		expect(settingsPage).not.toContain('https://ddoskey.com/');
	});
});
