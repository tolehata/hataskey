/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { alertApiError } from '../alert-api-error.js';
import { canUseConcrntSignin } from '../concrnt-link.js';
import { account, pizzax, serverStore, updateAccount } from '../server-stores.js';
import { settleAccountChanges } from '../settle-staged.js';
import { staged } from '../staged.js';
import type { Component } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { AccountPatch, SettingDef, SettingRunContext } from '../types.js';
import { updateCurrentAccount } from '@/accounts.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { cloudBackup } from '@/preferences/utility.js';
import { signout, signoutAll } from '@/signout.js';
import { store } from '@/store.js';
import { claimAchievement } from '@/utility/achievements.js';
import { chooseDriveFile } from '@/utility/drive.js';
import { langmap } from '@/utility/langmap.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { suggestReload } from '@/utility/reload-suggest.js';

// 「アカウント」の項目。ページの中の並びと絵は pages/account.ts

const copy = i18n.ts._hata._settingsHub._account;
const names = copy._items;
const nav = i18n.ts._hata._settingsRedesign.nav;

/** 選択肢の値を、保存先の型と比べる */
function setting<T>(def: Omit<SettingDef<T>, 'options'> & { options?: readonly { value: NoInfer<T>; label: string }[] }): SettingDef {
	return def;
}

/** 検索で当てる言葉。訳は「/」で区切る */
function aliases(key: keyof typeof copy._aliases, ...more: string[]): string[] {
	return [...copy._aliases[key].split('/'), ...more];
}

function panel(load: () => Promise<{ default: Component }>): () => Promise<Component> {
	return () => load().then(module => module.default);
}

/** 終わるまでの間に、もう一度始めない */
function once(run: (context: SettingRunContext) => Promise<void>): (context?: SettingRunContext) => Promise<void> {
	let running: Promise<void> | null = null;
	return (context = {}) => running ??= run(context).finally(() => { running = null; });
}

// #region プロフィール
function profileFilled(): void {
	claimAchievement('profileFilled');
}

function nameApplied(name: string | null): void {
	profileFilled();
	switch (name) {
		case 'syuilo':
		case 'しゅいろ': claimAchievement('setNameToSyuilo'); break;
		case 'noridev':
		case 'NoriDev':
		case '노리':
		case '노리데브': claimAchievement('setNameToNoriDev'); break;
		case 'hatacha': claimAchievement('setNameToHatacha'); break;
	}
}

/** 投稿ボタンの名前も、ネコに合わせる。自分で決めた名前は変えない */
function isCatApplied(isCat: boolean): void {
	profileFilled();
	if (isCat) claimAchievement('markedAsCat');
	if (isCat ? prefer.s.renameTheButtonInPostFormToNya : prefer.s.renameTheButtonInPostFormToNyaManualSet) return;
	prefer.commit('renameTheButtonInPostFormToNya', isCat);
	if (isCat) prefer.commit('renameTheButtonInPostFormToNyaManualSet', false);
	suggestReload();
}

export type AccountImage = { id: string; url: string };

function imageSetting({ key, label, title, idKey, urlKey, aspectRatio, words, applied }: {
	key: string;
	label: string;
	title: string;
	idKey: 'avatarId' | 'bannerId';
	urlKey: 'avatarUrl' | 'bannerUrl';
	aspectRatio: number;
	words: string[];
	applied?: (image: AccountImage | null) => void;
}): SettingDef {
	const patch = (image: AccountImage | null): AccountPatch => ({ [idKey]: image?.id ?? null });
	/** 外すことは、ロールに関係なくできる */
	const canChoose = () => $i?.policies.canUpdateBioMedia !== false;

	/** サーバーが断る画像は、ためない。一緒に反映するほかの変更まで送れなくなる */
	function choose(file: Misskey.entities.DriveFile | undefined): void {
		if (file == null) return;
		if (!file.type.startsWith('image/')) {
			void os.alert({ type: 'error', text: i18n.ts._hata._hatady._imageAttachments.imageOnlyError });
		} else if (file.isSensitive) {
			void os.alert({ type: 'error', title: i18n.ts.cannotSelectSensitiveMedia, text: i18n.ts.cannotSelectSensitiveMediaDescription });
		} else {
			staged.stage(def, { id: file.id, url: file.url });
		}
	}

	async function upload(): Promise<void> {
		const file = (await os.chooseFileFromPc({ multiple: false })).at(0);
		if (file == null) return;
		const { canceled } = await os.confirm({
			type: 'question',
			text: i18n.ts.cropImageAsk,
			okText: i18n.ts.cropYes,
			cancelText: i18n.ts.cropNo,
		});
		const image = canceled ? file : await os.cropImageFile(file, { aspectRatio });
		choose((await os.launchUploader([image], { multiple: false })).at(0));
	}

	const def = setting<AccountImage | null>({
		key, page: 'account/profile', label, kind: 'action', resettable: false,
		store: serverStore<AccountImage | null>({
			read: () => $i?.[idKey] == null ? null : { id: $i[idKey], url: $i[urlKey] ?? '' },
			write: image => updateAccount(patch(image)),
		}),
		federated: { patch, roleLimited: image => image != null },
		enabled: () => canChoose() || staged.valueOf(def) != null,
		applied,
		aliases: words,
		run: async ({ anchor } = {}) => {
			await os.popupMenu([
				{ type: 'label', text: title },
				...(canChoose() ? [
					{ text: i18n.ts.upload, icon: 'ti ti-upload', action: upload },
					{
						text: i18n.ts.fromDrive, icon: 'ti ti-cloud',
						action: async () => choose((await chooseDriveFile({ multiple: false, excludeSensitive: true })).at(0)),
					},
				] : []),
				...(staged.valueOf(def) == null ? [] : [
					...(canChoose() ? [{ type: 'divider' as const }] : []),
					{ text: i18n.ts.detach, icon: 'ti ti-circle-x', action: () => staged.stage(def, null) },
				]),
			], anchor);
		},
	});
	return def;
}

