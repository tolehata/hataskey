/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import ts from 'typescript';
import { I18n } from '@@/js/i18n.js';
import { concrntMovedNotificationCopy } from '@@/js/concrnt-signin-notification.js';
import locales from '../../../../../locales/index.js';
import createNotificationSource from '../../../../sw/src/scripts/create-notification.ts?raw';
import notificationVue from '@/components/MkNotification.vue?raw';

// 旗鯖fork: 連携先の変更で連携を失った人への通知（app の種類）。届いた字は送ったときの言語なので、読む人の表示の言語で出し直す。
const stored = { id: 'n1', type: 'app', header: 'stored header', body: 'stored body', icon: null, link: '/settings/external-account?tab=login' };

async function push(lang: string, body: object) {
	const compiled = ts.transpileModule(createNotificationSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
	const exports: Record<string, (data: object) => Promise<void>> = {};
	const showNotification = vi.fn();
	const dependencies: Record<string, unknown> = {
		'@/scripts/lang.js': { swLang: { i18n: new I18n(locales[lang]) } },
		'@@/js/concrnt-signin-notification.js': { concrntMovedNotificationCopy },
	};
	new Function('require', 'exports', 'globalThis', '_DEV_', compiled.outputText)((id: string) => dependencies[id] ?? {}, exports, { registration: { showNotification } }, false);
	await exports.createNotification({ type: 'notification', userId: 'bob', body });
	return showNotification.mock.calls[0] as [string, { body: string }];
}

describe('連携が解除されたことの通知', () => {
	test.each(['ja-JP', 'en-US', 'zh-CN', 'zh-TW'])('%s で、画面もプッシュ通知も表示の言語の題と本文になる', async lang => {
		const copy = locales[lang]._hata._concrnt._signin;
		expect(copy.movedNoticeTitle).toBeTruthy();
		expect(concrntMovedNotificationCopy(stored, new I18n(locales[lang]))).toEqual({ header: copy.movedNoticeTitle, body: copy.movedNoticeBody });
		const [title, options] = await push(lang, stored);
		expect([title, options.body]).toEqual([copy.movedNoticeTitle, copy.movedNoticeBody]);
	});

	test.each([
		['ほかの種類', { type: 'hataFeed' }], ['ほかのリンク', { link: '/settings/external-account' }], ['リンクなし', { link: null }], ['外のアプリの絵', { icon: 'https://example.test/app.png' }],
	])('%s の通知は、届いた字のまま', async (_, change) => {
		const n = { ...stored, ...change };
		expect(concrntMovedNotificationCopy(n, new I18n(locales['ja-JP']))).toBeNull();
		if (n.type === 'app') expect((await push('ja-JP', n))[0]).toBe('stored header');
	});

	test('通知の画面は、この通知だけに絵を出す', () => {
		const condition = notificationVue.match(/<div v-else-if="([^"]+)"[^>]*><i class="ti ti-unlink" aria-hidden="true"><\/i><\/div>/u)![1];
		const shown = new Function('concrntMovedNotificationCopy', 'notificationCopyI18n', 'notification', `return (${condition});`);
		const i18n = new I18n(locales['ja-JP']);
		expect(Boolean(shown(concrntMovedNotificationCopy, i18n, stored))).toBe(true);
		expect(Boolean(shown(concrntMovedNotificationCopy, i18n, { ...stored, link: '/admin/registration-applications' }))).toBe(false);
	});
});
