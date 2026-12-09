/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { createRefCountedFlag } from './ref-counted-flag.js';

describe('参照カウントの札', () => {
	test('札が1枚でもある間は立ち、最後の1枚を返すと下りる', () => {
		const flag = createRefCountedFlag('t');
		const a = flag.acquire();
		const b = flag.acquire();
		expect(flag.isActive()).toBe(true);
		expect(flag.active.value).toBe(true);
		a();
		expect(flag.isActive()).toBe(true);
		b();
		expect(flag.isActive()).toBe(false);
		expect(flag.active.value).toBe(false);
	});

	test('二重に返しても、ほかの札を壊さない', () => {
		const flag = createRefCountedFlag('t');
		const a = flag.acquire();
		const b = flag.acquire();
		a();
		a();
		expect(flag.isActive()).toBe(true);
		b();
		expect(flag.isActive()).toBe(false);
	});

	test('reset で全部の札を捨てる', () => {
		const flag = createRefCountedFlag('t');
		flag.acquire();
		flag.acquire();
		flag.reset();
		expect(flag.isActive()).toBe(false);
		expect(flag.active.value).toBe(false);
	});
});
