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
		darkMode: { where: 'device', default: false },
		realtimeMode: { where: 'device', default: true },
		searchEngine: { where: 'device', default: 'google' },
		searchEngineUrl: { where: 'device', default: 'https://www.ecosia.org/search?' },
		searchEngineUrlQuery: { where: 'device', default: 'q' },
		menuDisplay: { where: 'device', default: 'sideFull' },
		reactionAcceptance: { where: 'account', default: null },
		enablePreferencesAutoCloudBackup: { where: 'device', default: false },
		showPreferencesAutoCloudBackupSuggestion: { where: 'device', default: true },
		tips: { where: 'device', default: {} },
		accountInfos: { where: 'device', default: {} },
		accountTokens: { where: 'device', default: {} },
		recentlyUsedEmojis: { where: 'device', default: [] },
		additionalUnicodeEmojiIndexes: { where: 'device', default: {} },
		settingsQuickToggles: { where: 'deviceAccount', default: null },
		settingsRecent: { where: 'deviceAccount', default: [] },
	};
	const keys = Object.keys(def) as (keyof typeof def)[];
	const s: Record<string, unknown> = Object.fromEntries(keys.map(key => [key, copy(def[key].default)]));
	const r = Object.fromEntries(keys.map(key => [key, ref(s[key])]));
	return {
		store: {
			def,
			s,
			r,
			set: async (key: keyof typeof def, value: unknown) => {
				r[key].value = s[key] = copy(value);
			},
		},
	};
}

/** i/update の代役。送った引数を控え、返事の時と結果を 1 回ずつ決められる。決めなければ、引数を入れたアカウントをすぐに返す */
export function createAccountServer() {
	const replies: PromiseWithResolvers<void>[] = [];
	const server = {
		/** サーバーにある、自分のアカウント */
		me: {} as Record<string, unknown>,
		sent: [] as Record<string, unknown>[],
		reset(me: Record<string, unknown>): void {
			server.me = copy(me);
			server.sent.length = 0;
			replies.length = 0;
		},
		/** 次の返事を、あとから成功か失敗にする */
		defer(): PromiseWithResolvers<void> {
			const reply = Promise.withResolvers<void>();
			replies.push(reply);
			return reply;
		},
		async api(endpoint: string, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
			if (endpoint !== 'i/update') throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' });
			server.sent.push(copy(patch));
			await replies.shift()?.promise;
			server.me = { ...server.me, ...copy(patch) };
			return copy(server.me);
		},
	};
	return server;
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
