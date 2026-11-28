/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホームの「今日の窓」（カルーセル）の設定。
// 保存先は meta.hatagoesCarousel（jsonb）。既定値はここで補い、列の既定は空のオブジェクトにしておく
// （撤去するときは列とこのファイル、API 3本を消せば済む）。
// Hatask 統合の段階④: 同じ列に、スマホの Apps タブのカルーセル（apps）と、統合ホームの支援の欄（support）も持つ（マイグレーションは足さない）。

export const HATAGOES_CAROUSEL_MAX_SLIDES = 10;
/** 「登録から30日以内の人」 */
export const HATAGOES_CAROUSEL_NEW_USER_DAYS = 30;

export const HATAGOES_CAROUSEL_BGS = ['tree', 'image', 'solid'] as const;
export const HATAGOES_CAROUSEL_POSITIONS = ['left', 'center', 'right'] as const;
export const HATAGOES_CAROUSEL_KINDS = ['info', 'image', 'link'] as const;
export const HATAGOES_CAROUSEL_AUDIENCES = ['all', 'new'] as const;
export const HATAGOES_CAROUSEL_TRANSITIONS = ['slide', 'fade'] as const;

export type HatagoesCarouselBg = typeof HATAGOES_CAROUSEL_BGS[number];
export type HatagoesCarouselPosition = typeof HATAGOES_CAROUSEL_POSITIONS[number];
export type HatagoesCarouselKind = typeof HATAGOES_CAROUSEL_KINDS[number];
export type HatagoesCarouselAudience = typeof HATAGOES_CAROUSEL_AUDIENCES[number];
export type HatagoesCarouselTransition = typeof HATAGOES_CAROUSEL_TRANSITIONS[number];

export interface HatagoesCarouselSettings {
	auto: boolean;
	loop: boolean;
	arrows: boolean;
	dots: boolean;
	pauseHover: boolean;
	/** 送る間隔（秒）。3〜20 */
	interval: number;
	transition: HatagoesCarouselTransition;
}

export interface HatagoesCarouselLook {
	bg: HatagoesCarouselBg;
	image: string | null;
	color: string;
	pos: HatagoesCarouselPosition;
	/** 文字の後ろのぼかし（px）。0〜24 */
	blur: number;
}

/** 1枚目のあいさつ。いつも先頭で、いつも見せる（文言は時間帯と名前から作る）。 */
export interface HatagoesCarouselGreeting extends HatagoesCarouselLook {
	mascot: boolean;
}

export interface HatagoesCarouselSlide extends HatagoesCarouselLook {
	id: string;
	on: boolean;
	kind: HatagoesCarouselKind;
	kicker: string;
	title: string;
	button: string;
	link: string;
	start: string | null;
	end: string | null;
	audience: HatagoesCarouselAudience;
}

/**
 * 旗鯖fork: Hatask 統合の段階④。スマホの Apps タブのカルーセル（キャンバス AppsCarouselAdmin）。
 * アプリ・紹介文・色合い・図形だけを持つ。並びは配列の順。
 */
export const HATAGOES_APPS_CAROUSEL_MAX = 10;
export const HATAGOES_APPS_CAROUSEL_APPS = [
	'hatask.todo', 'hatask.cal', 'hatask.mood', 'hatask.meal', 'hatask.garden', 'hatask.recipe',
	'hatask.emotion-analysis', 'hatask.earthquake', 'hatask.mascot', 'hatask.side-studio', 'hatady.home', 'hatafeed.home',
] as const;
export const HATAGOES_APPS_CAROUSEL_COLORS = ['green', 'purple', 'red', 'blue', 'brown', 'ink'] as const;
export const HATAGOES_APPS_CAROUSEL_SHAPES = ['circle', 'rounded', 'triangle', 'wave'] as const;
export type HatagoesAppsCarouselApp = typeof HATAGOES_APPS_CAROUSEL_APPS[number];
export type HatagoesAppsCarouselColor = typeof HATAGOES_APPS_CAROUSEL_COLORS[number];
export type HatagoesAppsCarouselShape = typeof HATAGOES_APPS_CAROUSEL_SHAPES[number];