export type AccountDecoration = Pick<Misskey.entities.UserLite['avatarDecorations'][number], 'id' | 'url'> & Partial<Misskey.entities.UserLite['avatarDecorations'][number]>;
export type AccountField = { name: string; value: string };

/** サーバーは i/update で url を受け取らない。無い値は、サーバーの既定の値にそろえる */
function decorationPatch(decorations: readonly AccountDecoration[]): AccountPatch {
	return {
		avatarDecorations: decorations.map(({ id, angle, flipH, offsetX, offsetY, scale, opacity }) => ({
			id, angle: angle ?? 0, flipH: flipH ?? false, offsetX: offsetX ?? 0, offsetY: offsetY ?? 0, scale: scale ?? 1, opacity: opacity ?? 1,
		})),
	};
}

/** 送る行。名前か内容が空の行は送らない */
export function filledFields(fields: readonly AccountField[]): AccountField[] {
	return fields.filter(field => field.name !== '' && field.value !== '').map(({ name, value }) => ({ name, value }));
}

// 空の字は null にして送る
const orNull = <T extends string>(text: T | null): T | null => text === '' ? null : text;

const profile: SettingDef[] = [
	imageSetting({
		key: 'avatar', label: names.avatar, title: i18n.ts.avatar, idKey: 'avatarId', urlKey: 'avatarUrl', aspectRatio: 1,
		words: aliases('avatar', i18n.ts._profile.changeAvatar, 'avatar icon change'),
		applied: image => { if (image != null) profileFilled(); },
	}),
	imageSetting({
		key: 'banner', label: names.banner, title: i18n.ts.banner, idKey: 'bannerId', urlKey: 'bannerUrl', aspectRatio: 2,
		words: aliases('banner', i18n.ts._profile.changeBanner, 'banner change'),
	}),
	setting<string | null>({
		key: 'name', page: 'account/profile', label: i18n.ts._profile.name, kind: 'text', resettable: false,
		store: account('name'), field: { maxLength: 50 },
		federated: { patch: name => ({ name: orNull(name) }) }, applied: nameApplied,
		aliases: aliases('name', 'name'),
	}),
	setting<string | null>({
		key: 'bio', page: 'account/profile', label: i18n.ts._profile.description, kind: 'area', resettable: false,
		store: account('description'), field: { maxLength: 1500 },
		federated: { patch: description => ({ description: orNull(description) }) }, applied: profileFilled,
		aliases: aliases('bio', 'description bio'),
	}),
	setting<string | null>({
		key: 'location', page: 'account/profile', label: i18n.ts.location, kind: 'text', resettable: false,
		store: account('location'), field: { maxLength: 50 },
		federated: { patch: location => ({ location: orNull(location) }) }, applied: profileFilled,
		aliases: ['location locale'],
	}),
	setting<string | null>({
		key: 'birthday', page: 'account/profile', label: i18n.ts.birthday, kind: 'text', resettable: false,
		store: account('birthday'), field: { type: 'date' },
		federated: { patch: birthday => ({ birthday: orNull(birthday) }) }, applied: profileFilled,
		aliases: ['birthday birthdate age'],
	}),
	setting({
		key: 'profileLang', page: 'account/profile', label: names.profileLang, kind: 'select', resettable: false,
		store: account('lang'), applied: profileFilled,
		options: Object.entries(langmap).map(([code, { nativeName }]) => ({ value: code as keyof typeof langmap, label: nativeName })),
		aliases: [i18n.ts.language, 'language locale'],
	}),
	setting<readonly AccountField[]>({
		key: 'profileFields', page: 'account/profile', label: i18n.ts._profile.metadata, kind: 'nav', resettable: false,
		store: account('fields', []) as SettingDef['store'],
		federated: { patch: fields => ({ fields: filledFields(fields) }) },
		aliases: aliases('profileFields', i18n.ts._profile.metadataEdit, 'metadata'),
		panel: panel(() => import('@/pages/settings-hub/panels/ProfileFieldsPanel.vue')),
	}),
	setting({
		key: 'qr', page: 'account/profile', label: i18n.ts.qr, kind: 'action', store: null,
		aliases: aliases('qr', 'qrcode'),
		run: async ({ router } = {}) => {
			(router ?? (await import('@/router.js')).mainRouter).pushByPath('/qr');
		},
	}),
	setting<readonly AccountDecoration[]>({
		key: 'avatarDecoration', page: 'account/profile', label: nav.avatarDecoration, kind: 'nav', resettable: false,
		store: account('avatarDecorations', []) as SettingDef['store'],
		federated: { patch: decorationPatch, roleLimited: decorations => decorations.length > 0 },
		aliases: aliases('avatarDecoration', i18n.ts.avatarDecorations, i18n.ts.decorate, 'avatar icon decoration'),
		panel: panel(() => import('@/pages/settings-hub/panels/AvatarDecorationsPanel.vue')),
	}),
	setting<string | null>({
		key: 'followedMessage', page: 'account/profile', label: i18n.ts._profile.followedMessage, kind: 'area', resettable: false,
		store: account('followedMessage'), field: { maxLength: 256 },
		federated: { patch: followedMessage => ({ followedMessage: orNull(followedMessage) }) }, applied: profileFilled,
		aliases: ['follow message'],
	}),
	setting({
		key: 'reactionAcceptance', page: 'account/profile', label: i18n.ts.reactionAcceptance, kind: 'select',
		store: pizzax('reactionAcceptance'),
		options: [
			{ value: null, label: i18n.ts.all },
			{ value: 'likeOnlyForRemote', label: i18n.ts.likeOnlyForRemote },
			{ value: 'nonSensitiveOnly', label: i18n.ts.nonSensitiveOnly },
			{ value: 'nonSensitiveOnlyForLocalLikeOnlyForRemote', label: i18n.ts.nonSensitiveOnlyForLocalLikeOnlyForRemote },
			{ value: 'likeOnly', label: i18n.ts.likeOnly },
		],
		aliases: ['reaction'],
	}),
	setting<boolean>({
		key: 'isBot', page: 'account/profile', label: i18n.ts.flagAsBot, kind: 'switch', resettable: false,
		store: account('isBot', false) as SettingDef['store'], federated: { patch: isBot => ({ isBot }) }, applied: profileFilled,
		aliases: ['bot'],
	}),
	setting<boolean>({
		key: 'isCat', page: 'account/profile', label: names.isCat, kind: 'switch', resettable: false,
		store: account('isCat', false) as SettingDef['store'], federated: { patch: isCat => ({ isCat }) }, applied: isCatApplied,
		aliases: aliases('isCat', i18n.ts.flagAsCat, 'cat'),
	}),
];
// #endregion

