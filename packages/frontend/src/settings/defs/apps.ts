/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
	activeMascotCharacter, hataskExportReminderStore, hataskValue, mascotAtStore, mascotBackStore, mascotBirthdayStore, mascotDecoAtStore, mascotDimColorStore,
	mascotDimStore, mascotEyeAtStore, mascotFaceStore, mascotFrequencyStore, mascotHataskStore, mascotLineColorStore, mascotLineStore, mascotMaxStore,
	mascotMinStore, mascotNameStore, mascotRandomStore, mascotServer, mascotUnreadStore, quakePollStore, quakePrefStore,
} from '../notify-stores.js';
import { singleColor } from '../stores.js';
import { isStoreReady } from '../async-store.js';
import type { Component } from 'vue';
import { panel, setting, words } from './define.js';
import type { SettingDef, SettingRunContext, SettingStore } from '../types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { getHataskDeviceTimeZone, getHataskMoodReminderTimeZone } from '@/utility/hatask-mood-reminder.js';
import { HATASK_HOME_CARDS } from '@/utility/hatask-home-layout.js';
import { PREFECTURES } from '@/utility/earthquake.js';
import { canAccessHatagoesFeed } from '@/utility/hatagoes-screens.js';

// 「Hataskeyアプリ」の項目（Hatask・Hatady・HataFeed・地震情報と天気・マスコット）。ページの並びは pages/apps.ts

/** HataFeed を使えるか（管理者・モデレーターと、ロールで許された人。HataGoes・サーバーと同じ） */
export const canUseHataFeed = (): boolean => canAccessHatagoesFeed($i);
/** ロールでマスコットを使えるか */
export const canUseMascot = (): boolean => $i?.policies.canUseMascot === true;
/** マスコットを使えて、同意していないと分かっていない間。通知のページではマスコットのデータを読まないので、出しておく */
export const mascotNotRefused = (): boolean => canUseMascot() && mascotServer.value?.consented !== false;

const copy = i18n.ts._hata._settingsHub._apps;
const items = copy._items;
const aliases = copy._aliases;
const goesCopy = i18n.ts._hata._hatask._goesSettings;

// #region Hatask。値は registry の ['client','hatask'] の settings（「通知とサウンド › Hataskey」と同じ保存先）
const hataskPage = 'apps/hatask';

/** 週の始まり。Hatask と同じく、日曜のほかは月曜として読む */
function weekStore(): SettingStore<'mon' | 'sun'> {
	const inner = hataskValue<unknown>('weekStart', 'mon');
	const self: SettingStore<'mon' | 'sun'> = {
		...inner,
		get: () => inner.get() === 'sun' ? 'sun' : 'mon',
		set: value => inner.set(value),
		reset: () => self.set('mon'),
		initial: () => 'mon',
	};
	return self;
}

const zoneStore = hataskValue<unknown>('moodRemindTimeZone', undefined);
/** 保存した時刻の基準。壊れた値や、まだ無いときは Hatask と同じ既定 */
export const savedHataskZone = (): string => getHataskMoodReminderTimeZone({ moodRemindTimeZone: zoneStore.get() });

