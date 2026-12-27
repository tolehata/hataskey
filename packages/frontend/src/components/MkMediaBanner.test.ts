/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { entities } from 'misskey-js';
import MkMediaBanner from './MkMediaBanner.vue';

vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/utility/sensitive-file.js', () => ({ shouldHideFileByDefault: () => false, canRevealFile: async () => true }));

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

async function href(url: string): Promise<string | null> {
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(MkMediaBanner, { media: { id: 'f', name: 'a.zip', type: 'application/zip', url } as entities.DriveFile }) });
	app.mount(host);
	cleanups.push(() => app.unmount());
	await nextTick();
	expect(host.textContent).toContain('a.zip');
	return host.querySelector('a')!.getAttribute('href');
}

describe('ファイルの帯のリンク', () => {
	test.each(['https://files.test/a.zip', 'http://files.test/a.zip', '/files/a', 'blob:https://hata.test/1'])('%s は開ける', async url => {
		expect(await href(url)).toBe(url);
	});

	test.each(['javascript:void(0)', ' JavaScript:void(0)', 'java\nscript:void(0)', 'data:text/html,a', 'vbscript:a'])('%j はリンクにしない', async url => {
		expect(await href(url)).toBeNull();
	});
});
