<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
右上の砂時計と集中タイマーの板（設計 4.5。モック ui/focus-timer-ui.js と、index.html 109〜169 行の写し）。VChrome の #focus の口に置く。
- 砂時計：動いている（running・paused）間は、残り時間の札と進み具合の棒（live）。名前に残りが入る。
- 板：右上の島の胴（VChrome の openSheet。key は focus）。砂時計そのものが × に変わる（openSheet が受け持つ）。頭に砂時計と「Focus」、
  歯車（集中と休憩の長さの欄を出す・しまう）。中身は文字盤（輪・残り・モード）、モードの選び、開始・一時停止、リセット。
- 記録は本物の HataGoes の集中タイマー（utility/hatagoes-focus-timer.ts。hatagoes:state:<id>:focus-timer）。写しは作らない。
  Hatask で始めた集中もそのまま映す（別のタブは storage の知らせ、同じタブの板の中の Hatask は 1 秒に 4 回の読み直しで気づく）。
- 集中が終わった瞬間（ここで見ていたとき）は done を出し（virtual.vue が焚き火を爆ぜさせる）、板を開いて Hatady に記録するかを聞く。
  「記録する」で record（virtual.vue が本物の Hatask と同じ行き先、Hatady の活動の記録を開く）。休憩が終わったら知らせるだけ。
- ログインしていない人は記録の持ち主がいないので、砂時計を出さない。
モックとの違い：
- 字は言語ファイル（_hata._uiV.focus と _hata._uiV.chrome.focus）。
- 板は Vue が差分だけ書きかえるので、選び直したあとのフォーカスの戻し（モックの withRefocus）は要らない。
- 動いている間の名前は、板を開いている間は「閉じる」の名前を残し、閉じたときに戻す名前（data-open-label）へ書く（VChrome の階の札と同じ）。
  title も名前と一緒に変える（モックは title を最初の名前のままにし、閉じたときに aria-label の値へ戻していた）。
-->

<template>
<button v-if="userId" ref="btnEl" type="button" :class="c('glass-btn', 'icon-btn', 'focus-btn')" aria-haspopup="dialog" :style="{ '--p': String(progress) }" @click="togglePanel">
	<i class="ti ti-hourglass" aria-hidden="true"></i>
	<span :class="c('focus-btn-time')" aria-hidden="true">{{ live ? remaining : '' }}</span>
	<span :class="c('focus-btn-bar')"></span>
</button>
<Teleport v-if="shown && titleEl" :to="titleEl">
	<span :class="c('fp-title')"><i class="ti ti-hourglass" aria-hidden="true"></i><span>{{ T.title }}</span></span>
</Teleport>
<Teleport v-if="shown && toolsEl" :to="toolsEl">
	<button type="button" :class="c('glass-btn', 'icon-btn', 'small')" :aria-expanded="settingsOpen" :aria-label="T.lengths" :title="T.lengths" @click="settingsOpen = !settingsOpen">
		<i class="ti ti-settings" aria-hidden="true"></i>
	</button>