const hataskDefs: SettingDef[] = [
	setting({
		key: 'hgHome', page: hataskPage, label: items.hgHome, kind: 'nav', store: null, origin: 'hataskey',
		aliases: [...words(aliases.hatask, 'hatagoes home card widget column dark'), goesCopy.home, goesCopy.widgets, goesCopy.columnsShow, ...HATASK_HOME_CARDS.map(card => card.label)],
		panel: panel(() => import('@/pages/settings-hub/panels/HatagoesHomePanel.vue')),
	}),
	setting({
		key: 'hgPlus', page: hataskPage, label: items.hgPlus, kind: 'nav', store: null, origin: 'hataskey',
		aliases: [...words(aliases.hatask, 'hatagoes plus menu app pins shortcut'), goesCopy.editPlusMenu],
		panel: panel(() => import('@/pages/settings-hub/panels/HatagoesPinsPanel.vue')),
	}),
	setting({
		key: 'hgNav', page: hataskPage, label: items.hgNav, kind: 'nav', store: null, origin: 'hataskey',
		aliases: [...words(aliases.hatask, 'hatagoes navigation pins tab bar'), i18n.ts._hata._hatask._shell.appsShownNavigation, i18n.ts._hata._hatask._shell.appsShownHataskNavigation],
		panel: panel(() => import('@/pages/settings-hub/panels/HatagoesNavPanel.vue')),
	}),
	setting<'mon' | 'sun'>({
		key: 'week', page: hataskPage, label: items.week, kind: 'segment', origin: 'hataskey',
		store: weekStore(),
		options: [{ value: 'mon', label: copy._week.mon }, { value: 'sun', label: copy._week.sun }],
		aliases: words(aliases.hatask, 'hatask week start monday sunday'),
	}),
	setting<boolean>({
		key: 'moodReview', page: hataskPage, label: items.moodReview, kind: 'switch', origin: 'hataskey',
		store: hataskValue('moodReviewAfterSave', true),
		aliases: words(aliases.hatask, 'hatask mood review'),
	}),
	setting<boolean>({
		key: 'moodAvg', page: hataskPage, label: items.moodAvg, kind: 'switch', origin: 'hataskey',
		store: hataskValue('showMoodScores', true),
		aliases: words(aliases.hatask, 'hatask mood score average trend'),
	}),
	setting<boolean>({
		key: 'htAnim', page: hataskPage, label: items.htAnim, kind: 'switch', origin: 'hataskey',
		store: hataskValue('animations', true),
		aliases: words(aliases.hatask, 'hatask animation motion'),
	}),
	setting({
		key: 'htTz', page: hataskPage, label: items.htTz, kind: 'action', store: null, origin: 'hataskey',
		// 読み込むまでと、保存した地域が端末の地域と同じときは出さない（Hatask の設定と同じ）
		when: () => isStoreReady(zoneStore) && savedHataskZone() !== getHataskDeviceTimeZone(),
		aliases: words(aliases.hatask, 'hatask time zone reminder device'),
		run: () => zoneStore.set(getHataskDeviceTimeZone()),
	}),
	setting({
		key: 'htExport', page: hataskPage, label: items.htExport, kind: 'nav', store: null, origin: 'hataskey',
		aliases: words(aliases.hatask, 'hatask export import backup json'),
		panel: panel(() => import('@/pages/settings-hub/panels/HataskDataPanel.vue')),
	}),
	setting<boolean>({
		key: 'htExportRemind', page: hataskPage, label: items.htExportRemind, kind: 'switch', origin: 'hataskey',
		store: hataskExportReminderStore,
		aliases: words(aliases.hatask, 'hatask export reminder backup'),
	}),
];
// #endregion

// 地震情報と天気。どちらもこの端末だけに残す（地震ビューアの設定と同じ）
const quakeCopy = copy._quake;
const quakeDefs: SettingDef[] = [
	setting<string>({
		key: 'eqPref', page: 'apps/quake', label: quakeCopy.pref, kind: 'select', origin: 'hataskey',
		store: quakePrefStore,
		// 都道府県の名前は固有名なので、どの言語でもこの字のまま出す
		options: [{ value: '', label: i18n.ts.notSet }, ...PREFECTURES.map(name => ({ value: name, label: name }))],
		aliases: words(aliases.quake, 'earthquake prefecture residence home'),
	}),
	setting<number>({
		key: 'eqPoll', page: 'apps/quake', label: quakeCopy.poll, kind: 'segment', origin: 'hataskey',
		store: quakePollStore,
		options: [
			{ value: 10, label: quakeCopy._poll.s10 },
			{ value: 30, label: quakeCopy._poll.s30 },
			{ value: 60, label: quakeCopy._poll.m1 },
			{ value: 300, label: quakeCopy._poll.m5 },
			{ value: 600, label: quakeCopy._poll.m10 },
		],
		aliases: words(aliases.quake, 'earthquake interval refresh polling'),
	}),
];

