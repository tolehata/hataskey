/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import { alertApiError } from '../alert-api-error.js';
import { concrntBusy, concrntEnabled, concrntLinked, concrntOnStore } from '../notify-stores.js';
import { pref } from '../stores.js';
import { once, panel, setting, words } from './define.js';
import type { SettingDef, SettingRunContext } from '../types.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// 「連携と拡張」の項目。ページの中の並びと絵は pages/link.ts

const copy = i18n.ts._hata._settingsHub._link;
const names = copy._items;
const aliases = copy._aliases;
const external = i18n.ts._hata._externalAccount;
const concrnt = i18n.ts._hata._concrnt._settings;

/** 設定を開いている所（ウィンドウやデッキの列）で、ほかの画面を開く */
async function open(path: string, { router }: SettingRunContext = {}): Promise<void> {
	(router ?? (await import('@/router.js')).mainRouter).pushByPath(path);
}

// #region アプリと API
/** 連携アプリと Webhook の件数。ページを開いたときに 1 回取り、取れるまでは null */
export const linkCounts = shallowRef<{ apps: number | null; webhooks: number | null }>({ apps: null, webhooks: null });

export async function loadLinkCounts(): Promise<void> {
	const [apps, webhooks] = await Promise.allSettled([misskeyApi('i/apps', { sort: '+lastUsedAt' }), misskeyApi('i/webhooks/list', {})]);
	linkCounts.value = {
		apps: apps.status === 'fulfilled' ? apps.value.length : null,
		webhooks: webhooks.status === 'fulfilled' ? webhooks.value.length : null,
	};
}

/** アクセストークンを発行する。トークンは 1 回だけ見せ、閉じたらコピーする（以前の画面と同じ） */
async function generateToken(): Promise<void> {
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkTokenGenerateWindow.vue').then(x => x.default), {}, {
		done: async (result: { name: string | null; permissions: string[] }) => {
			try {
				const { token } = await misskeyApi('miauth/gen-token', {
					session: null,
					name: result.name,
					permission: result.permissions,
				});
				void os.alert({ type: 'success', title: i18n.ts.accessToken, text: token }).then(() => {
					copyToClipboard(token);
				});
			} catch (err) {
				alertApiError(err);
			}
		},
		closed: () => dispose(),
	});
}

const api: SettingDef[] = [
	setting({
		key: 'appsList', page: 'link/api', label: i18n.ts._hata._settingsRedesign.nav.linkedApps, kind: 'nav', store: null,
		aliases: words(aliases.apps, 'apps access token revoke'),
		panel: panel(() => import('@/pages/settings-hub/panels/AppsPanel.vue')),
	}),
	setting({
		key: 'tokenNew', page: 'link/api', label: i18n.ts.generateAccessToken, kind: 'action', store: null,
		aliases: words(aliases.token, 'access token api key generate'),
		run: once(generateToken),
	}),
	setting({
		key: 'webhook', page: 'link/api', label: i18n.ts._settings.webhook, kind: 'nav', store: null,
		aliases: words(aliases.webhook, 'webhook'),
		panel: panel(() => import('@/pages/settings-hub/panels/WebhooksPanel.vue')),
	}),
	setting({
		key: 'apiConsole', page: 'link/api', label: names.apiConsole, kind: 'action', store: null,
		aliases: words(aliases.apiConsole, 'api console'),
		run: context => open('/api-console', context),
	}),
];
// #endregion

// #region プラグインと開発者向け
const ext: SettingDef[] = [
	setting({
		// インストール・アンインストールはパネルの中で、初期値に戻す（すべて消す）は出さない
		key: 'plugins', page: 'link/ext', label: i18n.ts.plugins, kind: 'nav', resettable: false,
		store: pref('plugins'),
		aliases: words(aliases.plugins, 'plugin aiscript addon extension'),
		panel: panel(() => import('@/pages/settings-hub/panels/PluginsPanel.vue')),
	}),
	setting({
		key: 'devMode', page: 'link/ext', label: i18n.ts.devMode, kind: 'switch',
		store: pref('devMode'),
		aliases: words(aliases.dev, 'developer mode debug'),
	}),
	setting({
		key: 'registry', page: 'link/ext', label: i18n.ts.registry, kind: 'action', store: null,
		aliases: words(aliases.registry, 'registry'),
		run: context => open('/registry', context),
	}),
	setting({
		key: 'expRender', page: 'link/ext', label: names.expRender, kind: 'switch',
		store: pref('skipNoteRender'), after: ['reload'],
		aliases: words(aliases.dev, 'note render skipping experimental'),
	}),
	setting({
		// ページを重ねる窓は、Misskey UI（通常とデッキ）だけが開く
		key: 'expStack', page: 'link/ext', label: names.expStack, kind: 'switch',
		store: pref('experimental.stackingRouterView'), after: ['reload'], uis: ['misskey'],
		aliases: words(aliases.dev, 'stacking router view experimental'),
	}),
	setting({
		// スマホの幅のときだけ効く
		key: 'expFolder', page: 'link/ext', label: names.expFolder, kind: 'switch',
		store: pref('experimental.enableFolderPageView'), after: ['reload'],
		aliases: words(aliases.dev, 'folder page view experimental'),
	}),
];
// #endregion

// #region 外部アカウント連携（Misskey とコンカレント）
const externalPage = 'link/external';

/** 外部アカウント（Misskey）と連携しているか */
export function externalLinked(): boolean {
	return prefer.r['external.token'].value != null && prefer.r['external.userId'].value != null;
}

const notLinked = (): string | null => externalLinked() ? null : copy._reason.notLinked;

