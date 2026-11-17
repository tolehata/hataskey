/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホームの「今日の窓」（カルーセル）の設定。
// 保存先は meta.hatagoesCarousel（jsonb）。既定値はここで補い、列の既定は空のオブジェクトにしておく
// （撤去するときは列とこのファイル、API 3本を消せば済む）。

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

export interface HatagoesCarouselConfig {
	settings: HatagoesCarouselSettings;
	greeting: HatagoesCarouselGreeting;
	slides: HatagoesCarouselSlide[];
}

/** 利用者に渡すスライド。見せるかどうか・見せる人はサーバーで判定済みなので含めない。 */
export type HatagoesCarouselPublicSlide = Omit<HatagoesCarouselSlide, 'on' | 'audience'>;

export const HATAGOES_CAROUSEL_LIMITS = { kicker: 32, title: 120, button: 20, link: 2048, image: 2048, id: 32 } as const;
export const HATAGOES_CAROUSEL_ID = /^[A-Za-z0-9_-]{1,32}$/;
export const HATAGOES_CAROUSEL_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const DEFAULT_COLOR = '#22304A';

export function defaultHatagoesCarouselSettings(): HatagoesCarouselSettings {
	return { auto: true, loop: true, arrows: true, dots: true, pauseHover: true, interval: 8, transition: 'slide' };
}

export function defaultHatagoesCarouselGreeting(): HatagoesCarouselGreeting {
	return { bg: 'tree', image: null, color: DEFAULT_COLOR, pos: 'left', blur: 14, mascot: true };
}

export function defaultHatagoesCarousel(): HatagoesCarouselConfig {
	return { settings: defaultHatagoesCarouselSettings(), greeting: defaultHatagoesCarouselGreeting(), slides: [] };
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
	return { settings, greeting, slides };
}

/** いま、この人に見せるスライドだけを残す（下書き・期間外・見せる人の外は渡さない）。 */
export function visibleHatagoesCarousel(config: HatagoesCarouselConfig, now: Date, registeredAt: Date): { settings: HatagoesCarouselSettings; greeting: HatagoesCarouselGreeting; slides: HatagoesCarouselPublicSlide[] } {
	const t = now.getTime();
	const isNew = t - registeredAt.getTime() < HATAGOES_CAROUSEL_NEW_USER_DAYS * 24 * 60 * 60 * 1000;
	const slides = config.slides
		.filter(slide => slide.on
			&& (slide.start === null || Date.parse(slide.start) <= t)
			&& (slide.end === null || t < Date.parse(slide.end))
			&& (slide.audience === 'all' || isNew))
		.map(({ on: _on, audience: _audience, ...slide }) => slide);
	return { settings: config.settings, greeting: config.greeting, slides };
}
