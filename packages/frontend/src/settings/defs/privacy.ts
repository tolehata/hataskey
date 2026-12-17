/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { autoDeleteDays, autoDeleteKeepFavorites, autoDeleteReady } from '../auto-delete.js';
import { account, accountNot } from '../server-stores.js';
import { pref } from '../stores.js';
import { once, panel, setting, words } from './define.js';
import type { SettingDef, SettingStore } from '../types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';

// 「プライバシー」の項目。ページの中の並びと絵は pages/privacy.ts

const copy = i18n.ts._hata._settingsHub._privacy;
const names = copy._items;
const choice = copy._options;
const aliases = copy._aliases;

// #region 公開する情報
export type FollowApproval = { local: number | null; remote: number | null };

const localApproval = account('followApprovalLocalSeconds', null);
const remoteApproval = account('followApprovalRemoteSeconds', null);

/** 2 つの期間。null は既定、0 は無効、ほかは秒 */
const followApproval: SettingStore<FollowApproval> = {
	get: () => ({ local: localApproval.get(), remote: remoteApproval.get() }),
	// 続けて変えた物は、1 回の i/update にまとまる
	set: async ({ local, remote }) => { await Promise.all([localApproval.set(local), remoteApproval.set(remote)]); },
	reset: () => followApproval.set(followApproval.initial()),
	initial: () => followApproval.get(),
	snapshot: () => {
		const before = followApproval.get();
		return () => followApproval.set(before);
	},
	showSaved: () => {
		localApproval.showSaved?.();
		remoteApproval.showSaved?.();
	},
	prefKeys: [],
};

/** サーバーは、承認制をオフにしたとき、承認待ちの申請を承認する。期間の条件に当たる相手の分だけは残す */
async function confirmLocked(locked: boolean): Promise<boolean> {
	if (locked) return true;
	const { local, remote } = followApproval.get();
	const holding = [local, remote].some(seconds => seconds != null && seconds > 0);
	const { canceled } = await os.confirm({
		type: 'warning',
		title: copy._confirm.unlockTitle,
		text: holding ? copy._confirm.unlockWithPeriod : copy._confirm.unlock,
	});
	return !canceled;
}

const ffVisibility = [
	{ value: 'private', label: choice.self },
	{ value: 'followers', label: i18n.ts.followers },
	{ value: 'public', label: choice.everyone },
] as const;

const visibility: SettingDef[] = [
	setting<boolean>({
		key: 'locked', page: 'privacy/visibility', label: i18n.ts.makeFollowManuallyApprove, kind: 'switch', resettable: false,
		store: account('isLocked', false), federated: { patch: isLocked => ({ isLocked }) }, confirm: confirmLocked,
		aliases: words(aliases.locked, i18n.ts._followApproval.groupTitle, 'follow lock'),
	}),
	setting<boolean>({
		key: 'autoAccept', page: 'privacy/visibility', label: names.autoAccept, kind: 'switch', resettable: false,
		store: account('autoAcceptFollowed', false),
		aliases: [i18n.ts.autoAcceptFollowed, 'follow auto accept'],
	}),
	setting<FollowApproval>({
		key: 'lockNew', page: 'privacy/visibility', label: names.lockNew, kind: 'nav', resettable: false,
		store: followApproval,
		aliases: words(aliases.lockNew, i18n.ts._followApproval.local, i18n.ts._followApproval.localDescription, i18n.ts._followApproval.remote, i18n.ts._followApproval.remoteDescription, 'follow request approval age'),
		panel: panel(() => import('@/pages/settings-hub/panels/FollowApprovalPanel.vue')),
	}),
	setting({
		key: 'followingVis', page: 'privacy/visibility', label: names.followingVis, kind: 'segment', resettable: false,
		store: account('followingVisibility', 'public'), federated: { patch: followingVisibility => ({ followingVisibility }) },
		options: ffVisibility,
		aliases: [i18n.ts.followingVisibility, 'following visibility'],
	}),
	setting({
		key: 'followersVis', page: 'privacy/visibility', label: names.followersVis, kind: 'segment', resettable: false,
		store: account('followersVisibility', 'public'), federated: { patch: followersVisibility => ({ followersVisibility }) },
		options: ffVisibility,
		aliases: [i18n.ts.followersVisibility, 'follower visibility'],
	}),
	setting<boolean>({
		key: 'publicReactions', page: 'privacy/visibility', label: names.publicReactions, kind: 'segment', resettable: false,
		store: account('publicReactions', false),
		options: [{ value: false, label: choice.self }, { value: true, label: choice.everyone }],
		aliases: [i18n.ts.makeReactionsPublic, 'reaction public'],
	}),
	setting<boolean>({
		key: 'online', page: 'privacy/visibility', label: i18n.ts.onlineStatus, kind: 'switch', resettable: false,
		store: accountNot('hideOnlineStatus'),
		aliases: words(aliases.online, i18n.ts.hideOnlineStatus, 'online status'),
	}),
];
// #endregion

const discover: SettingDef[] = [
	setting<boolean>({
		key: 'explorable', page: 'privacy/discover', label: i18n.ts.makeExplorable, kind: 'switch', resettable: false,
		store: account('isExplorable', false), federated: { patch: isExplorable => ({ isExplorable }) },
		aliases: words(aliases.explorable, i18n.ts.explore, 'explore'),
	}),
	setting<boolean>({
		key: 'noCrawle', page: 'privacy/discover', label: names.noCrawle, kind: 'switch', resettable: false,
		store: account('noCrawle', false),
		aliases: words(aliases.noCrawle, i18n.ts.noCrawle, 'google noindex', 'crawle index search'),
	}),
	setting<boolean>({
		key: 'noAi', page: 'privacy/discover', label: names.noAi, kind: 'switch', resettable: false,
		store: account('preventAiLearning', false),
		aliases: words(aliases.noAi, i18n.ts.preventAiLearning, 'crawle ai'),
	}),
];

