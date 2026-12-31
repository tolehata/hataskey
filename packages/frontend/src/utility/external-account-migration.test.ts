/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	me: { id: 'local-user' } as { id: string } | null,
	state: {
		'external.enabled': true,
		'external.host': 'o.hata.blog',
		'external.token': 'old-token' as string | null,
		'external.userId': 'old-user' as string | null,
		'external.username': 'old-name' as string | null,
		'external.avatarUrl': 'https://o.hata.blog/avatar.webp' as string | null,
		'external.enableOHTL': true,
		'external.enableOLTL': false,
		'external.disableNotificationToast': true,
	},
	commit: vi.fn(),
	save: vi.fn(),
	clearMemory: vi.fn(),
	api: vi.fn(),
	events: [] as string[],
	cloudReady: Promise.resolve() as Promise<void>,
	reactive: {
		'external.enabled': { value: true },
		'external.host': { value: 'o.hata.blog' as string },
		'external.token': { value: 'old-token' as string | null },
		'external.userId': { value: 'old-user' as string | null },
		'external.username': { value: 'old-name' as string | null },
		'external.avatarUrl': { value: 'https://o.hata.blog/avatar.webp' as string | null },
	},
	profile: {
		id: 'profile',
		preferences: {},
	} as Record<string, unknown>,
}));

vi.mock('@/preferences.js', () => ({
	prefer: {
		get cloudReady() { return mocks.cloudReady; },
		s: mocks.state,
		r: mocks.reactive,
		commit: mocks.commit,
		get profile() { return mocks.profile; },
		set profile(value) { mocks.profile = value; },
		save: mocks.save,
	},
}));

vi.mock('@/utility/external-api.js', () => ({
	clearExternalEmojiMemoryCache: mocks.clearMemory,
}));

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...args: unknown[]) => mocks.api(...args) }));
vi.mock('@/i.js', () => ({
	get $i() { return mocks.me; },
}));

import { migrateRetiredExternalAccount, purgeDeviceOnlyKeysFromCloudBackups } from './external-account-migration.js';

function noSuchKeyError(): Error & { code: string } {
	return Object.assign(new Error('No such key'), { code: 'NO_SUCH_KEY' });
}

