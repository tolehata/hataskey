<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
火から立ちのぼる投稿のカプセル（設計 6.6 行 1。モック ui/capsules-ui.js の spawn・見極め・expand・collapse・shut・openCard と、
index.html 373〜436 行の #capsules・.cap* の写し）。virtual.vue の #v-capsules（景色の capsuleLayer）の中に、たたんだ札を描く。
- 一覧は景色の capsulesChanged（key は id）。景色は [data-capsule-id] の要素の transform・opacity・z-index・visibility と層の --day を
  毎コマ書くので、ここではその 4 つを縛らない（style は大きさの変化の幅と高さだけ、要素へ直に書く）。
- 本物の投稿は控え（data/capsule-notes.ts）から引く。控えにない id は字だけの札にし、広げない。
- 本体（[data-capsule-main]）の押しは景色が capsuleTap で知らせる（なぞってページを送った指は景色が除く）。ここはカードを開く。
- マウス・ペンで動かして乗せると広がる（logic/capsule-hover.js の createHoverIntent。時計は景色のコマの dt）。キーボードで選んだときも広がる。
  指では広げない（押すとカードが開く）。広げたら広げきった大きさを測って景色の setCapsuleOpen に渡し、閉じたら null を渡す。
  景色が閉じた（capsulesChanged の openId が null：ページを移った・止めた・本体を押した）ら閉じる。
- 広げたカードの中身は VCapsuleFull（はじめて広げるときに作り、閉じても残す）。
- Esc は UI V の積み重ね（esc.ts）に、広げている間だけ入れる。閉じたら本体へフォーカスを返す。
open・closing・sizing の class は、モックと同じく大きさを測る前後に要素へ直に付け外しする（描き直しを待つと測れない）。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける
（景色の world/readability.js・swipe.js が .cap・.cap.open を素の名前で探す）。
-->

<template>
<TransitionGroup :css="false" @leave="leaveProjection">
<div
	v-for="cap in caps"
	:key="cap.id"
	:ref="el => bindCap(cap.id, el)"
	:class="[c('cap'), cap.mine ? c('own') : []]"
	role="group"
	:aria-label="labelOf(cap)"
	:data-capsule-id="cap.id"
	:data-hataria="hataria || undefined"
	@pointerenter="onPointerEnter(cap.id, $event)"
	@pointermove="onPointerMove(cap.id, $event)"
	@pointerleave="onPointerLeave(cap.id, $event)"
	@focusin="onFocusIn(cap.id)"
	@focusout="onFocusOut(cap.id, $event)"
>
	<div :class="c('cap-clip')">
		<button
			:ref="el => bindMain(cap.id, el)"
			type="button"
			:class="c('cap-main')"
			data-capsule-main
			:aria-label="labelOf(cap)"
			:aria-expanded="notes.get(cap.id) ? openId === cap.id : undefined"
		>
			<canvas v-face="{ person: personOf(cap), image: faces.get(cap.id) ?? null, size: 56 }" :class="c('cap-av')"></canvas>
			<span v-if="notes.get(cap.id)?.cw != null" :class="c('cap-text', 'cap-cw')"><i class="ti ti-eye-off" aria-hidden="true"></i>{{ cap.text }}</span>
			<span v-else-if="cap.text" :class="c('cap-text')">{{ cap.text }}</span>
			<span v-else :class="c('cap-text')"><i class="ti ti-photo" aria-hidden="true"></i>{{ T.image }}</span>
		</button>
		<VCapsuleFull
			v-if="built.has(cap.id) && notes.get(cap.id)"
			:note="notes.get(cap.id)!"
			:own="cap.mine"
			:image="faces.get(cap.id) ?? null"
			:calm="calm"
			@change="n => notes.put(n)"
			@refit="refit(cap.id)"
			@reply="reply(cap.id)"
			@openCard="openCard(cap.id)"
		/>
	</div>
	<span :class="c('cap-tail')"></span>
	<span v-if="hataria && !calm" :class="$style.pixels" aria-hidden="true" data-pixels>
		<i v-for="i in (cap.arrival === 'quiet' ? 1 : 3)" :key="i"></i>
	</span>
