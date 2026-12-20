/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineAsyncComponent, shallowRef } from 'vue';
import { alertApiError } from '../alert-api-error.js';
import { loadDriveSummary, requestedJobs } from '../drive-summary.js';
import { backupNow, ensureProfileName } from '../profile-actions.js';
import { account, pizzax } from '../server-stores.js';
import { settleBeforeReload } from '../settle-staged.js';
import { pref } from '../stores.js';
import { prefSync } from '../pref-sync.js';
import { once, panel, setting, words } from './define.js';
import type { SettingDef, SettingRunContext, SettingStore } from '../types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { cloudBackup } from '@/preferences/utility.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { selectDriveFolder, selectFile } from '@/utility/drive.js';
import { hideAllTips, resetAllTips } from '@/tips.js';

// 「ドライブとデータ」の項目。ページの中の並びと絵は pages/data.ts

const copy = i18n.ts._hata._settingsHub._data;
const names = copy._items;
const aliases = copy._aliases;
const exportCopy = copy._export;
const exportTsx = i18n.tsx._hata._settingsHub._data._export;

const drivePage = 'data/drive';
const backupPage = 'data/backup';
const exportPage = 'data/export';
const cachePage = 'data/cache';

/** ロールで、メディアを必ずセンシティブにする設定か */
export function alwaysSensitiveForced(): boolean {
	return $i?.policies.alwaysMarkNsfw === true;
}

const watermarkAvailable = (): boolean => $i?.policies.watermarkAvailable === true;

/** ロールで強いられているときは、保存した値に関わらずオンに見せる */
function forcedOn(inner: SettingStore<boolean>): SettingStore<boolean> {
	return { ...inner, get: () => alwaysSensitiveForced() || inner.get() };
}

const compression: { value: 0 | 1 | 2 | 3; label: string }[] = [
	{ value: 0, label: i18n.ts.none },
	{ value: 1, label: i18n.ts.low },
	{ value: 2, label: i18n.ts.medium },
	{ value: 3, label: i18n.ts.high },
];

// #region ドライブ
async function chooseUploadFolder({ changer }: SettingRunContext = {}): Promise<void> {
	const [folder] = await selectDriveFolder(null);
	const def = settingOf('uploadFolder');
	const id = folder?.id ?? null;
	if (changer != null) await changer.change(def, id);
	else await def.store!.set(id);
	await loadDriveSummary();
}

const driveDefs: SettingDef[] = [
	setting({
		key: 'driveUsage', page: drivePage, label: i18n.ts.usageAmount, kind: 'nav', store: null,
		aliases: words(aliases.drive, 'drive storage capacity usage'),
		panel: panel(() => import('@/pages/settings-hub/panels/DriveUsagePanel.vue')),
	}),
	setting({
		key: 'driveClean', page: drivePage, label: i18n.ts.drivecleaner, kind: 'nav', store: null,
		aliases: words(aliases.clean, 'drive cleaner large files'),
		panel: panel(() => import('@/pages/settings-hub/panels/DriveCleanerPanel.vue')),
	}),
	setting<string | null>({
		// フォルダーを選ぶ窓を開く。窓を閉じても答えが返らないので、once で包まない
		key: 'uploadFolder', page: drivePage, label: names.uploadFolder, kind: 'action', store: pref('uploadFolder'),
		aliases: words(aliases.uploadFolder, 'upload folder destination'),
		run: chooseUploadFolder,
	}),
	setting({
		key: 'keepFilename', page: drivePage, label: i18n.ts.keepOriginalFilename, kind: 'switch',
		store: pref('keepOriginalFilename'),
		aliases: words(aliases.keepFilename, 'keep original filename'),
	}),
	setting({
		// ロールで強いられている人は、オンのまま変えられない
		key: 'alwaysSensitive', page: drivePage, label: i18n.ts.alwaysMarkSensitive, kind: 'switch',
		store: forcedOn(account('alwaysMarkNsfw')),
		locked: value => alwaysSensitiveForced() && value !== true ? copy._reason.role : null,
		enabled: () => !alwaysSensitiveForced(),
		reason: () => alwaysSensitiveForced() ? copy._reason.role : null,
		aliases: words(aliases.sensitive, 'always mark nsfw sensitive media'),
	}),
	setting({
		key: 'autoSensitive', page: drivePage, label: i18n.ts.enableAutoSensitive, kind: 'switch',
		store: account('autoSensitive'),
		aliases: words(aliases.sensitive, 'auto nsfw sensitive detect'),
	}),
	setting({
		key: 'imgQ', page: drivePage, label: names.imgQ, kind: 'segment',
		store: pref('defaultImageCompressionLevel'), options: compression,
		aliases: words(aliases.compress, 'image compression quality'),
	}),
	setting({
		key: 'movQ', page: drivePage, label: names.movQ, kind: 'segment',
		store: pref('defaultVideoCompressionLevel'), options: compression,
		aliases: words(aliases.compress, 'video compression quality'),
	}),
	setting({
		// 追加・編集・削除はパネルの中で、初期値に戻す（すべて消す）は出さない
		key: 'watermark', page: drivePage, label: i18n.ts.watermark, kind: 'nav', resettable: false,
		store: pref('watermarkPresets'), when: watermarkAvailable,
		aliases: words(aliases.watermark, 'watermark credit preset'),
		panel: panel(() => import('@/pages/settings-hub/panels/WatermarkPanel.vue')),
	}),
	setting<string | null>({
		key: 'watermarkDefault', page: drivePage, label: names.watermarkDefault, kind: 'select',
		store: pref('defaultWatermarkPresetId'), when: watermarkAvailable,
		get options() {
			return [
				{ value: null, label: i18n.ts.none },
				...prefer.r.watermarkPresets.value.map(preset => ({ value: preset.id, label: preset.name === '' ? `(${i18n.ts.noName})` : preset.name })),
			];
		},
		aliases: words(aliases.watermark, 'default watermark preset'),
	}),
];