export interface HatagoesAppsSlide {
	id: string;
	app: HatagoesAppsCarouselApp;
	text: string;
	color: HatagoesAppsCarouselColor;
	shape: HatagoesAppsCarouselShape;
}

/**
 * 旗鯖fork: Hatask 統合の段階④。統合ホームの「Server Support」の欄（キャンバス AppsCarouselAdmin の「ホームの支援情報カラム」）。
 * 支援しているかどうかは hatask/support/show が返すので、ここには持たない。
 */
export const HATAGOES_SUPPORT_COMMUNITY_MAX = 4;
export interface HatagoesSupportCommunityLink {
	label: string;
	url: string;
}
export interface HatagoesSupportColumn {
	visible: boolean;
	community: HatagoesSupportCommunityLink[];
	showStatus: boolean;
	benefitsButton: boolean;
}

export interface HatagoesCarouselConfig {
	settings: HatagoesCarouselSettings;
	greeting: HatagoesCarouselGreeting;
	slides: HatagoesCarouselSlide[];
	apps: HatagoesAppsSlide[];
	support: HatagoesSupportColumn;
}

/** 利用者に渡すスライド。見せるかどうか・見せる人はサーバーで判定済みなので含めない。 */
export type HatagoesCarouselPublicSlide = Omit<HatagoesCarouselSlide, 'on' | 'audience'>;

export const HATAGOES_CAROUSEL_LIMITS = { kicker: 32, title: 120, button: 20, link: 2048, image: 2048, id: 32, appText: 80, communityLabel: 24 } as const;
export const HATAGOES_CAROUSEL_ID = /^[A-Za-z0-9_-]{1,32}$/;
export const HATAGOES_CAROUSEL_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const DEFAULT_COLOR = '#22304A';

export function defaultHatagoesCarouselSettings(): HatagoesCarouselSettings {
	return { auto: true, loop: true, arrows: true, dots: true, pauseHover: true, interval: 8, transition: 'slide' };
}

export function defaultHatagoesCarouselGreeting(): HatagoesCarouselGreeting {
	return { bg: 'tree', image: null, color: DEFAULT_COLOR, pos: 'left', blur: 14, mascot: true };
}

export function defaultHatagoesSupportColumn(): HatagoesSupportColumn {
	return { visible: false, community: [], showStatus: true, benefitsButton: true };
}

export function defaultHatagoesCarousel(): HatagoesCarouselConfig {
	return { settings: defaultHatagoesCarouselSettings(), greeting: defaultHatagoesCarouselGreeting(), slides: [], apps: [], support: defaultHatagoesSupportColumn() };
}

/**
 * 行き先・画像として許すのは、アプリ内のパス（`/` 始まり、`//` と `\` は不可）と http(s) の URL だけ。
 * 空文字は「なし」として許す。
 */
export function safeHatagoesCarouselUrl(value: string): boolean {
	if (value === '') return true;
	if (value.startsWith('/')) return !value.startsWith('//') && !value.includes('\\');
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:';
	} catch {
		return false;
	}
}

function validTime(value: string | null): boolean {
	return value === null || (/^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)));
}

