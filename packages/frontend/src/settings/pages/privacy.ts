/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { loadAutoDelete } from '../auto-delete.js';
import { privacyDefs } from '../defs/privacy.js';
import { noteVisibilityRow } from './post.js';
import type { SettingCategory, SettingPage } from '../catalog.js';
import type { FollowApproval } from '../defs/privacy.js';
import SetDays from '@/components/settings-hub/SetDays.vue';
import SetPastNotes from '@/components/settings-hub/SetPastNotes.vue';
import { i18n } from '@/i18n.js';

// 「プライバシー」のページの並び。項目の中身は defs/privacy.ts

const copy = i18n.ts._hata._settingsHub._privacy;
const names = copy._pages;
const groups = copy._groups;
const short = copy._short;

function followApprovalState(): string {
	const { local, remote } = privacyDefs.find(def => def.key === 'lockNew')!.store!.get() as FollowApproval;
	return [local, remote].some(seconds => seconds != null && seconds > 0) ? i18n.ts.enabled : i18n.ts.disabled;
}

const visibility: SettingPage = {
	path: 'privacy/visibility', label: names.visibility, icon: 'ti ti-eye', scene: 'visibility',
	groups: [{
		title: groups.audience,
		rows: [{
			as: 'choices',
			options: [
				{ value: 'private', icon: 'ti ti-user' },
				{ value: 'followers', icon: 'ti ti-users' },
				{ value: 'public', icon: 'ti ti-world' },
			],
			items: [
				{ key: 'followingVis', icon: 'ti ti-user-share' },
				{ key: 'followersVis', icon: 'ti ti-users' },
				{ key: 'publicReactions', icon: 'ti ti-heart', map: { private: false, public: true } },
			],
		}, {
			as: 'note', items: [{ key: 'publicReactions', text: i18n.ts.makeReactionsPublicDescription }],
		}],
	}, {
		title: i18n.ts.follow,
		rows: [{
			// 自動の承認は、新しいアカウントだけを承認制にしているときにも効くので、承認制の下に隠さない
			as: 'tiles', items: [
				{ key: 'locked', icon: 'ti ti-lock', label: short.locked },
				{ key: 'autoAccept', icon: 'ti ti-user-check', label: short.autoAccept },
				{ key: 'online', icon: 'ti ti-circle-dot', label: short.online },
			],
		}, {
			as: 'note', items: [
				{ key: 'locked', label: short.locked, text: i18n.ts.lockedAccountInfo },
				{ key: 'online', label: short.online, text: i18n.ts.hideOnlineStatusDescription },
			],
		}, {
			as: 'links', items: [{ key: 'lockNew', icon: 'ti ti-seeding', label: short.lockNew, value: followApprovalState }],
		}],
	}, {
		// 持ち主は「投稿」の「公開範囲」
		title: i18n.ts.note,
		rows: [noteVisibilityRow],
	}],
};

const discover: SettingPage = {
	path: 'privacy/discover', label: names.discover, icon: 'ti ti-search', scene: 'discover',
	groups: [{
		rows: [{
			as: 'tiles', items: [
				{ key: 'explorable', icon: 'ti ti-compass', label: short.explorable },
				{ key: 'noCrawle', icon: 'ti ti-search', label: short.noCrawle },
				{ key: 'noAi', icon: 'ti ti-robot', label: short.noAi },
			],
		}, {
			as: 'note', items: [
				{ key: 'noCrawle', label: short.noCrawle, text: i18n.ts.noCrawleDescription },
				{ key: 'noAi', label: short.noAi, text: i18n.ts.preventAiLearningDescription },
			],
		}],
	}],
};

const dm: SettingPage = {
	path: 'privacy/dm', label: i18n.ts.directMessage, icon: 'ti ti-messages', scene: 'message',
	groups: [{
		rows: [{
			as: 'pictures', key: 'chatScope', label: short.chatScope, art: {
				everyone: { icon: 'ti ti-world' },
				followers: { icon: 'ti ti-arrow-left' },
				following: { icon: 'ti ti-arrow-right' },
				mutual: { icon: 'ti ti-arrows-left-right' },
				none: { icon: 'ti ti-ban' },
			},
		}],
	}, {
		title: i18n.ts.chat,
		// chatEnter の持ち主は「投稿」の「投稿フォーム」
		rows: [{
			as: 'tiles', items: [
				{ key: 'chatSender', icon: 'ti ti-id', label: short.chatSender },
				{ key: 'chatEnter', icon: 'ti ti-corner-down-left', label: i18n.ts._hata._settingsHub._post._short.chatEnter },
			],
		}],
	}],
};

const past: SettingPage = {
	path: 'privacy/past', label: names.past, icon: 'ti ti-history', scene: 'pastNotes',
	groups: [{
		title: groups.past,
		rows: [
			{ as: 'custom', key: 'pastFollowers', icon: 'ti ti-users', label: short.pastFollowers, component: SetPastNotes },
			{ as: 'custom', key: 'pastPrivate', icon: 'ti ti-lock', label: short.pastPrivate, component: SetPastNotes },
		],
	}, {
		rows: [{ as: 'tiles', items: [{ key: 'requireSignin', icon: 'ti ti-login', label: short.requireSignin }] }],
	}],
};

const cp: SettingPage = {
	path: 'privacy/cp', label: 'CherryPick', icon: 'ti ti-cherry', origin: 'cherrypick', scene: 'pastNotes',
	onShown: loadAutoDelete,
	groups: [{
		rows: [{
			as: 'custom', key: 'autoDelete', icon: 'ti ti-calendar-x', label: short.autoDelete, component: SetDays,
		}, {
			as: 'reveal', when: 'autoDelete',
			rows: [{ as: 'tiles', items: [{ key: 'autoDeleteKeep', icon: 'ti ti-star', label: short.autoDeleteKeep }] }],
		}],
	}, {
		rows: [{ as: 'links', items: [{ key: 'truncate', icon: 'ti ti-eraser', label: short.truncate, danger: true }] }],
	}],
};

export const privacyCategory: SettingCategory = {
	id: 'privacy', label: i18n.ts.privacy, icon: 'ti ti-lock', hue: 300,
	pages: [visibility, discover, dm, past, cp],
};