const watermarkSync = prefSync('watermarkPresets');
// #endregion

// #region バックアップ
/** 自動バックアップをオンにしたら、すぐに 1 回取る。失敗は知らせる（オンのままにして、次の定期の控えを待つ） */
const autoBackupInner = pizzax('enablePreferencesAutoCloudBackup');
const autoBackupStore: SettingStore<boolean> = {
	...autoBackupInner,
	set: async on => {
		await autoBackupInner.set(on);
		if (on) cloudBackup().catch(alertApiError);
	},
	reset: () => autoBackupStore.set(autoBackupInner.initial()),
};

async function openTransfer(): Promise<void> {
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkHataSettingsTransfer.vue')), {}, { closed: () => dispose() });
}

const backupDefs: SettingDef[] = [
	setting({
		// 名前が無ければ先に聞き、付かなければオンにしない
		key: 'autoBackup', page: backupPage, label: i18n.ts._preferencesBackup.autoBackup, kind: 'switch',
		store: autoBackupStore,
		confirm: async on => !on || await ensureProfileName(),
		aliases: words(aliases.backup, 'auto backup cloud'),
	}),
	setting({
		key: 'profileNow', page: backupPage, label: names.profileNow, kind: 'nav', store: null,
		aliases: words(aliases.profile, 'preferences profile rename export restore import'),
		panel: panel(() => import('@/pages/settings-hub/panels/ProfilePanel.vue')),
	}),
	setting({
		key: 'profilesList', page: backupPage, label: names.profilesList, kind: 'nav', store: null,
		aliases: words(aliases.profile, 'preferences profiles saved backups'),
		panel: panel(() => import('@/pages/settings-hub/panels/ProfilesPanel.vue')),
	}),
	setting({
		key: 'cloudBackup', page: backupPage, label: names.cloudBackup, kind: 'action', store: null,
		aliases: words(aliases.backup, 'backup now cloud force'),
		run: once(backupNow),
	}),
	setting({
		key: 'hataTransfer', page: backupPage, label: names.hataTransfer, kind: 'action', store: null, origin: 'hataskey',
		aliases: words(aliases.transfer, 'hataskey settings export import'),
		run: openTransfer,
	}),
	setting<boolean>({
		// 同期するのはプリセットだけ（使うウォーターマークは同期しない）。持ち主は「ドライブ」
		key: 'watermarkSync', page: drivePage, label: names.watermarkSync, kind: 'switch', resettable: false,
		...watermarkSync, when: watermarkAvailable,
		aliases: words(aliases.watermark, i18n.ts.syncBetweenDevices, 'sync watermark preset devices'),
	}),
];
// #endregion

// #region アカウントデータ
/** 保存しない値。書き出し・読み込みの前に聞くスイッチで、画面を開き直すと戻る */
function memoryStore(initial: () => boolean): SettingStore<boolean> {
	const value = shallowRef<boolean | null>(null);
	return {
		get: () => value.value ?? initial(),
		set: async next => { value.value = next; },
		reset: async () => { value.value = null; },
		initial,
		snapshot: () => {
			const before = value.value;
			return async () => { value.value = before; };
		},
		prefKeys: [],
	};
}

const requestedLabel = (key: string): string | null => requestedJobs.has(key) ? exportCopy.requested : null;