// #region ログインとセキュリティ
/** 新しいパスワードを 2 回聞く。違っていれば知らせて null */
async function askNewPassword(): Promise<string | null> {
	const answers: string[] = [];
	for (const title of [i18n.ts.newPassword, i18n.ts.newPasswordRetype]) {
		const { canceled, result } = await os.inputText({ title, type: 'password', autocomplete: 'new-password' });
		if (canceled || result == null) return null;
		answers.push(result);
	}
	if (answers[0] === answers[1]) return answers[0];
	void os.alert({ type: 'error', text: i18n.ts.retypedNotMatch });
	return null;
}

async function changePassword(): Promise<void> {
	const newPassword = await askNewPassword();
	if (newPassword == null) return;
	const auth = await os.authenticateDialog();
	if (auth.canceled) return;
	// 失敗は apiWithDialog が知らせる
	await os.apiWithDialog('i/change-password', {
		currentPassword: auth.result.password,
		token: auth.result.token,
		newPassword,
	}).catch(() => {});
}

async function regenerateToken(): Promise<void> {
	const { canceled } = await os.confirm({
		type: 'warning',
		title: i18n.ts.regenerateLoginToken,
		text: i18n.ts.regenerateLoginTokenDescription,
	});
	if (canceled) return;
	const auth = await os.authenticateDialog();
	if (auth.canceled) return;
	if (!await settleAccountChanges()) return;

	const hideWaiting = os.waiting();
	// トークンが消えるので、先に控えを取り終える
	if (store.s.enablePreferencesAutoCloudBackup) await cloudBackup().catch(() => {});
	try {
		await misskeyApi('i/regenerate-token', { password: auth.result.password, token: auth.result.token });
		await signout(false);
	} catch (err) {
		hideWaiting();
		// このサーバーの API は、パスワードの誤りも内部のエラーとして返す
		alertApiError(err, copy._errors.maybeWrongPassword);
	}
}

