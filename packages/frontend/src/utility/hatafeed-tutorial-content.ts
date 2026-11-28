/* SPDX-License-Identifier: AGPL-3.0-only */
import type { HyTutorialPage } from '@/utility/hy-tutorial.js';
import type { HataFeedGuideScene } from '@/utility/hatafeed-guide-samples.js';
import { i18n } from '@/i18n.js';

// 旗鯖fork(2026-11-25): HataFeed v3 の案内（キャンバス HataFeedGuide* の4枚）。initial＝新規向け、update＝前から使っている人向け。
// 「HataFeed v3」は案内の題・文と更新履歴だけに出す（画面の名前は HataFeed のまま）。

export type HataFeedTutorialKind = 'initial' | 'update';
export type HataFeedTutorialPage = HyTutorialPage & { readonly scene: HataFeedGuideScene };
export type HataFeedTutorialOptions = {
	/** モデレーターのページを入れる */
	isStaff?: boolean;
	/** 絵文字を直接追加できる（カスタム絵文字の管理の権限）。申請の代わりに、追加とポータルを案内する */
	canManage?: boolean;
	/** スマホの文と絵にする */
	phone?: boolean;
};

const copy = i18n.ts._hata._hatafeed._tutorial;

type Text = { label: string; title: string; description: string; note: string; figure: string };
type Over = Partial<Pick<HyTutorialPage, 'title' | 'description' | 'note'>>;

function page(id: string, scene: HataFeedGuideScene, icon: string, text: Text, over: Over = {}): HataFeedTutorialPage {
	return { id, scene, icon, label: text.label, title: text.title, description: text.description, note: text.note, figure: text.figure, ...over };
}

function initialPages({ canManage, phone }: Required<HataFeedTutorialOptions>): HataFeedTutorialPage[] {
	const text = copy.initial;
	return [
		page('home', 'home', 'ti ti-home', text.home, { ...(canManage ? { description: text.home.descriptionManage } : {}), ...(phone ? { note: text.home.notePhone } : {}) }),
		page('create', 'create', 'ti ti-plus', text.create, { ...(canManage ? { description: text.create.descriptionManage } : {}), ...(phone ? { note: text.create.notePhone } : {}) }),
		page('issues', 'find', 'ti ti-message-report', text.issues),
		canManage
			? page('emoji', 'portal', 'ti ti-mood-smile', text.emojiManage, phone ? { note: text.emojiManage.notePhone } : {})
			: page('emoji', 'request', 'ti ti-mood-smile', text.emoji),
		page('news', 'news', 'ti ti-bell', text.news),
		page('settings', 'settings', 'ti ti-settings', text.settings),
	];
}

function updatePages({ canManage, phone }: Required<HataFeedTutorialOptions>): HataFeedTutorialPage[] {
	const text = copy.update;
	return [
		page('design', 'design', 'ti ti-palette', text.design),
		page('home', 'home', 'ti ti-home', text.home, phone ? { title: text.home.titlePhone, description: text.home.descriptionPhone, note: text.home.notePhone } : {}),
		page('nav', 'nav', 'ti ti-layout-grid', text.nav, { ...(phone ? { title: text.nav.titlePhone, description: text.nav.descriptionPhone } : {}), ...(canManage ? { note: text.nav.noteManage } : {}) }),
		page('issues', 'issues', 'ti ti-message-report', text.issues, phone ? { title: text.issues.titlePhone, description: text.issues.descriptionPhone } : {}),
		canManage
			? page('emoji', 'portal', 'ti ti-mood-smile', text.emojiManage, phone ? { description: text.emojiManage.descriptionPhone } : {})
			: page('emoji', 'own', 'ti ti-mood-smile', text.emoji),
		page('settings', 'settings', 'ti ti-settings', text.settings),
	];
}

/** モデレーターのページは、最後（設定）の前に入れる */
export function getHataFeedTutorialPages(kind: HataFeedTutorialKind, options: HataFeedTutorialOptions = {}): readonly HataFeedTutorialPage[] {
	const all = { isStaff: options.isStaff ?? false, canManage: options.canManage ?? false, phone: options.phone ?? false };
	const pages = kind === 'update' ? updatePages(all) : initialPages(all);
	if (!all.isStaff) return pages;
	const admin = page('admin', 'admin', 'ti ti-shield-check', kind === 'update' ? copy.update.admin : copy.initial.admin);
	return [...pages.slice(0, -1), admin, pages[pages.length - 1]];
}