describe('撤去した外部アカウントの移行', () => {
	test('起動時の端末処理はクラウドの応答を待たない', async () => {
		mocks.api.mockImplementationOnce(() => new Promise(() => {}));
		await migrateRetiredExternalAccount(true);
		expect(mocks.api).toHaveBeenCalledTimes(1);
		expect(mocks.state['external.token']).toBeNull();
	});
	beforeEach(() => {
		localStorage.clear();
		mocks.me = { id: 'local-user' };
		mocks.commit.mockReset();
		mocks.clearMemory.mockReset();
		mocks.save.mockReset();
		mocks.api.mockReset();
		mocks.events.length = 0;
		mocks.cloudReady = Promise.resolve();
		mocks.api.mockImplementation(async (endpoint: string) => {
			mocks.events.push(endpoint);
			if (endpoint === 'i/registry/get-all') return {};
			return null;
		});
		mocks.state['external.enabled'] = true;
		mocks.state['external.host'] = 'o.hata.blog';
		mocks.state['external.token'] = 'old-token';
		mocks.state['external.userId'] = 'old-user';
		mocks.state['external.username'] = 'old-name';
		mocks.state['external.avatarUrl'] = 'https://o.hata.blog/avatar.webp';
		mocks.state['external.enableOHTL'] = true;
		mocks.state['external.enableOLTL'] = false;
		mocks.state['external.disableNotificationToast'] = true;
		mocks.reactive['external.enabled'].value = true;
		mocks.reactive['external.host'].value = 'o.hata.blog';
		mocks.reactive['external.token'].value = 'old-token';
		mocks.reactive['external.userId'].value = 'old-user';
		mocks.reactive['external.username'].value = 'old-name';
		mocks.reactive['external.avatarUrl'].value = 'https://o.hata.blog/avatar.webp';
		mocks.profile = {
			id: 'profile',
			preferences: {
				'external.enabled': [[{}, true, {}]],
				'external.host': [[{}, mocks.state['external.host'], {}]],
				'external.token': [[{}, mocks.state['external.token'], {}]],
				'external.userId': [[{}, mocks.state['external.userId'], {}]],
				'external.username': [[{}, mocks.state['external.username'], {}]],
				'external.avatarUrl': [[{}, mocks.state['external.avatarUrl'], {}]],
			},
		};
	});

	test('撤去先の認証情報だけを消し、表示と通知の利用者設定を保持する', async () => {
		localStorage.setItem('externalEmojiCache', JSON.stringify({ host: 'o.hata.blog', emojis: [] }));
		const changed = await migrateRetiredExternalAccount();

		expect(changed).toBe(true);
		expect(mocks.commit).not.toHaveBeenCalled();
		expect(mocks.state['external.enabled']).toBe(false);
		expect(mocks.state['external.host']).toBe('');
		expect(mocks.state['external.token']).toBeNull();
		expect(mocks.reactive['external.host'].value).toBe('');
		expect(mocks.reactive['external.token'].value).toBeNull();
		expect(mocks.state['external.enableOHTL']).toBe(true);
		expect(mocks.state['external.enableOLTL']).toBe(false);
		expect(mocks.state['external.disableNotificationToast']).toBe(true);
		expect(mocks.save).toHaveBeenCalledOnce();
		expect(mocks.clearMemory).toHaveBeenCalledOnce();
		expect(localStorage.getItem('externalEmojiCache')).toBeNull();
		expect(mocks.save.mock.invocationCallOrder[0]).toBeLessThan(mocks.api.mock.invocationCallOrder[0]);
	});

	test('利用できる別ホストの認証情報とキャッシュは変更しない', async () => {
		mocks.state['external.host'] = 'mi.les-requin.net';
		mocks.state['external.token'] = 'allowed-token';
		mocks.profile = {
			id: 'profile',
			preferences: {
				'external.host': [[{}, 'mi.les-requin.net', {}]],
				'external.token': [[{}, 'allowed-token', {}]],
			},
		};
		localStorage.setItem('externalEmojiCache', JSON.stringify({ host: 'mi.les-requin.net', emojis: [] }));

		const changed = await migrateRetiredExternalAccount();

		expect(changed).toBe(false);
		expect(mocks.commit).not.toHaveBeenCalled();
		expect(mocks.clearMemory).not.toHaveBeenCalled();
		expect(localStorage.getItem('externalEmojiCache')).toContain('mi.les-requin.net');
	});

	test('クラウド同期とバックアップの全scopeから撤去先の認証情報だけを消す', async () => {
		mocks.state['external.host'] = 'mi.les-requin.net';
		mocks.state['external.token'] = 'allowed-token';
		mocks.profile = {
			id: 'profile',
			preferences: {
				'external.host': [[{}, 'mi.les-requin.net', {}]],
				'external.token': [[{}, 'allowed-token', {}]],
			},
		};

		const retiredScope = { server: 'example.test', account: 'retired-user' };
		const allowedScope = { server: 'example.test', account: 'allowed-user' };
		type CloudRecord = [scope: Record<string, string>, value: unknown];
		const cloudRecords: Record<string, CloudRecord[]> = {
			'external.enabled': [[retiredScope, true], [allowedScope, true]],
			'external.host': [[retiredScope, 'mk.shrimpia.network'], [allowedScope, 'mi.les-requin.net']],
			'external.token': [[retiredScope, 'retired-token'], [allowedScope, 'allowed-token']],
			'external.userId': [[retiredScope, 'retired-id'], [allowedScope, 'allowed-id']],
			'external.username': [[retiredScope, 'retired-name'], [allowedScope, 'allowed-name']],
			'external.avatarUrl': [[retiredScope, 'https://mk.shrimpia.network/avatar.webp'], [allowedScope, 'https://mi.les-requin.net/avatar.webp']],
		};
		const backup = {
			id: 'legacy-backup',
			preferences: Object.fromEntries(Object.entries(cloudRecords).map(([key, records]) => [
				key,
				records.map(([scope, value]) => [scope, value, {}]),
			])),
		};
		mocks.api.mockImplementation(async (endpoint: string, params: { scope: string[]; key?: string; value?: unknown }) => {
			mocks.events.push(endpoint);
			if (endpoint === 'i/registry/get-all' && params.scope.at(-1) === 'sync') {
				return Object.fromEntries(Object.entries(cloudRecords).map(([key, value]) => [`default:${key}`, value]));
			}
			if (endpoint === 'i/registry/get-all' && params.scope.at(-1) === 'backups') return { 'legacy-backup': backup };
			if (endpoint === 'i/registry/get-detail') return { updatedAt: 'v1', value: backup };
			if (endpoint === 'i/registry/set') return null;
			throw noSuchKeyError();
		});

		const changed = await migrateRetiredExternalAccount();

		expect(changed).toBe(true);
		expect(mocks.commit).not.toHaveBeenCalled();
		const writes = mocks.api.mock.calls
			.filter(([endpoint]) => endpoint === 'i/registry/set')
			.map(([, params]) => params as { scope: string[]; key: string; value: unknown });
		const hostWrite = writes.find(write => write.key === 'default:external.host');
		expect(hostWrite?.value as CloudRecord[]).toEqual([[retiredScope, ''], [allowedScope, 'mi.les-requin.net']]);
		const tokenWrite = writes.find(write => write.key === 'default:external.token');
		expect(tokenWrite?.value as CloudRecord[]).toEqual([[retiredScope, null], [allowedScope, 'allowed-token']]);
		const backupWrite = writes.find(write => write.key === 'legacy-backup');
		const backupValue = backupWrite?.value as { preferences: Record<string, unknown[]> };
		expect(backupValue.preferences['external.token']).toEqual([
			[retiredScope, null, {}],
			[allowedScope, 'allowed-token', {}],
		]);
		expect(localStorage.getItem('hata_external_retired_hosts_v2_migrated:local-user')).toBe('1');
	});

	test('キー別同期が混在してもクラウド上の許可ホスト用トークンを上書きしない', async () => {
		mocks.cloudReady = Promise.reject(new Error('initial sync failed'));
		mocks.profile = {
			id: 'profile',
			preferences: {
				'external.enabled': [[{}, true, {}]],
				'external.host': [[{}, 'o.hata.blog', {}]],
				'external.token': [[{}, 'retired-local-token', { sync: true }]],
				'external.userId': [[{}, 'retired-id', {}]],
				'external.username': [[{}, 'retired-name', {}]],
				'external.avatarUrl': [[{}, 'https://o.hata.blog/avatar.webp', {}]],
			},
		};
		mocks.api.mockImplementation(async (endpoint: string, params: { scope: string[] }) => {
			mocks.events.push(endpoint);
			if (endpoint === 'i/registry/get-all' && params.scope.at(-1) === 'sync') {
				return { 'default:external.token': [[{}, 'allowed-remote-token']] };
			}
			if (endpoint === 'i/registry/get-all' && params.scope.at(-1) === 'backups') return {};
			if (endpoint === 'i/registry/set') return null;
			throw noSuchKeyError();
		});

		const changed = await migrateRetiredExternalAccount();

		expect(changed).toBe(true);
		expect(mocks.api.mock.calls.some(([endpoint]) => endpoint === 'i/registry/set')).toBe(false);
		expect(mocks.state['external.host']).toBe('');
		expect(mocks.state['external.token']).toBeNull();
		const preferences = (mocks.profile as { preferences: Record<string, unknown[][]> }).preferences;
		expect(preferences['external.token'][0]).toEqual([{}, null, { sync: true }]);
		expect(localStorage.getItem('hata_external_retired_hosts_v2_migrated:local-user')).toBe('1');
	});

	test.each(['xiapopisland.top', 'mk-juice.dev'])('前回の撤去の清掃を終えた利用者でも、%s との連携を端末とクラウドの両方から解除する', async host => {
		// 旗鯖fork: 前回（v1）の印が残っていても、撤去先が増えたのでクラウドをもう一度清掃する
		localStorage.setItem('hata_external_retired_hosts_v1_migrated:local-user', '1');
		mocks.state['external.host'] = host;
		mocks.profile = {
			id: 'profile',
			preferences: {
				'external.host': [[{}, host, {}]],
				'external.token': [[{}, 'old-token', {}]],
			},
		};
		mocks.api.mockImplementation(async (endpoint: string, params: { scope: string[] }) => {
			if (endpoint === 'i/registry/get-all' && params.scope.at(-1) === 'sync') {
				return { 'default:external.host': [[{}, host]], 'default:external.token': [[{}, 'old-token']] };
			}
			if (endpoint === 'i/registry/get-all') return {};
			return null;
		});

		expect(await migrateRetiredExternalAccount()).toBe(true);

		expect(mocks.state['external.enabled']).toBe(false);
		expect(mocks.state['external.host']).toBe('');
		expect(mocks.state['external.token']).toBeNull();
		const preferences = (mocks.profile as { preferences: Record<string, unknown[][]> }).preferences;
		expect(preferences['external.token'][0]).toEqual([{}, null, {}]);
		const writes = Object.fromEntries(mocks.api.mock.calls
			.filter(([endpoint]) => endpoint === 'i/registry/set')
			.map(([, params]) => [params.key, params.value]));
		expect(writes).toEqual({ 'default:external.host': [[{}, '']], 'default:external.token': [[{}, null]] });
	});

	test('クラウド清掃に失敗しても端末内の認証情報を消し、次回再試行できる', async () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		mocks.api.mockRejectedValue(new Error('offline'));

		const changed = await migrateRetiredExternalAccount();

		expect(changed).toBe(true);
		expect(mocks.commit).not.toHaveBeenCalled();
		expect(mocks.state['external.host']).toBe('');
		expect(mocks.state['external.token']).toBeNull();
		expect(localStorage.getItem('hata_external_retired_hosts_v2_migrated:local-user')).toBeNull();
		expect(errorSpy).toHaveBeenCalledOnce();
		errorSpy.mockRestore();
	});
});