function hasSecondFactorAndPasskey(): boolean {
	return $i?.twoFactorEnabled === true && ($i.securityKeysList?.length ?? 0) > 0;
}

// 認証アプリとパスキーは、登録の条件が互いに関わるので、1 つのパネルで扱う
const twoFactorPanel = panel(() => import('@/pages/settings-hub/panels/TwoFactorPanel.vue'));

const security: SettingDef[] = [
	setting({
		key: 'email', page: 'account/security', label: i18n.ts.emailAddress, kind: 'nav', store: null,
		aliases: ['email address'],
		panel: panel(() => import('@/pages/settings-hub/panels/EmailPanel.vue')),
	}),
	setting({
		key: 'password', page: 'account/security', label: i18n.ts.password, kind: 'action', store: null,
		aliases: [i18n.ts.changePassword, 'password'],
		run: once(changePassword),
	}),
	setting({
		key: 'twoFactor', page: 'account/security', label: i18n.ts.totp, kind: 'nav', store: null,
		aliases: aliases('twoFactor', i18n.ts['2fa'], '2fa', 'totp app'),
		panel: twoFactorPanel,
	}),
	setting({
		key: 'passkey', page: 'account/security', label: i18n.ts.securityKeyAndPasskey, kind: 'nav', store: null,
		aliases: aliases('passkey', 'security key passkey', '2fa', 'webauthn'),
		panel: twoFactorPanel,
	}),
	setting<boolean>({
		key: 'passwordless', page: 'account/security', label: i18n.ts.passwordLessLogin, kind: 'switch', resettable: false,
		store: serverStore<boolean>({
			read: () => $i?.usePasswordLessLogin ?? false,
			write: async value => {
				await misskeyApi('i/2fa/password-less', { value });
				updateCurrentAccount({ usePasswordLessLogin: value });
			},
		}),
		enabled: hasSecondFactorAndPasskey,
		aliases: ['password less key passkey login signin'],
	}),
	setting({
		key: 'signins', page: 'account/security', label: i18n.ts.signinHistory, kind: 'nav', store: null,
		aliases: aliases('signins', 'signin login history log', 'IP'),
		panel: panel(() => import('@/pages/settings-hub/panels/SigninHistoryPanel.vue')),
	}),
	setting({
		key: 'regenToken', page: 'account/security', label: i18n.ts.regenerateLoginToken, kind: 'action', store: null,
		aliases: aliases('regenToken', 'regenerate refresh reset token'),
		run: once(regenerateToken),
	}),
	setting({
		key: 'concrntSignin', page: 'account/security', label: names.concrntSignin, kind: 'nav', store: null, origin: 'hataskey',
		when: canUseConcrntSignin,
		aliases: ['concrnt concurrent login signin'],
		panel: panel(() => import('@/pages/settings-hub/panels/ConcrntSigninPanel.vue')),
	}),
];
// #endregion

// #region アカウントの管理
async function logout(title: string, leave: () => Promise<void>): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', title, text: i18n.ts.logoutWillClearClientData });
	if (!canceled && await settleAccountChanges()) await leave();
}

async function closeAccount(): Promise<void> {
	const { canceled } = await os.confirm({
		type: 'warning',
		text: [i18n.ts.deleteAccountConfirm, i18n.ts._accountDelete.mayTakeTime, i18n.ts._accountDelete.sendEmail].join('\n\n'),
		hatakyuAsset: 'bowDeep',
	});
	if (canceled) return;
	const auth = await os.authenticateDialog();
	if (auth.canceled) return;
	try {
		await os.apiWithDialog('i/delete-account', { password: auth.result.password, token: auth.result.token });
	} catch {
		// 失敗は apiWithDialog が知らせる
		return;
	}
	// 残っていると、ログアウトのときにブラウザーが離れてよいかを聞く
	staged.discard();
	await os.alert({ title: i18n.ts._accountDelete.started, hatakyuAsset: 'loadingWait' });
	await signout();
}

