/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 「今回の更新内容」の箱に載せる項目。版を上げるときは、ここと訳（_hata._whatsNew._box）を差し替える。
// 絵は WhatsNewArt.vue、箱の並びは box.module.css が id で決める。

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

export type WhatsNewItemId = 'tower' | 'flowers' | 'talk' | 'speed' | 'sound' | 'studio';
export type WhatsNewItem = {
	id: WhatsNewItemId;
	title: string;
	/** 箱に出す 1 行 */
	text: string;
	/** 箱を開いたときの説明 */
	lead: string;
	points: string[];
	/** その機能を開くボタン。使えない人には出さない */
	link?: { label: string; path: string };
};

export function getWhatsNewItems(): WhatsNewItem[] {
	const { _tower: tower, _flowers: flowers, _talk: talk, _speed: speed, _sound: sound, _studio: studio } = i18n.ts._hata._whatsNew._box;
	return [
		{ id: 'tower', title: tower.title, text: tower.text, lead: tower.lead, points: [tower.point1, tower.point2, tower.point3], link: { label: tower.open, path: '/hatakyu-tower' } },
		{ id: 'flowers', title: flowers.title, text: flowers.text, lead: flowers.lead, points: [flowers.point1, flowers.point2], link: { label: flowers.open, path: '/hatask?tab=garden' } },
		{ id: 'talk', title: talk.title, text: talk.text, lead: talk.lead, points: [talk.point1, talk.point2], link: $i?.policies.canUseHatabo ? { label: talk.open, path: '/hatabo' } : undefined },
		{ id: 'speed', title: speed.title, text: speed.text, lead: speed.lead, points: [speed.point1, speed.point2] },
		{ id: 'sound', title: sound.title, text: sound.text, lead: sound.lead, points: [sound.point1, sound.point2], link: { label: sound.open, path: '/settings/notify/sound' } },
		{ id: 'studio', title: studio.title, text: studio.text, lead: studio.lead, points: [studio.point1, studio.point2], link: { label: studio.open, path: '/hata-side-studio' } },
	];
}
