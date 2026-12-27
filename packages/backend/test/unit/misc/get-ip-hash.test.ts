/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { getIpHash } from '@/misc/get-ip-hash.js';

describe('IP ごとの制限の鍵', () => {
	test.each(['::ffff:192.0.2.1', '::FFFF:192.0.2.1', '192.0.2.1:8080', '::ffff:192.0.2.1:8080'])('%s は 192.0.2.1 と同じ人として数える', ip => {
		expect(getIpHash(ip)).toBe(getIpHash('192.0.2.1'));
	});

	test('IPv4 射影アドレスでも、IPv4 が違えば別の人として数える', () => {
		expect(getIpHash('::ffff:192.0.2.2')).not.toBe(getIpHash('::ffff:192.0.2.1'));
	});

	test('IPv6 は今までどおり /64 ごとに数える', () => {
		expect(getIpHash('2001:db8::2')).toBe(getIpHash('2001:db8::1'));
		expect(getIpHash('2001:db8:0:1::1')).not.toBe(getIpHash('2001:db8::1'));
	});
});
