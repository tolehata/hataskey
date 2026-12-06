/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの輪（第 2 弾 A）：並べ替え・出す/隠す・同じ種類を増やす・新しい種類を足す。焚き火はいつも先頭

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DEFAULT_RING, RING_MAX, MULTI_MAX, normalizeRing, ringHide, ringMove, ringNudge, ringAdd, ringAddable, setEntry, ringYawStep, dotOrder, pageName, DEFAULT_RING_UPPER, ringAnchor, PAGE_KINDS } from '../page-ring.js';

const uids = r => r.map(e => e.uid);

test('the default ring is fire, favorites, the six Hatask pages and the local timeline', () => {
	assert.deepEqual(uids(DEFAULT_RING), ['fire', 'favorites', 'home', 'cal', 'todo', 'mood', 'meal', 'flowers', 'timeline']);
	assert.equal(DEFAULT_RING.at(-1).tl, 'local'); assert.equal(DEFAULT_RING[1].cards, null);
	assert.equal(RING_MAX, 16); assert.equal(MULTI_MAX, 4);
});

test('fire is always first and appears once', () => {
	assert.deepEqual(uids(normalizeRing([{ uid: 'home', kind: 'home' }, { uid: 'fire', kind: 'fire' }, { uid: 'fire', kind: 'fire' }])), ['fire', 'home']);
	assert.deepEqual(uids(normalizeRing([{ uid: 'fire', kind: 'fire' }])), ['fire']);
});

test('unknown kinds, broken uids and repeats are dropped; nothing valid gives the default', () => {
	assert.deepEqual(uids(normalizeRing([{ uid: 'home', kind: 'home' }, { uid: 'home', kind: 'home' }, { uid: 'x', kind: 'x' }, { uid: 'cal-2', kind: 'cal' }, { uid: 'timeline-9', kind: 'timeline', tl: 'home' }, { uid: 'todo', kind: 'mood' }])), ['fire', 'home']);
	assert.deepEqual(uids(normalizeRing([{ kind: 'x' }, 3, null])), uids(DEFAULT_RING));
	assert.deepEqual(uids(normalizeRing('nope')), uids(DEFAULT_RING));
});

test('pages are capped at four of a kind and sixteen in all', () => {
	const tls = [2, 3, 4].map(n => ({ uid: `timeline-${n}`, kind: 'timeline', tl: 'home' }));
	const many = [...DEFAULT_RING, ...tls, ...[2, 3, 4].map(n => ({ uid: `favorites-${n}`, kind: 'favorites' })), { uid: 'hatady', kind: 'hatady' }, { uid: 'hatafeed', kind: 'hatafeed' }];
	const r = normalizeRing(many);
	assert.equal(r.length, 16); assert.deepEqual(r.slice(-1).map(e => e.uid), ['hatady']);
});

test('a broken timeline kind falls back to local; broken cards fall back to null', () => {
	const r = normalizeRing([{ uid: 'timeline', kind: 'timeline', tl: 'mixed' }, { uid: 'favorites', kind: 'favorites', cards: [1, 2] }]);
	assert.equal(r[1].tl, 'local'); assert.equal(r[2].cards, null);
});

test('old saves carry their favorite cards into the first Favorite', () => {
	assert.deepEqual(normalizeRing(null, { legacyFavorites: ['meal', 'todo'] })[1], { uid: 'favorites', kind: 'favorites', cards: ['meal', 'todo'] });
	assert.equal(normalizeRing([{ uid: 'favorites', kind: 'favorites' }], { legacyFavorites: ['meal'] })[1].cards, null);
});

test('hiding removes a page, but never the fire', () => {
	assert.equal(uids(ringHide(DEFAULT_RING, 'cal')).includes('cal'), false);
	assert.deepEqual(uids(ringHide(DEFAULT_RING, 'fire')), uids(DEFAULT_RING));
});

test('pages move around the fire, which stays first', () => {
	assert.deepEqual(uids(ringMove(DEFAULT_RING, 8, 1)).slice(0, 3), ['fire', 'timeline', 'favorites']);
	assert.deepEqual(uids(ringMove(DEFAULT_RING, 2, 0)), uids(DEFAULT_RING));
	assert.deepEqual(uids(ringMove(DEFAULT_RING, 0, 3)), uids(DEFAULT_RING));
	assert.deepEqual(uids(ringNudge(DEFAULT_RING, 'favorites', -1)), uids(DEFAULT_RING));
	assert.deepEqual(uids(ringNudge(DEFAULT_RING, 'home', -1)).slice(1, 3), ['home', 'favorites']);
});

