/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { externalLinked, linkCounts, loadLinkCounts } from '../defs/link.js';
import { askConcrntLink } from '../link-concrnt.js';
import { concrntEnabled, concrntLinked, concrntOnStore } from '../notify-stores.js';
import type { SettingCategory, SettingPage, SettingTab } from '../catalog.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';

// 「連携と拡張」のページの並び。項目の中身は defs/link.ts

const copy = i18n.ts._hata._settingsHub._link;
const groups = copy._groups;
const short = copy._short;
const external = i18n.ts._hata._externalAccount;

/** 取れるまでは空 */
function count(n: number | null): string {
	return n == null ? '' : i18n.tsx._hata._settingsHub._search.count({ n: String(n) });
}

const api: SettingPage = {
	path: 'link/api', label: copy._pages.api, icon: 'ti ti-api', scene: 'linkApi',
	// 件数は、サーバーに聞く
	onShown: loadLinkCounts,
	groups: [{
		rows: [{
			as: 'links', items: [
				{ key: 'appsList', icon: 'ti ti-apps', value: () => count(linkCounts.value.apps) },
				{ key: 'tokenNew', icon: 'ti ti-key' },
				{ key: 'webhook', icon: 'ti ti-webhook', value: () => count(linkCounts.value.webhooks) },
				{ key: 'apiConsole', icon: 'ti ti-terminal-2' },
			],
		}],
	}],
};

const ext: SettingPage = {
	path: 'link/ext', label: copy._pages.ext, icon: 'ti ti-puzzle', scene: 'linkExt',
	groups: [{
		rows: [{
			as: 'links', items: [{ key: 'plugins', icon: 'ti ti-puzzle', value: () => count(prefer.r.plugins.value.length) }],
		}],
	}, {
		title: groups.dev,
		rows: [{
			as: 'tiles', items: [
				{ key: 'devMode', icon: 'ti ti-code' },
				{ key: 'expRender', icon: 'ti ti-gauge', label: short.expRender },
				{ key: 'expStack', icon: 'ti ti-stack-2', label: short.expStack },
				{ key: 'expFolder', icon: 'ti ti-folder', label: short.expFolder },
			],
		}, {
			as: 'links', items: [{ key: 'registry', icon: 'ti ti-database' }],
		}],
	}],
};

/** 連携の画面から戻ってきたら（?miauth=）、連携を終える。URL からは先に消し、読み込み直しても 2 回は受けない */
async function finishMiAuth(): Promise<void> {
	const url = new URL(window.location.href);
	if (!url.searchParams.has('miauth')) return;
	const query = new URLSearchParams(url.search);
	url.searchParams.delete('miauth');
	window.history.replaceState(window.history.state, '', url.toString());
	const { completeMiAuth } = await import('@/utility/external-miauth.js');
	await completeMiAuth(query);
}

/** コンカレントの連携は端末のストレージに、コンカレントでのログインはサーバーに聞く */
async function loadExternal(): Promise<void> {
	const [, concrnt] = await Promise.allSettled([finishMiAuth(), concrntOnStore.load(), askConcrntLink()]);
	if (concrnt.status === 'rejected') {
		console.error(concrnt.reason);
		os.toast(i18n.ts._hata._concrnt._settings.loadFailed);
	}
}

function statusOf(linked: boolean, enabled: boolean): ReturnType<NonNullable<SettingTab['status']>> {
	if (!linked) return { label: external.statusUnlinked, on: false };
	return enabled ? { label: external.statusLinked, on: true } : { label: external.paused, on: false };
}

const accounts: SettingPage = {
	path: 'link/external', label: external.title, icon: 'ti ti-link', scene: 'linkHata',
	onShown: loadExternal,
	tabs: [{
		value: 'misskey', label: external.serviceMisskey, icon: 'ti ti-planet',
		status: () => statusOf(externalLinked(), prefer.r['external.enabled'].value === true),
	}, {
		value: 'concrnt', label: external.serviceConcrnt, icon: 'concrnt-icon',
		status: () => concrntOnStore.loaded.value ? statusOf(concrntLinked(), concrntEnabled()) : null,
	}],
	groups: [{
		tab: 'misskey',
		rows: [{
			as: 'links', items: [{
				key: 'extHost', icon: 'ti ti-server',
				value: () => externalLinked() ? prefer.r['external.host'].value : external.statusUnlinked,
			}],
		}, {
			as: 'tiles', items: [
				{ key: 'extOn', icon: 'ti ti-plug-connected', label: external.useConnection },
				{ key: 'extHome', icon: 'ti ti-home', label: i18n.ts._timelines.home },
				{ key: 'extLocal', icon: 'ti ti-planet', label: i18n.ts._timelines.local },
			],
		}, {
			as: 'links', items: [
				{ key: 'extEmoji', icon: 'ti ti-mood-happy' },
				{ key: 'extNotify', icon: 'ti ti-bell' },
				{ key: 'extUnlink', icon: 'ti ti-unlink', label: external.unlink, danger: true },
			],
		}],
	}, {
		tab: 'concrnt',
		rows: [{
			as: 'links', items: [{ key: 'ccProfile', icon: 'ti ti-user' }],
		}, {
			as: 'tiles', items: [{ key: 'ccOn', icon: 'ti ti-plug-connected', label: external.useConnection }],
		}, {
			as: 'reveal', when: 'ccOn', rows: [{ as: 'links', items: [{ key: 'ccCheck', icon: 'ti ti-refresh' }] }],
		}, {
			as: 'links', items: [
				{ key: 'ccOpen', icon: 'ti ti-arrow-right' },
				{ key: 'ccCache', icon: 'ti ti-eraser' },
			],
		}, {
			// 持ち主は「ログインとセキュリティ」。ここにも添える
			as: 'links', items: [{ key: 'concrntSignin', icon: 'ti ti-login-2' }],
		}],
	}],
};

export const linkCategory: SettingCategory = {
	id: 'link', label: copy.title, icon: 'ti ti-plug-connected', hue: 280,
	pages: [accounts, api, ext],
};
