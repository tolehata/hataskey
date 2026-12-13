/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask Recap の決まりの道具。DOM を使わない純粋な関数だけを置く（場面・名前・日付・ハッシュタグ・文節）。

import type * as Misskey from 'cherrypick-js';

export type HataskRecapStatus = Misskey.entities.HataHataskRecapStatusResponse;
// show と create は同じ形
export type HataskRecapResult = Misskey.entities.HataHataskRecapShowResponse;
export type HataskRecapPersonal = HataskRecapResult['personal'];
export type HataskRecapGlobal = HataskRecapResult['global'];
export type HataskRecapTitleId = HataskRecapPersonal['title']['id'];
export type HataskRecapFeatureKey = HataskRecapPersonal['features'][number]['key'];

// 画面に出す日付と時刻は、端末の時間帯に左右されないよう、すべてこの時間帯で出す
export const HATASK_RECAP_TIME_ZONE = 'Asia/Tokyo';

export const HATASK_RECAP_SCENE_IDS = [
	'cover', 'server-notes', 'server-hours', 'server-online', 'server-emoji', 'server-utage', 'server-flowers', 'newcomers',
	'me', 'my-notes', 'my-emoji', 'features', 'favorite', 'todo', 'my-flowers', 'login', 'hatady', 'together', 'title', 'summary',
] as const;
export type HataskRecapSceneId = typeof HATASK_RECAP_SCENE_IDS[number];

// 場面の長さ（ミリ秒）。summary は自分では進まない
export const HATASK_RECAP_SCENE_DURATIONS: Record<HataskRecapSceneId, number> = {
	'cover': 6000,
	'server-notes': 6500,
	'server-hours': 6500,
	'server-online': 6000,
	'server-emoji': 6500,
	'server-utage': 6500,
	'server-flowers': 6500,
	'newcomers': 6000,
	'me': 4500,
	'my-notes': 6500,
	'my-emoji': 6000,
	'features': 6500,
	'favorite': 5500,
	'todo': 6000,
	'my-flowers': 6500,
	'login': 6500,
	'hatady': 6000,
	'together': 6000,
	'title': 7000,
	'summary': 0,
};

// 記録が始まった日（Asia/Tokyo）。宴は utage_session、ToDo は doneAt を足した日、使った機能は hatask_drop_ledger の始まり。
export const HATASK_RECAP_RECORD_ORIGINS = { utage: '2026-06-10', todo: '2026-08-30', features: '2026-09-26' } as const;

export const HATASK_RECAP_TITLE_ICONS: Record<HataskRecapTitleId, string> = {
	utage: 'ti ti-confetti',
	flower: 'ti ti-plant-2',
	bookworm: 'ti ti-books',
	study: 'ti ti-pencil',
	todo: 'ti ti-checklist',
	emoji: 'ti ti-mood-plus',
	issue: 'ti ti-bulb',
	explorer: 'ti ti-compass',
	attendance: 'ti ti-calendar-check',
	reactor: 'ti ti-mood-heart',
	popular: 'ti ti-heart',
	talker: 'ti ti-messages',
	spreader: 'ti ti-repeat',
	weekend: 'ti ti-calendar-week',
	night: 'ti ti-moon',
	morning: 'ti ti-sunrise',
	daytime: 'ti ti-sun',
	evening: 'ti ti-sunset',
	newcomer: 'ti ti-seedling',
	mypace: 'ti ti-route',
};

// ---- 欄の確かめ（新しい版・欄が無い形でも落ちないための小さな関数） ----

type Rec = Record<string, unknown>;

function rec(v: unknown): Rec | null {
	return typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Rec : null;
}

