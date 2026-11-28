/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes の「今日の窓」（カルーセル）の API の形。

import {
	HATAGOES_APPS_CAROUSEL_APPS, HATAGOES_APPS_CAROUSEL_COLORS, HATAGOES_APPS_CAROUSEL_MAX, HATAGOES_APPS_CAROUSEL_SHAPES,
	HATAGOES_CAROUSEL_AUDIENCES, HATAGOES_CAROUSEL_BGS, HATAGOES_CAROUSEL_KINDS, HATAGOES_CAROUSEL_LIMITS,
	HATAGOES_CAROUSEL_MAX_SLIDES, HATAGOES_CAROUSEL_MAX_USERS, HATAGOES_CAROUSEL_POSITIONS, HATAGOES_CAROUSEL_TRANSITIONS, HATAGOES_SUPPORT_COMMUNITY_MAX,
} from '@/core/hatagoes-carousel.js';

const bool = { type: 'boolean', nullable: false } as const;
const text = (maxLength: number) => ({ type: 'string', nullable: false, maxLength }) as const;
const time = { type: 'string', nullable: true, maxLength: 40 } as const;

export const hatagoesCarouselSettingsSchema = {
	type: 'object', nullable: false,
	properties: {
		auto: bool, loop: bool, arrows: bool, dots: bool, pauseHover: bool,
		interval: { type: 'integer', nullable: false, minimum: 3, maximum: 20 },
		transition: { type: 'string', nullable: false, enum: HATAGOES_CAROUSEL_TRANSITIONS },
	},
	required: ['auto', 'loop', 'arrows', 'dots', 'pauseHover', 'interval', 'transition'],
	additionalProperties: false,
} as const;

const lookProperties = {
	bg: { type: 'string', nullable: false, enum: HATAGOES_CAROUSEL_BGS },
	image: { type: 'string', nullable: true, maxLength: HATAGOES_CAROUSEL_LIMITS.image },
	color: { type: 'string', nullable: false, pattern: '^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' },
	pos: { type: 'string', nullable: false, enum: HATAGOES_CAROUSEL_POSITIONS },
	blur: { type: 'integer', nullable: false, minimum: 0, maximum: 24 },
} as const;
const lookRequired = ['bg', 'image', 'color', 'pos', 'blur'] as const;

export const hatagoesCarouselGreetingSchema = {
	type: 'object', nullable: false,
	properties: { ...lookProperties, mascot: bool },
	required: [...lookRequired, 'mascot'],
	additionalProperties: false,
} as const;

const publicSlideProperties = {
	...lookProperties,
	id: { type: 'string', nullable: false, pattern: '^[A-Za-z0-9_-]{1,32}$' },
	kind: { type: 'string', nullable: false, enum: HATAGOES_CAROUSEL_KINDS },
	kicker: text(HATAGOES_CAROUSEL_LIMITS.kicker),
	title: text(HATAGOES_CAROUSEL_LIMITS.title),
	button: text(HATAGOES_CAROUSEL_LIMITS.button),
	link: text(HATAGOES_CAROUSEL_LIMITS.link),
	start: time,
	end: time,
} as const;
const publicSlideRequired = [...lookRequired, 'id', 'kind', 'kicker', 'title', 'button', 'link', 'start', 'end'] as const;

export const hatagoesCarouselSlideSchema = {
	type: 'object', nullable: false,
	properties: {
		...publicSlideProperties,
		on: bool,
		audience: { type: 'string', nullable: false, enum: HATAGOES_CAROUSEL_AUDIENCES },
		// 旗鯖fork(2026-11-29): 見せる人が users・notUsers のときに使う、選んだ人たち。省略できる（前からある管理画面・保存値には無い）
		userIds: { type: 'array', nullable: false, maxItems: HATAGOES_CAROUSEL_MAX_USERS, items: { type: 'string', nullable: false, pattern: '^[a-zA-Z0-9]{1,32}$' } },
	},
	required: [...publicSlideRequired, 'on', 'audience'],
	additionalProperties: false,
} as const;

// 旗鯖fork: Hatask 統合の段階④。スマホの Apps タブのカルーセルと、統合ホームの支援の欄。
export const hatagoesAppsSlideSchema = {
	type: 'object', nullable: false,
	properties: {
		id: { type: 'string', nullable: false, pattern: '^[A-Za-z0-9_-]{1,32}$' },
		app: { type: 'string', nullable: false, enum: HATAGOES_APPS_CAROUSEL_APPS },
		text: text(HATAGOES_CAROUSEL_LIMITS.appText),
		color: { type: 'string', nullable: false, enum: HATAGOES_APPS_CAROUSEL_COLORS },
		shape: { type: 'string', nullable: false, enum: HATAGOES_APPS_CAROUSEL_SHAPES },
	},
	required: ['id', 'app', 'text', 'color', 'shape'],
	additionalProperties: false,
} as const;

export const hatagoesSupportColumnSchema = {
	type: 'object', nullable: false,
	properties: {
		visible: bool,
		community: {
			type: 'array', nullable: false, maxItems: HATAGOES_SUPPORT_COMMUNITY_MAX,
			items: {
				type: 'object', nullable: false,
				properties: { label: text(HATAGOES_CAROUSEL_LIMITS.communityLabel), url: text(HATAGOES_CAROUSEL_LIMITS.link) },
				required: ['label', 'url'],
				additionalProperties: false,
			},
		},
		showStatus: bool,
		benefitsButton: bool,
	},
	required: ['visible', 'community', 'showStatus', 'benefitsButton'],
	additionalProperties: false,
} as const;

const appsArraySchema = { type: 'array', nullable: false, maxItems: HATAGOES_APPS_CAROUSEL_MAX, items: hatagoesAppsSlideSchema } as const;

/** 管理の更新で受け取る形。apps と support は省略でき、省略したときは今の値を残す（HataGoes のカルーセルの管理画面はこの2つを送らない）。 */
export const hatagoesCarouselConfigSchema = {
	type: 'object', nullable: false,
	properties: {
		settings: hatagoesCarouselSettingsSchema,
		greeting: hatagoesCarouselGreetingSchema,
		slides: { type: 'array', nullable: false, maxItems: HATAGOES_CAROUSEL_MAX_SLIDES, items: hatagoesCarouselSlideSchema },
		apps: appsArraySchema,
		support: hatagoesSupportColumnSchema,
	},
	required: ['settings', 'greeting', 'slides'],
	additionalProperties: false,
} as const;

/** 管理の取得・更新が返す形（いつも全部そろっている）。 */
export const hatagoesCarouselConfigResSchema = {
	...hatagoesCarouselConfigSchema,
	properties: { ...hatagoesCarouselConfigSchema.properties, apps: appsArraySchema, support: hatagoesSupportColumnSchema },
	required: ['settings', 'greeting', 'slides', 'apps', 'support'],
} as const;

export const hatagoesCarouselPublicSchema = {
	type: 'object', nullable: false,
	properties: {
		settings: hatagoesCarouselSettingsSchema,
		greeting: hatagoesCarouselGreetingSchema,
		slides: {
			type: 'array', nullable: false,
			items: { type: 'object', nullable: false, properties: publicSlideProperties, required: publicSlideRequired },
		},
		apps: appsArraySchema,
		support: hatagoesSupportColumnSchema,
	},
	required: ['settings', 'greeting', 'slides', 'apps', 'support'],
} as const;
