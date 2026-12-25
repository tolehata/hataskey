/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import RegistryGetAllEndpoint from '@/server/api/endpoints/i/registry/get-all.js';
import RegistryGetDetailEndpoint from '@/server/api/endpoints/i/registry/get-detail.js';
import RegistryGetEndpoint from '@/server/api/endpoints/i/registry/get.js';
import RegistryKeysWithTypeEndpoint from '@/server/api/endpoints/i/registry/keys-with-type.js';
import RegistryKeysEndpoint from '@/server/api/endpoints/i/registry/keys.js';
import RegistryRemoveEndpoint from '@/server/api/endpoints/i/registry/remove.js';
import RegistrySetEndpoint from '@/server/api/endpoints/i/registry/set.js';

function registryService() {
	return {
		getAllItemsOfScope: vi.fn().mockResolvedValue([]),
		getAllKeysOfScope: vi.fn().mockResolvedValue([]),
		getItem: vi.fn().mockResolvedValue({ updatedAt: new Date('2026-08-30T00:00:00.000Z'), value: [] }),
		remove: vi.fn().mockResolvedValue(undefined),
		set: vi.fn().mockResolvedValue(undefined),
	};
}

describe('Hatask native Registry access', () => {
	test('Flash tokens cannot read, enumerate, overwrite, or remove the native Hatask scope', async () => {
		const service = registryService();
		const user = { id: 'usera' } as never;
		const flashToken = { userId: 'usera', permissions: ['read:account', 'write:account'] } as never;
		const scope = ['client', 'hatask'];
		const calls = [
			new RegistryGetAllEndpoint(service as never).exec({ scope }, user, null, flashToken),
			new RegistryGetAllEndpoint(service as never).exec({ scope, keys: ['todos'] }, user, null, flashToken),
			new RegistryGetDetailEndpoint(service as never).exec({ key: 'todos', scope }, user, null, flashToken),
			new RegistryGetEndpoint(service as never).exec({ key: 'todos', scope }, user, null, flashToken),
			new RegistryKeysWithTypeEndpoint(service as never).exec({ scope }, user, null, flashToken),
			new RegistryKeysEndpoint(service as never).exec({ scope }, user, null, flashToken),
			new RegistryRemoveEndpoint(service as never).exec({ key: 'plannerMigrationShadowV2', scope }, user, null, flashToken),
			new RegistrySetEndpoint(service as never).exec({ key: 'todos', value: [], scope }, user, null, flashToken),
		];

		for (const call of calls) {
			await expect(call).rejects.toMatchObject({ code: 'HATASK_REGISTRY_NATIVE_ONLY' });
		}
		expect(service.getAllItemsOfScope).not.toHaveBeenCalled();
		expect(service.getAllKeysOfScope).not.toHaveBeenCalled();
		expect(service.getItem).not.toHaveBeenCalled();
		expect(service.remove).not.toHaveBeenCalled();
		expect(service.set).not.toHaveBeenCalled();
	});

	test('positive control: the signed-in first-party client keeps native read/write access', async () => {
		const service = registryService();
		const user = { id: 'usera' } as never;
		const scope = ['client', 'hatask'];
		const getEndpoint = new RegistryGetEndpoint(service as never);
		const setEndpoint = new RegistrySetEndpoint(service as never);

		await expect(getEndpoint.exec({ key: 'todos', scope }, user, null, null)).resolves.toEqual([]);
		await expect(setEndpoint.exec({ key: 'settings', value: { theme: 'kisetsu' }, scope }, user, null, null)).resolves.toBeUndefined();
		expect(service.getItem).toHaveBeenCalledWith('usera', null, scope, 'todos');
		expect(service.set).toHaveBeenCalledWith('usera', null, scope, 'settings', { theme: 'kisetsu' });
	});

	test('positive control: Flash registry access outside the Hatask native scope is unchanged', async () => {
		const service = registryService();
		const endpoint = new RegistryGetEndpoint(service as never);
		const user = { id: 'usera' } as never;
		const flashToken = { userId: 'usera', permissions: ['read:account'] } as never;

		await expect(endpoint.exec({ key: 'value', scope: ['another', 'client'] }, user, null, flashToken)).resolves.toEqual([]);
		expect(service.getItem).toHaveBeenCalledOnce();
	});

	test('get-all passes the requested keys on, and omitting them keeps the upstream behavior', async () => {
		const service = registryService();
		service.getAllItemsOfScope.mockResolvedValue([{ key: 'meals', value: [1] }, { key: 'moods', value: null }]);
		const endpoint = new RegistryGetAllEndpoint(service as never);
		const user = { id: 'usera' } as never;
		const scope = ['client', 'hatask'];

		// A missing key stays absent instead of becoming null.
		await expect(endpoint.exec({ scope, keys: ['meals', 'moods', 'flower'] }, user, null, null)).resolves.toEqual({ meals: [1], moods: null });
		expect(service.getAllItemsOfScope).toHaveBeenLastCalledWith('usera', null, scope, ['meals', 'moods', 'flower']);
		await endpoint.exec({ scope }, user, null, null);
		expect(service.getAllItemsOfScope).toHaveBeenLastCalledWith('usera', null, scope, undefined);
		// An app token still reads only its own domain.
		await endpoint.exec({ scope, keys: ['meals'] }, user, { id: 'app' } as never, null);
		expect(service.getAllItemsOfScope).toHaveBeenLastCalledWith('usera', 'app', scope, ['meals']);
		await expect(endpoint.exec({ scope, keys: Array.from({ length: 33 }, (_, i) => `k${i}`) }, user, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
	});
});
