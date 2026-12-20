/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { localKeyOwners } from './coverage.js';
import { settingDefs } from './catalog.js';

// 以前の設定の道筋（/settings/profile など）を、新しい設定画面の場所に読み替える表。
// 通知・メール・しおり・ほかのアプリが作る URL は残り続けるので、期限なしで受ける。
// router.definition.ts の /settings の子に道筋を足したら、ここにも足す（legacy-paths.test.ts が数える）

type Target = string | null | ((query: URLSearchParams, hash: string) => string);

const HOME = '/settings';

/** 以前の設定の節（?destination=）。鍵ごとの細かい行き先は無く、節の主なページに着く */
const destinations: Record<string, string> = {
	'display-general': '/settings/look/text',
	'display-preferences': '/settings/look/text',
	'timeline-note-display': '/settings/timeline/note',
	'timeline-group': '/settings/timeline/note',
	'timeline-post-form': '/settings/post/form',
	'timeline-chat': '/settings/post/form',
	'notifications-preferences': '/settings/notify/display',
	'misskey-general': '/settings/system/lang',
	'misskey-accessibility': '/settings/system/lang',
	'misskey-performance': '/settings/system/perf',
	'misskey-data-saver': '/settings/system/perf',
	'misskey-other': '/settings/system',
	'cherrypick-display': '/settings/look/cp',
	'cherrypick-search': '/settings/look/cp',
	'cherrypick-external-navigation': '/settings/system/cp?open=trusted',
	'hataskey-ui-s': '/settings/ui/each?focusSetting=sSize',
};

/** 以前の外部アカウントのタブ（?tab=）。ログインは「ログインとセキュリティ」、ほかは「Hataskey の連携」 */
const externalTabs: Record<string, string> = {
	login: '/settings/account/security?open=concrntSignin',
	display: '/settings/link/hata?focusSetting=extHome',
	notifications: '/settings/link/hata?focusSetting=extNotify',
	data: '/settings/link/hata?focusSetting=extEmoji',
};

function externalAccount(query: URLSearchParams): string {
	// 連携の画面から戻ってきた（?miauth=）。途中の控えは端末にあり、新しい画面の連携のページが受ける（settings/pages/link.ts）
	const miauth = query.get('miauth');
	if (miauth != null) return `/settings/link/hata?miauth=${encodeURIComponent(miauth)}`;
	const tab = query.get('tab');
	if (tab != null && Object.hasOwn(externalTabs, tab)) return externalTabs[tab];
	if (query.get('service') === 'concrnt') return '/settings/link/hata?focusSetting=ccProfile';
	return '/settings/link/hata?focusSetting=extHost';
}

/** 鍵は /settings の子の道筋（先頭の「/」を除く）。null は、新しい画面が同じ名前をそのまま読む */
const LEGACY: Record<string, Target> = {
	'profile': '/settings/account/profile',
	'note-charm': '/settings/account/hata?open=noteCharm',
	'avatar-decoration': '/settings/account/profile?open=avatarDecoration',
	'privacy': null,
	'emoji-palette': '/settings/reaction/picker?open=palettes',
	'drive': '/settings/data/drive',
	'drive/cleaner': '/settings/data/drive?open=driveClean',
	'notifications': '/settings/notify/receive',
	'email': '/settings/account/security?open=email',
	'security': '/settings/account/security',
	'preferences': (query, hash) => {
		const destination = query.get('destination');
		if (destination === 'hataskey-ui-s' && hash.includes('rss')) return '/settings/ui/rss';
		return destination != null && Object.hasOwn(destinations, destination) ? destinations[destination] : HOME;
	},
	'theme/install': '/settings/look/theme?open=themeInstall',
	'theme/manage': '/settings/look/theme?open=themeManage',
	'theme': '/settings/look/theme',
	'navbar': '/settings/ui/nav?open=navMenu',
	// 以前の「タイムライン」は表示するタイムラインの並び。新しい画面の「タイムライン」カテゴリー（ノートの表示）とは別
	'timeline': '/settings/ui/nav?focusSetting=topNav',
	'statusbar': '/settings/ui/each?open=statusbar',
	'sounds': '/settings/notify/sound',
	'plugin/install': '/settings/link/ext?open=plugins',
	'plugin': '/settings/link/ext?open=plugins',
	'account-data': '/settings/data/export',
	'mute-block': '/settings/mute/words',
	'connect': '/settings/link/api',
	// 以前から連携アプリの道筋。新しい画面が連携アプリの一覧に読み替える（pages/settings-hub/hub-route.ts）
	'apps': null,
	// 編集・新規は板の中の状態で、道筋では指せない。一覧に着く
	'webhook/edit/:webhookId': '/settings/link/api?open=webhook',
	'webhook/new': '/settings/link/api?open=webhook',
	'deck': '/settings/ui/each?focusSetting=dkAlign',
	'custom-css': '/settings/look/text?open=customCss',
	'profiles': '/settings/data/backup?open=profilesList',
	'accounts': '/settings/account/manage?open=accounts',
	'other': '/settings/account/manage',
	'hata-custom': '/settings/look/hata',
	'hataskey-ui-c': '/settings/ui/each?focusSetting=cProgress',
	'hatafeed': '/settings/apps/hatafeed',
	'external-account': query => externalAccount(query),
	'concrnt': '/settings/link/hata?focusSetting=ccProfile',
	'hidden-reactions': '/settings/mute/hata?open=hiddenReactions',
	'account-stats': '/settings/account/manage?open=accountStats',
	'cherrypick': '/settings/look/cp',
};