const manage: SettingDef[] = [
	setting({
		key: 'accounts', page: 'account/manage', label: nav.accountSwitch, kind: 'nav', store: null,
		aliases: aliases('accounts', i18n.ts.addAccount, 'accounts'),
		panel: panel(() => import('@/pages/settings-hub/panels/AccountsPanel.vue')),
	}),
	setting({
		key: 'accountStats', page: 'account/manage', label: nav.accountStats, kind: 'nav', store: null,
		aliases: aliases('accountStats', i18n.ts.statistics),
		panel: panel(() => import('@/pages/settings-hub/panels/AccountStatsPanel.vue')),
	}),
	setting({
		key: 'accountInfo', page: 'account/manage', label: names.accountInfo, kind: 'nav', store: null,
		aliases: aliases('accountInfo', i18n.ts.rolesAssignedToMe, i18n.ts._role.policies, 'account info', 'role policy', 'roles'),
		panel: panel(() => import('@/pages/settings-hub/panels/AccountInfoPanel.vue')),
	}),
	setting({
		key: 'migrateIn', page: 'account/manage', label: i18n.ts._accountMigration.moveFrom, kind: 'nav', store: null,
		aliases: aliases('migrateIn', i18n.ts.accountMigration, 'account move migration'),
		panel: panel(() => import('@/pages/settings-hub/panels/MigrateInPanel.vue')),
	}),
	setting({
		key: 'migrateOut', page: 'account/manage', label: i18n.ts._accountMigration.moveTo, kind: 'nav', store: null,
		aliases: aliases('migrateOut', i18n.ts.accountMigration, 'account move migration'),
		panel: panel(() => import('@/pages/settings-hub/panels/MigrateOutPanel.vue')),
	}),
	setting({
		key: 'logout', page: 'account/manage', label: i18n.ts.logout, kind: 'action', store: null,
		aliases: ['logout signout'],
		run: once(() => logout(i18n.ts.logoutConfirm, () => signout())),
	}),
	setting({
		key: 'logoutAll', page: 'account/manage', label: i18n.ts.logoutAll, kind: 'action', store: null,
		aliases: aliases('logoutAll', 'logout signout all'),
		run: once(() => logout(i18n.ts.logoutAllConfirm, () => signoutAll())),
	}),
	setting({
		key: 'closeAccount', page: 'account/manage', label: names.closeAccount, kind: 'action', store: null,
		enabled: () => $i?.isDeleted !== true,
		aliases: aliases('closeAccount', i18n.ts.closeAccount, i18n.ts._accountDelete.accountDelete, 'account close delete'),
		run: once(closeAccount),
	}),
];
// #endregion

const hata: SettingDef[] = [
	setting({
		key: 'noteCharm', page: 'account/hata', label: names.noteCharm, kind: 'nav', store: null, origin: 'hataskey',
		when: () => $i?.policies.canUseNoteCharm === true,
		aliases: aliases('noteCharm', 'note charm character'),
		panel: panel(() => import('@/pages/settings-hub/panels/NoteCharmPanel.vue')),
	}),
	setting({
		key: 'badgeUtageOk', page: 'account/hata', label: names.badgeUtageOk, kind: 'switch', resettable: false, origin: 'hataskey',
		store: account('showUtageSuccessCount', true),
		aliases: aliases('badges', i18n.ts.showUtageSuccessCount, 'badge utage success'),
	}),
	setting({
		key: 'badgeUtageNg', page: 'account/hata', label: names.badgeUtageNg, kind: 'switch', resettable: false, origin: 'hataskey',
		store: account('showUtageInterruptionCount', true),
		aliases: aliases('badges', i18n.ts.showUtageInterruptionCount, 'badge utage interruption'),
	}),
	setting({
		key: 'badgeFlower', page: 'account/hata', label: names.badgeFlower, kind: 'switch', resettable: false, origin: 'hataskey',
		store: account('showHataskFlowerCount', true),
		aliases: aliases('badges', i18n.ts.showHataskFlowerCount, 'badge hatask flower'),
	}),
];

export const accountDefs: readonly SettingDef[] = [...profile, ...security, ...manage, ...hata];