test('a second timeline takes a kind no other timeline shows, and freed numbers are reused', () => {
	let r = ringAdd(DEFAULT_RING, 'timeline');
	assert.deepEqual(r.at(-1), { uid: 'timeline-2', kind: 'timeline', tl: 'home' });
	r = ringAdd(r, 'timeline'); assert.deepEqual(r.at(-1), { uid: 'timeline-3', kind: 'timeline', tl: 'social' });
	r = ringAdd(ringHide(r, 'timeline-2'), 'timeline'); assert.equal(r.at(-1).uid, 'timeline-2');
});

test('a second Favorite starts with the default cards', () => {
	assert.deepEqual(ringAdd(DEFAULT_RING, 'favorites').at(-1), { uid: 'favorites-2', kind: 'favorites', cards: null });
});

test('a hidden page comes back once; a new kind is added once; fire and unknown kinds never', () => {
	assert.equal(ringAdd(ringHide(DEFAULT_RING, 'cal'), 'cal').at(-1).uid, 'cal');
	const once = ringAdd(DEFAULT_RING, 'hatady');
	assert.equal(once.at(-1).uid, 'hatady'); assert.deepEqual(uids(ringAdd(once, 'hatady')), uids(once));
	assert.deepEqual(uids(ringAdd(DEFAULT_RING, 'fire')), uids(DEFAULT_RING));
	assert.deepEqual(uids(ringAdd(DEFAULT_RING, 'nope')), uids(DEFAULT_RING));
});

test('nothing is added past the limits', () => {
	let r = DEFAULT_RING;
	for (let i = 0; i < 5; i++) r = ringAdd(r, 'timeline');
	assert.equal(r.filter(e => e.kind === 'timeline').length, 4);
	for (const k of ['favorites', 'favorites', 'favorites', 'hatady', 'hatafeed', 'notifications']) r = ringAdd(r, k);
	assert.equal(r.length, 16); assert.deepEqual(ringAdd(r, 'notifications'), r);
});

test('the tray lists hidden pages, then more timelines and Favorites, then the new kinds', () => {
	assert.deepEqual(ringAddable(DEFAULT_RING), [
		{ kind: 'favorites', why: 'more' }, { kind: 'timeline', why: 'more' },
		{ kind: 'hatady', why: 'new' }, { kind: 'hatafeed', why: 'new' }, { kind: 'notifications', why: 'new' },
	]);
	assert.deepEqual(ringAddable(ringHide(ringHide(DEFAULT_RING, 'cal'), 'favorites')).slice(0, 2), [{ kind: 'favorites', why: 'hidden' }, { kind: 'cal', why: 'hidden' }]);
});

test('a full ring offers nothing to add', () => {
	let r = DEFAULT_RING;
	for (const k of ['timeline', 'timeline', 'timeline', 'favorites', 'favorites', 'favorites', 'hatady']) r = ringAdd(r, k);
	assert.equal(r.length, 16); assert.deepEqual(ringAddable(r), []);
});

test('each page keeps its own timeline and cards; bad values are ignored', () => {
	const r = setEntry(DEFAULT_RING, 'timeline', { tl: 'global' });
	assert.equal(r.at(-1).tl, 'global'); assert.equal(DEFAULT_RING.at(-1).tl, 'local');
	assert.equal(setEntry(DEFAULT_RING, 'timeline', { tl: 'mixed' }).at(-1).tl, 'local');
	assert.deepEqual(setEntry(DEFAULT_RING, 'favorites', { cards: ['meal'] })[1].cards, ['meal']);
	assert.equal(setEntry(DEFAULT_RING, 'home', { tl: 'global' })[2].tl, undefined);
});

test('the ring is split evenly, and the dots start with the page left of the fire', () => {
	assert.ok(Math.abs(ringYawStep(9) + 2 * Math.PI / 9) < 1e-12);
	assert.ok(Math.abs(ringYawStep(5) + 2 * Math.PI / 5) < 1e-12);
	assert.deepEqual(dotOrder(9), [8, 0, 1, 2, 3, 4, 5, 6, 7]);
	assert.deepEqual(dotOrder(2), [1, 0]); assert.deepEqual(dotOrder(1), [0]);
});

test('page names tell copies apart', () => {
	assert.equal(pageName({ uid: 'favorites', kind: 'favorites' }), 'お気に入り');
	assert.equal(pageName({ uid: 'favorites-3', kind: 'favorites' }), 'お気に入り 3');
	assert.equal(pageName({ uid: 'timeline-2', kind: 'timeline', tl: 'list:sea' }), 'タイムライン（海と船）');
	assert.equal(pageName({ uid: 'hatady', kind: 'hatady' }), 'Hatady');
});

test('new kinds without a page are not offered', () => {
	const offered = ringAddable(DEFAULT_RING, { available: () => false });
	assert.deepEqual(offered.filter(a => a.why === 'new'), []);
});

