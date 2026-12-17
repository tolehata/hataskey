/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { h, ref } from 'vue';
import { alertApiError } from '../alert-api-error.js';
import { account, local } from '../server-stores.js';
import { pref } from '../stores.js';
import { panel, setting, words } from './define.js';
import type { Component } from 'vue';
import type { MutedWords } from '../muted-words.js';
import type { SettingDef, SettingStore } from '../types.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { prefer } from '@/preferences.js';
import { hideMutedReactionsLocal, setHideMutedReactionsLocal } from '@/utility/hatasaba-device-prefs.js';

// 「ミュートとブロック」の項目。ページの中の並びと絵は pages/mute.ts

const copy = i18n.ts._hata._settingsHub._mute;
const names = copy._items;
const aliases = copy._aliases;

// #region ワードと絵文字
/** 同期の入り切りは prefer の値ではなく、Vue に追跡されないので、変えたことをこれで伝える */
const synced = ref(0);
let enabling: Promise<boolean> | null = null;

/** ほかの端末と違う値なら、どちらを残すかを聞く。やめたときと、できなかったときは false（できなかったことは prefer が知らせる） */
async function enableEmojiSync(): Promise<boolean> {
	try {
		await prefer.enableSync('mutingEmojis');
	} catch (err) {
		console.error(err);
		alertApiError(err);
	}
	synced.value++;
	return prefer.isSyncEnabled('mutingEmojis');
}

const emojiSync: SettingStore<boolean> = {
	get: () => {
		void synced.value;
		return prefer.isSyncEnabled('mutingEmojis');
	},
	set: async on => {
		if (on) {
			if (!await (enabling ??= enableEmojiSync().finally(() => { enabling = null; }))) throw new Error('Failed to enable sync');
		} else {
			prefer.disableSync('mutingEmojis');
			synced.value++;
		}
	},
	reset: () => emojiSync.set(false),
	initial: () => false,
	snapshot: () => {
		const before = emojiSync.get();
		return () => emojiSync.set(before);
	},
	prefKeys: [],
};

/** オンにするときは、ここで済ませる。保存先の set まで進むと、やめただけでも「保存できませんでした」と出る */
async function confirmEmojiSync(on: boolean): Promise<boolean> {
	return !on || await emojiSync.set(true).then(() => true, () => false);
}

const wordsPage: SettingDef[] = [
	setting<MutedWords>({
		key: 'muteWords', page: 'mute/words', label: i18n.ts._wordMute.muteWords, kind: 'custom', resettable: false,
		// MeDetailed の型は string[][] だが、正規表現は文字列で返る
		store: account('mutedWords', []) as SettingDef['store'],
		aliases: words(aliases.muteWords, i18n.ts.wordMute, 'note word soft mute hide'),
	}),
	setting({
		key: 'showMutedWord', page: 'mute/words', label: names.showMutedWord, kind: 'switch',
		store: pref('showSoftWordMutedWord'), after: ['reload'],
		aliases: [i18n.ts.showMutedWord, 'show'],
	}),
	setting<MutedWords>({
		key: 'hardMuteWords', page: 'mute/words', label: names.hardMuteWords, kind: 'custom', resettable: false,
		store: account('hardMutedWords', []) as SettingDef['store'],
		aliases: words(aliases.hardMuteWords, i18n.ts.hardWordMute, 'note word hard mute hide'),
	}),
	setting({
		key: 'muteEmoji', page: 'mute/words', label: names.muteEmoji, kind: 'nav',
		store: pref('mutingEmojis'),
		aliases: [i18n.ts.emojiMute, 'emoji mute hide'],
		panel: panel(() => import('@/pages/settings-hub/panels/MutedEmojisPanel.vue')),
	}),
	setting<boolean>({
		key: 'muteEmojiSync', page: 'mute/words', label: names.muteEmojiSync, kind: 'switch', resettable: false,
		store: emojiSync, confirm: confirmEmojiSync,
		aliases: [i18n.ts.emojiMute, i18n.ts.syncBetweenDevices, 'sync devices'],
	}),
];
// #endregion

