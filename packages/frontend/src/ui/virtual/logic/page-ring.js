/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの輪（第 2 弾 A）。輪に出すページの並びを、uid のついた項目の配列で持つ。three も DOM も使わない。
// 焚き火はいつも 0 番（景色の向き 0°）で、隠せない・増やせない・動かせない。ほかのページは焚き火の右から順に並び、
// 最後のページが焚き火の左どなりになる。タイムラインと Favorite は 4 枚まで増やせ、全部で 16 枚まで。
// どの関数も、渡した配列も中の項目も変えずに、新しい配列を返す（選ぶ画面で × を押したら、元の並びのまま捨てられるように）。
// 2F（フロアの設計 5.7）は別の輪で、焚き火の代わりに「書斎」（何も重ねずに部屋を眺めるページ）が先頭に固定。
// 焚き火は 2F に、書斎は 1F に足せない。階を受け取る関数は、階を省くと 1F（今までと同じ）。

import { isTimelineKey, nextFreeTimeline, timelineLabel } from './timeline-kinds.js';
import { FLOORS } from './floors.js';

export const PAGE_KINDS = Object.freeze({
	fire: Object.freeze({ name: '焚き火', fixed: true }),
	study: Object.freeze({ name: '書斎', fixed: true }),
	favorites: Object.freeze({ name: 'お気に入り', multi: true }),
	home: Object.freeze({ name: 'ホーム' }),
	cal: Object.freeze({ name: 'カレンダー' }),
	todo: Object.freeze({ name: 'ToDo' }),
	mood: Object.freeze({ name: 'きもち' }),
	meal: Object.freeze({ name: 'ごはん' }),
	flowers: Object.freeze({ name: 'おはな' }),
	timeline: Object.freeze({ name: 'タイムライン', multi: true }),
	hatady: Object.freeze({ name: 'Hatady', fresh: true }),
	hatafeed: Object.freeze({ name: 'HataFeed', fresh: true }),
	notifications: Object.freeze({ name: '通知', fresh: true }),
});

export const RING_MAX = 16;
export const MULTI_MAX = 4;

const freeze = e => Object.freeze({ ...e, ...(e.cards ? { cards: Object.freeze([...e.cards]) } : {}) });
export const DEFAULT_RING = Object.freeze([
	{ uid: 'fire', kind: 'fire' },
	{ uid: 'favorites', kind: 'favorites', cards: null },
	{ uid: 'home', kind: 'home' },
	{ uid: 'cal', kind: 'cal' },
	{ uid: 'todo', kind: 'todo' },
	{ uid: 'mood', kind: 'mood' },
	{ uid: 'meal', kind: 'meal' },
	{ uid: 'flowers', kind: 'flowers' },
	{ uid: 'timeline', kind: 'timeline', tl: 'local' },
].map(freeze));

/** 2F の既定の輪：書斎・ToDo・Hatady・カレンダー（集中に向くページ） */
export const DEFAULT_RING_UPPER = Object.freeze([
	{ uid: 'study', kind: 'study' },
	{ uid: 'todo', kind: 'todo' },
	{ uid: 'hatady', kind: 'hatady' },
	{ uid: 'cal', kind: 'cal' },
].map(freeze));

/** その階の輪の先頭（固定のページ）の種類。1F は焚き火、2F は書斎 */
export function ringAnchor(floor) {
	return FLOORS[floor === 2 ? 2 : 1].anchor;
}
const defaultsFor = floor => (floor === 2 ? DEFAULT_RING_UPPER : DEFAULT_RING);
// 本物のホームのカードは 19 枚。名前は短い英字（prefs.js の favorites と同じ決め方）
const validCards = v => Array.isArray(v) && v.length <= 19 && v.every(id => typeof id === 'string' && id.length <= 32);
const copy = e => ({ ...e, ...(Array.isArray(e.cards) ? { cards: [...e.cards] } : {}) });

/** 種類ごとの、その項目の形（増やせる種類の uid は 種類 か 種類-2〜4） */
function uidFits(uid, kind) {
	if (uid === kind) return true;
	const m = /^([a-z]+)-(\d)$/.exec(uid);
	return !!m && m[1] === kind && !!PAGE_KINDS[kind]?.multi && +m[2] >= 2 && +m[2] <= MULTI_MAX;
}

/** 種類ごとに持つ値をそろえた項目（タイムラインは tl、Favorite は cards をいつも持つ） */
function shape(uid, kind, { tl, cards } = {}) {
	if (kind === 'timeline') return { uid, kind, tl: isTimelineKey(tl) ? tl : 'local' };
	if (kind === 'favorites') return { uid, kind, cards: validCards(cards) ? [...cards] : null };
	return { uid, kind };
}