/** 書き出しか読み込みを頼む。頼めたら、この画面では押せなくする。失敗はサーバーの文で知らせる */
async function request(key: string, send: () => Promise<unknown>, done: string): Promise<boolean> {
	try {
		await send();
	} catch (err) {
		alertApiError(err);
		return false;
	}
	requestedJobs.add(key);
	void os.alert({ type: 'info', text: done });
	return true;
}

type ExportDef = { key: string; name: string; send: (options: Record<string, boolean>) => Promise<unknown> };

const exportList: ExportDef[] = [
	{ key: 'expNotes', name: i18n.ts._exportOrImport.allNotes, send: () => misskeyApi('i/export-notes', {}) },
	{ key: 'expFav', name: i18n.ts._exportOrImport.favoritedNotes, send: () => misskeyApi('i/export-favorites', {}) },
	{ key: 'expClip', name: i18n.ts._exportOrImport.clips, send: () => misskeyApi('i/export-clips', {}) },
	{ key: 'expFollow', name: i18n.ts._exportOrImport.followingList, send: ({ excludeMuting, excludeInactive }) => misskeyApi('i/export-following', { excludeMuting, excludeInactive }) },
	{ key: 'expList', name: i18n.ts._exportOrImport.userLists, send: () => misskeyApi('i/export-user-lists', {}) },
	{ key: 'expMute', name: i18n.ts._exportOrImport.muteList, send: () => misskeyApi('i/export-mute', {}) },
	{ key: 'expBlock', name: i18n.ts._exportOrImport.blockingList, send: () => misskeyApi('i/export-blocking', {}) },
	{ key: 'expAnt', name: i18n.ts.antennas, send: () => misskeyApi('i/export-antennas', {}) },
];

const expNoMute = memoryStore(() => false);
const expNoIdle = memoryStore(() => false);
const impReplies = memoryStore(() => prefer.s.defaultFollowWithReplies);

async function runExport({ key, name, send }: ExportDef): Promise<void> {
	const options: Record<string, boolean> = {};
	if (key === 'expFollow') {
		// ミュートや使われていない相手を、書き出しから外すかを、書き出す前に聞く
		const { canceled, result } = await os.form(exportTsx.exportOf({ name }), {
			excludeMuting: { type: 'boolean', label: i18n.ts._exportOrImport.excludeMutingUsers, default: expNoMute.get() },
			excludeInactive: { type: 'boolean', label: i18n.ts._exportOrImport.excludeInactiveUsers, default: expNoIdle.get() },
		});
		if (canceled) return;
		await expNoMute.set(result.excludeMuting);
		await expNoIdle.set(result.excludeInactive);
		Object.assign(options, { excludeMuting: result.excludeMuting, excludeInactive: result.excludeInactive });
	}
	await request(key, () => send(options), i18n.ts.exportRequested);
}

type ImportDef = {
	key: string;
	name: string;
	policy: 'canImportFollowing' | 'canImportUserLists' | 'canImportMuting' | 'canImportBlocking' | 'canImportAntennas';
	/** ほかのサーバーへも送られる（フォローの申請・ブロック） */
	federated?: true;
	send: (fileId: string, options: { withReplies: boolean }) => Promise<unknown>;
};

const importList: ImportDef[] = [
	{ key: 'impFollow', name: i18n.ts._exportOrImport.followingList, policy: 'canImportFollowing', federated: true, send: (fileId, { withReplies }) => misskeyApi('i/import-following', { fileId, withReplies }) },
	{ key: 'impList', name: i18n.ts._exportOrImport.userLists, policy: 'canImportUserLists', send: fileId => misskeyApi('i/import-user-lists', { fileId }) },
	{
		key: 'impMute', name: i18n.ts._exportOrImport.muteList, policy: 'canImportMuting',
		send: async fileId => {
			await misskeyApi('i/import-muting', { fileId });
			// 応答は、取り込みを頼んだ時点。相手の解決を含む処理が終わるまで、段階的に取り直す
			const { refreshMutedUsers } = await import('@/utility/muted-users.js');
			refreshMutedUsers([3000, 10_000, 30_000, 60_000, 120_000, 300_000]);
		},
	},
	{ key: 'impBlock', name: i18n.ts._exportOrImport.blockingList, policy: 'canImportBlocking', federated: true, send: fileId => misskeyApi('i/import-blocking', { fileId }) },
	{ key: 'impAnt', name: i18n.ts.antennas, policy: 'canImportAntennas', send: fileId => misskeyApi('i/import-antennas', { fileId }) },
];

