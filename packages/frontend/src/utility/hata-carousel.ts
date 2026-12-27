/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホームの「今日の窓」（カルーセル）。設定はコントロールパネル「HataGoesのカルーセル」で
// 管理者が作り、meta.hatagoesCarousel に保存される（backend: src/core/hatagoes-carousel.ts）。

import { misskeyApi } from '@/utility/misskey-api.js';
import { shareInflight } from '@/utility/share-inflight.js';
import { safeHataTodayHref } from '@/utility/hata-today-window.js';
import { i18n } from '@/i18n.js';
const carouselCopy = () => i18n.ts._hata._hatask._todayCarousel;
const carouselCopyX = () => i18n.tsx._hata._hatask._todayCarousel;

export type HataCarouselBg = 'tree' | 'image' | 'solid';
export type HataCarouselPosition = 'left' | 'center' | 'right';
export type HataCarouselKind = 'info' | 'image' | 'link';
// 旗鯖fork(2026-11-29 利用者の指示): 見せる人の出し分け（backend: HATAGOES_CAROUSEL_AUDIENCES と同じ並び）
export const HATA_CAROUSEL_AUDIENCES = ['all', 'new', 'notNew', 'supporter', 'notSupporter', 'users', 'notUsers'] as const;
export type HataCarouselAudience = typeof HATA_CAROUSEL_AUDIENCES[number];
export const HATA_CAROUSEL_AUDIENCE_NAMES: Record<HataCarouselAudience, string> = {
	get all() { return carouselCopy().everyone; },
	get new() { return carouselCopy().audienceNew; },
	get notNew() { return carouselCopy().audienceNotNew; },
	get supporter() { return carouselCopy().supportersOnly; },
	get notSupporter() { return carouselCopy().audienceNotSupporter; },
	get users() { return carouselCopy().audienceUsers; },
	get notUsers() { return carouselCopy().audienceNotUsers; },
};
/** 1枚のスライドで選べる人数 */
export const HATA_CAROUSEL_MAX_USERS = 50;
/** 人を選んで出し分ける設定か */
export function hataCarouselAudienceUsesUsers(audience: HataCarouselAudience): boolean {
	return audience === 'users' || audience === 'notUsers';
}
export type HataCarouselTransition = 'slide' | 'fade';

export type HataCarouselSettings = {
	auto: boolean;
	loop: boolean;
	arrows: boolean;
	dots: boolean;
	pauseHover: boolean;
	/** 送る間隔（秒） */
	interval: number;
	transition: HataCarouselTransition;
};

export type HataCarouselLook = {
	bg: HataCarouselBg;
	image: string | null;
	color: string;
	pos: HataCarouselPosition;
	/** 文字の後ろのぼかし（px） */
	blur: number;
};

/** 1枚目のあいさつ。いつも先頭で、いつも見せる。文言は時間帯と名前から作る。 */
export type HataCarouselGreeting = HataCarouselLook & { mascot: boolean };

/** 2枚目以降のスライド（利用者に渡る形）。 */
export type HataTodaySlide = HataCarouselLook & {
	id: string;
	kind: HataCarouselKind;
	kicker: string;
	title: string;
	button: string;
	link: string;
	start: string | null;
	end: string | null;
};

/** コントロールパネルで扱う形（下書き・見せる人を含む）。 */
export type HataCarouselAdminSlide = HataTodaySlide & { on: boolean; audience: HataCarouselAudience; /** 見せる人が「選んだ人たちだけ／以外」のときに使う */ userIds: string[] };

export type HataCarousel = { settings: HataCarouselSettings; greeting: HataCarouselGreeting; slides: HataTodaySlide[] };
export type HataCarouselConfig = { settings: HataCarouselSettings; greeting: HataCarouselGreeting; slides: HataCarouselAdminSlide[] };

export const HATA_CAROUSEL_MAX_SLIDES = 10;
export const HATA_CAROUSEL_LIMITS = { kicker: 32, title: 120, button: 20, link: 2048 } as const;

