/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Endpoints, entities } from 'cherrypick-js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import type { SettingChanger } from '@/settings/change.js';

export type Turn = Endpoints['hata/hatabo/history']['res'][number];
export type Begin = Endpoints['hata/hatabo/begin']['res'];
export type Receipt = Begin['previous'][number];
export type Status = Endpoints['hata/hatabo/finish']['req']['status'];
export type Mode = 'auto' | 'approval';
export type Filters = { scope?: string; who?: string; host?: string; query?: string; from?: string; to?: string; invalid?: boolean };
export type TalkState = { topic?: string; index?: number; counts?: Record<string, number>; word?: string; used?: string[] };
export type Request = { raw: string; intent: Intent; revise?: boolean };
export type OrderTarget = 'simple' | 'hataskey3' | 'code' | 'virtual';
export type OrderDraft = { target: OrderTarget; section: 'timelines' | 'menu'; items: { id: string; label: string; icon: string }[] };
export type Intent = {
	recipeNames?: string[];
	orderTarget?: OrderTarget; orderBase?: string[];
	kind: string;
	verb?: string;
	id?: string;
	committed?: boolean;
	invalid?: boolean; invalidDate?: boolean; invalidTime?: boolean; invalidEnd?: boolean;
	title?: string; description?: string; priority?: string; date?: string; time?: string; end?: string;
	from?: string; to?: string; match?: string; filterDate?: string; filterTime?: string; filterFolder?: string; filterFolderId?: string;
	target?: string; targetId?: string; parentId?: string; parentTitle?: string; projectId?: string; number?: number; project?: string;
	list?: boolean; similar?: boolean; separate?: boolean; onlyDone?: boolean; recent?: string;
	slot?: string; level?: string; statement?: boolean;
	amount?: number; total?: number; genres?: string; platforms?: string; originalTitle?: string; minutes?: number; page?: number; pages?: number; rating?: number; year?: number; author?: string;
	term?: string; unit?: string; status?: string; expectedStatus?: 'going' | 'declined' | 'maybe'; subject?: string; subjectFilter?: string; subjectId?: string;
	developer?: string; publisher?: string; highlights?: string; officialUrl?: string; primaryLanguage?: string; releaseDate?: string;
	viewingMode?: 'subtitled' | 'dubbed' | 'original'; origin?: 'domestic' | 'foreign' | 'co_production' | 'other';
	synopsisSpoiler?: boolean; highlightsSpoiler?: boolean;
	creator?: string; medium?: string; review?: string; memo?: string; category?: string; sessionType?: string;
	favorite?: boolean; recommend?: boolean; spoiler?: boolean; comment?: string;
	app?: string; topic?: string; query?: string; filters?: Filters; by?: string; host?: string;
	visibility?: string; localOnly?: boolean; redraft?: boolean; recipient?: string;
	type?: string; limit?: number; count?: number; countOnly?: boolean;
	input?: string; contextMissing?: boolean; unclosed?: boolean; declined?: boolean;
	value?: string | boolean; section?: string; how?: string; ids?: string[]; item?: string; option?: string; field?: string; on?: boolean;
	mode?: string; family?: string; preview?: string[]; current?: boolean; awaiting?: boolean; all?: boolean;
	/** ひとことの会話として確定した発言。ほかの依頼に読み替えない */
	settled?: boolean;
	unknown?: boolean; pinned?: boolean; enabled?: boolean; key?: string; position?: number; step?: number;
	/** 設定の依頼。phrase は「動きを減らす」のような言い方、misskeyTheme は Misskey のテーマを選ぶ依頼 */
	phrase?: string; misskeyTheme?: boolean;
	notify?: boolean; timings?: string[]; durationDays?: number; emoji?: string; children?: string[]; rsvp?: boolean;
	reference?: string; folder?: string; frequency?: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'; interval?: number; allDay?: boolean; aliases?: string; license?: string; action?: string; color?: string; tag?: string; format?: string;
};

export type Link = { label: string; path?: string; available?: () => boolean; preparePath?: () => string; open?: () => void | Promise<void> };
export type Cell = string | number;
export type Table = { columns: string[]; rows: Cell[][]; barColumn?: number; layout?: 'results' };
export type NotePreview = {
	note?: entities.Note;
	text?: string;
	visibility?: string;
	localOnly?: boolean;
	previous?: string;
	deleted?: boolean;
};
export type NoticeCard = {
	label: string; at: string; read: boolean; actor?: string; body?: string; reaction?: string; files?: number;
	cw?: string; path?: string; activity?: { logId?: string; mediaSessionId?: string; mediaWorkId?: string };
};
export type FormLauncher = (done: () => void, closed: () => void) => Promise<void>;
export type Answer = {
	order?: OrderDraft;
	form?: { label: string; open: FormLauncher };

	text: string;
	table?: Table;
	links?: Link[];
	autoOpen?: boolean;
	profileQr?: boolean;
	suggestions?: string[];
	exampleRequests?: boolean;
	linkedRows?: boolean;
	resultFilters?: { label: string; active: boolean; intent: Intent }[];
	resultPages?: { previous?: Intent; next?: Intent };
	notes?: NotePreview[];
	notices?: NoticeCard[];
	themes?: HataLookTheme[];
	images?: { url: string; name: string }[];
	// 履歴に残すのは操作の要約だけ。検索結果は閲覧時の権限で取得する。
	summary?: string;
};
export type Choice = { label: string; patch: Partial<Intent> };
export type Result = {
	type: 'result';
	answer: Answer;
	context?: Intent;
};
export type Question = {
	type: 'question';
	answer: Answer;
	field?: keyof Intent;
	inputType?: 'text' | 'date' | 'time' | 'number' | 'textarea';
	choices?: Choice[];
};
export type Effect = {
	answer: Answer;
	id?: string;
	version?: string;
	undo?: () => Promise<Resolution>;
};
export type Mutation = {
	type: 'mutation';
	kind: string;
	payload: unknown;
	answer: Answer;
	confirm?: boolean;
	danger?: boolean;
	confirmLabel?: string;
	apply: () => Promise<Effect>;
};
export type Resolution = Result | Question | Mutation;
export type Recent = { intent: Intent; effect: Effect; kind: string };
/** 設定画面の板から HATabo を開いたときの、変更の受け口。changer で変えると見本・知らせ・失敗の戻しが画面と揃う。staged ならほかのサーバーに送る項目もためられる */
export type SettingHost = { changer?: SettingChanger; staged?: boolean };
export type ResolveContext = {
	turnId: string;
	raw: string;
	now: Date;
	signal: AbortSignal;
	previous?: Receipt;
	recent?: Recent[];
	phase: (text: string, search?: boolean) => void;
	settingHost?: SettingHost;
};
export type Resolver = (d: Intent, ctx: ResolveContext) => Promise<Resolution>;
