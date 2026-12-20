/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Component } from 'vue';
import type { SettingSceneId } from '@/settings/catalog.js';

export type SettingScene = {
	component: Component;
	props?: Record<string, unknown>;
};

type SceneSource = Pick<SettingScene, 'props'> & {
	load: () => Promise<{ default: Component }>;
};

const loadNotes = () => import('./NoteScene.vue');
const loadProfile = () => import('./ProfileScene.vue');
const loadUi = () => import('./UiScene.vue');
const loadMotion = () => import('./MotionScene.vue');
const loadLink = () => import('./LinkScene.vue');
const loadStorage = () => import('./StorageScene.vue');
const loadApps = () => import('./AppsScene.vue');

/** ヒーローの見本。ノートの部品は大きいので、出すときに読み込む */
export const scenes: Record<SettingSceneId, SceneSource> = {
	timeline: { load: () => import('./TimelineScene.vue') },
	// 日時の「3週間前」と「21日前」の違いは、7 日以上前のノートにだけ出る
	note: { load: loadNotes, props: { samples: ['long', 'reply'], daysAgo: 21 } },
	buttons: { load: loadNotes, props: { samples: ['lunch'], large: true } },
	media: { load: () => import('./MediaScene.vue') },
	arrival: { load: loadNotes, props: { samples: ['lunch', 'long'], arriving: true } },
	reply: { load: loadNotes, props: { samples: ['reply', 'long'] } },
	profile: { load: loadProfile },
	badges: { load: loadProfile, props: { badges: true } },
	security: { load: () => import('./SecurityScene.vue') },
	accounts: { load: () => import('./AccountsScene.vue') },
	visibility: { load: () => import('./VisibilityScene.vue') },
	discover: { load: () => import('./DiscoverScene.vue') },
	message: { load: () => import('./MessageScene.vue') },
	pastNotes: { load: () => import('./PastNotesScene.vue') },
	mutedWords: { load: () => import('./MutedWordsScene.vue') },
	mutedUsers: { load: () => import('./MutedUsersScene.vue') },
	mutedReactions: { load: () => import('./MutedReactionsScene.vue') },
	text: { load: () => import('./TextScene.vue') },
	glass: { load: () => import('./GlassScene.vue') },
	scroll: { load: () => import('./ScrollScene.vue') },
	ui: { load: loadUi, props: { page: 'ui' } },
	nav: { load: loadUi, props: { page: 'nav' } },
	rss: { load: loadUi, props: { page: 'rss' } },
	parts: { load: loadUi, props: { page: 'parts' } },
	postForm: { load: () => import('./PostFormScene.vue') },
	picker: { load: () => import('./PickerScene.vue') },
	receive: { load: () => import('./ReceiveScene.vue') },
	toast: { load: () => import('./ToastScene.vue') },
	push: { load: () => import('./PushScene.vue') },
	sound: { load: () => import('./SoundScene.vue') },
	hata: { load: () => import('./HataScene.vue') },
	motion: { load: loadMotion, props: { part: 'motion' } },
	control: { load: loadMotion, props: { part: 'control' } },
	lang: { load: loadMotion, props: { part: 'lang' } },
	data: { load: () => import('./DataScene.vue') },
	linkApi: { load: loadLink, props: { part: 'api' } },
	linkExt: { load: loadLink, props: { part: 'ext' } },
	linkHata: { load: loadLink, props: { part: 'hata' } },
	dataDrive: { load: loadStorage, props: { part: 'drive' } },
	dataBackup: { load: loadStorage, props: { part: 'backup' } },
	dataExport: { load: loadStorage, props: { part: 'export' } },
	dataCache: { load: loadStorage, props: { part: 'cache' } },
	appsHatask: { load: loadApps, props: { part: 'hatask' } },
	appsHatady: { load: loadApps, props: { part: 'hatady' } },
	appsHataFeed: { load: loadApps, props: { part: 'hatafeed' } },
	appsQuake: { load: loadApps, props: { part: 'quake' } },
	appsMascot: { load: loadApps, props: { part: 'mascot' } },
};