/**
 * 保存されていた並びを、使える輪にする。その階の先頭（1F は焚き火、2F は書斎）が先頭に 1 つ。使える項目が 1 つもなければ既定の輪。
 * もう一方の階の先頭は捨てる。legacyFavorites は前の版の保存（お気に入りのカードの並びだけ）。並びが保存されていないときだけ、1 枚目の Favorite に移す
 */
export function normalizeRing(raw, { legacyFavorites = null, floor = 1 } = {}) {
	const fallback = () => defaultsFor(floor).map(e => (e.kind === 'favorites' ? shape(e.uid, e.kind, { cards: legacyFavorites }) : copy(e)));
	if (!Array.isArray(raw)) return fallback();
	const anchor = ringAnchor(floor);
	const out = [{ uid: anchor, kind: anchor }];
	let valid = 0;
	for (const e of raw) {
		if (!e || typeof e !== 'object' || typeof e.uid !== 'string' || typeof e.kind !== 'string' || !PAGE_KINDS[e.kind] || !uidFits(e.uid, e.kind)) continue;
		valid++;
		if (PAGE_KINDS[e.kind].fixed || out.some(x => x.uid === e.uid) || out.length >= RING_MAX) continue;
		if (PAGE_KINDS[e.kind].multi && out.filter(x => x.kind === e.kind).length >= MULTI_MAX) continue;
		out.push(shape(e.uid, e.kind, e));
	}
	return valid ? out : fallback();
}

/** uid のページを隠す。先頭の固定のページ（焚き火・書斎）は隠せない */
export function ringHide(ring, uid, { floor = 1 } = {}) {
	if (uid === ringAnchor(floor) || PAGE_KINDS[ring.find(e => e.uid === uid)?.kind]?.fixed) return ring.map(copy);
	return ring.filter(e => e.uid !== uid).map(copy);
}

/** from 番目を to 番目へ。焚き火（0 番）は動かせず、ほかのページも 0 番へは入れない */
export function ringMove(ring, from, to) {
	const out = ring.map(copy);
	if (![from, to].every(i => Number.isInteger(i) && i >= 1 && i < ring.length)) return out;
	const [x] = out.splice(from, 1);
	out.splice(to, 0, x);
	return out;
}

/** uid を 1 つ前（-1）か後ろ（1）へ */
export function ringNudge(ring, uid, dir) {
	const i = ring.findIndex(e => e.uid === uid);
	return i < 1 ? ring.map(copy) : ringMove(ring, i, i + dir);
}

/** 種類を 1 枚足す（後ろへ）。上限や、すでに出ている 1 つだけの種類、固定のページ（焚き火・書斎。どちらの階にも足せない）なら変えない */
export function ringAdd(ring, kind, { floor = 1 } = {}) {
	const k = PAGE_KINDS[kind];
	if (!k || k.fixed || ring.length >= RING_MAX) return ring.map(copy);
	if (!k.multi) return ring.some(e => e.kind === kind) ? ring.map(copy) : [...ring.map(copy), { uid: kind, kind }];
	if (ring.filter(e => e.kind === kind).length >= MULTI_MAX) return ring.map(copy);
	const used = new Set(ring.map(e => e.uid));
	let uid = kind;
	for (let n = 2; used.has(uid) && n <= MULTI_MAX + 1; n++) uid = `${kind}-${n}`;
	const tl = kind === 'timeline' ? nextFreeTimeline(ring.filter(e => e.kind === 'timeline').map(e => e.tl)) : undefined;
	return [...ring.map(copy), shape(uid, kind, { tl })];
}

/**
 * 足せるページ。隠したもの（その階の既定の輪の順）→ もう 1 枚足せるもの → 新しい種類。16 枚あるときは空。
 * 新しい種類は、中身（写し）があるものだけ（available が false の種類を足すと、景色と点だけの空のページになるため）。
 * 既定の輪にある種類（2F の Hatady など）は、隠したものとしてだけ出す
 * @param {{ available?: (kind: string) => boolean, floor?: 1|2 }} [opts]
 */
export function ringAddable(ring, { available = () => true, floor = 1 } = {}) {
	if (ring.length >= RING_MAX) return [];
	const has = kind => ring.some(e => e.kind === kind);
	const defaults = defaultsFor(floor);
	const hidden = defaults.filter(e => !PAGE_KINDS[e.kind].fixed && !has(e.kind)).map(e => ({ kind: e.kind, why: 'hidden' }));
	const more = ['favorites', 'timeline'].filter(k => has(k) && ring.filter(e => e.kind === k).length < MULTI_MAX).map(k => ({ kind: k, why: 'more' }));
	const fresh = Object.keys(PAGE_KINDS).filter(k => PAGE_KINDS[k].fresh && !has(k) && available(k) && !defaults.some(e => e.kind === k)).map(k => ({ kind: k, why: 'new' }));
	return [...hidden, ...more, ...fresh];
}

