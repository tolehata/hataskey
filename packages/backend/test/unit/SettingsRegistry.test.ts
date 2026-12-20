/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { RegistryApiService } from '@/core/RegistryApiService.js';
import type { MiRegistryItem } from '@/models/RegistryItem.js';

vi.mock('@/core/NotificationService.js', () => ({ NotificationService: class {} }));

// 同じ利用者に対するトランザクションロックの取得を、呼び出した順に再現する。
function setup() {
	const rows = new Map<string, MiRegistryItem>();
	let next = 0;
	let tail = Promise.resolve();
	const repo = {
		createQueryBuilder() {
			return {
				where() { return this; },
				andWhere() { return this; },
				orderBy() { return this; },
				addOrderBy() { return this; },
				setLock() { return this; },
				getMany: async () => [...rows.values()],
			};
		},
		insert(item: MiRegistryItem) { rows.set(item.id, item); },
		update(ids: string[], patch: Partial<MiRegistryItem>) {
			for (const id of ids) Object.assign(rows.get(id)!, patch);
		},
		delete(ids: string | string[]) {
			for (const id of [ids].flat()) rows.delete(id);
		},
	};
	const manager = {
		async transaction(run: (db: unknown) => Promise<void>) {
			let unlock: (() => void) | undefined;
			try {
				await run({
					query: async (sql: string, args: string[]) => {
						expect(sql).toContain('pg_advisory_xact_lock');
						expect(args).toEqual(['settings:user']);
						const last = tail;
						tail = new Promise(resolve => { unlock = resolve; });
						await last;
					},
					getRepository: () => repo,
				});
			} finally {
				unlock?.();
			}
		},
	};
	const service = new RegistryApiService({} as never, { manager } as never, { gen: () => String(++next) } as never, { publishMainStream: vi.fn() } as never);
	const read = (key: string) => [...rows.values()].find(item => item.key === key);
	return { service, read, rows };
}

describe('設定の競合', () => {
	test('別端末の更新後と削除後に古いバックアップを書き戻せない', async () => {
		const { service, read, rows } = setup();
		const scope = ['client', 'preferences', 'backups'];
		await service.set('user', null, scope, 'main', { sound: 1 });
		const revision = read('main')!.updatedAt.toISOString();
		await service.set('user', null, scope, 'main', { sound: 2 });
		const clean = () => service.setSettingsItem('user', scope, 'main', { sound: 1 }, revision);
		await expect(clean()).rejects.toThrow('Settings changed');
		expect(read('main')!.value).toEqual({ sound: 2 });
		rows.clear();
		await expect(clean()).rejects.toThrow('Settings changed');
		expect(rows.size).toBe(0);
	});

	test.each([
		['themeMoveClaim', 'themeMoved'],
		['themeNoticeClaim', 'themeAutoMoveNotice'],
	])('%s を同時に取得できず、本人だけが完了できる', async (key, marker) => {
		const { service, read } = setup();
		const scope = ['client', 'hataskey'];
		const write = (name: string, value: unknown, owner: string) => service.setSettingsItem('user', scope, name, value, undefined, owner);
		const results = await Promise.allSettled([write(key, 'a', 'a'), write(key, 'b', 'b')]);
		expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
		await expect(write(key, true, 'b')).rejects.toThrow();
		await write(key, true, 'a');
		expect(read(key)!.value).toBe('a');
		await expect(write(key, null, 'b')).rejects.toThrow();
		await expect(write(marker, {}, 'b')).rejects.toThrow();
		if (key === 'themeMoveClaim') {
			await write('themeBeforeMove', { light: 'first' }, 'a');
			await expect(write('themeBeforeMove', { light: 'second' }, 'a')).rejects.toThrow();
			expect(read('themeBeforeMove')!.value.light).toBe('first');
		}
		await write(marker, { version: 1 }, 'a');
		expect(read(key)).toBeUndefined();
		await expect(write(key, 'b', 'b')).rejects.toThrow();
	});

	test('中断と期限切れの後は別の端末で再開できる', async () => {
		const { service, read } = setup();
		const claim = (id: string, release = false) => service.setSettingsItem('user', ['client', 'hataskey'], 'themeMoveClaim', release ? null : id, undefined, id);
		await claim('a');
		await claim('a', true);
		await claim('b');
		read('themeMoveClaim')!.updatedAt = new Date(0);
		await claim('c');
		await expect(claim('b', true)).rejects.toThrow();
		expect(read('themeMoveClaim')!.value).toBe('c');
	});
});
