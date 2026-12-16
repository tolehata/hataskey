/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ほかのサーバーに見えるプロフィールの列の一覧。
// ApRendererService.renderPerson が読む列と同じにしておく。renderPerson に項目を足したらここにも足す。ずれは試し（ProfileFederation.test.ts）が見つける。

import { isDeepStrictEqual } from 'node:util';
import type { MiUser } from '@/models/User.js';
import type { MiUserProfile } from '@/models/UserProfile.js';

export const FEDERATED_USER_KEYS = [
	'avatarId',
	'bannerId',
	'name',
	'emojis',
	'tags',
	'isBot',
	'isCat',
	'isLocked',
	'isExplorable',
	'requireSigninToViewContents',
	'makeNotesFollowersOnlyBefore',
	'makeNotesHiddenBefore',
	'setFederationAvatarShape',
	'isSquareAvatars',
	'alsoKnownAs',
] as const satisfies readonly (keyof MiUser)[];

export const FEDERATED_PROFILE_KEYS = [
	'fields',
	'description',
	'followedMessage',
	'birthday',
	'location',
] as const satisfies readonly (keyof MiUserProfile)[];

// null と undefined は同じ（値なし）とみなす
function differs(current: unknown, next: unknown): boolean {
	return !isDeepStrictEqual(current ?? null, next ?? null);
}

function anyDiffers<T extends object>(keys: readonly (keyof T)[], current: T, updates: Partial<T>): boolean {
	return keys.some(key => updates[key] !== undefined && differs(current[key], updates[key]));
}

/**
 * 書き込む値のうち、ほかのサーバーに見える列が今の値と違うか。
 * 書き込む側に無い列（undefined）は変わらないものとして数えない。
 */
export function hasFederatedChange(
	user: MiUser,
	updates: Partial<MiUser>,
	profile: MiUserProfile,
	profileUpdates: Partial<MiUserProfile>,
): boolean {
	return anyDiffers(FEDERATED_USER_KEYS, user, updates)
		|| anyDiffers(FEDERATED_PROFILE_KEYS, profile, profileUpdates);
}