// マスコット。表示の設定は、マスコットの設定の画面と同じ鍵に書く。同意するまでは、行の代わりに「マスコットを開く」を出す（同意の画面がある）
const mascotCopy = i18n.ts._hata._mascotSettings;
const msCopy = copy._mascot;
const mascotPage = 'apps/mascot';
const mascotReady = (): boolean => canUseMascot() && mascotServer.value?.consented === true;
const devices = [{ value: 'pc', label: copy.pc }, { value: 'sp', label: i18n.ts.smartphone }];
const seconds = mascotCopy.seconds;
const mascotAliases = (en: string) => words(aliases.mascot, en);

/** 表示の設定のスイッチ・数の行 */
function mascotRow<T>(key: string, label: string, store: SettingStore<T>, rest: Partial<SettingDef<T>> & { kind: SettingDef['kind'] }, en: string): SettingDef {
	return setting<T>({ key, page: mascotPage, label, origin: 'hataskey', store, when: mascotReady, aliases: mascotAliases(en), ...rest });
}

// 札（chips）の選択肢の値は、並びの 1 つずつ（hgHome の小物と同じ）
const mascotDefs: SettingDef[] = [
	mascotRow<any>('msAt', msCopy.at, mascotAtStore, { kind: 'chips', options: devices }, 'mascot floating device show'),
	mascotRow<any>('msEyeAt', msCopy.eyeAt, mascotEyeAtStore, { kind: 'chips', options: devices }, 'mascot eye follow pointer tap'),
	// 投稿フォームの装飾は、使っているキャラクターに装飾があるときだけ
	mascotRow<any>('msDecoAt', msCopy.decoAt, mascotDecoAtStore, { kind: 'chips', options: devices, when: () => mascotReady() && activeMascotCharacter()?.postFormDeco != null }, 'mascot post form decoration'),
	mascotRow('msName', msCopy.name, mascotNameStore, { kind: 'switch' }, 'mascot name show'),
	mascotRow<string>('msFreq', msCopy.freq, mascotFrequencyStore, {
		kind: 'segment',
		options: [
			{ value: 'often', label: mascotCopy.frequent },
			{ value: 'normal', label: mascotCopy.standard },
			{ value: 'rare', label: mascotCopy.subtle },
			{ value: 'custom', label: i18n.ts.custom },
		],
	}, 'mascot phrase frequency interval idle'),
	mascotRow('msMin', msCopy.min, mascotMinStore, { kind: 'text', field: { type: 'number', unit: seconds }, range: { min: 5, max: 1800, step: 1 } }, 'mascot phrase interval minimum'),
	mascotRow('msMax', msCopy.max, mascotMaxStore, { kind: 'text', field: { type: 'number', unit: seconds }, range: { min: 5, max: 1800, step: 1 } }, 'mascot phrase interval maximum'),
	mascotRow('msHatask', mascotCopy.tellHataskNotifications, mascotHataskStore, { kind: 'switch' }, 'mascot hatask notification'),
	mascotRow('msUnread', msCopy.unread, mascotUnreadStore, { kind: 'switch' }, 'mascot unread count login'),
	mascotRow('msBirthday', msCopy.birthday, mascotBirthdayStore, { kind: 'switch' }, 'mascot birthday'),
	mascotRow('msRandom', msCopy.random, mascotRandomStore, { kind: 'switch' }, 'mascot random phrases'),
	mascotRow('msFace', msCopy.face, mascotFaceStore, { kind: 'range', range: { min: 1, max: 60, step: 1, format: value => `${value}${seconds}` } }, 'mascot notification expression duration'),
	mascotRow('msDim', msCopy.dim, mascotDimStore, { kind: 'range', range: { min: 0, max: 1, step: 0.05, format: value => `${Math.round(value * 100)}%` } }, 'mascot backdrop opacity blur'),
	mascotRow('msDimC', msCopy.dimColor, singleColor(mascotDimColorStore), { kind: 'color' }, 'mascot backdrop color'),
	mascotRow('msLine', msCopy.line, mascotLineStore, { kind: 'range', range: { min: 0, max: 6, step: 0.5, format: value => `${value}px` } }, 'mascot outline width'),
	mascotRow('msLineC', msCopy.lineColor, singleColor(mascotLineColorStore), { kind: 'color' }, 'mascot outline color'),
	mascotRow('msBack', msCopy.back, mascotBackStore, { kind: 'range', range: { min: 1, max: 30, step: 1, format: value => `${value}${seconds}` } }, 'mascot eye return front'),
	setting({
		key: 'msConsent', page: mascotPage, label: msCopy.open, kind: 'action', store: null, origin: 'hataskey',
		when: () => canUseMascot() && mascotServer.value?.consented === false,
		aliases: mascotAliases('mascot consent terms open'),
		run: async ({ router }: SettingRunContext = {}) => {
			(router ?? (await import('@/router.js')).mainRouter).pushByPath('/mascot');
		},
	}),
];

