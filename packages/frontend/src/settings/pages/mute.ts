/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingCategory, SettingPage } from '../catalog.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { getHiddenReactions, hiddenReactionsVersion } from '@/utility/hidden-reactions.js';

// 「ミュートとブロック」のページの並び。項目の中身は defs/mute.ts

const copy = i18n.ts._hata._settingsHub._mute;
const names = copy._pages;
const short = copy._short;

function count(n: number): string {
	return i18n.tsx._hata._settingsHub._search.count({ n: String(n) });
}

function hiddenReactionCount(): string {
	void hiddenReactionsVersion.value;
	return count(getHiddenReactions().length);
}

const words: SettingPage = {
	path: 'mute/words', label: names.words, icon: 'ti ti-message-off', scene: 'mutedWords',
	groups: [{
		rows: [{
			as: 'two', rows: [
				{ as: 'words', key: 'muteWords', icon: 'ti ti-fold', label: short.muteWords, placeholder: copy._placeholders.word },
				{ as: 'words', key: 'hardMuteWords', icon: 'ti ti-eye-off', label: short.hardMuteWords, placeholder: copy._placeholders.word },
			],
		}, {
			as: 'tiles', items: [{ key: 'showMutedWord', icon: 'ti ti-tag' }],
		}],
	}, {
		title: i18n.ts.emojis,
		rows: [{
			as: 'links', items: [{ key: 'muteEmoji', icon: 'ti ti-mood-off', value: () => count(prefer.r.mutingEmojis.value.length) }],
		}, {
			as: 'tiles', items: [{ key: 'muteEmojiSync', icon: 'ti ti-refresh', label: short.muteEmojiSync }],
		}],
	}],
};

const users: SettingPage = {
	path: 'mute/users', label: names.users, icon: 'ti ti-user-off', scene: 'mutedUsers',
	groups: [{
		rows: [{
			as: 'links', items: [
				{ key: 'mutedUsers', icon: 'ti ti-volume-off', label: i18n.ts.mute },
				{ key: 'renoteMuted', icon: 'ti ti-repeat-off', label: short.renoteMuted },
				{ key: 'blocked', icon: 'ti ti-ban', label: i18n.ts.block },
			],
		}],
	}, {
		rows: [{ as: 'words', key: 'muteInstances', icon: 'ti ti-server', label: i18n.ts.instances, placeholder: 'example.com', plain: true }],
	}],
};

const hata: SettingPage = {
	path: 'mute/hata', label: 'Hataskey', app: 'hataskey', icon: 'ti ti-flag', origin: 'hataskey', scene: 'mutedReactions',
	groups: [{
		title: i18n.ts.reactions,
		rows: [{
			as: 'tiles', items: [{ key: 'hideMutedReactions', icon: 'ti ti-user-off', label: short.hideMutedReactions }],
		}, {
			as: 'links', items: [{ key: 'hiddenReactions', icon: 'ti ti-mood-off', label: short.hiddenReactions, value: hiddenReactionCount }],
		}],
	}, {
		title: 'Bot',
		rows: [{
			as: 'tiles', items: [{ key: 'hideBots', icon: 'ti ti-robot', label: short.hideBots }],
		}, {
			as: 'reveal', when: 'hideBots',
			rows: [{ as: 'links', items: [{ key: 'botAllow', icon: 'ti ti-user-check', value: () => count(prefer.r['simpleUi.botAllowlist'].value.length) }] }],
		}],
	}],
};

export const muteCategory: SettingCategory = {
	id: 'mute', label: i18n.ts.muteAndBlock, icon: 'ti ti-ban', hue: 22,
	pages: [words, users, hata],
};