</Teleport>
<Teleport v-if="shown && bodyEl" :to="bodyEl">
	<div :class="c('fp-sheet')">
		<div :class="c('fp-body')">
			<div :class="c('fp-dial', view.mode, ...(view.status === 'running' ? ['running'] : []))">
				<svg :viewBox="`0 0 ${DIAL} ${DIAL}`" aria-hidden="true">
					<circle :cx="DIAL / 2" :cy="DIAL / 2" :r="DIAL_R" fill="none" :stroke-width="DIAL_W" :class="c('fr-track')"/>
					<circle :cx="DIAL / 2" :cy="DIAL / 2" :r="DIAL_R" fill="none" :stroke-width="DIAL_W" stroke-linecap="round" :stroke-dasharray="ARC.toFixed(1)" :transform="`rotate(-90 ${DIAL / 2} ${DIAL / 2})`" :class="c('fr-arc')" :stroke-dashoffset="(ARC * (1 - progress)).toFixed(1)"/>
				</svg>
				<span :class="c('fp-time')" role="timer" aria-live="off">{{ remaining }}</span>
				<span :class="c('fp-mode')">{{ modeLabel(view.mode) }}</span>
			</div>
			<div :class="c('fp-side')">
				<div v-if="settingsOpen" :class="c('fp-lengths')">
					<template v-for="row in LENGTHS" :key="row.mode">
						<span :class="c('fp-len-label')">{{ modeLabel(row.mode) }}</span>
						<VFocusSeg :segKey="`len-${row.mode}`" :label="row.mode === 'focus' ? T.focusLength : T.breakLength" :options="row.minutes.map(m => ({ value: m, label: T_.minutes({ n: m }) }))" :current="view.durationsMinutes[row.mode]" :disabled="view.status === 'running'" @pick="m => setMinutes(row.mode, Number(m))"/>
					</template>
				</div>
				<VFocusSeg segKey="mode" :label="T.mode" :options="MODES.map(m => ({ value: m, label: modeLabel(m) }))" :current="view.mode" @pick="m => chooseMode(m as HatagoesFocusMode)"/>
				<div :class="c('fp-acts')">
					<button type="button" :class="c('fp-primary')" @click="toggle">
						<i :class="['ti', view.status === 'running' ? 'ti-player-pause' : 'ti-player-play']" aria-hidden="true"></i><span>{{ actionLabel }}</span>
					</button>
					<button type="button" :class="c('glass-btn', 'icon-btn', 'fp-reset')" :aria-label="T.reset" :title="T.resetShort" @click="save(resetHatagoesFocusTimer(view))">
						<i class="ti ti-refresh" aria-hidden="true"></i>
					</button>
				</div>
			</div>
		</div>
		<div v-if="doneMinutes != null" :class="c('fp-done')" role="status">
			<p :class="c('fp-done-title')">{{ T_.done({ n: doneMinutes }) }}</p>
			<p :class="c('fp-done-ask')">{{ T.ask }}</p>
			<div :class="c('fp-done-actions')">
				<button type="button" :class="c('fp-primary')" @click="record">{{ T.record }}</button>
				<button type="button" :class="c('fp-secondary')" @click="doneMinutes = null">{{ T.later }}</button>
			</div>
		</div>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { V_ACTIONS, V_CHROME } from '../inject.js';
import { focusProgress, formatRemaining } from '../logic/focus-timer.js';
import VFocusSeg from './VFocusSeg.vue';
import type { HatagoesFocusMode, HatagoesFocusTimerState } from '@/utility/hatagoes-focus-timer.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { readHatagoesDeviceCache } from '@/utility/hatasaba-device-prefs.js';
import {
	configureHatagoesFocusTimer,
	hatagoesFocusTimerKey,
	normalizeHatagoesFocusTimer,
	pauseHatagoesFocusTimer,
	readHatagoesFocusTimer,
	resetHatagoesFocusTimer,
	startHatagoesFocusTimer,
	writeHatagoesFocusTimer,
} from '@/utility/hatagoes-focus-timer.js';

const emit = defineEmits<{
	/** 集中が終わった（ここで見ていたとき） */
	done: [];
	/** 終わったあとの「記録する」 */
	record: [];
}>();

/** 島の板の key */
const KEY = 'focus';
/** 板の幅（狭い画面では左上の戻るの右まで。モックの FOCUS_W） */
const FOCUS_W = 384;
/** 文字盤の大きさ・輪の半径・線の太さ（モックの ring(132, 58, 7)） */
const DIAL = 132;
const DIAL_R = 58;
const DIAL_W = 7;
const ARC = 2 * Math.PI * DIAL_R;
const MODES: readonly HatagoesFocusMode[] = ['focus', 'break'];
/** 選べる長さ（モックの LENGTHS） */
const LENGTHS: readonly { mode: HatagoesFocusMode; minutes: readonly number[] }[] = [
	{ mode: 'focus', minutes: [15, 25, 45, 60] },
	{ mode: 'break', minutes: [5, 10, 15, 20] },
];
/** 表示を進める間（記録には書かない。モックと同じ 1 秒に 4 回） */
const TICK_MS = 250;