describe('保存済みバックアップの外部アカウント認証情報の削除', () => {
	const BACKUP_MARKER = 'hata_backup_device_only_v1_cleaned:local-user';
	const DEVICE_KEYS = ['external.token', 'external.host', 'external.userId', 'external.username', 'external.avatarUrl'] as const;

	beforeEach(() => {
		localStorage.clear();
		mocks.me = { id: 'local-user' };
		mocks.api.mockReset();
	});

	test('5 鍵を持つバックアップだけを書き換え、他の中身や clean・壊れたバックアップは触らない', async () => {
		const dirty = {
			id: 'p-dirty',
			version: '2026.12.0',
			type: 'main',
			name: 'old-main',
			modifiedAt: 1111111,
			preferences: {
				'external.token': [[{}, 'secret-token', {}]],
				'external.host': [[{}, 'remote.example', {}]],
				'external.userId': [[{}, 'u1', {}]],
				'external.username': [[{}, 'alice', {}]],
				'external.avatarUrl': [[{}, 'https://remote.example/a.png', {}]],
				'external.enabled': [[{}, true, {}]],
				animation: [[{}, false, {}]],
			},
		};
		const clean = {
			id: 'p-clean',
			version: '2026.12.0',
			type: 'main',
			name: 'clean-main',
			modifiedAt: 2222222,
			preferences: {
				'external.enabled': [[{}, true, {}]],
				animation: [[{}, true, {}]],
			},
		};
		const broken = { id: 'p-broken', preferences: null };
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'i/registry/get-detail') return { updatedAt: 'v1', value: dirty };
			if (endpoint === 'i/registry/get-all') {
				return {
					'old-main': dirty,
					'clean-main': clean,
					broken,
					primitive: 'bad',
				};
			}
			return null;
		});

		const changed = await purgeDeviceOnlyKeysFromCloudBackups();
		expect(changed).toBe(true);
		const sets = mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'i/registry/set');
		expect(sets).toHaveLength(1);
		const params = sets[0][1] as { scope: string[]; key: string; value: { id: string; version: string; type: string; name: string; modifiedAt: number; preferences: Record<string, unknown> } };
		expect(params.scope).toEqual(['client', 'preferences', 'backups']);
		expect(params.key).toBe('old-main');
		expect(params.value.id).toBe('p-dirty');
		expect(params.value.version).toBe('2026.12.0');
		expect(params.value.type).toBe('main');
		expect(params.value.name).toBe('old-main');
		expect(params.value.modifiedAt).toBe(1111111);
		for (const key of DEVICE_KEYS) {
			expect(params.value.preferences).not.toHaveProperty([key]);
		}
		expect(params.value.preferences['external.enabled']).toEqual([[{}, true, {}]]);
		expect(params.value.preferences.animation).toEqual([[{}, false, {}]]);
		expect(localStorage.getItem(BACKUP_MARKER)).toBe('1');
	});

	test('別端末が更新した控えを上書きせず、次回は更新後の設定を保つ', async () => {
		const old = { preferences: { 'external.token': 'old', sound: 1 } };
		const current = { preferences: { sound: 2 } };
		let saved: unknown = old;
		mocks.api.mockImplementation(async (endpoint, params) => {
			if (endpoint === 'i/registry/get-all') return { main: saved };
			if (endpoint === 'i/registry/get-detail') {
				saved = current;
				return { updatedAt: 'v1', value: old };
			}
			if (params.expectedBackupUpdatedAt === 'v1') throw new Error('SETTINGS_CONFLICT');
			saved = params.value;
			return null;
		});
		await expect(purgeDeviceOnlyKeysFromCloudBackups()).rejects.toThrow('SETTINGS_CONFLICT');
		expect(saved).toEqual(current);
		expect(localStorage.getItem(BACKUP_MARKER)).toBeNull();
		expect(await purgeDeviceOnlyKeysFromCloudBackups()).toBe(false);
		expect(localStorage.getItem(BACKUP_MARKER)).toBe('1');
	});

	test('すべて clean なバックアップなら書き込まずに済んだ印を付け、2 回目は通信しない', async () => {
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'i/registry/get-all') {
				return { clean: { id: 'c', preferences: { animation: [[{}, true, {}]] } } };
			}
			return null;
		});

		expect(await purgeDeviceOnlyKeysFromCloudBackups()).toBe(false);
		expect(mocks.api.mock.calls.some(([endpoint]) => endpoint === 'i/registry/set')).toBe(false);
		expect(localStorage.getItem(BACKUP_MARKER)).toBe('1');

		mocks.api.mockClear();
		expect(await purgeDeviceOnlyKeysFromCloudBackups()).toBe(false);
		expect(mocks.api).not.toHaveBeenCalled();
	});

	test('途中の書き込みで失敗したら印を付けず、次の呼び出しでやり直す', async () => {
		const dirty = (name: string) => ({
			id: name,
			name,
			modifiedAt: 1,
			preferences: { 'external.token': [[{}, 'secret', {}]] },
		});
		let shouldFail = true;
		mocks.api.mockImplementation(async (endpoint: string, params: { key?: string }) => {
			if (endpoint === 'i/registry/get-all') return { a: dirty('a'), b: dirty('b') };
			if (endpoint === 'i/registry/get-detail') return { updatedAt: 'v1', value: dirty(params.key!) };
			if (endpoint === 'i/registry/set' && shouldFail && params.key === 'b') throw new Error('network error');
			return null;
		});

		await expect(purgeDeviceOnlyKeysFromCloudBackups()).rejects.toThrow('network error');
		expect(localStorage.getItem(BACKUP_MARKER)).toBeNull();

		shouldFail = false;
		mocks.api.mockClear();
		expect(await purgeDeviceOnlyKeysFromCloudBackups()).toBe(true);
		expect(localStorage.getItem(BACKUP_MARKER)).toBe('1');
	});

	test('get-all が失敗したら印を付けずに投げる', async () => {
		mocks.api.mockRejectedValue(new Error('offline'));
		await expect(purgeDeviceOnlyKeysFromCloudBackups()).rejects.toThrow('offline');
		expect(localStorage.getItem(BACKUP_MARKER)).toBeNull();
	});

	test('ログインしていなければ通信も印付けもしない', async () => {
		mocks.me = null;
		expect(await purgeDeviceOnlyKeysFromCloudBackups()).toBe(false);
		expect(mocks.api).not.toHaveBeenCalled();
		expect(localStorage.getItem(BACKUP_MARKER)).toBeNull();
	});
});
