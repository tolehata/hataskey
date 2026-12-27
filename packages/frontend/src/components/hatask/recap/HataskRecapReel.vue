<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="hataskRecap" :style="rootStyle" :data-layout="layout" :data-theme="theme" :data-family="family" :data-reduced="reduced || undefined">
	<div class="rc-dim" @click="closeReel"></div>
	<section
		ref="reelEl"
		class="rc-reel"
		role="dialog"
		aria-modal="true"
		:aria-label="label"
		:data-tone="tone"
		:data-paused="showsPaused ? 'true' : 'false'"
		@pointerdown="onPointerDown"
		@pointermove="onPointerMove"
		@pointerup="onPointerUp"
		@pointercancel="onPointerCancel"
	>
		<div class="rc-stage">
			<component
				:is="HATASK_RECAP_SCENE_COMPONENTS[s.id]"
				v-for="s in live"
				:key="s.key"
				:ref="(c: unknown) => bindScene(s, c)"
				:ctx="ctx"
				:tl="s.tl"
				:data-leaving="s.leaving || undefined"
				:aria-hidden="s.leaving ? 'true' : undefined"
				:inert="s.leaving || undefined"
				v-on="s.id === 'summary' ? { replay, remake } : {}"
			/>
		</div>
		<div class="rc-top">
			<div ref="barsEl" class="rc-bars" aria-hidden="true">
				<span v-for="id in scenes" :key="id" class="rc-bar"><i></i></span>
			</div>
			<div class="rc-head">
				<span class="rc-word">{{ word.before }}<b>{{ recap.year }}</b>{{ word.after }}</span>
				<span class="rc-paused" :aria-hidden="showsPaused ? undefined : 'true'"><i class="ti ti-player-pause"></i>{{ i18n.ts._hata._hatask._recap.paused }}</span>
				<span class="rc-spacer"></span>
				<button type="button" class="rc-iconbtn rc-close" :aria-label="i18n.ts._hata._hatask._recap.close" :title="i18n.ts._hata._hatask._recap.close" @click="closeReel"><i class="ti ti-x"></i></button>
			</div>
		</div>
		<Transition :name="reduced ? 'rc-guide-still' : 'rc-guide'" appear>
			<HataskRecapGuide v-if="guiding" :layout="layout" :reduced="reduced" @end="endGuide" @paused="v => guidePaused = v"/>
		</Transition>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, markRaw, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import HataskRecapGuide from './HataskRecapGuide.vue';
import { HATASK_RECAP_SCENE_COMPONENTS, HATASK_RECAP_SCENE_TONES } from './scenes/index.js';
import type { HataskRecapSceneContext } from './scenes/index.js';
import '../hatask-fonts.scss';
import './hatask-recap.scss';
import { claimZIndex } from '@/os.js';
import { focusTrap } from '@/utility/focus-trap.js';
import { HATA_LOOK_FAMILIES, hataLookVars } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { hataskRecapDisplayName, hataskRecapScenes } from '@/utility/hatask-recap.js';
import type { HataskRecapResult, HataskRecapSceneId } from '@/utility/hatask-recap.js';
import {
	HATASK_RECAP_HOLD_MS,
	HATASK_RECAP_SWIPE_CLOSE_PX,
	createHataskRecapReelState,
	createHataskRecapTimeline,
	hataskRecapTapAction,
} from '@/utility/hatask-recap-timeline.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { miLocalStorage } from '@/local-storage.js';
import { i18n } from '@/i18n.js';

// Hatask Recap のリール（全画面の 20 の場面）。見た目と動きはモックの ensureRoot・go・frame・bindInput のまま。
// - 進め方は createHataskRecapReelState（DOM を持たない）に任せ、この部品は requestAnimationFrame で dt を渡して描くだけ。
// - 場面が変わるたびに新しい時計（createHataskRecapTimeline）を作って場面の部品に渡し、時計の時刻を毎フレーム seek に入れる。
//   前の場面は 220ms で溶かしてから時計を cancel して外す。場面の入りの動きも時計で進める。
// - 動きを減らすとき（motion が false か prefers-reduced-motion）は、毎フレーム最後の形（settle + 4000）に合わせ、場面は溶けて入るだけ。
//   （場面が nextTick の後に足した動きも最後の形になるよう、一度ではなく毎フレーム合わせる）
// - はじめての案内は、最初の場面から開いたとき、端末に覚えていなければ 1 回だけ出す。
// 根にコメントを置くとフラグメントになるので、説明はここに書く。
const props = withDefaults(defineProps<{
	recap: HataskRecapResult;
	theme: HataLookTheme;
	motion: boolean;
	serverName: string;
	host: string;
	user: { name: string | null; username: string; avatarUrl: string | null };
	startAt?: number;
}>(), { startAt: 0 });