test('a new kind is offered once its page exists', () => {
	const offered = ringAddable(DEFAULT_RING, { available: kind => kind === 'hatady' });
	assert.deepEqual(offered.filter(a => a.why === 'new').map(a => a.kind), ['hatady']);
});

// ── 臨時のページ（設計 4.9）：輪にないアプリを開くと、今のページのすぐ右に足す。覚えない・3 枚まで・並べる画面に出さない ──
import { TEMP_MAX, openTemp, closeTemp, savedRing, reinsertTemps } from '../page-ring.js';

const base = () => normalizeRing(['fire', 'home', 'cal', 'todo'].map(k => ({ uid: k, kind: k })));

test('opening an app that is not in the ring adds a temporary page just right of the page it was opened from', () => {
	const r = base();
	const { ring, uid, closed } = openTemp(r, { kind: 'hatady', after: 'cal', seq: 1 });
	assert.equal(uid, 'tmp-1');
	assert.equal(closed, undefined);
	assert.deepEqual(uids(ring), ['fire', 'home', 'cal', 'tmp-1', 'todo']);
	assert.deepEqual(ring[3], { uid: 'tmp-1', kind: 'hatady', app: null, name: null, temp: true, from: 'cal' });
	assert.deepEqual(uids(r), ['fire', 'home', 'cal', 'todo']); // 渡した輪は変えない
	// 写しのないアプリは種類 app と、アプリの名前で持つ
	const b = openTemp(r, { kind: 'app', app: 'earthquake', name: '地震・津波', after: 'fire', seq: 2 });
	assert.deepEqual(b.ring[1], { uid: 'tmp-2', kind: 'app', app: 'earthquake', name: '地震・津波', temp: true, from: 'fire' });
	assert.equal(pageName(b.ring[1]), '地震・津波');
	assert.equal(pageName(ring[3]), 'Hatady');
});

test('opening the same app again returns its page and leaves the ring alone', () => {
	const a = openTemp(base(), { kind: 'app', app: 'ranking', name: 'ランキング', after: 'home', seq: 1 });
	const b = openTemp(a.ring, { kind: 'app', app: 'ranking', name: 'ランキング', after: 'todo', seq: 2 });
	assert.equal(b.uid, 'tmp-1');
	assert.deepEqual(uids(b.ring), uids(a.ring));
	// 輪にもとからある種類は、そのページを返す（臨時のページを足さない）
	const c = openTemp(base(), { kind: 'cal', after: 'home', seq: 3 });
	assert.equal(c.uid, 'cal');
	assert.deepEqual(uids(c.ring), uids(base()));
});

test('a fourth temporary page names the oldest one to close, and closing it leaves three', () => {
	let r = base();
	for (const [i, app] of ['ranking', 'recipe', 'review'].entries()) r = openTemp(r, { kind: 'app', app, name: app, after: 'home', seq: i + 1 }).ring;
	assert.equal(TEMP_MAX, 3);
	const four = openTemp(r, { kind: 'app', app: 'analyze', name: 'HATAlyze', after: 'todo', seq: 4 });
	assert.equal(four.uid, 'tmp-4');
	assert.equal(four.closed, 'tmp-1'); // いちばん古いもの（消すのは呼ぶ側が動かしてから）
	assert.equal(four.ring.filter(e => e.temp).length, 4);
	const after = closeTemp(four.ring, four.closed);
	assert.deepEqual(after.filter(e => e.temp).map(e => e.uid), ['tmp-3', 'tmp-2', 'tmp-4']);
	// 臨時でないページは closeTemp では消えない
	assert.deepEqual(uids(closeTemp(after, 'home')), uids(after));
});

test('a fourth temporary page opened from the oldest one closes the next oldest instead, so the page you are on stays', () => {
	let r = base();
	for (const [i, app] of ['ranking', 'recipe', 'review'].entries()) r = openTemp(r, { kind: 'app', app, name: app, after: 'home', seq: i + 1 }).ring;
	// いちばん古い tmp-1 を見ていて、そこから 4 枚目を開く（最後の読み手の I2）
	const four = openTemp(r, { kind: 'app', app: 'analyze', name: 'HATAlyze', after: 'tmp-1', seq: 4 });
	assert.equal(four.closed, 'tmp-2');
	const left = closeTemp(four.ring, four.closed);
	assert.ok(left.some(e => e.uid === 'tmp-1'), 'the page it was opened from stays');
	assert.equal(left.find(e => e.uid === 'tmp-4').from, 'tmp-1');
});

