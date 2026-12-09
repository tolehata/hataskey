/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { DEFAULT_POLICIES, RoleService } from '@/core/RoleService.js';
import { HATASK_SUPPORT_POLICY_KEYS } from '@/core/hatask-support.js';

// DB を使わずに RoleService.getUserPolicies の計算だけを確かめる（AutoRenoteContracts と同じやり方）
function roleService(policies: Record<string, unknown> = {}, rolePolicies: Record<string, unknown>[] = []) {
	const service = Object.create(RoleService.prototype) as RoleService;
	Object.defineProperties(service, {
		meta: { value: { policies } },
		config: { value: { maxFileSize: 100_000_000 } },
		getUserRoles: { value: async () => rolePolicies.map(policy => ({ policies: policy })) },
	});
	return service;
}

const setting = (value: boolean, priority = 0) => ({ canUseHatabonfireUpperFloor: { priority, useDefault: false, value } });

describe('canUseHatabonfireUpperFloor（Hataskey UI V の 2F 書斎）', () => {
	test('既定は false で、ロールがなくても false になる', async () => {
		expect(DEFAULT_POLICIES.canUseHatabonfireUpperFloor).toBe(false);
		expect((await roleService().getUserPolicies('owner')).canUseHatabonfireUpperFloor).toBe(false);
	});

	test('どれかのロールが true なら true になる', async () => {
		const policies = await roleService({}, [setting(false), setting(true), setting(false)]).getUserPolicies('owner');
		expect(policies.canUseHatabonfireUpperFloor).toBe(true);
	});

	test('全部のロールが false なら false のまま', async () => {
		const policies = await roleService({}, [setting(false), setting(false)]).getUserPolicies('owner');
		expect(policies.canUseHatabonfireUpperFloor).toBe(false);
	});

	test('既定を使う設定は管理者の基本値を引き継ぐ', async () => {
		const inherit = [{ canUseHatabonfireUpperFloor: { priority: 0, useDefault: true, value: false } }];
		expect((await roleService({ canUseHatabonfireUpperFloor: true }, inherit).getUserPolicies('owner')).canUseHatabonfireUpperFloor).toBe(true);
		expect((await roleService({}, inherit).getUserPolicies('owner')).canUseHatabonfireUpperFloor).toBe(false);
	});

	test('支援特典の対象に入っている', () => {
		expect(HATASK_SUPPORT_POLICY_KEYS).toContain('canUseHatabonfireUpperFloor');
	});
});