async function runImport({ key, name, federated, send }: ImportDef, { anchor }: SettingRunContext = {}): Promise<void> {
	let withReplies = false;
	if (key === 'impFollow') {
		const { canceled, result } = await os.form(exportTsx.importOf({ name }), {
			withReplies: { type: 'boolean', label: i18n.ts._exportOrImport.withReplies, default: impReplies.get() },
		});
		if (canceled) return;
		withReplies = result.withReplies;
		await impReplies.set(withReplies);
	}
	const text = [exportTsx.importConfirm({ name }), federated ? exportCopy.importFederated : null].filter(Boolean).join('\n');
	const { canceled } = await os.confirm({ type: 'warning', text });
	if (canceled) return;
	// ファイル選びをやめると答えが返らないので、ここまでは once で包まない。送る所だけ二重にしない
	const file = await selectFile({ anchorElement: anchor ?? null, multiple: false });
	if (sendingImports.has(key)) return;
	sendingImports.add(key);
	try {
		await request(key, () => send(file.id, { withReplies }), i18n.ts.importRequested);
	} finally {
		sendingImports.delete(key);
	}
}

/** ファイルが決まって、送っている間の読み込み */
const sendingImports = new Set<string>();

const canImport = (policy: ImportDef['policy']) => (): boolean => $i != null && !$i.movedTo && $i.policies[policy] === true;

const exportDefs: SettingDef[] = [
	...exportList.map(item => setting({
		key: item.key, page: exportPage, label: exportTsx.exportOf({ name: item.name }), kind: 'action', store: null,
		enabled: () => !requestedJobs.has(item.key), reason: () => requestedLabel(item.key),
		aliases: words(aliases.export, item.name, 'export archive'),
		run: once(() => runExport(item)),
	})),
	...importList.map(item => setting({
		key: item.key, page: exportPage, label: exportTsx.importOf({ name: item.name }), kind: 'action', store: null,
		when: canImport(item.policy),
		enabled: () => !requestedJobs.has(item.key), reason: () => requestedLabel(item.key),
		aliases: words(aliases.import, item.name, 'import'),
		run: context => runImport(item, context),
	})),
	// 保存しない 3 つ。書き出し・読み込みの前に聞く（ページには行が無い）
	setting<boolean>({
		key: 'impReplies', page: exportPage, label: i18n.ts._exportOrImport.withReplies, kind: 'switch', resettable: false,
		store: impReplies, aliases: words(aliases.import, 'import follow replies'),
	}),
	setting<boolean>({
		key: 'expNoMute', page: exportPage, label: i18n.ts._exportOrImport.excludeMutingUsers, kind: 'switch', resettable: false,
		store: expNoMute, aliases: words(aliases.export, 'export follow exclude muting'),
	}),
	setting<boolean>({
		key: 'expNoIdle', page: exportPage, label: i18n.ts._exportOrImport.excludeInactiveUsers, kind: 'switch', resettable: false,
		store: expNoIdle, aliases: words(aliases.export, 'export follow exclude inactive'),
	}),
];
// #endregion

// #region キャッシュと初期化
/** キャッシュを消して、全部のタブを読み込み直す。設定と下書きは残る */
async function clearAllCache(): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', text: copy._cache.clearConfirm });
	if (canceled) return;
	if (!await settleBeforeReload()) return;
	const { clearCache } = await import('@/utility/clear-cache.js');
	await clearCache();
}

const cacheDefs: SettingDef[] = [
	setting({
		key: 'clearCache', page: cachePage, label: i18n.ts.clearCache, kind: 'action', store: null,
		aliases: words(aliases.cache, 'clear cache reload'),
		run: once(clearAllCache),
	}),
	setting({
		key: 'tips', page: cachePage, label: i18n.ts.redisplayAllTips, kind: 'action', store: null,
		aliases: words(aliases.tips, 'tips redisplay show'),
		run: async () => {
			resetAllTips();
			os.success();
		},
	}),
	setting({
		key: 'tipsOff', page: cachePage, label: i18n.ts.hideAllTips, kind: 'action', store: null,
		aliases: words(aliases.tips, 'tips hide'),
		run: async () => {
			hideAllTips();
			os.success();
		},
	}),
	setting({
		key: 'readChats', page: cachePage, label: names.readChats, kind: 'action', store: null,
		when: () => $i?.policies.chatAvailability !== 'unavailable',
		aliases: words(aliases.chat, 'chat read all messages'),
		// 失敗は、apiWithDialog が知らせる
		run: once(async () => { await os.apiWithDialog('chat/read-all', {}).catch(() => {}); }),
	}),
];
// #endregion

export const dataDefs: readonly SettingDef[] = [...driveDefs, ...backupDefs, ...exportDefs, ...cacheDefs];

const dataByKey = new Map(dataDefs.map(def => [def.key, def]));

function settingOf(key: string): SettingDef {
	return dataByKey.get(key)!;
}