test('temporary pages are never saved, and normalizeRing drops them if they slip in', () => {
	const { ring } = openTemp(base(), { kind: 'hatafeed', after: 'home', seq: 1 });
	assert.deepEqual(uids(savedRing(ring)), ['fire', 'home', 'cal', 'todo']);
	assert.ok(savedRing(ring).every(e => !('temp' in e)));
	assert.deepEqual(uids(normalizeRing(ring)), ['fire', 'home', 'cal', 'todo']);
});

test('after rearranging, temporary pages go back just right of the page they came from, or to the end', () => {
	let r = base();
	r = openTemp(r, { kind: 'hatady', after: 'cal', seq: 1 }).ring; // fire home cal tmp-1 todo
	r = openTemp(r, { kind: 'app', app: 'recipe', name: 'レシピ', after: 'cal', seq: 2 }).ring; // fire home cal tmp-2 tmp-1 todo
	r = openTemp(r, { kind: 'app', app: 'studio', name: 'HataSideStudio', after: 'todo', seq: 3 }).ring; // … todo tmp-3
	const temps = r.filter(e => e.temp);
	// 並べる画面で、cal を先頭のほうへ動かし、todo を隠した
	const saved = ringMove(ringHide(savedRing(r), 'todo'), 2, 1); // fire cal home
	assert.deepEqual(uids(reinsertTemps(saved, temps)), ['fire', 'cal', 'tmp-2', 'tmp-1', 'home', 'tmp-3']);
});

// ── 階ごとの輪（フロアの設計 5.7）：2F は「書斎」が先頭に固定。1F とは別に保存する ──

test('the study is a fixed page named 書斎, and each floor has its own first page', () => {
	assert.deepEqual(PAGE_KINDS.study, { name: '書斎', fixed: true });
	assert.equal(ringAnchor(1), 'fire');
	assert.equal(ringAnchor(2), 'study');
	assert.deepEqual(DEFAULT_RING_UPPER.map(e => e.uid), ['study', 'todo', 'hatady', 'cal']);
});

test('the 2F ring starts with the study, todo, Hatady and calendar', () => {
	assert.deepEqual(normalizeRing(null, { floor: 2 }).map(e => e.kind), ['study', 'todo', 'hatady', 'cal']);
	// 既定の輪を返しても、既定そのものは変えられない
	const r = normalizeRing(null, { floor: 2 });
	r[1].kind = 'x';
	assert.equal(DEFAULT_RING_UPPER[1].kind, 'todo');
});

test('the study is fixed first on 2F, and the fire never appears there', () => {
	const r = normalizeRing([{ uid: 'fire', kind: 'fire' }, { uid: 'todo', kind: 'todo' }, { uid: 'study', kind: 'study' }], { floor: 2 });
	assert.deepEqual(r.map(e => e.kind), ['study', 'todo']);
	assert.deepEqual(ringHide(r, 'study', { floor: 2 }).map(e => e.kind), ['study', 'todo']);
	// 保存が壊れて焚き火しか入っていなくても、書斎を先頭にした輪になる（Review Focus 5）
	assert.deepEqual(normalizeRing([{ uid: 'fire', kind: 'fire' }], { floor: 2 }).map(e => e.kind), ['study']);
	// 1F の輪に書斎が紛れていたら捨てる
	assert.deepEqual(normalizeRing([{ uid: 'study', kind: 'study' }, { uid: 'todo', kind: 'todo' }]).map(e => e.kind), ['fire', 'todo']);
});

test('the study cannot be added on 1F, and the fire cannot be added on 2F', () => {
	assert.ok(!ringAddable(normalizeRing(null), {}).some(a => a.kind === 'study'));
	assert.ok(!ringAddable(normalizeRing(null, { floor: 2 }), { floor: 2 }).some(a => a.kind === 'fire'));
	assert.deepEqual(ringAdd(normalizeRing(null), 'study').map(e => e.kind), normalizeRing(null).map(e => e.kind));
	const up = normalizeRing(null, { floor: 2 });
	assert.deepEqual(ringAdd(up, 'fire', { floor: 2 }).map(e => e.kind), up.map(e => e.kind));
});

test('on 1F nothing changes when the floor is left out', () => {
	assert.deepEqual(normalizeRing(null), normalizeRing(null, { floor: 1 }));
	assert.equal(normalizeRing(null)[0].kind, 'fire');
});

test('hidden default pages offered on 2F come from the 2F defaults', () => {
	const r = ringHide(normalizeRing(null, { floor: 2 }), 'hatady', { floor: 2 });
	const offers = ringAddable(r, { floor: 2 });
	assert.deepEqual(offers.filter(a => a.kind === 'hatady'), [{ kind: 'hatady', why: 'hidden' }], 'offered once, as hidden');
	// 1F の既定（お気に入り・ホームなど）は、2F では「隠したもの」ではない
	assert.ok(!offers.some(a => a.kind === 'home' && a.why === 'hidden'));
});