// #region ダイレクトメッセージ
function canChat(): boolean {
	return $i?.policies.chatAvailability !== 'unavailable';
}

const dm: SettingDef[] = [
	setting({
		key: 'chatScope', page: 'privacy/dm', label: i18n.ts._chat.chatAllowedUsers, kind: 'segment', resettable: false,
		store: account('chatScope', 'mutual'), when: canChat,
		options: [
			{ value: 'everyone', label: choice.everyone },
			{ value: 'followers', label: i18n.ts.followers },
			{ value: 'following', label: choice.following },
			{ value: 'mutual', label: i18n.ts.mutualFollow },
			{ value: 'none', label: choice.nobody },
		],
		aliases: words(aliases.chatScope, 'dm chat'),
	}),
	setting({
		key: 'chatSender', page: 'privacy/dm', label: i18n.ts._settings._chat.showSenderName, kind: 'switch',
		store: pref('chat.showSenderName'), when: canChat, after: ['reload'],
		aliases: words(aliases.chatScope, 'dm chat sender name'),
	}),
];
// #endregion

// #region 過去のノート
/** 今の画面と同じく、ほかのサーバーがあるときだけ聞く */
async function confirmRequireSignin(on: boolean): Promise<boolean> {
	if (!on || instance.federation === 'none') return true;
	const { canceled } = await os.confirm({
		type: 'warning',
		text: [i18n.ts._accountSettings.requireSigninToViewContentsDescription1, i18n.ts._accountSettings.requireSigninToViewContentsDescription2, i18n.ts.acknowledgeNotesAndEnable].join('\n\n'),
	});
	return !canceled;
}

const past: SettingDef[] = [
	setting<boolean>({
		key: 'requireSignin', page: 'privacy/past', label: names.requireSignin, kind: 'switch', resettable: false,
		store: account('requireSigninToViewContents', false) as SettingDef['store'],
		federated: { patch: requireSigninToViewContents => ({ requireSigninToViewContents }) }, confirm: confirmRequireSignin,
		aliases: words(aliases.requireSignin, i18n.ts._accountSettings.requireSigninToViewContents, i18n.ts.lockdown, 'lockdown login signin'),
	}),
	setting<number | null>({
		key: 'pastFollowers', page: 'privacy/past', label: names.pastFollowers, kind: 'custom', resettable: false,
		store: account('makeNotesFollowersOnlyBefore', null) as SettingDef['store'],
		federated: { patch: makeNotesFollowersOnlyBefore => ({ makeNotesFollowersOnlyBefore }) },
		aliases: [i18n.ts._accountSettings.makeNotesFollowersOnlyBefore, i18n.ts.lockdown, 'lockdown follower'],
	}),
	setting<number | null>({
		key: 'pastPrivate', page: 'privacy/past', label: names.pastPrivate, kind: 'custom', resettable: false,
		store: account('makeNotesHiddenBefore', null) as SettingDef['store'],
		federated: { patch: makeNotesHiddenBefore => ({ makeNotesHiddenBefore }) },
		aliases: [i18n.ts._accountSettings.makeNotesHiddenBefore, i18n.ts.lockdown, 'lockdown hidden'],
	}),
];
// #endregion

// #region CherryPick
async function truncateAccount(): Promise<void> {
	const { canceled } = await os.confirm({
		type: 'warning',
		text: [i18n.ts.truncateAccountConfirm, i18n.ts._accountTruncate.mayTakeTime, i18n.ts._accountTruncate.sendEmail].join('\n\n'),
		hatakyuAsset: 'packingBox',
	});
	if (canceled) return;
	const auth = await os.authenticateDialog();
	if (auth.canceled) return;
	try {
		await os.apiWithDialog('i/truncate-account', { password: auth.result.password, token: auth.result.token });
	} catch {
		// 失敗は apiWithDialog が知らせる
		return;
	}
	await os.alert({ title: i18n.ts._accountTruncate.started, hatakyuAsset: 'loadingWait' });
}

const cp: SettingDef[] = [
	setting<number | null>({
		key: 'autoDelete', page: 'privacy/cp', label: names.autoDelete, kind: 'custom', resettable: false, origin: 'cherrypick',
		store: autoDeleteDays, enabled: () => autoDeleteReady.value,
		aliases: words(aliases.autoDelete, i18n.ts.autoDeleteNotes, i18n.ts.autoDeleteNotesAfterDays, 'auto delete notes enable'),
	}),
	setting<boolean>({
		key: 'autoDeleteKeep', page: 'privacy/cp', label: names.autoDeleteKeep, kind: 'switch', resettable: false, origin: 'cherrypick',
		store: autoDeleteKeepFavorites, enabled: () => autoDeleteReady.value,
		aliases: [i18n.ts.autoDeleteKeepFavorites, 'favorite keep'],
	}),
	setting({
		key: 'truncate', page: 'privacy/cp', label: names.truncate, kind: 'action', store: null, origin: 'cherrypick',
		enabled: () => $i?.isDeleted !== true,
		aliases: words(aliases.truncate, i18n.ts.truncateAccount, 'account truncate delete'),
		run: once(truncateAccount),
	}),
];
// #endregion

export const privacyDefs: readonly SettingDef[] = [...visibility, ...discover, ...dm, ...past, ...cp];