/** ホームとローカルのタイムラインは、連携していて、利用がオンの間だけ */
const externalUsable = (): boolean => externalLinked() && prefer.r['external.enabled'].value === true;

/** 連携を解除する。端末の連携情報だけを消す（接続先・利用の切り替え・お気に入りの絵文字は残す。以前の画面と同じ） */
async function unlinkExternal(): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', text: external.unlinkConfirm });
	if (canceled) return;
	for (const key of ['external.token', 'external.userId', 'external.username', 'external.avatarUrl'] as const) prefer.commit(key, null);
	os.success();
}

/** 接続を確かめる。つながらなければ理由を出す */
async function checkConcrnt(): Promise<void> {
	const { concrntState, recheckConcrnt } = await import('@/utility/concrnt/runtime.js');
	if (!concrntState.settings.enabled) return;
	try {
		await recheckConcrnt();
		if (concrntState.status !== 'connected') throw new Error('Connection was not confirmed');
		os.toast(concrnt.checked);
	} catch {
		void os.alert({ type: 'error', text: concrntState.error || concrnt.actionFailed });
	}
}

/** 表示用の一時データを消す。連携情報・既読の記録・送信結果は残る */
async function clearConcrnt(): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', title: concrnt.clearCacheQuestion, text: concrnt.clearCacheConfirmNote, okText: concrnt.clearCacheConfirm });
	if (canceled) return;
	const { clearConcrntCache } = await import('@/utility/concrnt/runtime.js');
	clearConcrntCache();
	os.toast(concrnt.cacheCleared);
}

const accounts: SettingDef[] = [
	setting({
		key: 'extHost', page: externalPage, label: external.destination, kind: 'nav', store: null, origin: 'hataskey',
		aliases: words(aliases.external, 'external account misskey miauth link server host'),
		panel: panel(() => import('@/pages/settings-hub/panels/ExternalAccountPanel.vue')),
	}),
	setting({
		key: 'extOn', page: externalPage, label: external.useMisskeyConnection, kind: 'switch', origin: 'hataskey',
		store: pref('external.enabled'),
		enabled: externalLinked, reason: notLinked,
		aliases: words(aliases.external, 'external account misskey enable'),
	}),
	setting({
		key: 'extHome', page: externalPage, label: external.showOhtl, kind: 'switch', origin: 'hataskey',
		store: pref('external.enableOHTL'),
		enabled: externalUsable, reason: () => notLinked() ?? (externalUsable() ? null : external.resumeToUse),
		aliases: words(aliases.external, 'external home timeline ohtl'),
	}),
	setting({
		key: 'extLocal', page: externalPage, label: external.showOltl, kind: 'switch', origin: 'hataskey',
		store: pref('external.enableOLTL'),
		enabled: externalUsable, reason: () => notLinked() ?? (externalUsable() ? null : external.resumeToUse),
		aliases: words(aliases.external, 'external local timeline oltl'),
	}),
	setting({
		key: 'extEmoji', page: externalPage, label: names.extEmoji, kind: 'nav', store: null, origin: 'hataskey',
		enabled: externalLinked, reason: notLinked,
		aliases: words(aliases.external, 'external emoji favorite cache'),
		panel: panel(() => import('@/pages/settings-hub/panels/ExternalEmojiPanel.vue')),
	}),
	setting({
		key: 'extNotify', page: externalPage, label: external.openNotifications, kind: 'action', store: null, origin: 'hataskey',
		enabled: externalLinked, reason: notLinked,
		aliases: words(aliases.external, 'external notifications'),
		run: context => open('/my/external-notifications', context),
	}),
	setting({
		key: 'extUnlink', page: externalPage, label: names.extUnlink, kind: 'action', store: null, origin: 'hataskey',
		enabled: externalLinked, reason: notLinked,
		aliases: words(aliases.external, 'external account unlink disconnect'),
		run: once(unlinkExternal),
	}),
	setting({
		// 連携していれば出す。接続の確認中は押せない
		key: 'ccOn', page: externalPage, label: concrnt.enable, kind: 'switch', origin: 'hataskey',
		store: concrntOnStore, when: concrntLinked,
		aliases: words(aliases.concrnt, 'concrnt enable'),
	}),
	setting({
		// 連携の手順（接続先・サブキー）・解除・保存方法・プロフィール。連携していなくても出す
		key: 'ccProfile', page: externalPage, label: names.ccProfile, kind: 'nav', store: null, origin: 'hataskey',
		aliases: words(aliases.concrnt, 'concrnt link profile subkey unlink'),
		panel: panel(() => import('@/pages/settings-hub/panels/ConcrntPanel.vue')),
	}),
	setting({
		key: 'ccCheck', page: externalPage, label: concrnt.checkConnection, kind: 'action', store: null, origin: 'hataskey',
		when: concrntLinked, enabled: () => concrntEnabled() && !concrntBusy(),
		aliases: words(aliases.concrnt, 'concrnt check connection'),
		run: once(checkConcrnt),
	}),
	setting({
		key: 'ccCache', page: externalPage, label: concrnt.clearCache, kind: 'action', store: null, origin: 'hataskey',
		when: concrntLinked, enabled: () => !concrntBusy(),
		aliases: words(aliases.concrnt, 'concrnt cache clear'),
		run: once(clearConcrnt),
	}),
	setting({
		// 連携していれば、利用がオフでも開ける（以前の画面と同じ）
		key: 'ccOpen', page: externalPage, label: concrnt.open, kind: 'action', store: null, origin: 'hataskey',
		when: concrntLinked,
		aliases: words(aliases.concrnt, 'concrnt open timeline'),
		run: context => open('/concrnt', context),
	}),
];
// #endregion

export const linkDefs: readonly SettingDef[] = [...api, ...ext, ...accounts];