/** 背景の色（デザインの4色）。 */
export const HATA_CAROUSEL_SWATCHES: readonly { color: string; name: string }[] = [
	{ color: '#22304A', get name() { return carouselCopy().indigo; } },
	{ color: '#3A2733', get name() { return carouselCopy().grape; } },
	{ color: '#2B3A2E', get name() { return carouselCopy().deepGreen; } },
	{ color: '#4A3A24', get name() { return carouselCopy().amber; } },
];

export function defaultHataCarousel(): HataCarousel {
	return {
		settings: { auto: true, loop: true, arrows: true, dots: true, pauseHover: true, interval: 8, transition: 'slide' },
		greeting: { bg: 'tree', image: null, color: '#22304A', pos: 'left', blur: 14, mascot: true },
		slides: [],
	};
}

const object = (v: unknown): Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => list.includes(v as T) ? v as T : fallback;
const bool = (v: unknown, fallback: boolean): boolean => typeof v === 'boolean' ? v : fallback;
const int = (v: unknown, min: number, max: number, fallback: number): number => typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
const str = (v: unknown, max: number): string => typeof v === 'string' ? v.slice(0, max) : '';
const time = (v: unknown): string | null => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null;
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function look(raw: Record<string, unknown>, fallback: HataCarouselLook): HataCarouselLook {
	return {
		bg: pick(raw.bg, ['tree', 'image', 'solid'] as const, fallback.bg),
		image: safeHataTodayHref(raw.image) ?? null,
		color: typeof raw.color === 'string' && COLOR.test(raw.color) ? raw.color : fallback.color,
		pos: pick(raw.pos, ['left', 'center', 'right'] as const, fallback.pos),
		blur: int(raw.blur, 0, 24, fallback.blur),
	};
}

function slide(raw: unknown): HataCarouselAdminSlide | null {
	const v = object(raw);
	const id = typeof v.id === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v.id) ? v.id : null;
	const title = str(v.title, HATA_CAROUSEL_LIMITS.title);
	if (!id || title.trim() === '') return null;
	return {
		...look(v, { bg: 'solid', image: null, color: '#22304A', pos: 'left', blur: 0 }),
		id, kind: pick(v.kind, ['info', 'image', 'link'] as const, 'info'),
		kicker: str(v.kicker, HATA_CAROUSEL_LIMITS.kicker), title,
		button: str(v.button, HATA_CAROUSEL_LIMITS.button), link: safeHataTodayHref(v.link) ?? '',
		start: time(v.start), end: time(v.end),
		on: bool(v.on, false), audience: pick(v.audience, HATA_CAROUSEL_AUDIENCES, 'all'), userIds: userIds(v.userIds),
	};
}

/** 選んだ人たちの ID（形の合わないもの・重なりを除く。古い保存値には項目が無い＝誰も選んでいない） */
function userIds(value: unknown): string[] {
	const ids = Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9]{1,32}$/.test(id)) : [];
	return [...new Set(ids)].slice(0, HATA_CAROUSEL_MAX_USERS);
}

function base(value: unknown): Omit<HataCarousel, 'slides'> & { raw: unknown[] } {
	const raw = object(value);
	const d = defaultHataCarousel();
	const s = object(raw.settings);
	const g = object(raw.greeting);
	return {
		settings: {
			auto: bool(s.auto, d.settings.auto), loop: bool(s.loop, d.settings.loop), arrows: bool(s.arrows, d.settings.arrows),
			dots: bool(s.dots, d.settings.dots), pauseHover: bool(s.pauseHover, d.settings.pauseHover),
			interval: int(s.interval, 3, 20, d.settings.interval), transition: pick(s.transition, ['slide', 'fade'] as const, d.settings.transition),
		},
		greeting: { ...look(g, d.greeting), mascot: bool(g.mascot, d.greeting.mascot) },
		raw: Array.isArray(raw.slides) ? raw.slides : [],
	};
}

