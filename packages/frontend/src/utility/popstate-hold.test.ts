/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { holdPopstate, isPopstateHeld } from './popstate-hold.js';
import router from '@/router.ts?raw';

test('1 つでも待たせていれば待つ。外せば待たない', () => {
	expect(isPopstateHeld('/')).toBe(false);
	const releaseHome = holdPopstate(fullPath => fullPath === '/');
	const releaseNone = holdPopstate(() => false);
	expect([isPopstateHeld('/'), isPopstateHeld('/notes')]).toEqual([true, false]);
	releaseHome();
	expect(isPopstateHeld('/')).toBe(false);
	releaseNone();
});

test('本体のルーターは、待たされていないことを確かめてから移る', () => {
	const listener = router.slice(router.indexOf("addEventListener('popstate'"));
	const held = listener.indexOf('if (isPopstateHeld(fullPath)) return;');
	expect(held).toBeGreaterThan(0);
	expect(listener.indexOf('mainRouter.replaceByPath(fullPath)')).toBeGreaterThan(held);
});
