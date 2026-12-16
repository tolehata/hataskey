/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { describe, expect, test } from 'vitest';
import { federationAvatarShapeUpdate as f } from './federation-avatar-shape.js';

const on = { setFederationAvatarShape: true, isSquareAvatars: false };
const off = { setFederationAvatarShape: false, isSquareAvatars: false };

describe('federationAvatarShapeUpdate', () => {
	test('反映がオフのまま形だけ変えても送らない', () => {
		expect(f({ allowed: true, enabled: false, square: true, current: off })).toBeNull();
		expect(f({ allowed: true, enabled: false, square: true, current: {} })).toBeNull();
	});

	test('反映がオンで形が違うときは送る', () => {
		expect(f({ allowed: true, enabled: true, square: true, current: off })).toEqual({ setFederationAvatarShape: true, isSquareAvatars: true });
		expect(f({ allowed: true, enabled: true, square: true, current: on })).toEqual({ setFederationAvatarShape: true, isSquareAvatars: true });
	});

	test('反映がオンで今の値と同じなら、起動のたびに送らない', () => {
		expect(f({ allowed: true, enabled: true, square: false, current: on })).toBeNull();
	});

	test('反映をオフに戻したときは 1 回送る。形は今の値のまま', () => {
		expect(f({ allowed: true, enabled: false, square: true, current: on })).toEqual({ setFederationAvatarShape: false, isSquareAvatars: false });
	});

	test('ロールが外れたときは、反映が残っていればオフにして送る', () => {
		expect(f({ allowed: false, enabled: true, square: true, current: on })).toEqual({ setFederationAvatarShape: false, isSquareAvatars: false });
		expect(f({ allowed: false, enabled: true, square: true, current: off })).toBeNull();
	});
});