const chrome = inject(V_CHROME, null);
const actions = inject(V_ACTIONS, null);

const T = computed(() => i18n.ts._hata._uiV.focus);
const T_ = computed(() => i18n.tsx._hata._uiV.focus);
const modeLabel = (mode: HatagoesFocusMode) => (mode === 'break' ? T.value.break : T.value.focus);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** 印を付け外す（モジュールの class もそろえる。ボタンは × に変わる印を持つので、class を描き直さない） */
function flag(el: Element, name: string, on: boolean) {
	el.classList.toggle(name, on);
	const m = css[name];
	if (m) el.classList.toggle(m, on);
}

const userId = $i?.id;
const storageKey = hatagoesFocusTimerKey(userId);

const btnEl = useTemplateRef<HTMLButtonElement>('btnEl');
const titleEl = computed(() => chrome?.sheetTitle.value ?? null);
const toolsEl = computed(() => chrome?.sheetTools.value ?? null);
const bodyEl = computed(() => chrome?.sheetBody.value ?? null);
/** 島の胴にこの板の中身を描くか（閉じたあとも、薄れきるまでは描く） */
const shown = computed(() => chrome?.shownKey.value === KEY);

const timer = shallowRef<HatagoesFocusTimerState>(readHatagoesFocusTimer(userId));
const now = ref(Date.now());
const view = computed(() => normalizeHatagoesFocusTimer(timer.value, now.value));
const live = computed(() => view.value.status === 'running' || view.value.status === 'paused');
const remaining = computed(() => formatRemaining(view.value.remainingMs));
const progress = computed(() => focusProgress(view.value) as number);
const actionLabel = computed(() => (view.value.status === 'running' ? T.value.pause : view.value.status === 'paused' ? T.value.resume : T.value.start));

const settingsOpen = ref(false);
/** 終わった集中の長さ（記録するかを聞いている間） */
const doneMinutes = ref<number | null>(null);
/** 最後に読んだ記録の字（同じタブで書きかえられたのに気づくため） */
let lastRaw = storageKey ? readHatagoesDeviceCache(storageKey) : null;

function reload() {
	if (storageKey) lastRaw = readHatagoesDeviceCache(storageKey);
	now.value = Date.now();
	timer.value = readHatagoesFocusTimer(userId, now.value);
}

function save(next: HatagoesFocusTimerState) {
	now.value = Date.now();
	writeHatagoesFocusTimer(userId, next, now.value);
	reload();
}

function toggle() {
	const t = Date.now();
	save(view.value.status === 'running' ? pauseHatagoesFocusTimer(timer.value, t) : startHatagoesFocusTimer(timer.value, t));
}

function chooseMode(mode: HatagoesFocusMode) {
	const v = view.value;
	if (v.mode === mode && v.status === 'idle') return;
	save(resetHatagoesFocusTimer(v, mode));
}

function setMinutes(mode: HatagoesFocusMode, minutes: number) {
	const v = view.value;
	if (v.status === 'running') return;
	save(configureHatagoesFocusTimer(v, { ...v.durationsMinutes, [mode]: minutes }, Date.now()));
}

function record() {
	doneMinutes.value = null;
	emit('record');
}

// ── 島の板 ──
const isOpen = () => btnEl.value != null && chrome?.sheetOpener.value === btnEl.value;

function openPanel() {
	const b = btnEl.value;
	if (!chrome || !b) return;
	chrome.openSheet({ key: KEY, label: T.value.label, title: '', opener: b, width: FOCUS_W, fit: true });
	// 島は中身の最初のボタンへフォーカスを移すので、そのあとで開始・一時停止へ（モックと同じ）
	void nextTick(() => {
		if (isOpen()) bodyEl.value?.querySelector<HTMLElement>('.fp-primary')?.focus({ preventScroll: true });
	});
}

