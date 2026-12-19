/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { hataskExportReminderStore, hataskValue, quakePollStore, quakePrefStore } from '../notify-stores.js';
import { isStoreReady } from '../async-store.js';
import { panel, setting, words } from './define.js';
import type { SettingDef, SettingStore } from '../types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { getHataskDeviceTimeZone, getHataskMoodReminderTimeZone } from '@/utility/hatask-mood-reminder.js';
import { HATASK_HOME_CARDS } from '@/utility/hatask-home-layout.js';
import { PREFECTURES } from '@/utility/earthquake.js';

// 「Hataskeyアプリ」の項目（Hatask・Hatady・HataFeed・地震情報と天気・マスコット）。ページの並びは pages/apps.ts

/** ロールで HataFeed を使えるか */
export const canUseHataFeed = (): boolean => $i?.policies.canAccessHataFeed === true;
/** ロールでマスコットを使えるか */
export const canUseMascot = (): boolean => $i?.policies.canUseMascot === true;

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

export const appsDefs: SettingDef[] = [...hataskDefs, ...quakeDefs];