export const LEGACY_SETTINGS_PATHS: readonly string[] = Object.keys(LEGACY);

function slugForKey(key: string): string {
	// pages/settings-redesign/settings-preferences-catalog.ts の generatedPreferenceSearchId と同じ
	return key.replace(/[^A-Za-z0-9]+/gu, '-').replace(/^-|-$/gu, '').toLowerCase();
}

/** 以前の検索が作った端末だけの設定の id。手で付けた名前なので、表で持つ */
const deviceIds: Record<string, keyof typeof localKeyOwners> = {
	'hataskey-ui-s-display-size': 'hataskeyUiSDisplaySize',
	'post-send-delay': 'hataPostDelayEnabled',
};

let prefOwners: Map<string, string> | null = null;

/** 以前の focusSetting の id を、新しい項目の鍵に。表の無い id（読める名前とハッシュ）は undefined */
function newKeyOf(id: string): string | undefined {
	const pref = /^settings\.control\.preference\.(.+)$/u.exec(id);
	if (pref != null) {
		prefOwners ??= new Map([...settingDefs.values()].flatMap(def => (def.store?.prefKeys ?? []).map(key => [slugForKey(key), def.key] as const)));
		return prefOwners.get(pref[1]);
	}
	const device = /^settings\.control\.device\.(.+)$/u.exec(id);
	if (device != null && Object.hasOwn(deviceIds, device[1])) {
		const owner = localKeyOwners[deviceIds[device[1]]];
		return 'by' in owner ? owner.by : undefined;
	}
	return undefined;
}

function matches(pattern: string, path: string): boolean {
	const want = pattern.split('/');
	const have = path.split('/');
	return want.length === have.length && want.every((part, i) => part.startsWith(':') ? have[i] !== '' : part === have[i]);
}

/**
 * 以前の設定の道筋なら、新しい画面の場所を返す。新しい道筋・新しい項目の鍵・設定の外なら null。
 * 以前の focusSetting の id は新しい鍵に読み替え、読めなければ捨てる
 */
export function legacyHubPath(fullPath: string): string | null {
	const [beforeHash, ...hashParts] = fullPath.split('#');
	const hash = hashParts.join('#');
	const [pathname, search = ''] = beforeHash.split('?');
	const parts = pathname.split('/').filter(part => part !== '');
	if (parts[0] !== 'settings') return null;
	const query = new URLSearchParams(search);
	const focus = query.get('focusSetting');
	if (focus != null && settingDefs.has(focus)) return null;
	const rest = parts.slice(1).join('/');
	const key = rest === '' ? undefined : LEGACY_SETTINGS_PATHS.find(pattern => matches(pattern, rest));
	if (focus != null) {
		const next = newKeyOf(focus);
		if (next != null) return `${HOME}?focusSetting=${encodeURIComponent(next)}`;
	}
	if (key == null) return focus != null && rest === '' ? HOME : null;
	const target = LEGACY[key];
	if (target == null) return null;
	return typeof target === 'function' ? target(query, hash) : target;
}

/** 新しい設定画面の、テーマのカスタマイズ（外観 › テーマ） */
const THEME_MAKE = '/settings/look/theme?open=themeMake';

/**
 * 以前のテーマエディター（/theme-editor。設定の外の道筋）を開いたときの行き先。新しい設定画面の端末と、テーマを引き継いだ人は
 * 新しい画面のカスタマイズを開く。以前の設定画面の端末で、まだ引き継いでいない人だけ、以前のエディターのまま（null）
 */
export function themeEditorTarget(usesNewSettings: boolean, themeMoved: boolean): string | null {
	return usesNewSettings || themeMoved ? THEME_MAKE : null;
}
