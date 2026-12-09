/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 描き手の装置を失ったときの知らせ方：失ったら 1 度だけ知らせ、自分で片付けたとき・片付けのあとは知らせない
import { describe, test, expect, vi } from 'vitest';
import { createDeviceLostGate } from '../device-lost';

describe('createDeviceLostGate', () => {
	test('失ったら、理由の文を添えて知らせる', () => {
		const notify = vi.fn();
		const gate = createDeviceLostGate({ isDisposed: () => false, notify });
		gate({ message: 'adapter reset', reason: 'unknown' });
		expect(notify).toHaveBeenCalledTimes(1);
		expect(notify).toHaveBeenCalledWith({ message: 'adapter reset' });
	});

	test('理由が空でも、文が空でも知らせる（文は空のまま）', () => {
		const notify = vi.fn();
		const gate = createDeviceLostGate({ isDisposed: () => false, notify });
		gate({});
		expect(notify).toHaveBeenCalledWith({ message: '' });
	});

	test("reason が 'destroyed'（自分で片付けたとき）は知らせない", () => {
		const notify = vi.fn();
		const gate = createDeviceLostGate({ isDisposed: () => false, notify });
		gate({ message: 'Device was destroyed.', reason: 'destroyed' });
		expect(notify).not.toHaveBeenCalled();
	});

	test('片付けのあとに届いた知らせは、reason が何でも無視する', () => {
		const notify = vi.fn();
		let disposed = false;
		const gate = createDeviceLostGate({ isDisposed: () => disposed, notify });
		disposed = true;
		gate({ message: 'late', reason: 'unknown' });
		expect(notify).not.toHaveBeenCalled();
	});

	test('続けて何度届いても、知らせは 1 度だけ', () => {
		const notify = vi.fn();
		const gate = createDeviceLostGate({ isDisposed: () => false, notify });
		gate({ message: 'a', reason: 'unknown' });
		gate({ message: 'b', reason: 'unknown' });
		expect(notify).toHaveBeenCalledTimes(1);
	});

	test("'destroyed' を先に受けても、そのあとの本物の知らせは 1 度届ける", () => {
		const notify = vi.fn();
		const gate = createDeviceLostGate({ isDisposed: () => false, notify });
		gate({ reason: 'destroyed' });
		gate({ message: 'real', reason: 'unknown' });
		expect(notify).toHaveBeenCalledTimes(1);
	});
});
