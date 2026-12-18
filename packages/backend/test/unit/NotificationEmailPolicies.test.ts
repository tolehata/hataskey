/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { DEFAULT_POLICIES, RoleService } from '@/core/RoleService.js';
import UpdateRoleEndpoint from '@/server/api/endpoints/admin/roles/update.js';
import { paramDef } from '@/server/api/endpoints/admin/roles/create.js';
import UpdateBasePoliciesEndpoint from '@/server/api/endpoints/admin/roles/update-default-policies.js';

const KEYS = ['emailNotifyMention', 'emailNotifyReply', 'emailNotifyQuote', 'emailNotifyFollow', 'emailNotifyFollowRequest', 'emailNotifyGroupInvited'] as const;

function roleService(policies: Record<string, unknown> = {}, rolePolicies: Record<string, unknown>[] = []) {
	const service = Object.create(RoleService.prototype) as RoleService;
	Object.defineProperties(service, {
		meta: { value: { policies } },
		config: { value: { maxFileSize: 100_000_000 } },
		getUserRoles: { value: async () => rolePolicies.map(policy => ({ policies: policy })) },
	});
	return service;
}

describe('notification email role policies', () => {
	test('defaults to unavailable for everyone', async () => {
		for (const key of KEYS) expect(DEFAULT_POLICIES[key]).toBe(false);
		expect(await roleService().getUserPolicies(null)).toMatchObject(Object.fromEntries(KEYS.map(k => [k, false])));
	});

	test('any role granting it enables it', async () => {
		const policies = await roleService({}, [
			{ emailNotifyMention: { priority: 0, useDefault: false, value: true } },
			{ emailNotifyMention: { priority: 0, useDefault: false, value: false } },
		]).getUserPolicies('owner');
		expect(policies.emailNotifyMention).toBe(true);
		expect(policies.emailNotifyReply).toBe(false);
	});

	test('non-boolean base values are treated as unavailable', async () => {
		for (const key of KEYS) {
			expect((await roleService({ [key]: 'true' }).getUserPolicies(null))[key]).toBe(false);
		}
		expect((await roleService({ emailNotifyFollow: true }).getUserPolicies(null)).emailNotifyFollow).toBe(true);
	});

	test('admin endpoints reject non-boolean values', async () => {
		const update = vi.fn();
		const endpoint = new UpdateRoleEndpoint({ findOneBy: async () => ({ id: 'role' }) } as never, { update } as never);
		const baseUpdate = vi.fn();
		const base = new UpdateBasePoliciesEndpoint({ fetch: async () => ({ policies: {} }), update: baseUpdate } as never,
			{ publishInternalEvent: vi.fn() } as never, { log: vi.fn() } as never);
		const owner = { id: 'admin' } as never;
		for (const key of KEYS) {
			await expect(endpoint.exec({ roleId: 'role', policies: { [key]: { value: 'true' } } }, owner, null, null))
				.rejects.toMatchObject({ code: 'INVALID_PARAM' });
			await expect(base.exec({ policies: { [key]: 'true' } }, owner, null, null))
				.rejects.toMatchObject({ code: 'INVALID_PARAM' });
		}
		expect(update).not.toHaveBeenCalled();
		expect(baseUpdate).not.toHaveBeenCalled();
		await base.exec({ policies: { emailNotifyQuote: true } }, owner, null, null);
		expect(baseUpdate).toHaveBeenCalledWith({ policies: { emailNotifyQuote: true } });
	});

	test('create endpoint schema declares them as boolean policies', () => {
		const props = paramDef.properties.policies.properties as Record<string, { properties: { value: { type: string } } }>;
		for (const key of KEYS) expect(props[key].properties.value.type).toBe('boolean');
	});
});