</div>
</TransitionGroup>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, shallowReactive, shallowRef, useCssModule, watch } from 'vue';
import { createHoverIntent } from '../logic/capsule-hover.js';
import { SWITCH_MS, switchPhase } from '../logic/hataria-capsules.js';
import { loadAvatarImage } from '../data/avatar.js';
import { toPerson } from '../data/presence.js';
import { personLook } from '../person-look.js';
import { escStack } from '../esc.js';
import { V_ACTIONS, V_WORLD } from '../inject.js';
import { vFace } from './face.js';
import VCapsuleFull from './VCapsuleFull.vue';
import type * as Misskey from 'cherrypick-js';
import type { VCapsuleNotes } from '../data/capsule-notes.js';
import type { VCapsuleTimeline, VCapsuleView, VPerson } from '../world-types.js';
import { i18n } from '@/i18n.js';
import { userName } from '@/filters/user.js';

const props = defineProps<{
	/** 本物の投稿の控え（virtual.vue が作り、火のタイムラインと送った投稿を入れる） */
	notes: VCapsuleNotes;
	/** 動きを減らす設定（大きさをすぐ変え、リアクションの弾みをなくす。モックの calm） */
	calm: boolean;
	hataria?: boolean;
	timeline?: VCapsuleTimeline;
}>();

/** 広がる・すぼむ時間（CSS の .cap.sizing と合わせる。モックの SIZE_MS） */
const SIZE_MS = 340;
const ESC_ID = 'capsule';

const T = computed(() => i18n.ts._hata._uiV.capsules);
const world = inject(V_WORLD, null);
const actions = inject(V_ACTIONS, null);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** 測る前後に要素へ直に付け外しする class（open・closing・sizing） */
function setClass(el: HTMLElement, name: string, on: boolean) {
	for (const n of c(name)) el.classList.toggle(n, on);
}

/** カプセルごとの見極めと大きさの変化の覚え（描き直しには使わない） */
type CapState = {
	id: string;
	hover: ReturnType<typeof createHoverIntent>;
	opened: boolean;
	/** 大きさの変化の番号（新しい変化が始まったら、古い締めは何もしない） */
	sizeToken: number;
	timer: number | null;
	/** 控えに投稿がないときの作った顔 */
	madeFace: VPerson;
};

/** 出ているカプセル（景色の capsulesChanged の並び） */
const caps = shallowRef<VCapsuleView[]>([]);
/** 広げているカプセル */
const openId = shallowRef<string | null>(null);
/** 広げたカードを作ったカプセル（閉じても残す） */
const built = shallowReactive(new Set<string>());
/** 読めた本人の絵 */
const faces = shallowReactive(new Map<string, HTMLImageElement>());
const states = new Map<string, CapState>();
const capEls = new Map<string, HTMLElement>();
const mainEls = new Map<string, HTMLButtonElement>();
/** 景色のコマで進める時計（ms） */
let clock = 0;
/** Esc で本体へフォーカスを返している間（返したフォーカスで開き直さない） */
let restoring = false;
let disposed = false;

// 景色はタイムラインを替えた時点で旧一覧を空にする。消えかけの投影は元の要素のまま、
// 景色の位置計算、読み上げ、操作の対象から外す。粒子は文字を読み取らず枠の中に配置する。
const retiring = new Set<Element>();
const finishes = new Set<() => void>();
let switchedAt = -Infinity;

function clearProjections() {
	retiring.clear();
	for (const finish of finishes) finish();
	switchedAt = -Infinity;
}

watch([() => props.timeline, () => props.hataria, () => props.calm], ([id, on, calm], [old, was]) => {
	// 組み上がる前に再度切り替えた場合、その途中の本文はフェードのためにも表示しない。
	const hidden = performance.now() - switchedAt < 400;
	clearProjections();
	if (!on || !was || calm || id === old) return;
	switchedAt = performance.now();
	if (hidden) return;
	for (const el of capEls.values()) retiring.add(el);
	void nextTick(() => retiring.clear());
});

function afterProjection(ms: number, fn: () => void) {
	const finish = () => {
		finishes.delete(finish);
		window.clearTimeout(timer);
		fn();
	};
	const timer = window.setTimeout(finish, ms);
	finishes.add(finish);
}

