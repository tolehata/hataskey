/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { alertApiError } from './alert-api-error.js';
import { settleBeforeReload } from './settle-staged.js';
import type { PreferencesProfile } from '@/preferences/manager.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { replaceStoredProfile, toPortableProfile } from '@/preferences/device-only.js';
import { cloudBackup, deleteCloudBackup, restoreFromCloudBackup, shouldSuggestRestoreBackup } from '@/preferences/utility.js';
import { unisonReload } from '@/utility/unison-reload.js';

// 設定のプロファイルの操作。preferences/utility.ts の同じ物は、確認なしで置き換えて全部のタブを読み込み直すので、新しい画面では確認を足して使う

const copy = i18n.ts._hata._settingsHub._data._profile;

/** 名前があるか（自動バックアップの控えの名前になる） */
export function hasProfileName(): boolean {
	return prefer.profile.name != null && prefer.profile.name.trim() !== '';
}

/** プロファイル名を聞いて付ける。付けたら true */
export async function askProfileName(): Promise<boolean> {
	const { canceled, result: name } = await os.inputText({
		title: i18n.ts._preferencesProfile.profileName,
		text: i18n.ts._preferencesProfile.profileNameDescription + '\n' + i18n.ts._preferencesProfile.profileNameDescription2,
		placeholder: prefer.profile.name || null,
		default: prefer.profile.name || null,
	});
	if (canceled || name == null || name.trim() === '') return false;
	prefer.renameProfile(name);
	return true;
}

/** 名前が無ければ聞く。名前が決まっていれば true。決まらなければ、名前が要ると知らせる */
export async function ensureProfileName(): Promise<boolean> {
	if (hasProfileName()) return true;
	await askProfileName();
	if (hasProfileName()) return true;
	void os.alert({ type: 'warning', title: i18n.ts._preferencesBackup.youNeedToNameYourProfileToEnableAutoBackup });
	return false;
}

/** 今すぐ、クラウドに控えを取る */
export async function backupNow(): Promise<void> {
	if (!await ensureProfileName()) return;
	try {
		await cloudBackup();
		os.success();
	} catch (err) {
		alertApiError(err);
	}
}

/** プロファイルをファイルに書き出す。外部アカウントの token などは入れない */
export function exportProfileFile(): void {
	const profile = toPortableProfile(prefer.profile);
	const blob = new Blob([JSON.stringify(profile)], { type: 'text/plain' });
	const link = window.document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = `${profile.name || profile.id}.hataskeypreferences`;
	link.click();
}

/** 置き換える前に確かめて、ためた変更を片付ける。進めてよければ true */
async function confirmReplace(text: string): Promise<boolean> {
	const { canceled } = await os.confirm({ type: 'warning', text });
	if (canceled) return false;
	return await settleBeforeReload();
}

/** クラウドの控えから復元する。確認してから、ためた変更を片付けて、今の復元に渡す */
export async function restoreFromCloud(): Promise<void> {
	if (!await confirmReplace(copy.restoreConfirm)) return;
	await restoreFromCloudBackup();
}

function pickProfileFile(): Promise<string | null> {
	return new Promise(resolve => {
		const input = window.document.createElement('input');
		input.type = 'file';
		input.accept = '.hataskeypreferences,.cherrypickpreferences,.misskeypreferences';
		input.onchange = () => {
			const file = input.files?.[0];
			if (file == null) resolve(null);
			else file.text().then(resolve, () => resolve(null));
		};
		input.oncancel = () => resolve(null);
		input.click();
	});
}

/** preferences がオブジェクトで、値がどれも配列のものだけを、プロファイルとみなす */
export function isProfileShape(value: unknown): value is PreferencesProfile {
	if (value == null || typeof value !== 'object' || Array.isArray(value)) return false;
	const preferences = (value as { preferences?: unknown }).preferences;
	if (preferences == null || typeof preferences !== 'object' || Array.isArray(preferences)) return false;
	return Object.values(preferences).every(Array.isArray);
}

/** ファイルから読み込む。確認してから、ためた変更を片付け、ファイルを選んで置き換える */
export async function importProfileFile(): Promise<void> {
	if (!await confirmReplace(`${copy.importConfirm}\n\n${i18n.ts._hata._externalAccount.notInBackup}`)) return;
	const text = await pickProfileFile();
	if (text == null) return;
	let profile: PreferencesProfile;
	try {
		profile = JSON.parse(text) as PreferencesProfile;
		if (!isProfileShape(profile)) throw new Error('Not a profile');
	} catch {
		void os.alert({ type: 'error', text: copy.importInvalid });
		return;
	}
	replaceStoredProfile(profile);
	miLocalStorage.setItem('hidePreferencesRestoreSuggestion', 'true');
	shouldSuggestRestoreBackup.value = false;
	unisonReload();
}

/** クラウドの控えを消す。確認してから消し、消したら true */
export async function removeCloudBackup(name: string): Promise<boolean> {
	const { canceled } = await os.confirm({ type: 'warning', text: i18n.tsx._hata._settingsHub._data._profile.deleteConfirm({ name }) });
	if (canceled) return false;
	await deleteCloudBackup(name);
	return true;
}