/** 今の窓を、設定画面の上に開く（設定の引き継ぎ hataTransfer と同じ形） */
async function openDialog(load: () => Promise<{ default: Component }>): Promise<void> {
	const { dispose } = os.popup((await load()).default, {}, { closed: () => dispose() });
}

const helpPanels = {
	hatask: panel(() => import('@/pages/settings-hub/panels/HataskTutorialsPanel.vue')),
	hatady: panel(() => import('@/pages/settings-hub/panels/HatadyTutorialsPanel.vue')),
	hatafeed: panel(() => import('@/pages/settings-hub/panels/HataFeedTutorialsPanel.vue')),
};
const helpAliases = (app: string) => [...words(aliases.help, `${app} tutorial guide help whats new`), copy._help.howTo, copy._help.whatsNew];
const feedPanel = panel(() => import('@/pages/settings-hub/panels/HataFeedProjectPanel.vue'));

// Hatady・HataFeed の操作と、使い方の案内。中身は、アプリの設定の画面と同じ部品
const appToolDefs: SettingDef[] = [
	setting({
		key: 'htHelp', page: hataskPage, label: items.htHelp, kind: 'nav', store: null, origin: 'hataskey',
		aliases: [...helpAliases('hatask'), ...words(aliases.hatask)], panel: helpPanels.hatask,
	}),
	setting({
		key: 'hdField', page: 'apps/hatady', label: items.hdField, kind: 'action', store: null, origin: 'hataskey',
		aliases: words(aliases.hatady, 'hatady subject field category'),
		run: () => openDialog(() => import('@/components/HatadySubjectManager.vue')),
	}),
	setting({
		key: 'hdExport', page: 'apps/hatady', label: items.hdExport, kind: 'action', store: null, origin: 'hataskey',
		aliases: words(aliases.hatady, 'hatady export records download'),
		run: () => openDialog(() => import('@/components/HatadyExportDialog.vue')),
	}),
	setting({
		key: 'hdHelp', page: 'apps/hatady', label: items.hdHelp, kind: 'nav', store: null, origin: 'hataskey',
		aliases: helpAliases('hatady'), panel: helpPanels.hatady,
	}),
	setting({
		key: 'hfProject', page: 'apps/hatafeed', label: items.hfProject, kind: 'nav', store: null, origin: 'hataskey',
		when: canUseHataFeed, aliases: words(aliases.hatafeed, 'hatafeed project edit add stop delete'), panel: feedPanel,
	}),
	setting({
		key: 'hfExport', page: 'apps/hatafeed', label: items.hfExport, kind: 'nav', store: null, origin: 'hataskey',
		when: canUseHataFeed, aliases: words(aliases.hatafeed, 'hatafeed export issues download'), panel: feedPanel,
	}),
	setting({
		key: 'hfHelp', page: 'apps/hatafeed', label: items.hfHelp, kind: 'nav', store: null, origin: 'hataskey',
		when: canUseHataFeed, aliases: helpAliases('hatafeed'), panel: helpPanels.hatafeed,
	}),
	// キャラクター・表情・セリフ・瞳・吹き出し・書き出しの編集は大きいので作り直さず、今のマスコットの設定の窓を開く
	setting({
		key: 'msChars', page: 'apps/mascot', label: items.msChars, kind: 'action', store: null, origin: 'hataskey',
		when: mascotReady, aliases: mascotAliases('mascot character expression phrase edit'),
		run: () => openDialog(() => import('@/pages/MkMascotSettings.vue')),
	}),
];

export const appsDefs: SettingDef[] = [...hataskDefs, ...quakeDefs, ...mascotDefs, ...appToolDefs];