function leaveProjection(el: Element, done: () => void) {
	if (!(el instanceof HTMLElement) || !retiring.delete(el)) {
		done();
		return;
	}
	el.removeAttribute('data-capsule-id');
	el.setAttribute('inert', '');
	el.dataset.projection = 'split';
	afterProjection(SWITCH_MS, done);
}

function project(el: HTMLElement) {
	const elapsed = performance.now() - switchedAt;
	if (switchPhase(elapsed) === 'done') {
		el.dataset.projection = 'arrival';
		afterProjection(880, () => delete el.dataset.projection);
		return;
	}
	// 切り替え後すぐに実際の新着があれば、既に進んだ分を飛ばして再構築の時計にそろえる。
	el.style.setProperty('--form-delay', `${-elapsed}ms`);
	el.dataset.projection = 'form';
	afterProjection(SWITCH_MS - elapsed, () => delete el.dataset.projection);
	if (elapsed < 400) {
		el.setAttribute('inert', '');
		afterProjection(400 - elapsed, () => el.removeAttribute('inert'));
	}
}

function bindCap(id: string, el: unknown) {
	if (el instanceof HTMLElement) {
		if (props.hataria && !props.calm && !capEls.has(id)) project(el);
		capEls.set(id, el);
	} else {
		capEls.delete(id);
	}
}

function bindMain(id: string, el: unknown) {
	if (el instanceof HTMLButtonElement) mainEls.set(id, el);
	else mainEls.delete(id);
}

// ── 顔と名前 ──
const persons = new WeakMap<Misskey.entities.UserLite, VPerson>();

/** 顔を描く人（同じ人なら同じ物を返す。v-face は人が替わったときだけ描き直す） */
function personOf(cap: VCapsuleView): VPerson {
	const note = props.notes.get(cap.id);
	const s = states.get(cap.id);
	if (!note) return s?.madeFace ?? madeFaceOf(cap.id);
	let p = persons.get(note.user);
	if (!p) {
		p = toPerson(note.user, false);
		persons.set(note.user, p);
	}
	return p;
}

const madeFaceOf = (id: string): VPerson => ({ id, name: '', handle: '', avatarUrl: null, muted: false, ...personLook(id) });

/** 読み上げ（モックの「名前：字」。注意書きは「注意書き：…」、自分は「あなた」。控えに投稿がなければ字だけ） */
function labelOf(cap: VCapsuleView): string {
	const note = props.notes.get(cap.id);
	const said = note?.cw != null ? i18n.tsx._hata._uiV.capsules.cwLabel({ cw: cap.text }) : cap.text || T.value.image;
	const name = cap.mine ? T.value.you : note ? userName(note.user) : null;
	return name != null ? i18n.tsx._hata._uiV.capsules.label({ name, text: said }) : said;
}

function loadFace(id: string, note: Misskey.entities.Note) {
	loadAvatarImage(toPerson(note.user, false)).then(img => {
		// 読んでいる間にカプセルが消えた・画面を閉じたなら使わない
		if (disposed || img == null || !states.has(id)) return;
		faces.set(id, img);
	}).catch(() => {});
}

// ── 大きさの変化（モックの animateSize・morph） ──
function clearTimer(s: CapState) {
	if (s.timer != null) window.clearTimeout(s.timer);
	s.timer = null;
}

/** 大きさを w0×h0 から w1×h1 へなめらかに変える（動きを減らす設定では、すぐ変える） */
function animateSize(s: CapState, el: HTMLElement, w0: number, h0: number, w1: number, h1: number, done?: () => void) {
	const token = ++s.sizeToken;
	clearTimer(s);
	if (props.calm || (Math.abs(w0 - w1) < 0.5 && Math.abs(h0 - h1) < 0.5)) {
		setClass(el, 'sizing', false);
		el.style.width = '';
		el.style.height = '';
		done?.();
		return;
	}
	setClass(el, 'sizing', false);
	el.style.width = `${w0}px`;
	el.style.height = `${h0}px`;
	void el.offsetWidth;
	setClass(el, 'sizing', true);
	el.style.width = `${w1}px`;
	el.style.height = `${h1}px`;
	// 隠れたタブでは transitionend が来ないことがあるので、時間で締める
	s.timer = window.setTimeout(() => {
		s.timer = null;
		if (s.sizeToken !== token) return;
		setClass(el, 'sizing', false);
		el.style.width = '';
		el.style.height = '';
		done?.();
	}, SIZE_MS + 40);
}