const emit = defineEmits<{
	(ev: 'closed'): void;
	(ev: 'remake'): void;
}>();

// 場面の入り・前の場面が溶ける長さ・動きを減らすときに溶けて入る長さ（モックの go のまま）
const SCENE_ENTER_MS = 380;
const SCENE_LEAVE_MS = 220;
const SCENE_FADE_MS = 260;
// 動きを減らすときは、動きが終わる時刻よりさらに先へ飛ばして、最後の形にする
const SETTLE_MARGIN_MS = 4000;
// 押したまま縦か横にこれより動いたら、払う途中と見なして長押しで止めない
const HOLD_SLOP_PX = 10;

type LiveScene = { key: number; id: HataskRecapSceneId; tl: HataskRecapTimeline; leaving: boolean; el: HTMLElement | null };

// ふつうの層（low）に置く。high だと、あとから開く投稿欄（画像にして投稿）とその中の窓が、いつもリールの下に回ってしまう。
// 消えていく知らせ（high）は、これまでどおりリールの上に出る。
const zIndex = claimZIndex('low');
const rootStyle = computed(() => ({ ...hataLookVars(props.theme), zIndex }));
const family = computed(() => HATA_LOOK_FAMILIES.find(f => f.themes.includes(props.theme))?.id);
const layout: 'sp' | 'pc' = window.innerWidth < 700 ? 'sp' : 'pc';
const reduced = computed(() => !props.motion || prefersReducedMotion());

const label = computed(() => i18n.tsx._hata._hatask._recap.reelLabel({ year: props.recap.year }));
// 上の「Recap 2026」は、年だけを薄く出す（訳の {year} の前後を分ける）
const word = computed(() => {
	const mark = '\u0001';
	const [before = '', after = ''] = i18n.tsx._hata._hatask._recap.reelLabel({ year: mark }).split(mark);
	return { before: before.trimEnd(), after: after.trimStart() };
});

const ctx = computed<HataskRecapSceneContext>(() => ({
	recap: props.recap,
	year: props.recap.year,
	serverName: props.serverName,
	userName: hataskRecapDisplayName(props.user),
	acct: `@${props.user.username}`,
	avatarUrl: props.user.avatarUrl,
	host: props.host,
	theme: props.theme,
	reduced: reduced.value,
}));

const scenes = hataskRecapScenes(props.recap);
const state = createHataskRecapReelState(scenes);
state.goto(Math.min(Math.max(0, Math.floor(props.startAt)), scenes.length - 1));

const guiding = ref(props.startAt === 0 && !guideSeen());
state.setGuiding(guiding.value);
const index = ref(state.index);
const paused = ref(false);
const guidePaused = ref(false);
const showsPaused = computed(() => paused.value || guidePaused.value);
const tone = computed(() => HATASK_RECAP_SCENE_TONES[scenes[index.value]]);

const rootEl = ref<HTMLElement | null>(null);
const reelEl = ref<HTMLElement | null>(null);
const barsEl = ref<HTMLElement | null>(null);

let seq = 0;
const live = shallowRef<LiveScene[]>([]);
const timers = new Set<number>();
let raf = 0;
let last = 0;
let closed = false;
let disposed = false;
let trap: { release: () => void } | null = null;

function prefersReducedMotion(): boolean {
	try {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	} catch {
		return false;
	}
}

function guideSeen(): boolean {
	try {
		return miLocalStorage.getItem('hatask-recap-guide-v1') === '1';
	} catch {
		// 覚えられない端末では毎回出る
		return false;
	}
}

function rememberGuide(): void {
	try {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
	} catch {
		// 覚えられない端末では毎回出る
	}
}

// ---- 場面 ----

function currentScene(): LiveScene | undefined {
	return live.value.findLast(s => !s.leaving);
}

