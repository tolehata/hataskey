/* SPDX-License-Identifier: AGPL-3.0-only */
import type { HyTutorialPage } from '@/utility/hy-tutorial.js';
import { i18n } from '@/i18n.js';

// 旗鯖fork(2026-11-28): Hatask の案内（HyTutorial）。initial＝はじめての人向けの「使い方」、update＝前から使っている人向けの「新しいところ」。
// Hatady・HataFeed の案内と同じ窓・同じ操作にそろえる。見本の絵は HataskTutorialExample.vue。

export type HataskTutorialKind = 'initial' | 'update';
export type HataskTutorialScene = 'today' | 'todo' | 'calendar' | 'records' | 'garden' | 'apps' | 'settings' | 'design' | 'home' | 'nav' | 'plans' | 'feelings';
export type HataskTutorialPage = HyTutorialPage & { readonly scene: HataskTutorialScene };
export type HataskTutorialOptions = {
	/** スマホの文にする（操作の場所が違うページだけ文が替わる） */
	phone?: boolean;
};

const copy = i18n.ts._hata._hatask._tutorial;

type Text = { label: string; title: string; description: string; note: string; figure: string; descriptionPhone?: string };

function page(id: string, scene: HataskTutorialScene, icon: string, text: Text, phone = false): HataskTutorialPage {
	const description = phone && text.descriptionPhone ? text.descriptionPhone : text.description;
	return { id, scene, icon, label: text.label, title: text.title, description, note: text.note, figure: text.figure };
}

function initialPages(phone: boolean): HataskTutorialPage[] {
	const text = copy.initial;
	return [
		page('today', 'today', 'ti ti-sun', text.today),
		page('todo', 'todo', 'ti ti-checkbox', text.todo),
		page('calendar', 'calendar', 'ti ti-calendar-event', text.calendar),
		page('records', 'records', 'ti ti-mood-smile', text.records),
		page('garden', 'garden', 'ti ti-flower', text.garden),
		page('apps', 'apps', 'ti ti-layout-grid', text.apps, phone),
		page('settings', 'settings', 'ti ti-settings', text.settings),
	];
}

function updatePages(phone: boolean): HataskTutorialPage[] {
	const text = copy.update;
	return [
		page('design', 'design', 'ti ti-palette', text.design),
		page('home', 'home', 'ti ti-home', text.home, phone),
		page('nav', 'nav', 'ti ti-layout-navbar', text.nav, phone),
		page('plans', 'plans', 'ti ti-bell', text.plans),
		page('feelings', 'feelings', 'ti ti-flower', text.feelings),
		page('settings', 'settings', 'ti ti-settings', text.settings),
	];
}

export function getHataskTutorialPages(kind: HataskTutorialKind, options: HataskTutorialOptions = {}): readonly HataskTutorialPage[] {
	const phone = options.phone ?? false;
	return kind === 'update' ? updatePages(phone) : initialPages(phone);
}