/** 今の見た目の大きさ（広がる途中なら、その途中の大きさ）から、ふさわしい大きさへ。広げているなら、その大きさを景色に渡す */
function morph(s: CapState, el: HTMLElement, change: () => void, done?: () => void) {
	const w0 = el.offsetWidth;
	const h0 = el.offsetHeight;
	change();
	setClass(el, 'sizing', false);
	el.style.width = '';
	el.style.height = '';
	const w1 = el.offsetWidth;
	const h1 = el.offsetHeight;
	if (s.opened) world?.setCapsuleOpen(s.id, { w: w1, h: h1 });
	animateSize(s, el, w0, h0, w1, h1, done);
}

// ── 広げる・閉じる（モックの expand・collapse・shut） ──
/**
 * history: ブラウザの戻るで閉じる層として数える（キーボードで広げたとき）。
 * 乗せて広げたときは数えない（離れれば自分で閉じる。乗せて外すたびに履歴を積まない。Esc では閉じる）
 */
function expand(s: CapState, history = true) {
	if (openId.value != null && openId.value !== s.id) shut(openId.value);
	openId.value = s.id;
	s.opened = true;
	escStack.open(ESC_ID, onEsc, { history });
	const go = () => {
		const el = capEls.get(s.id);
		if (!el || !s.opened) return;
		delete el.dataset.projection;
		morph(s, el, () => {
			setClass(el, 'closing', false);
			setClass(el, 'open', true);
		});
	};
	if (built.has(s.id)) {
		go();
		return;
	}
	// はじめて広げるときは、カードの中身を描いてから測る。その間も景色の流れは止めておく
	built.add(s.id);
	world?.setCapsuleOpen(s.id, null);
	void nextTick(go);
}

/** tellWorld：景色に閉じたと知らせる（景色が閉じた知らせで閉じるときは知らせ返さない） */
function collapse(s: CapState, tellWorld = true) {
	if (openId.value === s.id) {
		openId.value = null;
		escStack.close(ESC_ID);
		if (tellWorld) world?.setCapsuleOpen(null);
	}
	s.opened = false;
	const el = capEls.get(s.id);
	if (!el) return;
	morph(s, el, () => {
		setClass(el, 'open', false);
		setClass(el, 'closing', true);
	}, () => setClass(el, 'closing', false));
}

/** 外から閉じる（ほかを開いた・カードで開いた・返信・Esc・景色が閉じた） */
function shut(id: string, tellWorld = true) {
	const s = states.get(id);
	if (!s) return;
	s.hover.close();
	if (s.opened) collapse(s, tellWorld);
}

/** 広げたカードの中身の大きさが変わった（注意書きの開け閉め・リアクションの札） */
function refit(id: string) {
	const s = states.get(id);
	const el = capEls.get(id);
	if (s?.opened && el) morph(s, el, () => {});
}

function onEsc() {
	const id = openId.value;
	if (id == null) return;
	shut(id);
	restoring = true;
	try {
		mainEls.get(id)?.focus({ preventScroll: true });
	} finally {
		restoring = false;
	}
}

// ── カードで開く・返信 ──
/** カプセルの矩形の中心（カードが広がり始める点） */
function centerOf(id: string): { x: number; y: number } | null {
	const r = capEls.get(id)?.getBoundingClientRect();
	return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

function openNoteOf(id: string, from: { x: number; y: number } | null) {
	actions?.openNote(props.notes.get(id) ?? id, from ? { from } : undefined);
}

/** カードで開く（モックの openCard。矩形は閉じる前に測る） */
function openCard(id: string) {
	const from = centerOf(id);
	shut(id);
	openNoteOf(id, from);
}

/** 返信：閉じてから投稿欄を返信で開く（焚き火のページでは入力バー、ほかでは浮かぶ投稿欄） */
function reply(id: string) {
	const note = props.notes.get(id);
	shut(id);
	if (note) actions?.openComposer({ reply: note });
}

// ── ポインタとフォーカス（モックの pointerenter・move・leave・focusin・focusout） ──
/** 広げられるカプセル（控えに投稿がある）の覚え */
const expandable = (id: string) => (props.notes.get(id) ? states.get(id) ?? null : null);

// マウス（とペン）で乗せたら広げる。指は押すとカードが開くので、ここでは見ない
function onPointerEnter(id: string, e: PointerEvent) {
	if (e.pointerType !== 'touch') expandable(id)?.hover.enter();
}

function onPointerMove(id: string, e: PointerEvent) {
	if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) expandable(id)?.hover.move(clock);
}