function bindScene(s: LiveScene, c: unknown): void {
	if (c == null) return;
	const el = (c as { $el?: unknown }).$el;
	s.el = el instanceof HTMLElement ? el : null;
}

/** いまの場面（state.index）を新しく載せ、前の場面は溶かして外す。first は開いたときの最初の場面。 */
function enterScene(first: boolean): LiveScene {
	const s: LiveScene = { key: ++seq, id: scenes[state.index], tl: markRaw(createHataskRecapTimeline()), leaving: false, el: null };
	for (const old of live.value) {
		if (!old.leaving) retire(old);
	}
	live.value = [...live.value, s];
	index.value = state.index;
	paintBars();
	if (!first) void nextTick(() => settleScene(s, false));
	return s;
}

function retire(s: LiveScene): void {
	s.leaving = true;
	s.el?.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.985)' }], { duration: SCENE_LEAVE_MS, easing: 'ease-out', fill: 'forwards' });
	const timer = window.setTimeout(() => {
		timers.delete(timer);
		s.tl.cancel();
		live.value = live.value.filter(x => x !== s);
	}, SCENE_LEAVE_MS);
	timers.add(timer);
}

/** 場面の部品が動きを足し終えた後に、入りの動きを足し、時計に合わせ、見出しにフォーカスを移す。 */
function settleScene(s: LiveScene, first: boolean): void {
	if (disposed || s.leaving || !s.el) return;
	s.tl.anim(s.el, [{ opacity: 0, transform: 'translateY(1.4cqh)' }, { opacity: 1, transform: 'none' }], { dur: SCENE_ENTER_MS });
	if (reduced.value && !first) s.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SCENE_FADE_MS });
	seek(s);
	if (!guiding.value) focusHeading(s);
}

function seek(s: LiveScene): void {
	s.tl.seek(reduced.value ? s.tl.settle + SETTLE_MARGIN_MS : state.elapsed);
}

function focusHeading(s: LiveScene | undefined): void {
	const heading = s?.el?.querySelector<HTMLElement>('[data-recap-heading]');
	if (!heading) return;
	heading.tabIndex = -1;
	heading.focus({ preventScroll: true });
}

function paintBars(): void {
	const bars = barsEl.value?.children;
	if (!bars) return;
	for (let i = 0; i < bars.length; i++) {
		(bars[i].firstElementChild as HTMLElement | null)?.style.setProperty('--p', String(state.progress(i)));
	}
}

// ---- 進め方 ----

function frame(now: number): void {
	raf = window.requestAnimationFrame(frame);
	const dt = Math.max(0, now - last);
	last = now;
	// 最後の場面が時間切れになると、tick は毎回 'end' を返す。そのときは最後の場面に留まるだけ
	if (state.tick(dt) === 'advance') enterScene(false);
	const s = currentScene();
	// 止めている間は時計を進めない。動きを減らすときは時刻に関わらず最後の形なので、止めていても合わせる
	if (s && (reduced.value || !state.paused)) seek(s);
	paintBars();
}

function next(): void {
	if (state.next()) enterScene(false);
}

function prev(): void {
	if (state.prev()) enterScene(false);
}

function setPaused(p: boolean): void {
	state.setPaused(p);
	paused.value = p;
}

// まとめの「最初から見る」。案内は出さない
function replay(): void {
	state.goto(0);
	setPaused(false);
	enterScene(false);
}

// まとめの「作り直す」。開いた所が、はじめの窓を「作る」の形で出す
function remake(): void {
	emit('remake');
	closeReel();
}

function endGuide(): void {
	if (!guiding.value) return;
	guiding.value = false;
	guidePaused.value = false;
	state.setGuiding(false);
	rememberGuide();
	paintBars();
	if (!closed) focusHeading(currentScene());
}

function stop(): void {
	window.cancelAnimationFrame(raf);
	window.removeEventListener('keydown', onKeydown);
	clearHold();
	trap?.release();
	trap = null;
}

function closeReel(): void {
	if (closed) return;
	closed = true;
	// 案内の途中で閉じても、見たことにする（モックの close と同じ）
	endGuide();
	stop();
	emit('closed');
}

// ---- 操作 ----

let pressing = false;
let pointerId = -1;
let downX = 0;
let downY = 0;
let held = false;
let holdTimer: number | null = null;

