/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 設定の試しで使う代役。vi.mock は試しのファイルごとに書き、中身だけをここから取る

import type { PreferencesManager, PreferencesProfile, StorageProvider } from '@/preferences/manager.js';

export function copy<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }

/** Pizzax 本体は @/store.js を読み返す循環があるので、s・r・set・def だけを持つ代役にする */
export async function storeModule() {
	const { ref } = await import('vue');
	const def = {
		tl: {
			where: 'deviceAccount',
			default: {
				src: 'home',
				userList: null,
				filter: { withReplies: false, withRenotes: true, withSensitive: true, onlyFiles: false, onlyCats: false },
			},
		},
	};
	const initial = copy(def.tl.default);
	const s = { tl: initial };
	const r = { tl: ref(initial) };
	return {
		store: {
			def,
			s,
			r,
			set: async (key: 'tl', value: typeof initial) => {
				r[key].value = s[key] = copy(value);
			},
		},
	};
}

/** 本物の PreferencesManager と、保存先の代役。save・cloudSet を替えると、端末への保存と同期を失敗させられる */
export function createPreferFixture() {
	const fixture = {
		saved: null as PreferencesProfile | null,
		cloudSet: async (_ctx: { key: string }): Promise<void> => undefined,
		save: (profile: PreferencesProfile): void => { fixture.saved = copy(profile); },
		async boot(): Promise<PreferencesManager> {
			fixture.saved = null;
			fixture.save = profile => { fixture.saved = copy(profile); };
			fixture.cloudSet = async () => undefined;
			const { PreferencesManager } = await import('@/preferences/manager.js');
			const manager = new PreferencesManager(io, { id: 'a' });
			await manager.cloudReady;
			return manager;
		},
	};
	const io = {
		load: () => fixture.saved && copy(fixture.saved),
		save: ({ profile }: { profile: PreferencesProfile }) => fixture.save(profile),
		cloudGetBulk: async () => ({}),
		cloudGet: async () => null,
		cloudSet: (ctx: { key: string }) => fixture.cloudSet(ctx),
	} as unknown as StorageProvider;
	return fixture;
}