/** 更新のときに、スキーマでは見られない中身を確かめる。問題が無ければ null、あれば理由。 */
export function hatagoesCarouselProblem(config: HatagoesCarouselConfig): string | null {
	const urls = [config.greeting.image ?? ''];
	const ids = new Set<string>();
	for (const slide of config.slides) {
		if (ids.has(slide.id)) return `duplicate slide id: ${slide.id}`;
		ids.add(slide.id);
		if (slide.title.trim() === '') return `empty title: ${slide.id}`;
		if (!validTime(slide.start) || !validTime(slide.end)) return `invalid time: ${slide.id}`;
		if (slide.start && slide.end && Date.parse(slide.end) <= Date.parse(slide.start)) return `end before start: ${slide.id}`;
		urls.push(slide.link, slide.image ?? '');
	}
	const appIds = new Set<string>();
	for (const slide of config.apps) {
		if (appIds.has(slide.id)) return `duplicate apps slide id: ${slide.id}`;
		appIds.add(slide.id);
		if (slide.text.trim() === '') return `empty apps text: ${slide.id}`;
	}
	for (const link of config.support.community) {
		if (link.label.trim() === '') return 'empty community label';
		// コミュニティの行き先はサーバーの外。アプリ内のパスも空も許さない。
		if (link.url === '' || link.url.startsWith('/')) return 'invalid community url';
		urls.push(link.url);
	}
	if (!urls.every(safeHatagoesCarouselUrl)) return 'unsafe url';
	return null;
}

const object = (v: unknown): Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => list.includes(v as T) ? v as T : fallback;
const bool = (v: unknown, fallback: boolean): boolean => typeof v === 'boolean' ? v : fallback;
const int = (v: unknown, min: number, max: number, fallback: number): number => typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
const str = (v: unknown, max: number): string => typeof v === 'string' ? v.slice(0, max) : '';
const url = (v: unknown, max: number): string => { const s = str(v, max).trim(); return safeHatagoesCarouselUrl(s) ? s : ''; };
const time = (v: unknown): string | null => typeof v === 'string' && validTime(v) ? new Date(v).toISOString() : null;

function normalizeLook(raw: Record<string, unknown>, fallback: HatagoesCarouselLook): HatagoesCarouselLook {
	return {
		bg: pick(raw.bg, HATAGOES_CAROUSEL_BGS, fallback.bg),
		image: url(raw.image, HATAGOES_CAROUSEL_LIMITS.image) || null,
		color: typeof raw.color === 'string' && HATAGOES_CAROUSEL_COLOR.test(raw.color) ? raw.color : fallback.color,
		pos: pick(raw.pos, HATAGOES_CAROUSEL_POSITIONS, fallback.pos),
		blur: int(raw.blur, 0, 24, fallback.blur),
	};
}