/** 砂時計：開いていれば閉じ（フォーカスは砂時計へ）、閉じていれば開く */
function togglePanel() {
	if (isOpen()) chrome?.closeSheet(true);
	else openPanel();
}

// ── 砂時計の印と名前 ──
function setLabel(text: string) {
	const b = btnEl.value;
	if (!b) return;
	// 開いている間は「閉じる」の名前を残し、閉じたときに戻す名前を書きかえる
	if (b.getAttribute('aria-expanded') === 'true') {
		b.dataset.openLabel = text;
		return;
	}
	b.setAttribute('aria-label', text);
	b.title = text;
}

watch([view, btnEl, T], () => {
	const b = btnEl.value;
	if (!b) return;
	const v = view.value;
	flag(b, 'live', live.value);
	flag(b, 'paused', v.status === 'paused');
	const words = { mode: modeLabel(v.mode), time: remaining.value };
	setLabel(!live.value ? i18n.ts._hata._uiV.chrome.focus : v.status === 'paused' ? T_.value.livePaused(words) : T_.value.live(words));
}, { immediate: true, flush: 'post' });

// 集中が終わった瞬間（ここで見ていたとき）だけ、記録するかを聞く
watch(() => view.value.status, (status, prev) => {
	if (prev !== 'running' || status !== 'finished') return;
	if (view.value.mode === 'focus') {
		doneMinutes.value = view.value.durationsMinutes.focus;
		emit('done');
		if (!isOpen()) openPanel();
	} else actions?.toast(T.value.breakOver);
});

// ── 別のタブ・同じタブの板の中で書きかえられたら合わせる ──
function onStorage(e: StorageEvent) {
	if (storageKey && e.key === storageKey) reload();
}

