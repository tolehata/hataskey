/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ popup: vi.fn(), instance: { trustedLinkUrlPatterns: [] as string[] }, trustedDomains: { value: [] as string[] } }));
vi.mock('@@/js/config.js', () => ({ url: 'https://hata.example' }));
vi.mock('@/instance.js', () => ({ instance: mocks.instance }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { externalNavigationWarning: true }, r: { trustedDomains: mocks.trustedDomains } } }));
vi.mock('@/os.js', () => ({ popup: mocks.popup }));
vi.mock('@/components/MkUrlWarningDialog.vue', () => ({ default: {} }));

import { warningExternalWebsite } from './warning-external-website.js';

/** 警告の窓が出たか（出た窓ではキャンセルを選ぶ） */
async function warns(url: string): Promise<boolean> {
	mocks.popup.mockReset();
	mocks.popup.mockImplementation((_component, _props, events) => {
		events.done({ canceled: true });
		return { dispose: vi.fn() };
	});
	const ev = new MouseEvent('click', { cancelable: true });
	const opened = await warningExternalWebsite(ev, url);
	expect(opened).toBe(!ev.defaultPrevented);
	expect(mocks.popup.mock.calls.length).toBe(ev.defaultPrevented ? 1 : 0);
	return ev.defaultPrevented;
}

describe('外部サイトの警告', () => {
	beforeEach(() => {
		mocks.instance.trustedLinkUrlPatterns = [];
		mocks.trustedDomains.value = [];
	});

	test.each(['https://hata.example', 'https://hata.example/notes/a', 'https://HATA.example/', '/notes/a', '?a=1'])('自サーバーの %s では出さない', async url => {
		expect(await warns(url)).toBe(false);
	});

	test.each(['https://hata.example.other.test/', 'https://hata.example@other.test/', 'https://hata.example:8443/', 'http://hata.example/', '//other.test/', '/\\other.test/', 'https://[broken', 'https://other.test/https://hata.example'])('外部の %s では出す', async url => {
		expect(await warns(url)).toBe(true);
	});

	test.each(['example.com', '.example.com', 'www.example.com', 'EXAMPLE.com'])('サーバーが %s を信頼するとき、そのドメインとサブドメインだけを通す', async pattern => {
		mocks.instance.trustedLinkUrlPatterns = [pattern];
		expect(await warns('https://example.com/a')).toBe(false);
		expect(await warns('https://www.example.com/a')).toBe(false);
		expect(await warns('https://sub.example.com/a')).toBe(false);
		expect(await warns('https://evilexample.com/a')).toBe(true);
		expect(await warns('https://example.com.other.test/a')).toBe(true);
		expect(await warns('https://example.com@other.test/a')).toBe(true);
	});

	test('上位のドメインだけになる指定や空の指定で、信頼する範囲を広げない', async () => {
		mocks.instance.trustedLinkUrlPatterns = ['', '.', 'www.com', 'example.com/path'];
		expect(await warns('https://other.com/')).toBe(true);
		expect(await warns('https://example.com/')).toBe(true);
	});

	test('正規表現・空白区切りの指定は今までどおり URL 全体と比べる', async () => {
		mocks.instance.trustedLinkUrlPatterns = ['/^https:\\/\\/a\\.test\\/ok/', 'b.test docs'];
		expect(await warns('https://a.test/ok/1')).toBe(false);
		expect(await warns('https://a.test/ng')).toBe(true);
		expect(await warns('https://b.test/docs/1')).toBe(false);
		expect(await warns('https://b.test/1')).toBe(true);
	});

	test('利用者が信頼したドメインは、www. の有無や日本語の書き方によらず通し、サブドメインには広げない', async () => {
		mocks.trustedDomains.value = ['friend.test', '日本語.test'];
		expect(await warns('https://friend.test/')).toBe(false);
		expect(await warns('https://www.friend.test/')).toBe(false);
		expect(await warns('https://日本語.test/')).toBe(false);
		expect(await warns('https://sub.friend.test/')).toBe(true);
		expect(await warns('https://myfriend.test/')).toBe(true);
	});
});