function onPointerLeave(id: string, e: PointerEvent) {
	if (e.pointerType !== 'touch') states.get(id)?.hover.leave(clock);
}

const focusVisible = (el: Element) => {
	try {
		return el.matches(':focus-visible');
	} catch {
		return false;
	}
};

function onFocusIn(id: string) {
	if (restoring) return;
	const s = expandable(id);
	const main = mainEls.get(id);
	if (s && main && focusVisible(main) && s.hover.focus() === 'open') expand(s);
}

function onFocusOut(id: string, e: FocusEvent) {
	const el = capEls.get(id);
	if (el && e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) return;
	shut(id);
}

// ── 景色の知らせ ──
const offChanged = world?.events.on('capsulesChanged', ({ capsules, openId: worldOpen }) => {
	props.notes.sync(capsules.map(x => x.id));
	const ids = new Set(capsules.map(x => x.id));
	for (const [id, s] of states) {
		if (ids.has(id)) continue;
		clearTimer(s);
		states.delete(id);
		built.delete(id);
		faces.delete(id);
		if (openId.value === id) {
			openId.value = null;
			escStack.close(ESC_ID);
		}
	}
	for (const x of capsules) {
		if (states.has(x.id)) continue;
		states.set(x.id, { id: x.id, hover: createHoverIntent(), opened: false, sizeToken: 0, timer: null, madeFace: madeFaceOf(x.id) });
		const note = props.notes.get(x.id);
		if (note) loadFace(x.id, note);
	}
	caps.value = capsules;
	// 景色が閉じた（ページを移った・止めた・本体を押した・ほかを開いた）
	if (worldOpen == null && openId.value != null) shut(openId.value, false);
});

const offTap = world?.events.on('capsuleTap', ({ noteId }) => {
	const from = centerOf(noteId);
	shut(noteId);
	openNoteOf(noteId, from);
});

// 見極めの時計は景色のコマで進める（離れた・留まったの時間）
const offFrame = world?.events.on('frame', f => {
	clock += f.dt;
	for (const s of states.values()) {
		const ev = s.hover.update(clock);
		if (ev === 'open') expand(s, false);
		else if (ev === 'close') collapse(s);
	}
});