/** サーバーの値を整える（サーバーでも整えてあるが、崩れた値で窓を壊さないように）。 */
export function normalizeHataCarousel(value: unknown): HataCarousel {
	const { raw, ...rest } = base(value);
	const slides: HataTodaySlide[] = [];
	for (const item of raw) {
		const s = slide(item);
		if (!s || slides.some(x => x.id === s.id) || slides.length >= HATA_CAROUSEL_MAX_SLIDES) continue;
		const { on: _on, audience: _audience, userIds: _userIds, ...visible } = s;
		slides.push(visible);
	}
	return { ...rest, slides };
}

/** コントロールパネル用。下書き・見せる人も残す。 */
export function normalizeHataCarouselConfig(value: unknown): HataCarouselConfig {
	const { raw, ...rest } = base(value);
	const slides: HataCarouselAdminSlide[] = [];
	for (const item of raw) {
		const s = slide(item);
		if (!s || slides.some(x => x.id === s.id) || slides.length >= HATA_CAROUSEL_MAX_SLIDES) continue;
		slides.push(s);
	}
	return { ...rest, slides };
}

/** 開いたままのあいだに期間が来た／過ぎたスライドを出し入れする（見せおわりの時刻ちょうどで隠す）。 */
export function hataCarouselShowing(slides: readonly HataTodaySlide[], now: Date): HataTodaySlide[] {
	const t = now.getTime();
	return slides.filter(s => (s.start === null || Date.parse(s.start) <= t) && (s.end === null || t < Date.parse(s.end)));
}

/** ボタンはリンクがあるときだけ出す。 */
export function hataCarouselHasButton(s: Pick<HataTodaySlide, 'button' | 'link'>): boolean {
	return s.button.trim() !== '' && s.link !== '';
}

/** 同じ応答を Apps と支援の欄（hata-apps-carousel.ts）も読むので、同時に読むときは 1 回にまとめる */
export async function loadHataCarousel(): Promise<HataCarousel> {
	return normalizeHataCarousel(await shareInflight('hata/hatagoes/carousel/show', () => misskeyApi('hata/hatagoes/carousel/show', {})));
}

// ---- コントロールパネル用 ----

/** `<input type="datetime-local">` の値（端末の時刻）と、保存する ISO 文字列の行き来。 */
export function hataLocalInputValue(iso: string | null): string {
	if (!iso) return '';
	const date = new Date(iso);
	if (!Number.isFinite(date.getTime())) return '';
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function hataIsoFromLocalInput(value: string): string | null {
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
	const date = new Date(value);
	return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** 「11/20 04:00」。年が今年でなければ年も出す。 */
export function hataCarouselTimeLabel(iso: string | null, now = new Date()): string {
	if (!iso) return '';
	const date = new Date(iso);
	const pad = (n: number) => String(n).padStart(2, '0');
	const day = `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
	return date.getFullYear() === now.getFullYear() ? day : `${date.getFullYear()}/${day}`;
}

export function newHataCarouselSlide(existing: readonly { id: string }[]): HataCarouselAdminSlide {
	let id = '';
	do id = `s${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`; while (existing.some(s => s.id === id));
	return {
		id, on: false, kind: 'info', kicker: 'INFORMATION', title: carouselCopy().newNotice, button: '', link: '',
		bg: 'solid', image: null, color: '#2B3A2E', pos: 'left', blur: 0, start: null, end: null, audience: 'all', userIds: [],
	};
}

/** 保存前に、管理者に直してもらうところを返す（サーバーでも同じことを確かめる）。 */
export function hataCarouselConfigProblem(config: HataCarouselConfig): string | null {
	for (const [index, s] of config.slides.entries()) {
		const name = carouselCopyX().slideName({ p: index + 2 });
		if (s.title.trim() === '') return carouselCopyX().emptyTitle({ name });
		if (s.link !== '' && !safeHataTodayHref(s.link)) return carouselCopyX().invalidLink({ name });
		if (s.start && s.end && Date.parse(s.end) <= Date.parse(s.start)) return carouselCopyX().endBeforeStart({ name });
		if (s.audience === 'users' && s.userIds.length === 0) return carouselCopyX().noUsersSelected({ name });
	}
	return null;
}
