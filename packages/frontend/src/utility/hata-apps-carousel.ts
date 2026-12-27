/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: Hatask 統合の段階④。スマホの Apps タブのカルーセル（キャンバス MergedMobile / AppsCarouselAdmin）と、
// 統合ホームの「Server Support」の欄の設定。保存先は HataGoes のカルーセルと同じ（meta.hatagoesCarousel の apps / support）。
// 値の正本はサーバー（backend/src/core/hatagoes-carousel.ts）。ここでは崩れた値で画面を壊さないように整えるだけ。

import { misskeyApi } from '@/utility/misskey-api.js';
import { shareInflight } from '@/utility/share-inflight.js';
import { i18n } from '@/i18n.js';
const appsCarouselCopy = i18n.ts._hata._hatask._appsCarousel;
const appsCarouselCopyX = i18n.tsx._hata._hatask._appsCarousel;

export const HATA_APPS_CAROUSEL_APPS = [
	'hatask.todo', 'hatask.cal', 'hatask.mood', 'hatask.meal', 'hatask.garden', 'hatask.recipe',
	'hatask.emotion-analysis', 'hatask.earthquake', 'hatask.mascot', 'hatask.side-studio', 'hatady.home', 'hatafeed.home',
] as const;
export type HataAppsCarouselApp = typeof HATA_APPS_CAROUSEL_APPS[number];

/** 色合い（キャンバスの6色）。文字はどれも白で読める濃さ。 */
export const HATA_APPS_CAROUSEL_COLORS = [
	{ id: 'green', name: appsCarouselCopy.green, color: '#3F6B5C' },
	{ id: 'purple', name: appsCarouselCopy.purple, color: '#5A3B7A' },
	{ id: 'red', name: appsCarouselCopy.red, color: '#7A3B4A' },
	{ id: 'blue', name: appsCarouselCopy.blue, color: '#2E4E7A' },
	{ id: 'brown', name: appsCarouselCopy.brown, color: '#6F4A3A' },
	{ id: 'ink', name: appsCarouselCopy.ink, color: '#2A2A2D' },
] as const;
export type HataAppsCarouselColor = typeof HATA_APPS_CAROUSEL_COLORS[number]['id'];

/** 図形（キャンバスの4つ）。描き方は HatagoesAppsCarousel.vue。 */
export const HATA_APPS_CAROUSEL_SHAPES = [
	{ id: 'circle', name: appsCarouselCopy.circle },
	{ id: 'rounded', name: appsCarouselCopy.rounded },
	{ id: 'triangle', name: appsCarouselCopy.triangle },
	{ id: 'wave', name: appsCarouselCopy.wave },
] as const;
export type HataAppsCarouselShape = typeof HATA_APPS_CAROUSEL_SHAPES[number]['id'];

/** スライドの上の英字の見出し。 */
export const HATA_APPS_CAROUSEL_KICKERS: Record<HataAppsCarouselApp, string> = {
	'hatask.todo': 'TODO', 'hatask.cal': 'CALENDAR', 'hatask.mood': 'FEELING', 'hatask.meal': 'MEAL', 'hatask.garden': 'FLOWERS',
	'hatask.recipe': 'RECIPE', 'hatask.emotion-analysis': 'HATALYZE', 'hatask.earthquake': 'EARTHQUAKE', 'hatask.mascot': 'MASCOT',
	'hatask.side-studio': 'SIDE STUDIO', 'hatady.home': 'HATADY', 'hatafeed.home': 'HATAFEED',
};

export type HataAppsSlide = { id: string; app: HataAppsCarouselApp; text: string; color: HataAppsCarouselColor; shape: HataAppsCarouselShape };
export type HataSupportCommunityLink = { label: string; url: string };
export type HataSupportColumn = { visible: boolean; community: HataSupportCommunityLink[]; showStatus: boolean; benefitsButton: boolean };
export type HataAppsExtras = { apps: HataAppsSlide[]; support: HataSupportColumn };

export const HATA_APPS_CAROUSEL_MAX = 10;
export const HATA_SUPPORT_COMMUNITY_MAX = 4;
export const HATA_APPS_CAROUSEL_LIMITS = { text: 80, label: 24, url: 2048 } as const;

export function defaultHataSupportColumn(): HataSupportColumn {
	return { visible: false, community: [], showStatus: true, benefitsButton: true };
}

const object = (v: unknown): Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const bool = (v: unknown, fallback: boolean): boolean => typeof v === 'boolean' ? v : fallback;
const str = (v: unknown, max: number): string => typeof v === 'string' ? v.slice(0, max) : '';
const ID = /^[A-Za-z0-9_-]{1,32}$/;

/** コミュニティの行き先はサーバーの外（http(s)）だけ。 */
export function safeHataCommunityUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:';
	} catch {
		return false;
	}
}