/** そのページのタイムラインの種類（tl）や、Favorite のカード（cards）を変える。合わない値は捨てる */
export function setEntry(ring, uid, patch) {
	return ring.map(e => {
		const c = copy(e);
		if (e.uid !== uid) return c;
		if (e.kind === 'timeline' && isTimelineKey(patch.tl)) c.tl = patch.tl;
		if (e.kind === 'favorites' && 'cards' in patch && (patch.cards === null || validCards(patch.cards))) c.cards = patch.cards ? [...patch.cards] : null;
		return c;
	});
}

/** 1 ページごとの向き（右へ回る）。輪を均等に割る */
export function ringYawStep(n) {
	return -2 * Math.PI / Math.max(1, n);
}

/** ページの点の左からの並び（輪の番号）。左端は焚き火の左どなり（最後のページ） */
export function dotOrder(n) {
	if (n <= 1) return [0];
	return [n - 1, ...Array.from({ length: n - 1 }, (_, i) => i)];
}

/** ページの名前（読み上げ・ページの点）。タイムラインは種類を、2 枚目からの Favorite は番号を添える。写しのないアプリの臨時のページは、本物のボタンの名前 */
export function pageName(entry) {
	if (entry.kind === 'app') return entry.name ?? '';
	const base = PAGE_KINDS[entry.kind]?.name ?? '';
	if (entry.kind === 'timeline') return `${base}（${timelineLabel(entry.tl ?? 'local')}）`;
	const m = entry.temp ? null : /-(\d)$/.exec(entry.uid); // 臨時のページの番号（tmp-N）は名前に添えない
	return m ? `${base} ${m[1]}` : base;
}

// ── 臨時のページ（設計 4.9）：輪にないアプリを開いたとき、今のページのすぐ右に足すページ。覚えない（保存に入れない）・3 枚まで。
// 項目は { uid: 'tmp-番号', kind, app, name, temp: true, from }。写しのあるアプリは kind がそのページの種類、写しのないアプリは
// kind が 'app' で、app にアプリの名前（data-hata-feature）、name に本物のボタンの名前。from は開いた元のページの uid ──
export const TEMP_MAX = 3;
const tmpNum = uid => Number(/^tmp-(\d+)$/.exec(uid)?.[1] ?? 0);

/**
 * 臨時のページを開く。同じアプリ（写しのあるアプリは同じ種類）のページが輪にあれば、そのページの uid を返して輪は変えない。
 * 4 枚目になるときは、いちばん古い臨時のページを closed で返す（輪にはまだ残す。消える動きのあとで呼ぶ側が closeTemp する）
 * @param {object[]} ring
 * @param {{ kind: string, app?: string | null, name?: string | null, after: string, seq?: number }} opts after は開いた元のページの uid、seq は番号（省くと今ある最大＋1）
 * @returns {{ ring: object[], uid: string, closed?: string }}
 */
export function openTemp(ring, { kind, app = null, name = null, after, seq }) {
	const out = ring.map(copy);
	const same = kind === 'app' ? out.find(e => e.kind === 'app' && e.app === app) : out.find(e => e.kind === kind);
	if (same) return { ring: out, uid: same.uid };
	const n = seq ?? Math.max(0, ...out.map(e => tmpNum(e.uid))) + 1;
	const entry = { uid: `tmp-${n}`, kind, app, name, temp: true, from: after };
	const at = out.findIndex(e => e.uid === after);
	out.splice(at < 0 ? out.length : at + 1, 0, entry);
	const res = { ring: out, uid: entry.uid };
	const older = out.filter(e => e.temp && e !== entry);
	// 4 枚目なら、いちばん古いものを閉じる。ただし開いた元（いま見ている臨時のページ）は閉じず、その次に古いもの
	const pick = older.filter(e => e.uid !== after);
	if (older.length >= TEMP_MAX) res.closed = pick.reduce((a, b) => (tmpNum(b.uid) < tmpNum(a.uid) ? b : a)).uid;
	return res;
}

/** 臨時のページを輪から抜く（臨時でないページは抜かない） */
export function closeTemp(ring, uid) {
	return ring.filter(e => !(e.temp && e.uid === uid)).map(copy);
}

/** 保存する輪（臨時のページを除く） */
export function savedRing(ring) {
	return ring.filter(e => !e.temp).map(copy);
}

/**
 * 並べ終えた輪（臨時のページを除いたもの）に、臨時のページを戻す。開いた元のページのすぐ右（同じ元から開いた臨時のページが続くなら、その後ろ）へ。
 * 元のページがなければ最後へ。temps は今の輪の順
 */
export function reinsertTemps(saved, temps) {
	const out = saved.map(copy);
	for (const t of temps) {
		const at = out.findIndex(e => e.uid === t.from);
		if (at < 0) {
			out.push(copy(t));
			continue;
		}
		let j = at + 1;
		while (out[j]?.temp && out[j].from === t.from) j++;
		out.splice(j, 0, copy(t));
	}
	return out;
}
