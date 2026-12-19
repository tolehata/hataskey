/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { askConcrntLink } from '../link-concrnt.js';
import { accountDefs, filledFields } from '../defs/account.js';
import { staged } from '../staged.js';
import type { SettingCategory, SettingPage } from '../catalog.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';

// 「アカウント」のページの並び。項目の中身は defs/account.ts

const copy = i18n.ts._hata._settingsHub._account;
const groups = copy._groups;
const short = copy._short;

const defs = new Map(accountDefs.map(def => [def.key, def]));

function count(n: number): string {
	return i18n.tsx._hata._settingsHub._search.count({ n: String(n) });
}

/** ためた物も数える */
function countOf<T>(key: string, rows: (value: readonly T[]) => readonly unknown[] = value => value): string {
	return count(rows(staged.valueOf(defs.get(key)!) as readonly T[]).length);
}

function emailState(): string {
	if (!$i?.email) return i18n.ts.notSet;
	return $i.emailVerified ? copy._state.verified : copy._state.unverified;
}

const profile: SettingPage = {
	path: 'account/profile', label: i18n.ts.profile, icon: 'ti ti-id', scene: 'profile',
	groups: [{
		rows: [{
			as: 'two', rows: [
				{ as: 'fields', items: [{ key: 'name', icon: 'ti ti-user' }, { key: 'bio', icon: 'ti ti-file-text' }] },
				{ as: 'fields', items: [{ key: 'location', icon: 'ti ti-map-pin' }, { key: 'birthday', icon: 'ti ti-cake' }, { key: 'followedMessage', icon: 'ti ti-user-plus', label: short.followedMessage }] },
			],
		}],
	}, {
		title: i18n.ts.images,
		rows: [{
			as: 'links', items: [
				{ key: 'avatar', icon: 'ti ti-user-circle', label: i18n.ts.avatar },
				{ key: 'banner', icon: 'ti ti-photo', label: i18n.ts.banner },
				{ key: 'avatarDecoration', icon: 'ti ti-flower', label: short.avatarDecoration, value: () => countOf('avatarDecoration') },
			],
		}],
	}, {
		rows: [{
			as: 'links', items: [
				{ key: 'profileFields', icon: 'ti ti-list', value: () => countOf('profileFields', filledFields) },
				{ key: 'qr', icon: 'ti ti-qrcode' },
			],
		}],
	}, {
		title: groups.kind,
		rows: [{
			as: 'tiles', items: [
				{ key: 'isCat', icon: 'ti ti-cat', label: short.isCat },
				{ key: 'isBot', icon: 'ti ti-robot', label: short.isBot },
			],
		}],
	}, {
		rows: [
			{ as: 'select', key: 'reactionAcceptance', icon: 'ti ti-mood-happy', label: short.reactionAcceptance },
			{ as: 'select', key: 'profileLang', icon: 'ti ti-language' },
		],
	}],
};

const security: SettingPage = {
	path: 'account/security', label: copy._pages.security, icon: 'ti ti-shield-lock', scene: 'security',
	onShown: askConcrntLink,
	groups: [{
		title: i18n.ts.login,
		rows: [{
			as: 'links', items: [
				{ key: 'email', icon: 'ti ti-mail', value: emailState },
				{ key: 'password', icon: 'ti ti-password' },
				{ key: 'twoFactor', icon: 'ti ti-device-mobile', value: () => $i?.twoFactorEnabled ? i18n.ts.enabled : i18n.ts.notSet },
				{ key: 'passkey', icon: 'ti ti-fingerprint', label: i18n.ts._hata._concrnt._signin.otherPasskey, value: () => count($i?.securityKeysList?.length ?? 0) },
			],
		}, {
			as: 'tiles', items: [{ key: 'passwordless', icon: 'ti ti-fingerprint', label: short.passwordless }],
		}, {
			as: 'links', items: [{ key: 'concrntSignin', icon: 'ti ti-login-2' }],
		}],
	}, {
		title: groups.devices,
		rows: [{
			as: 'links', items: [
				{ key: 'signins', icon: 'ti ti-history' },
				{ key: 'regenToken', icon: 'ti ti-refresh', label: short.regenToken },
			],
		}],
	}],
};

const manage: SettingPage = {
	path: 'account/manage', label: copy._pages.manage, icon: 'ti ti-user-cog', scene: 'accounts',
	groups: [{
		rows: [{
			as: 'links', items: [
				{ key: 'accounts', icon: 'ti ti-switch-horizontal', label: i18n.ts.switch, value: () => count(prefer.r.accounts.value.length) },
				{ key: 'accountStats', icon: 'ti ti-chart-bar', label: i18n.ts.statistics },
				{ key: 'accountInfo', icon: 'ti ti-badges', label: short.accountInfo },
			],
		}],
	}, {
		title: groups.migration,
		rows: [{
			as: 'links', items: [
				{ key: 'migrateIn', icon: 'ti ti-login-2', label: short.migrateIn },
				{ key: 'migrateOut', icon: 'ti ti-logout', label: short.migrateOut },
			],
		}],
	}, {
		title: groups.end,
		rows: [{
			as: 'links', items: [
				{ key: 'logout', icon: 'ti ti-door-exit' },
				{ key: 'logoutAll', icon: 'ti ti-devices' },
				{ key: 'closeAccount', icon: 'ti ti-user-x', danger: true, value: () => $i?.isDeleted ? i18n.ts._accountDelete.inProgress : '' },
			],
		}],
	}],
};

const badges = i18n.ts._hata._profileBadges;

const hata: SettingPage = {
	path: 'account/hata', label: 'Hataskey', app: 'hataskey', icon: 'ti ti-flag', origin: 'hataskey', scene: 'badges',
	groups: [{
		rows: [{ as: 'links', items: [{ key: 'noteCharm', icon: 'ti ti-sparkles' }] }],
	}, {
		title: groups.shownOnProfile,
		rows: [{
			as: 'tiles', items: [
				{ key: 'badgeUtageOk', icon: 'ti ti-confetti', label: badges.utageSuccess },
				{ key: 'badgeUtageNg', icon: 'ti ti-shield', label: badges.utageInterruption },
				{ key: 'badgeFlower', icon: 'ti ti-flower', label: badges.flowersGrown },
			],
		}],
	}],
};

export const accountCategory: SettingCategory = {
	id: 'account', label: i18n.ts.account, icon: 'ti ti-user', hue: 262,
	pages: [profile, security, manage, hata],
};