function clearHold(): void {
	if (holdTimer != null) window.clearTimeout(holdTimer);
	holdTimer = null;
}

function onControl(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest('button, a') != null;
}

function onPointerDown(ev: PointerEvent): void {
	// 主でない押下（右ボタン・中ボタン・2 本目の指）は受けない
	if (closed || guiding.value || ev.button !== 0 || !ev.isPrimary) return;
	// ボタンやリンクの上の押下は、ここで受けないと決める（pressing にならない）。
	// 捕まえた後は離す時の target がリールになるので、離す時には target を見ず、この判定を使う
	if (onControl(ev.target)) return;
	clearHold();
	pressing = true;
	held = false;
	pointerId = ev.pointerId;
	downX = ev.clientX;
	downY = ev.clientY;
	// 板の外で指やマウスを離しても、離したことを受け取る
	try {
		reelEl.value?.setPointerCapture(ev.pointerId);
	} catch {
		// 捕まえられない環境では、そのまま
	}
	holdTimer = window.setTimeout(() => {
		holdTimer = null;
		held = true;
		setPaused(true);
	}, HATASK_RECAP_HOLD_MS);
}

function onPointerMove(ev: PointerEvent): void {
	if (!pressing || ev.pointerId !== pointerId || holdTimer == null) return;
	if (Math.abs(ev.clientX - downX) > HOLD_SLOP_PX || Math.abs(ev.clientY - downY) > HOLD_SLOP_PX) clearHold();
}

function onPointerUp(ev: PointerEvent): void {
	if (!pressing || ev.pointerId !== pointerId) return;
	pressing = false;
	clearHold();
	const wasHeld = held;
	held = false;
	// 下へ払ったら、ゆっくりでも（長押しの時間を過ぎて止めていても）閉じる。案内の払う手は 800ms ほどかけて動く
	if (ev.clientY - downY > HATASK_RECAP_SWIPE_CLOSE_PX) {
		closeReel();
		return;
	}
	if (wasHeld) {
		setPaused(false);
		return;
	}
	if (!reelEl.value) return;
	const r = reelEl.value.getBoundingClientRect();
	if (hataskRecapTapAction(ev.clientX - r.left, r.width) === 'prev') prev();
	else next();
}

function onPointerCancel(ev: PointerEvent): void {
	if (!pressing || ev.pointerId !== pointerId) return;
	pressing = false;
	clearHold();
	if (held) {
		held = false;
		setPaused(false);
	}
}

function onKeydown(ev: KeyboardEvent): void {
	if (closed || ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
	const root = rootEl.value;
	// リールの上にほかの窓（投稿欄など）が開いている間は、キーを受けない
	if (!root || root.closest('[inert]')) return;
	const target = ev.target;
	const doc = window.document;
	if (target instanceof Node && !root.contains(target) && target !== doc && target !== doc.body && target !== doc.documentElement) return;
	// フォーカスしたボタンやリンクの上の Space・Enter は、ブラウザの既定（押す）に任せる
	if ((ev.key === ' ' || ev.key === 'Enter') && onControl(target)) return;
	if (guiding.value) {
		if (ev.key === 'Enter' || ev.key === 'Escape' || ev.key === ' ') {
			ev.preventDefault();
			endGuide();
		}
		return;
	}
	if (ev.key === 'ArrowRight') {
		ev.preventDefault();
		next();
	} else if (ev.key === 'ArrowLeft') {
		ev.preventDefault();
		prev();
	} else if (ev.key === ' ') {
		ev.preventDefault();
		setPaused(!state.paused);
	} else if (ev.key === 'Escape') {
		ev.preventDefault();
		closeReel();
	}
}

// 最初の場面は、はじめの描画で載せる
enterScene(true);

onMounted(() => {
	if (rootEl.value) trap = focusTrap(rootEl.value);
	window.addEventListener('keydown', onKeydown);
	const s = currentScene();
	if (s) settleScene(s, true);
	paintBars();
	last = window.performance.now();
	raf = window.requestAnimationFrame(frame);
});

onUnmounted(() => {
	disposed = true;
	stop();
	for (const timer of timers) window.clearTimeout(timer);
	timers.clear();
	for (const s of live.value) s.tl.cancel();
});
</script>