export function normalizeHataAppsExtras(value: unknown): HataAppsExtras {
	const raw = object(value);
	const apps: HataAppsSlide[] = [];
	for (const item of Array.isArray(raw.apps) ? raw.apps : []) {
		if (apps.length >= HATA_APPS_CAROUSEL_MAX) break;
		const v = object(item);
		const id = typeof v.id === 'string' && ID.test(v.id) ? v.id : null;
		const text = str(v.text, HATA_APPS_CAROUSEL_LIMITS.text);
		if (!id || text.trim() === '' || apps.some(slide => slide.id === id) || !HATA_APPS_CAROUSEL_APPS.includes(v.app as HataAppsCarouselApp)) continue;
		apps.push({
			id, app: v.app as HataAppsCarouselApp, text,
			color: HATA_APPS_CAROUSEL_COLORS.some(c => c.id === v.color) ? v.color as HataAppsCarouselColor : 'green',
			shape: HATA_APPS_CAROUSEL_SHAPES.some(s => s.id === v.shape) ? v.shape as HataAppsCarouselShape : 'circle',
		});
	}
	const s = object(raw.support);
	const d = defaultHataSupportColumn();
	const community: HataSupportCommunityLink[] = [];
	for (const item of Array.isArray(s.community) ? s.community : []) {
		if (community.length >= HATA_SUPPORT_COMMUNITY_MAX) break;
		const v = object(item);
		const label = str(v.label, HATA_APPS_CAROUSEL_LIMITS.label).trim();
		const url = str(v.url, HATA_APPS_CAROUSEL_LIMITS.url).trim();
		if (label !== '' && safeHataCommunityUrl(url)) community.push({ label, url });
	}
	return { apps, support: { visible: bool(s.visible, d.visible), community, showStatus: bool(s.showStatus, d.showStatus), benefitsButton: bool(s.benefitsButton, d.benefitsButton) } };
}

/** 同じ応答を今日の窓（hata-carousel.ts）も読むので、同時に読むときは 1 回にまとめる */
export async function loadHataAppsExtras(): Promise<HataAppsExtras> {
	return normalizeHataAppsExtras(await shareInflight('hata/hatagoes/carousel/show', () => misskeyApi('hata/hatagoes/carousel/show', {})));
}

/** 「、」「。」の後ろで改行する（キャンバスの紹介文の折り返し）。 */
export function hataAppsTextLines(text: string): string[] {
	return text.split(/(?<=[、。])/u).map(line => line.trim()).filter(line => line !== '');
}

export function newHataAppsSlide(existing: readonly { id: string }[]): HataAppsSlide {
	let n = existing.length + 1;
	while (existing.some(slide => slide.id === `app${n}`)) n++;
	return { id: `app${n}`, app: 'hatask.todo', text: appsCarouselCopy.defaultText, color: 'blue', shape: 'wave' };
}

/** 保存の前に確かめる（サーバーと同じ決まり）。問題が無ければ null。 */
export function hataAppsExtrasProblem(extras: HataAppsExtras): string | null {
	if (extras.apps.length > HATA_APPS_CAROUSEL_MAX) return appsCarouselCopyX.tooManySlides({ HATA_APPS_CAROUSEL_MAX });
	if (extras.apps.some(slide => slide.text.trim() === '')) return appsCarouselCopy.emptySlideText;
	if (extras.support.community.length > HATA_SUPPORT_COMMUNITY_MAX) return appsCarouselCopyX.tooManyCommunities({ HATA_SUPPORT_COMMUNITY_MAX });
	if (extras.support.community.some(link => link.label.trim() === '')) return appsCarouselCopy.emptyCommunityName;
	if (extras.support.community.some(link => !safeHataCommunityUrl(link.url.trim()))) return appsCarouselCopy.invalidCommunityUrl;
	return null;
}

/** コミュニティのアイコン（Tabler）。アドレスから分かるものはそのブランド、それ以外は地球。 */
export function hataCommunityIcon(url: string): string {
	let host = '';
	try { host = new URL(url).hostname.toLowerCase(); } catch { /* 地球にする */ }
	if (host === 'discord.gg' || host.endsWith('discord.com')) return 'ti ti-brand-discord';
	if (host.endsWith('fanbox.cc')) return 'ti ti-heart-handshake';
	if (host.endsWith('youtube.com') || host === 'youtu.be') return 'ti ti-brand-youtube';
	if (host.endsWith('github.com')) return 'ti ti-brand-github';
	if (host === 'x.com' || host.endsWith('twitter.com')) return 'ti ti-brand-x';
	if (host.endsWith('bsky.app')) return 'ti ti-butterfly';
	return 'ti ti-world';
}