function userList(kind: 'mutedUsers' | 'renoteMuted' | 'blocked'): () => Promise<Component> {
	const load = panel(() => import('@/pages/settings-hub/panels/UserListPanel.vue'));
	return () => load().then(list => () => h(list, { kind }));
}

const users: SettingDef[] = [
	setting({
		key: 'mutedUsers', page: 'mute/users', label: i18n.ts.mutedUsers, kind: 'nav', store: null,
		aliases: ['note mute hide user'],
		panel: userList('mutedUsers'),
	}),
	setting({
		key: 'renoteMuted', page: 'mute/users', label: names.renoteMuted, kind: 'nav', store: null,
		aliases: [`${i18n.ts.mutedUsers} (${i18n.ts.renote})`, 'renote mute hide user'],
		panel: userList('renoteMuted'),
	}),
	setting({
		key: 'blocked', page: 'mute/users', label: i18n.ts.blockedUsers, kind: 'nav', store: null,
		aliases: ['block user'],
		panel: userList('blocked'),
	}),
	setting({
		key: 'muteInstances', page: 'mute/users', label: i18n.ts._instanceMute.heading, kind: 'custom', resettable: false,
		store: account('mutedInstances', []) as SettingDef['store'],
		when: () => instance.federation !== 'none',
		aliases: words(aliases.muteInstances, i18n.ts.instanceMute, 'note server instance host federation mute hide'),
	}),
];

// #region Hataskey
/** 読み込んであったミュートの一覧が古いと、オンにしても消えない */
function hideMutedReactionsApplied(on: boolean): void {
	if (!on) return;
	Promise.all([import('@/utility/muted-users.js'), import('@/utility/muted-reactions.js')]).then(([{ fetchMutedUsers, invalidateMutedUsers }, { invalidateMutedReactions }]) => {
		invalidateMutedReactions();
		invalidateMutedUsers();
		return fetchMutedUsers();
	}).catch(err => console.error(err));
}

const hata: SettingDef[] = [
	setting({
		key: 'hideBots', page: 'mute/hata', label: names.hideBots, kind: 'switch', origin: 'hataskey',
		store: pref('simpleUi.hideBotsInTimeline'),
		aliases: words(aliases.bots, i18n.ts._hata._customSettings._general.hideBotPostsLabel, 'bot hide timeline'),
	}),
	setting({
		key: 'botAllow', page: 'mute/hata', label: names.botAllow, kind: 'nav', origin: 'hataskey',
		store: pref('simpleUi.botAllowlist'),
		aliases: words(aliases.bots, i18n.ts._hata._customSettings._general.allowedBotAccountsPrefix, 'bot allow list'),
		panel: panel(() => import('@/pages/settings-hub/panels/BotAllowlistPanel.vue')),
	}),
	setting<boolean>({
		key: 'hideMutedReactions', page: 'mute/hata', label: names.hideMutedReactions, kind: 'switch', origin: 'hataskey',
		store: local({ read: () => hideMutedReactionsLocal.value, write: setHideMutedReactionsLocal, initial: false }),
		applied: hideMutedReactionsApplied,
		aliases: [i18n.ts._hata._customSettings._general.hideMutedReactions, 'reaction mute hide user'],
	}),
	setting({
		key: 'hiddenReactions', page: 'mute/hata', label: names.hiddenReactions, kind: 'nav', store: null, origin: 'hataskey',
		aliases: [i18n.ts._hata._hiddenReactions.title, 'reaction hidden hide emoji'],
		panel: panel(() => import('@/pages/settings-hub/panels/HiddenReactionsPanel.vue')),
	}),
];
// #endregion

export const muteDefs: readonly SettingDef[] = [...wordsPage, ...users, ...hata];
