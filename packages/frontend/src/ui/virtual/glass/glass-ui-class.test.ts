/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI 2 のグラス表示の class（html.hataGlassUi）を、UI V の間は外しておく（UI S の hataskey3.vue と同じ）。
import { afterEach, describe, expect, test } from 'vitest';
import { keepGlassUiOff } from './glass-ui-class.js';

const html = () => window.document.documentElement;
/** MutationObserver の知らせは microtask で届く */
const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));

afterEach(() => {
	html().classList.remove('hataGlassUi');
});

describe('keepGlassUiOff', () => {
	test('付いていれば外し、ほかの処理が付け直してもすぐ外す。止めたあとは触らない', async () => {
		html().classList.add('hataGlassUi', 'keep-me');
		const stop = keepGlassUiOff();
		expect(html().classList.contains('hataGlassUi')).toBe(false);
		expect(html().classList.contains('keep-me')).toBe(true);
		html().classList.add('hataGlassUi');
		await settle();
		expect(html().classList.contains('hataGlassUi')).toBe(false);
		stop();
		html().classList.add('hataGlassUi');
		await settle();
		expect(html().classList.contains('hataGlassUi')).toBe(true);
		html().classList.remove('keep-me');
	});
});