onBeforeUnmount(() => {
	disposed = true;
	clearProjections();
	offChanged?.();
	offTap?.();
	offFrame?.();
	for (const s of states.values()) clearTimer(s);
	if (openId.value != null) {
		escStack.close(ESC_ID);
		world?.setCapsuleOpen(null);
	}
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 火から立ちのぼる投稿のカプセル（モック index.html 376〜436 行。夜は中から灯る暖色の光、昼は暗めの地に明るい縁。--day は景色が層に書く） */
.cap { position: absolute; left: 0; top: 0; max-width: 260px; border-radius: 17px; font: 500 12.5px/1.35 var(--font); letter-spacing: .02em; color: #fff4e6; opacity: 0; transform-origin: 50% 50%; will-change: transform, opacity; isolation: isolate; text-shadow: 0 0 calc((1 - var(--day)) * 8px) rgba(120, 40, 4, .75), 0 0 calc((1 - var(--day)) * 14px) rgba(255, 168, 84, .7), 0 1px 2px rgba(0, 0, 0, calc(var(--day) * .55)); transition: border-radius .34s cubic-bezier(.2, .9, .25, 1); }
/* 読みやすさの調整（モック 87 行の .cap の分） */
.cap { @include g.readability-ink-dim; }
.cap::before, .cap::after { content: ""; position: absolute; inset: 0; border-radius: inherit; z-index: -1; }
.cap::before { opacity: calc((1 - var(--day)) * var(--rd-sheen, 1)); background: radial-gradient(130% 170% at 28% 0%, rgba(255, 232, 192, .56), rgba(255, 166, 84, .34) 52%, rgba(160, 62, 20, .3)); border: 1px solid rgba(255, 224, 176, .7); box-shadow: 0 0 18px rgba(255, 160, 72, .7), 0 0 50px rgba(255, 120, 40, .34), inset 0 1px 0 rgba(255, 246, 230, .65), inset 0 -6px 14px rgba(255, 130, 50, .24); }
.cap::after { opacity: max(var(--day), min(1, calc(var(--rd-dark, 0) / .8))); transition: opacity .3s; background: linear-gradient(180deg, rgba(22, 30, 46, .74), rgba(10, 16, 28, .8)); border: 1px solid rgba(226, 248, 255, .85); box-shadow: 0 6px 16px rgba(0, 0, 0, .32), inset 0 1px 0 rgba(255, 255, 255, .35); }
.cap:hover::before { box-shadow: 0 0 20px rgba(255, 170, 82, .75), 0 0 54px rgba(255, 128, 44, .36), inset 0 1px 0 rgba(255, 244, 226, .65), inset 0 -6px 14px rgba(255, 130, 50, .22); }
.cap-av { width: 26px; height: 26px; border-radius: 50%; flex: none; box-shadow: 0 0 0 1.5px rgba(255, 236, 210, .7), 0 0 10px rgba(255, 170, 90, calc((1 - var(--day)) * .7)); }
.cap-text { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cap-text :global(.ti) { font-size: 13px; margin-right: 4px; vertical-align: -2px; opacity: .85; }
.cap-cw { color: #ffe2b4; }
.cap-tail { position: absolute; left: 50%; top: 100%; width: 2px; height: 30px; margin-left: -1px; border-radius: 2px; background: linear-gradient(rgba(255, 196, 128, .7), rgba(255, 140, 60, 0)); opacity: calc((1 - var(--day)) * .8); z-index: -2; pointer-events: none; transition: opacity .2s; }
.cap.own::before { border-color: rgba(214, 246, 255, .85); box-shadow: 0 0 16px rgba(255, 170, 90, .55), 0 0 36px rgba(170, 230, 255, .32), inset 0 1px 0 rgba(255, 255, 255, .6); }
.cap.own::after { border-color: var(--warm); }
.cap-main:focus-visible { outline: 2px solid var(--cool); outline-offset: 3px; }
/* 中身：たたんだときは 1 行の札（.cap-main）、広げると投稿全体のカード（.cap-full。VCapsuleFull）。大きさの変化は幅と高さを補って動かす */
.cap-clip { position: relative; height: 100%; border-radius: inherit; }
.cap:is(.sizing, .open, .closing) > .cap-clip { overflow: hidden; }
.cap-main { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 4px 14px 4px 4px; border: 0; border-radius: inherit; background: none; font: inherit; letter-spacing: inherit; color: inherit; text-shadow: inherit; text-align: start; cursor: pointer; transition: opacity .2s .1s; }
.cap.sizing { transition: width .34s cubic-bezier(.2, .9, .25, 1), height .34s cubic-bezier(.2, .9, .25, 1), border-radius .34s cubic-bezier(.2, .9, .25, 1); }
.cap.open { max-width: none; border-radius: 20px; will-change: transform; }
.cap.open .cap-main { position: absolute; left: 0; top: 0; width: auto; max-width: 260px; opacity: 0; pointer-events: none; transition: opacity .1s; }
/* 広げたカードは字が読めるよう、夜も濃いすりガラスを敷く（後ろのカプセルが透けて字に重ならないように）。夜の縁は灯りの色 */
.cap.open::after { opacity: 1; background: linear-gradient(180deg, rgba(26, 32, 46, .86), rgba(13, 18, 30, .9)); border-color: rgba(255, 222, 184, calc(.4 + var(--day) * .45)); -webkit-backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.25); backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.25); }
:global(html.no-blur) .cap.open::after { -webkit-backdrop-filter: none; backdrop-filter: none; background: linear-gradient(180deg, rgba(26, 32, 46, .95), rgba(13, 18, 30, .96)); }
.cap:is(.open, .closing) .cap-tail { opacity: 0; }
/* 人が書いた文は、今の字のまま（モック 48 行の札の分） */
.cap-text, .cap-cw { font-family: var(--font-content); }

/* 水面から立つ投稿。広げたあとの寸法・操作・読みやすさは共通。 */
.cap[data-hataria] {
	color: #f9fdff;
	text-shadow: 0 1px 3px rgba(0, 7, 14, .74);
	&::before, .cap-tail { display: none; }
	&::after { border-color: rgba(210, 240, 255, .58); }
	.cap-av { box-shadow: 0 0 0 1px rgba(231, 249, 255, .43); }
	.cap-cw { color: #e2f6ff; }
	&.own::after { border-color: #9ce9f5; }

	&:not(.open) {
		max-width: clamp(88px, 100vw - 244px, 260px);
		&::after {
			opacity: 1;
			background: linear-gradient(160deg, rgba(48, 67, 79, .84), rgba(14, 26, 37, .83));
			box-shadow: 0 2px 9px rgba(0, 8, 16, .32), inset 0 1px 0 rgba(236, 250, 255, .18);
		}
	}
}
@media (max-width: 450px) {
	.cap[data-hataria]:not(.open) .cap-main { padding: 3px 10px 3px 3px; gap: 5px; }
	.cap[data-hataria] .cap-av { width: 23px; height: 23px; }
}

/* 小さなガラス片を3群だけ動かす。大きな透過面や毎フレームの再計算を増やさない。 */
.pixels {
	position: absolute;
	inset: 0;
	pointer-events: none;
	i {
		position: absolute;
		left: 50%;
		top: 51%;
		width: 2px;
		height: 2px;
		background: rgba(207, 238, 255, .58);
		box-shadow: 0 0 0 .5px #effaff, -9px -11px rgba(242, 252, 255, .8), 8px -4px #dbf3ff, -12px 5px #e6faff, 13px 9px rgba(232, 249, 255, .6), 3px 14px #cfefff;
		opacity: 0;
		--dx: 2px;
		--turn: 17deg;
	}
	i:nth-child(2) { left: 21%; top: 47%; --dx: -9px; --turn: -23deg; }
	i:nth-child(3) { left: 79%; top: 44%; --dx: 8px; --turn: -11deg; }
}
.cap[data-hataria][data-projection="split"] {
	pointer-events: none;
	&::after, .cap-clip { animation: fade .25s ease-out forwards; }
	.pixels i { animation: scatter .6s ease-in-out both; }
}
.cap[data-hataria][data-projection="form"]:not(.open) {
	&::after, .cap-clip { animation: reform .6s linear var(--form-delay) both; }
	.pixels i { animation: settle .6s ease-in-out var(--form-delay) both; }
}
.cap[data-hataria][data-projection="arrival"]:not(.open) .pixels i { animation: rise .88s ease-out; }
@keyframes fade {
	0% { opacity: 1; }
	40% { opacity: .48; }
	100% { opacity: 0; }
}
@keyframes scatter {
	0%, 16.667% { opacity: 0; }
	41.667% { opacity: .9; transform: translate(var(--dx), -6px) rotate(var(--turn)); }
	66.667% { opacity: .6; transform: translate(0, -3px); }
	100% { opacity: 0; transform: scale(.8); }
}
@keyframes reform {
	0%, 66.667% { opacity: 0; }
	100% { opacity: 1; }
}
@keyframes settle {
	0%, 41.667% { opacity: 0; transform: translate(var(--dx), 8px) rotate(var(--turn)); }
	66.667% { opacity: .92; transform: none; }
	100% { opacity: 0; }
}
@keyframes rise {
	0% { opacity: 0; transform: translate(var(--dx), 18px) rotate(var(--turn)); }
	35% { opacity: .95; }
	100% { opacity: 0; transform: translate(0, -7px); }
}
@media (prefers-reduced-motion: reduce) { .cap-tail { display: none; } .cap, .cap-main { transition: none; } }
</style>