let tick = 0;
onMounted(() => {
	if (!userId) return;
	window.addEventListener('storage', onStorage);
	tick = window.setInterval(() => {
		const raw = storageKey ? readHatagoesDeviceCache(storageKey) : null;
		if (raw !== lastRaw) reload();
		else now.value = Date.now();
	}, TICK_MS);
});
onBeforeUnmount(() => {
	window.removeEventListener('storage', onStorage);
	window.clearInterval(tick);
	if (isOpen()) chrome?.closeSheet(false);
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }
@include g.keyframes-rise;

/* 右上の砂時計と、動いている間の札（モック index.html 109〜123 行・169 行）。並びの中の .live の幅は VChrome が持つ */
.focus-btn { position: relative; overflow: hidden; transition: width .45s cubic-bezier(.2,.8,.2,1), padding .45s, background .3s; }
.focus-btn :global(.ti) { transition: transform .6s ease; }
.focus-btn.live :global(.ti):not(:global(.morph-x)) { color: var(--warm); animation: hourglass 6s ease-in-out infinite; }
.focus-btn.live.paused :global(.ti):not(:global(.morph-x)) { animation: none; opacity: .7; }
/* 板を開いている間は、動いている丸い札も元の丸いボタンに戻り、砂時計が × に変わる（残りは板の文字盤に出ている） */
.focus-btn[aria-expanded="true"] :global(.ti):not(:global(.morph-x)) { animation: none; }
.focus-btn.live[aria-expanded="true"] :is(.focus-btn-time, .focus-btn-bar), .focus-btn.live:not([aria-expanded="true"]) > :global(.morph-x) { display: none; }
.focus-btn-time { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: .03em; display: none; }
.focus-btn.live .focus-btn-time { display: inline; }
.focus-btn-bar { position: absolute; left: 10px; right: 10px; bottom: 5px; height: 2px; border-radius: 1px; background: rgba(255,255,255,.12); display: none; }
.focus-btn-bar::after { content: ''; position: absolute; inset: 0; width: calc(var(--p, 0) * 100%); border-radius: inherit; background: linear-gradient(90deg, #ffcf8a, #ff9a55); box-shadow: 0 0 6px rgba(255,160,80,.8); }
.focus-btn.live .focus-btn-bar { display: block; }
@keyframes hourglass { 0%, 70% { transform: rotate(0); } 85%, 100% { transform: rotate(180deg); } }

/* Focus の中身（125〜168 行）。板は右上のカプセルから伸びる島の胴（fit で中身の高さに合わせる） */
.fp-sheet { display: grid; gap: 12px; padding: 4px 14px 14px; container-type: inline-size; }
.fp-title { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; letter-spacing: .08em; }
.fp-body { display: grid; grid-template-columns: 132px 1fr; gap: 16px; align-items: center; }
.fp-dial { position: relative; width: 132px; height: 132px; display: grid; place-items: center; }
.fp-dial svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.fr-track { stroke: rgba(255,255,255,.1); }
.fr-arc { stroke: #ffb46a; filter: drop-shadow(0 0 6px rgba(255,150,70,.55)); transition: stroke-dashoffset .3s linear, stroke .4s; }
.fp-dial.break .fr-arc { stroke: var(--cool); filter: drop-shadow(0 0 6px rgba(140,220,255,.5)); }
.fp-time { font-size: 30px; font-weight: 300; letter-spacing: .04em; font-variant-numeric: tabular-nums; margin-top: -10px; }
.fp-mode { position: absolute; bottom: 34px; font-size: 11px; letter-spacing: .2em; color: var(--ink-dim); }
.fp-dial.running .fp-time { text-shadow: 0 0 18px rgba(255,180,110,.35); }
.fp-side { display: grid; gap: 10px; align-content: center; }
.fp-primary:focus-visible, .fp-secondary:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
.fp-lengths { display: grid; gap: 6px; padding-bottom: 4px; border-bottom: 1px solid rgba(255,255,255,.08); }
.fp-len-label { font-size: 11px; color: var(--ink-dim); letter-spacing: .12em; }
.fp-primary { font: inherit; font-size: 14px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 10px 16px; border-radius: 999px; border: 1px solid rgba(255,210,160,.5); color: #2a1406; background: linear-gradient(180deg, #ffd59a, #ffad5f); box-shadow: 0 6px 18px rgba(255,140,60,.28), inset 0 1px 0 rgba(255,255,255,.5); cursor: pointer; transition: transform .15s; }
.fp-primary:active, .fp-secondary:active { transform: scale(.97); }
/* 開始・一時停止と、その横の丸いリセット */
.fp-acts { display: flex; gap: 8px; align-items: center; }
.fp-acts .fp-primary { flex: 1 1 auto; }
/* 縦向きのスマホでは島が戻るボタンの右までしか広がらない（390px 幅で 300px）。文字盤を少し小さくして右の列を収める */
@container (max-width: 330px) { .fp-body { grid-template-columns: 116px minmax(0, 1fr); gap: 12px; } .fp-dial { width: 116px; height: 116px; } .fp-time { font-size: 27px; } .fp-mode { bottom: 29px; } }
.fp-reset { width: 40px; height: 40px; }
.fp-secondary { font: inherit; font-size: 13px; padding: 9px 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.06); color: var(--ink); cursor: pointer; }
.fp-done { border-radius: 16px; padding: 12px 14px; background: linear-gradient(160deg, rgba(255,200,140,.16), rgba(255,160,90,.06)); border: 1px solid rgba(255,200,140,.3); animation: rise .45s ease; }
.fp-done p { margin: 0; }
.fp-done-title { font-size: 14px; font-weight: 600; color: #ffe2bd; }
.fp-done-ask { font-size: 12.5px; color: var(--ink-dim); margin-top: 3px !important; }
.fp-done-actions { display: flex; gap: 8px; margin-top: 10px; }
@media (max-width: 380px) { .fp-body { grid-template-columns: 1fr; justify-items: center; } .fp-side { width: 100%; } }
@media (prefers-reduced-motion: reduce) { .focus-btn.live :global(.ti) { animation: none; } .focus-btn, .fr-arc { transition: none; } }
</style>