/** 保存値を設定に直す。形の崩れたスライドは黙って捨てる（窓そのものはあいさつだけでも出る）。 */
export function normalizeHatagoesCarousel(value: unknown): HatagoesCarouselConfig {
	const raw = object(value);
	const s = object(raw.settings);
	const d = defaultHatagoesCarouselSettings();
	const settings: HatagoesCarouselSettings = {
		auto: bool(s.auto, d.auto), loop: bool(s.loop, d.loop), arrows: bool(s.arrows, d.arrows), dots: bool(s.dots, d.dots),
		pauseHover: bool(s.pauseHover, d.pauseHover), interval: int(s.interval, 3, 20, d.interval),
		transition: pick(s.transition, HATAGOES_CAROUSEL_TRANSITIONS, d.transition),
	};
	const g = object(raw.greeting);
	const greetingDefault = defaultHatagoesCarouselGreeting();
	const greeting: HatagoesCarouselGreeting = { ...normalizeLook(g, greetingDefault), mascot: bool(g.mascot, greetingDefault.mascot) };
	const slides: HatagoesCarouselSlide[] = [];
	for (const item of Array.isArray(raw.slides) ? raw.slides : []) {
		if (slides.length >= HATAGOES_CAROUSEL_MAX_SLIDES) break;
		const v = object(item);
		const id = typeof v.id === 'string' && HATAGOES_CAROUSEL_ID.test(v.id) ? v.id : null;
		const title = str(v.title, HATAGOES_CAROUSEL_LIMITS.title);
		if (!id || title.trim() === '' || slides.some(slide => slide.id === id)) continue;
		const start = time(v.start);
		let end = time(v.end);
		if (start && end && Date.parse(end) <= Date.parse(start)) end = null;
		slides.push({
			...normalizeLook(v, { bg: 'solid', image: null, color: DEFAULT_COLOR, pos: 'left', blur: 0 }),
			id, on: bool(v.on, false), kind: pick(v.kind, HATAGOES_CAROUSEL_KINDS, 'info'),
			kicker: str(v.kicker, HATAGOES_CAROUSEL_LIMITS.kicker), title,
			button: str(v.button, HATAGOES_CAROUSEL_LIMITS.button), link: url(v.link, HATAGOES_CAROUSEL_LIMITS.link),
			start, end, audience: pick(v.audience, HATAGOES_CAROUSEL_AUDIENCES, 'all'),
		});
	}
	const apps: HatagoesAppsSlide[] = [];
	for (const item of Array.isArray(raw.apps) ? raw.apps : []) {
		if (apps.length >= HATAGOES_APPS_CAROUSEL_MAX) break;
		const v = object(item);
		const id = typeof v.id === 'string' && HATAGOES_CAROUSEL_ID.test(v.id) ? v.id : null;
		const text = str(v.text, HATAGOES_CAROUSEL_LIMITS.appText);
		if (!id || text.trim() === '' || apps.some(slide => slide.id === id) || !HATAGOES_APPS_CAROUSEL_APPS.includes(v.app as HatagoesAppsCarouselApp)) continue;
		apps.push({
			id, app: v.app as HatagoesAppsCarouselApp, text,
			color: pick(v.color, HATAGOES_APPS_CAROUSEL_COLORS, 'green'),
			shape: pick(v.shape, HATAGOES_APPS_CAROUSEL_SHAPES, 'circle'),
		});
	}
	const sup = object(raw.support);
	const supportDefault = defaultHatagoesSupportColumn();
	const community: HatagoesSupportCommunityLink[] = [];
	for (const item of Array.isArray(sup.community) ? sup.community : []) {
		if (community.length >= HATAGOES_SUPPORT_COMMUNITY_MAX) break;
		const v = object(item);
		const label = str(v.label, HATAGOES_CAROUSEL_LIMITS.communityLabel).trim();
		const link = url(v.url, HATAGOES_CAROUSEL_LIMITS.link);
		if (label === '' || link === '' || link.startsWith('/')) continue;
		community.push({ label, url: link });
	}
	const support: HatagoesSupportColumn = {
		visible: bool(sup.visible, supportDefault.visible), community,
		showStatus: bool(sup.showStatus, supportDefault.showStatus), benefitsButton: bool(sup.benefitsButton, supportDefault.benefitsButton),
	};
	return { settings, greeting, slides, apps, support };
}

/** いま、この人に見せるスライドだけを残す（下書き・期間外・見せる人の外は渡さない）。 */
export function visibleHatagoesCarousel(config: HatagoesCarouselConfig, now: Date, registeredAt: Date): { settings: HatagoesCarouselSettings; greeting: HatagoesCarouselGreeting; slides: HatagoesCarouselPublicSlide[]; apps: HatagoesAppsSlide[]; support: HatagoesSupportColumn } {
	const t = now.getTime();
	const isNew = t - registeredAt.getTime() < HATAGOES_CAROUSEL_NEW_USER_DAYS * 24 * 60 * 60 * 1000;
	const slides = config.slides
		.filter(slide => slide.on
			&& (slide.start === null || Date.parse(slide.start) <= t)
			&& (slide.end === null || t < Date.parse(slide.end))
			&& (slide.audience === 'all' || isNew))
		.map(({ on: _on, audience: _audience, ...slide }) => slide);
	// 支援の欄を出さない設定のときは、リンクも渡さない。
	const support = config.support.visible ? config.support : { ...defaultHatagoesSupportColumn(), visible: false };
	return { settings: config.settings, greeting: config.greeting, slides, apps: config.apps, support };
}