function num(v: unknown): number | null {
	return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function isNums(v: unknown): boolean {
	return Array.isArray(v) && v.every(x => num(x) != null);
}

// o の欄 keys がどれも数か
function hasNums(o: Rec | null, keys: string[]): o is Rec {
	return o != null && keys.every(k => num(o[k]) != null);
}

function positive(o: Rec, key: string): boolean {
	return (num(o[key]) ?? 0) > 0;
}

function usedFeatures(personal: Rec | null): boolean | null {
	const features = personal?.features;
	if (!Array.isArray(features)) return null;
	return features.some(f => (num(rec(f)?.days) ?? 0) > 0);
}

// 場面ごとの「出すか」。null は読めない（欄が無い・形が違う）ので出さない
const SCENE_RULES: Record<HataskRecapSceneId, (personal: Rec | null, global: Rec | null) => boolean> = {
	'cover': () => true,
	'server-notes': (_p, g) => {
		const n = rec(g?.notes);
		return hasNums(n, ['total']) && isNums(n.months) && isNums(n.hours);
	},
	'server-hours': (_p, g) => isNums(rec(g?.notes)?.hours),
	'server-online': (_p, g) => {
		const a = rec(g?.activePeak);
		return hasNums(a, ['count']) && isNums(a.hours);
	},
	'server-emoji': (_p, g) => Array.isArray(g?.reactions),
	'server-utage': (_p, g) => hasNums(rec(g?.utage), ['succeeded', 'failed']),
	'server-flowers': (_p, g) => hasNums(rec(g?.flowers), ['harvested', 'drops', 'festivalsBloomed']),
	'newcomers': (_p, g) => num(g?.newcomers) != null,
	'me': (p) => p != null,
	'my-notes': (p) => {
		const n = rec(p?.notes);
		return hasNums(n, ['total']) && positive(n, 'total');
	},
	'my-emoji': (p) => {
		const r = rec(p?.reactions);
		return hasNums(r, ['given', 'received']) && (positive(r, 'given') || positive(r, 'received'));
	},
	'features': (p) => usedFeatures(p) === true,
	'favorite': (p) => usedFeatures(p) === true,
	'todo': (p) => num(p?.todosDone) != null && positive(p!, 'todosDone'),
	'my-flowers': (p) => {
		const f = rec(p?.flowers);
		return hasNums(f, ['harvested', 'drops']) && (positive(f, 'harvested') || positive(f, 'drops'));
	},
	'login': (p) => {
		const l = rec(p?.login);
		return hasNums(l, ['days']) && positive(l, 'days');
	},
	'hatady': (p) => {
		const h = rec(p?.hatady);
		return hasNums(h, ['minutes', 'booksFinished']) && (positive(h, 'minutes') || positive(h, 'booksFinished'));
	},
	'together': (p) => {
		const t = rec(p?.together);
		return hasNums(t, ['issues', 'emojiRequests']) && (positive(t, 'issues') || positive(t, 'emojiRequests'));
	},
	'title': (p) => typeof rec(p?.title)?.id === 'string',
	'summary': () => true,
};

/** 出す場面。並びは HATASK_RECAP_SCENE_IDS のまま、当たらない（または読めない）ものだけを抜く。 */
export function hataskRecapScenes(recap: HataskRecapResult): HataskRecapSceneId[] {
	const r = rec(recap);
	const personal = rec(r?.personal);
	const global = rec(r?.global);
	return HATASK_RECAP_SCENE_IDS.filter(id => SCENE_RULES[id](personal, global));
}

/**
 * 出す称号の id と値。知らない id（新しい版のサーバーが足した称号）や称号の欄が無いときは、値を使わない mypace（マイペースな旅人）にする。
 * 称号の場面・まとめのカード・共有の画像は、どれもこれで決める（別々に寄せて食い違わないように）。
 */
export function hataskRecapTitle(title: { id: string; value: number | null } | null | undefined): { id: HataskRecapTitleId; value: number | null } {
	const id = title?.id;
	if (typeof id === 'string' && Object.hasOwn(HATASK_RECAP_TITLE_ICONS, id)) return { id: id as HataskRecapTitleId, value: num(title?.value) };
	return { id: 'mypace', value: null };
}

/** 宴の本人の行は、成功・失敗・阻止のどれかが 0 でないときだけ出す。 */
export function hataskRecapShowsMyUtage(personal: HataskRecapPersonal): boolean {
	const u = rec(personal?.utage);
	if (u == null) return false;
	return positive(u, 'succeeded') || positive(u, 'failed') || positive(u, 'blocked');
}

/** 記録が途中からしか無い注記を出すか。対象の年の 1/1 0:00（Asia/Tokyo）が、記録の始まりの日の 0:00 より前なら出す。 */
export function hataskRecapShowsOriginNote(kind: keyof typeof HATASK_RECAP_RECORD_ORIGINS, year: number): boolean {
	const yearStart = Date.parse(`${String(year).padStart(4, '0')}-01-01T00:00:00+09:00`);
	const origin = Date.parse(`${HATASK_RECAP_RECORD_ORIGINS[kind]}T00:00:00+09:00`);
	return yearStart < origin;
}

/** Apps のタイルを出すか。期間中で、作れるか、作ったことがあるときだけ。 */
export function hataskRecapTileVisible(status: HataskRecapStatus): boolean {
	return status.active && (status.limit > 0 || status.createdAt != null);
}

/** いちばん大きい所の位置（同じなら先）。0 だけ・空なら -1。 */
export function hataskRecapPeakIndex(values: readonly number[]): number {
	let best = -1;
	let max = 0;
	values.forEach((v, i) => {
		if (v > max) {
			max = v;
			best = i;
		}
	});
	return best;
}

export type HataskRecapZoned = { year: number; month: number; day: number; hour: number; minute: number };

const zonedFormat = new Intl.DateTimeFormat('en-US', {
	timeZone: HATASK_RECAP_TIME_ZONE,
	hourCycle: 'h23',
	year: 'numeric',
	month: 'numeric',
	day: 'numeric',
	hour: 'numeric',
	minute: 'numeric',
});

/** ISO の時刻を Asia/Tokyo の年月日時分で読む。 */
export function hataskRecapZoned(iso: string): HataskRecapZoned {
	const out = { year: 0, month: 0, day: 0, hour: 0, minute: 0 };
	for (const p of zonedFormat.formatToParts(new Date(iso))) {
		if (p.type in out) out[p.type as keyof typeof out] = Number(p.value);
	}
	out.hour %= 24;
	return out;
}

/** 使える期間の表示用。終わりは含まないので、endsAt の 1 ミリ秒前を読む。設定が無ければ null。 */
export function hataskRecapPeriod(status: HataskRecapStatus): { start: HataskRecapZoned; end: HataskRecapZoned } | null {
	if (status.startsAt == null || status.endsAt == null) return null;
	const start = Date.parse(status.startsAt);
	const end = Date.parse(status.endsAt);
	if (Number.isNaN(start) || Number.isNaN(end)) return null;
	return {
		start: hataskRecapZoned(new Date(start).toISOString()),
		end: hataskRecapZoned(new Date(end - 1).toISOString()),
	};
}

/** サーバー名。instance.name の前後の空白を除いて使い、空なら host。 */
export function hataskRecapServerName(instanceName: string | null | undefined, host: string): string {
	const name = instanceName?.trim();
	return name ? name : host;
}

// カスタム絵文字の字（:name:・:name@host:）。名前は Misskey の絵文字名の字、host は英数字・.・-
const HATASK_RECAP_EMOJI_CODE = /:[A-Za-z0-9_+-]+(?:@[A-Za-z0-9.-]+)?:/;
const HATASK_RECAP_EMOJI_CODES = new RegExp(HATASK_RECAP_EMOJI_CODE.source, 'g');

/** 利用者名。name からカスタム絵文字を抜き、前後の空白を除いて使う。空なら username。 */
export function hataskRecapDisplayName(user: { name?: string | null; username: string }): string {
	// カスタム絵文字（:name: と :name@host:）は、字のまま出さずに抜く（絵文字は描かない）。抜いたときだけ、続く空白を 1 つに詰める
	const raw = user.name?.trim();
	const name = raw != null && HATASK_RECAP_EMOJI_CODE.test(raw) ? raw.replace(HATASK_RECAP_EMOJI_CODES, '').replace(/\s{2,}/g, ' ').trim() : raw;
	return name ? name : user.username;
}

/** 名前が英数字で終わるとき、続く字との間に入れる空白。 */
export function hataskRecapNameGap(name: string): '' | ' ' {
	return /[A-Za-z0-9]$/.test(name) ? ' ' : '';
}

/** サーバー名から作る共有のハッシュタグ。空白と記号を抜き、残りが空なら #Recap。 */
export function hataskRecapHashtag(serverName: string): string {
	const rest = serverName.replace(/[\s#.,!?、。・:：/'"()（）「」[\]【】<>]/g, '');
	return `#${rest}Recap`;
}

export type HataskRecapTextToken =
	| { kind: 'box'; text: string }
	| { kind: 'text'; text: string }
	| { kind: 'name'; text: string }
	| { kind: 'br' };

type Atom = { t: 'str'; s: string } | { t: 'name'; s: string } | { t: 'br' } | { t: 'sep' };

const NAME_KEYS = new Set(['server', 'name']);

function pushStr(atoms: Atom[], s: string): void {
	if (s === '') return;
	const last = atoms[atoms.length - 1];
	if (last?.t === 'str') last.s += s;
	else atoms.push({ t: 'str', s });
}

/**
 * 訳の文を、表示の部品が描く塊に分ける。
 * - `{server}` `{name}` は名前（name）。ほかの `{…}` は values の字に置きかえる。
 * - `\n` は br。
 * - `/` があれば、`/` で区切った塊のうち名前を含まないものを inline-block の箱（box）にする。`/` が無ければ箱は作らない。
 */
export function hataskRecapTextTokens(src: string, values: Record<string, string> = {}): HataskRecapTextToken[] {
	const slashMode = src.includes('/');

	// 1. 字・名前・改行・区切りの並びにする
	const atoms: Atom[] = [];
	let buf = '';
	const flush = () => {
		pushStr(atoms, buf);
		buf = '';
	};
	for (let i = 0; i < src.length;) {
		const ch = src[i];
		if (ch === '{') {
			const m = /^\{([A-Za-z0-9_]+)\}/.exec(src.slice(i));
			if (m) {
				const value = values[m[1]] ?? '';
				if (NAME_KEYS.has(m[1])) {
					flush();
					atoms.push({ t: 'name', s: value });
				} else {
					buf += value;
				}
				i += m[0].length;
				continue;
			}
		}
		if (ch === '\n') {
			flush();
			atoms.push({ t: 'br' });
		} else if (ch === '/' && slashMode) {
			flush();
			atoms.push({ t: 'sep' });
		} else {
			buf += ch;
		}
		i++;
	}
	flush();

	// 2. 英数字で終わる名前の後ろに ASCII でない字（かな・漢字など）が続くときは、空白を 1 つ入れる（`/` を飛ばして見る。言語は問わない）
	for (let i = 0; i < atoms.length; i++) {
		const a = atoms[i];
		if (a.t !== 'name' || hataskRecapNameGap(a.s) === '') continue;
		let j = i + 1;
		while (atoms[j]?.t === 'sep') j++;
		const next = atoms[j];
		const first = next?.t === 'str' || next?.t === 'name' ? next.s[0] : undefined;
		if (first != null && !/\s/.test(first) && first.charCodeAt(0) > 0x7F) {
			const after = atoms[i + 1];
			if (after?.t === 'str') after.s = ' ' + after.s;
			else atoms.splice(i + 1, 0, { t: 'str', s: ' ' });
		}
	}

	// 3. 塊にして出す
	const out: HataskRecapTextToken[] = [];
	const pushText = (text: string) => {
		if (text === '') return;
		const last = out[out.length - 1];
		if (last?.kind === 'text') last.text += text;
		else out.push({ kind: 'text', text });
	};
	let segment: Atom[] = [];
	const endSegment = () => {
		const hasName = segment.some(a => a.t === 'name');
		if (slashMode && !hasName) {
			const joined = segment.map(a => (a.t === 'str' ? a.s : '')).join('');
			const body = joined.replace(/\s+$/, '');
			if (body !== '') out.push({ kind: 'box', text: body });
			pushText(joined.slice(body.length));
		} else {
			for (const a of segment) {
				if (a.t === 'str') pushText(a.s);
				else if (a.t === 'name' && a.s !== '') out.push({ kind: 'name', text: a.s });
			}
		}
		segment = [];
	};
	for (const a of atoms) {
		if (a.t === 'sep') {
			endSegment();
		} else if (a.t === 'br') {
			endSegment();
			out.push({ kind: 'br' });
		} else {
			segment.push(a);
		}
	}
	endSegment();
	return out;
}
