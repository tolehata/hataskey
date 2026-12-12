/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { DEFAULT_POLICIES, RoleService } from '@/core/RoleService.js';
import { packedRolePoliciesSchema } from '@/models/json-schema/role.js';

// DB を使わずに RoleService.getUserPolicies の計算だけを確かめる（HataUiVUpperFloorPolicy と同じやり方）
function roleService(policies: Record<string, unknown> = {}, rolePolicies: Record<string, unknown>[] = []) {
	const service = Object.create(RoleService.prototype) as RoleService;
	Object.defineProperties(service, {
		meta: { value: { policies } },
		config: { value: { maxFileSize: 100_000_000 } },
		getUserRoles: { value: async () => rolePolicies.map(policy => ({ policies: policy })) },
	});
	return service;
}

const limit = (value: number, priority = 0) => ({ hataRecapLimit: { priority, useDefault: false, value } });

describe('hataRecapLimit（Hatask Recap を作れる回数）', () => {
	test('既定は 3', async () => {
		expect(DEFAULT_POLICIES.hataRecapLimit).toBe(3);
		expect((await roleService().getUserPolicies('owner')).hataRecapLimit).toBe(3);
	});

	test('ロールがいくつもあれば大きいほう', async () => {
		expect((await roleService({}, [limit(1), limit(5), limit(0)]).getUserPolicies('owner')).hataRecapLimit).toBe(5);
	});

	test('既定を使うロールは、管理者の基本値を引き継ぐ（0 なら作れない）', async () => {
		const inherit = [{ hataRecapLimit: { priority: 0, useDefault: true, value: 9 } }];
		expect((await roleService({ hataRecapLimit: 0 }, inherit).getUserPolicies('owner')).hataRecapLimit).toBe(0);
	});

	test('schema は 0〜100 の整数', () => {
		expect(packedRolePoliciesSchema.properties.hataRecapLimit).toMatchObject({ type: 'integer', minimum: 0, maximum: 100, optional: false, nullable: false });
	});
});
