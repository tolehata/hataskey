<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md・見た目はキャンバス HataskDogGamePC):
Next Task の犬の隠しゲーム（PC だけ）。ホームの画面の上に透明な遊び場を重ね、犬・光る目印・点数・演出を描く。
本物のボタンは動かさない（クリックはこの層が受け取り、ホームへの click も捕まえて止める）。散らかしたカードは、どの終わり方でも restoreAll で元に戻す。
-->
<template>
<div
	ref="rootEl"
	:class="$style.root"
	data-hatask-dog-game
	:data-phase="phase"
	:data-mach="mach || undefined"
	:style="rootStyle"
	@pointermove="onMove"
	@pointerdown="onDown"
	@wheel.prevent
	@contextmenu.prevent
>
	<!-- 旗鯖fork(2026-11-27 利用者の指摘・裁定「今の場所・数字と帯」): 上の表示は押せた数・マッハまでの帯・Esc だけ。時速の文は帯の読み上げに残す -->
	<div v-if="phase === 'intro' || phase === 'play'" :class="$style.hud" data-dog-hud>
		<b :class="$style.score" data-dog-score>{{ score }}</b>
		<span :class="$style.bar" role="img" :aria-label="speedText" data-dog-meter><span :style="{ width: `${meterRatio * 100}%` }"></span></span>
		<button type="button" :class="$style.esc" :aria-label="dogCopy.quitEsc" :title="dogCopy.quitEsc" @pointerdown.stop @click="endGame">Esc</button>
	</div>

	<template v-if="phase === 'play' && ring">
		<!-- 旗鯖fork(2026-11-27 利用者の指摘): 目印が次のボタンへ移るときの弧の跡。描き終わったら薄れて消える -->
		<svg v-if="trail" :class="$style.trailLayer" aria-hidden="true"><path :key="trail.key" :class="$style.trail" :d="trail.d" pathLength="1" data-dog-trail/></svg>
		<span data-dog-ring :class="$style.ring" :style="{ left: `${ring.left - 4}px`, top: `${ring.top - 4}px`, width: `${ring.width + 8}px`, height: `${ring.height + 8}px` }"></span>
		<span :class="$style.ringTag" :style="{ left: `${ring.left + ring.width / 2}px`, top: `${ring.top + ring.height + 10}px` }">{{ dogCopy.pressHere }}</span>
	</template>

	<template v-if="mach && phase === 'play'">
		<span :class="$style.boom" :style="{ left: `${dog.x}px`, top: `${dog.y}px` }" aria-hidden="true"></span>
		<span :class="$style.machTag" aria-hidden="true">MACH 1!!</span>
		<span :class="$style.machSub" aria-hidden="true">{{ dogCopy.machSub }}</span>
	</template>

	<span v-if="phase !== 'result'" :class="[$style.dog, phase === 'restore' && $style.fixer]" :style="dogStyle" data-dog aria-hidden="true">
		<svg :width="dogWidth" :height="Math.round(dogWidth * 34 / 40)" viewBox="0 0 40 34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
			<g v-if="mach && phase === 'play'" :class="$style.streaks"><path d="M-30 12H2M-40 17H3M-26 22H4"/></g>
			<path :class="$style.tail" d="M8 15.5c-2.6-1-3.8-3.6-3.2-6"/>
			<path d="M8 15c0-3 2.6-4.8 6.2-4.8h7.6c2.6 0 4.4 1.6 4.8 3.6l.4 2.2c.3 1.8-1 3.4-2.8 3.4H11.6C9.6 19.4 8 17.6 8 15z"/>
			<path d="M24.6 12.6c.6-3 2.6-4.8 5.2-4.8 2.4 0 3.8 1.4 4.6 3.2l2.4.8c.8.3 1 1.2.4 1.8l-1.6 1.4c-.6.5-1.4.7-2.2.6l-3.2-.3"/>
			<path d="M28.4 8.4c-.4-2.2.4-3.8 1.6-4.4.6 1.6.6 3.2 0 4.6"/>
			<circle cx="31.6" cy="10.8" r=".55" fill="currentColor" stroke="none"/>
			<path :class="[$style.leg, $style.legA]" d="M12 19v6.5"/><path :class="[$style.leg, $style.legB]" d="M15.4 19v6.5"/><path :class="[$style.leg, $style.legB]" d="M21 19v6.5"/><path :class="[$style.leg, $style.legA]" d="M24.2 18.6v6.9"/>
		</svg>
	</span>

	<div v-if="phase === 'result'" :class="$style.result" role="dialog" aria-modal="true" :aria-label="dogCopy.resultLabel" @pointerdown.stop>
		<h3>{{ outcome === 'caught' ? dogCopy.caught : dogCopy.niceWork }}</h3>
		<span :class="$style.big">{{ score }}</span>
		<span>{{ dogCopy.presses }}</span>
		<span :class="$style.best">{{ dogCopyX.personalBest({ best: record ? record.best : '—' }) }}{{ bestUpdated ? dogCopy.bestUpdated : '' }}{{ machThisRound ? dogCopy.escapedToMach : '' }}</span>
		<div :class="$style.buttons">
			<button type="button" :class="$style.ghost" @click="close">{{ dogCopy.finish }}</button>
			<button type="button" :class="$style.primary" @click="again">{{ dogCopy.oneMoreTime }}</button>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { claimZIndex } from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { claimAchievement } from '@/utility/achievements.js';
import { HATASK_DOG_GAME, displayKmh, dogRingColors, dogSpeed, glideEase, glidePath, glidePoint, isCaught, isTargetHit, nextDogGameRecord, nextScatter, pickTarget, readDogGameRecord, saveDogGameRecord, stepDog } from '@/utility/hatask-dog-game.js';
import type { DogGameRecord, Point, Scatter, TargetCandidate } from '@/utility/hatask-dog-game.js';
import { i18n } from '@/i18n.js';
const dogCopy = i18n.ts._hata._hatask._dogGame;
const dogCopyX = i18n.tsx._hata._hatask._dogGame;

const props = defineProps<{ home: HTMLElement; origin: Point }>();
const emit = defineEmits<{ (event: 'closed'): void }>();

// ホームの色（統合ホームの --hl-*）を写す。この層は body 側に出るので、ホームの色を受け継がない
const THEME_TOKENS = ['--hl-bg', '--hl-panel', '--hl-panel2', '--hl-line', '--hl-line2', '--hl-text', '--hl-sub', '--hl-muted', '--hl-accent', '--hl-accent-soft', '--hl-on-accent'];
const zIndex = claimZIndex('high');
const rootStyle = (() => {
	const computed = window.getComputedStyle(props.home);
	const tokens = THEME_TOKENS.map(token => [token, computed.getPropertyValue(token).trim() || props.home.style.getPropertyValue(token).trim()] as const).filter(([, value]) => value);
	// 旗鯖fork(2026-11-27 利用者の指摘): 押すボタンの枠はアクセントの補色（ふだんのボタンの色と見分けやすく）
	const ringColors = dogRingColors(tokens.find(([token]) => token === '--hl-accent')?.[1] ?? '');
	return [...tokens.map(([token, value]) => `${token}: ${value}`), `--dog-ring: ${ringColors.ring}`, `--dog-ring-on: ${ringColors.on}`, `z-index: ${zIndex}`].join('; ');
})();

type Phase = 'intro' | 'play' | 'restore' | 'result';
const rootEl = shallowRef<HTMLElement | null>(null);
const phase = ref<Phase>('intro');
const score = ref(0);
const elapsed = ref(0);
const mach = ref(false);
const machThisRound = ref(false);
const outcome = ref<'caught' | 'quit'>('caught');
const dog = ref<Point>({ ...props.origin });
const facingLeft = ref(false);
const ring = ref<TargetCandidate['rect'] | null>(null);
const record = ref<DogGameRecord | null>(null);
const bestUpdated = ref(false);
// 目印が次のボタンへ移る途中（from＝前の目印のまん中と大きさ、startAt＝移りはじめたフレームの時刻）と、その弧の跡
type Glide = { from: Point; width: number; height: number; startAt: number };
let glide: Glide | null = null;
const trail = ref<{ d: string; key: number } | null>(null);
let trailKey = 0;
let previousRecord: DogGameRecord | null = null;
let pointer: Point = { ...props.origin };
let target: Element | null = null;
let introFrom: Point = { ...props.origin };
let introTo: Point = { ...props.origin };
let phaseStartedAt = -1;
let lastFrameAt = -1;
let frame = 0;
let restoreTimer: number | undefined;
let claimed = false;
let finished = false;

const dogWidth = HATASK_DOG_GAME.dogSize;
const dogStyle = computed(() => phase.value === 'restore'
	? {}
	: { transform: `translate(${dog.value.x - dogWidth / 2}px, ${dog.value.y - dogWidth * 34 / 80}px) scaleX(${facingLeft.value ? -1 : 1})` });
const currentSpeed = computed(() => phase.value === 'play' ? dogSpeed(elapsed.value) : 0);
const meterRatio = computed(() => Math.min(1, elapsed.value / HATASK_DOG_GAME.machAtSec));
const speedText = computed(() => mach.value
	? dogCopyX.machReached({ p: (currentSpeed.value / HATASK_DOG_GAME.machSpeed).toFixed(1) })
	: dogCopyX.speed({ p: displayKmh(currentSpeed.value), p2: Math.max(0, Math.ceil(HATASK_DOG_GAME.machAtSec - elapsed.value)) }));

// ── 散らかすカード（元の transform・transition を覚えて、必ず戻す） ──
type CardState = { el: HTMLElement; transform: string; transition: string; scatter: Scatter; lastAt: number; column: number };
let cards: CardState[] = [];

function collectCards(): void {
	const els = [...props.home.querySelectorAll<HTMLElement>('[data-hatask-home-main] > section > *')].filter(el => el.getBoundingClientRect().height > 0);
	const lefts = [...new Set(els.map(el => Math.round(el.getBoundingClientRect().left)))].sort((a, b) => a - b);
	cards = els.map(el => ({ el, transform: el.style.transform, transition: el.style.transition, scatter: { deg: 0, x: 0, y: 0 }, lastAt: -Infinity, column: lefts.indexOf(Math.round(el.getBoundingClientRect().left)) }));
}

function applyScatter(card: CardState): void {
	const { deg, x, y } = card.scatter;
	card.el.style.transform = `${card.transform} rotate(${deg.toFixed(2)}deg) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`.trim();
}

/** 散らかしを戻す。immediate なら演出なしですぐ。どの終わり方でもここを通る */
function restoreAll(immediate: boolean): number {
	let longest = 0;
	for (const card of cards) {
		if (immediate) {
			card.el.style.transition = card.transition;
			card.el.style.transform = card.transform;
			continue;
		}
		const delay = card.column * HATASK_DOG_GAME.restore.staggerMs;
		longest = Math.max(longest, delay + HATASK_DOG_GAME.restore.cardMs);
		card.el.style.transition = `transform ${HATASK_DOG_GAME.restore.cardMs}ms cubic-bezier(.2,.75,.2,1) ${delay}ms`;
		card.el.style.transform = card.transform;
	}
	return longest;
}

function settleCards(): void {
	for (const card of cards) {
		card.el.style.transition = card.transition;
		card.el.style.transform = card.transform;
		card.scatter = { deg: 0, x: 0, y: 0 };
	}
}

// ── 目標（ホームの本物のボタン・リンク） ──
function candidates(): TargetCandidate[] {
	return [...props.home.querySelectorAll<HTMLElement>('[data-hatask-home-main] button:not([disabled]), [data-hatask-home-main] a[href]')]
		.map(el => ({ el, rect: el.getBoundingClientRect() }))
		.filter(({ rect }) => rect.width > 0 && rect.height > 0)
		.map(({ el, rect }) => ({ el, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } }));
}

/** 次の目標へ。目印は前の目印（はじめは犬）から弧を描いて移る */
function nextTarget(): void {
	const previous = ring.value;
	target = pickTarget(candidates(), dog.value, { width: window.innerWidth, height: window.innerHeight }, target);
	glide = null;
	if (target && target.isConnected) {
		const rect = target.getBoundingClientRect();
		const from = previous ? { x: previous.left + previous.width / 2, y: previous.top + previous.height / 2 } : { ...dog.value };
		glide = { from, width: previous?.width ?? 0, height: previous?.height ?? 0, startAt: lastFrameAt };
		trail.value = { d: glidePath(from, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }), key: ++trailKey };
	}
	updateRing();
}

function updateRing(): void {
	if (!target || !target.isConnected) { ring.value = null; return; }
	const rect = target.getBoundingClientRect();
	const t = glide ? (lastFrameAt - glide.startAt) / HATASK_DOG_GAME.glideMs : 1;
	if (glide && t < 1) {
		// 移る途中：まん中は弧の上、大きさは前の目印から次のボタンへ
		const eased = glideEase(t);
		const point = glidePoint(glide.from, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, t);
		const width = glide.width + (rect.width - glide.width) * eased;
		const height = glide.height + (rect.height - glide.height) * eased;
		ring.value = { left: point.x - width / 2, top: point.y - height / 2, width, height };
		return;
	}
	glide = null;
	ring.value = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

// ── はじまり・毎フレーム・終わり ──
function startRound(): void {
	score.value = 0;
	elapsed.value = 0;
	mach.value = false;
	machThisRound.value = false;
	target = null;
	ring.value = null;
	glide = null;
	trail.value = null;
	collectCards();
	// 押した場所（＝矢印のそば）から、画面の真ん中の方へ飛び出してから追いかける
	introFrom = { ...dog.value };
	const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
	const dx = center.x - introFrom.x, dy = center.y - introFrom.y;
	const length = Math.hypot(dx, dy) || 1;
	const ux = Math.hypot(dx, dy) ? dx / length : -1, uy = Math.hypot(dx, dy) ? dy / length : 0;
	introTo = { x: introFrom.x + ux * HATASK_DOG_GAME.introDistance, y: introFrom.y + uy * HATASK_DOG_GAME.introDistance };
	phase.value = 'intro';
	phaseStartedAt = -1;
	lastFrameAt = -1;
	schedule();
}

function schedule(): void {
	if (!frame && !finished) frame = window.requestAnimationFrame(tick);
}

function tick(now: number): void {
	frame = 0;
	if (finished) return;
	if (!props.home.isConnected) { finish(); return; }
	if (phaseStartedAt < 0) phaseStartedAt = now;
	const dt = lastFrameAt < 0 ? 0 : Math.min(0.05, (now - lastFrameAt) / 1000);
	lastFrameAt = now;
	if (phase.value === 'intro') {
		const t = Math.min(1, (now - phaseStartedAt) / HATASK_DOG_GAME.introMs);
		dog.value = { x: introFrom.x + (introTo.x - introFrom.x) * t, y: introFrom.y + (introTo.y - introFrom.y) * t };
		facingLeft.value = introTo.x < introFrom.x;
		if (t >= 1) {
			phase.value = 'play';
			phaseStartedAt = now;
			nextTarget();
		}
	} else if (phase.value === 'play') {
		elapsed.value = (now - phaseStartedAt) / 1000;
		const before = dog.value;
		dog.value = stepDog(before, pointer, dogSpeed(elapsed.value), dt);
		if (dog.value.x !== before.x) facingLeft.value = dog.value.x < before.x;
		if (!mach.value && elapsed.value >= HATASK_DOG_GAME.machAtSec) {
			mach.value = true;
			machThisRound.value = true;
			if (!claimed) { claimed = true; claimAchievement('hataskDogMach'); }
		}
		scatterNear(now);
		if (!target || !target.isConnected) nextTarget(); else updateRing();
		if (isCaught(dog.value, pointer)) { outcome.value = 'caught'; startRestore(); return; }
	}
	schedule();
}

function scatterNear(now: number): void {
	for (const card of cards) {
		if (now - card.lastAt < HATASK_DOG_GAME.scatterCooldownMs) continue;
		const rect = card.el.getBoundingClientRect();
		const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
		if (Math.hypot(cx - dog.value.x, cy - dog.value.y) > HATASK_DOG_GAME.scatterNear + Math.max(rect.width, rect.height) / 2) continue;
		card.scatter = nextScatter(card.scatter, mach.value);
		card.lastAt = now;
		applyScatter(card);
	}
}

/** 捕まった・やめた：犬がひと走りしてカードを戻し、そのあと結果の札 */
function startRestore(): void {
	if (phase.value === 'restore' || phase.value === 'result') return;
	phase.value = 'restore';
	ring.value = null;
	glide = null;
	trail.value = null;
	const cardsDone = restoreAll(false);
	window.clearTimeout(restoreTimer);
	restoreTimer = window.setTimeout(showResult, Math.max(HATASK_DOG_GAME.restore.dogMs, cardsDone) + 100);
}

function endGame(): void {
	if (phase.value !== 'intro' && phase.value !== 'play') return;
	outcome.value = 'quit';
	startRestore();
}

function showResult(): void {
	if (finished) return;
	settleCards();
	const next = nextDogGameRecord(previousRecord, score.value, machThisRound.value);
	bestUpdated.value = score.value > 0 && score.value > (previousRecord?.best ?? 0);
	record.value = next;
	previousRecord = next;
	phase.value = 'result';
	// 保存できなくても遊びは続ける
	void saveDogGameRecord(misskeyApi, next).catch(() => {});
}

function again(): void {
	if (phase.value !== 'result') return;
	startRound();
}

function close(): void {
	finish();
}

/** 片付けて閉じる。散らかしはすぐ戻す（演出なし） */
function finish(): void {
	if (finished) return;
	finished = true;
	if (frame) window.cancelAnimationFrame(frame);
	frame = 0;
	window.clearTimeout(restoreTimer);
	restoreAll(true);
	removeListeners();
	emit('closed');
}

// ── 入力（矢印・押す・キー） ──
function onMove(event: MouseEvent): void {
	pointer = { x: event.clientX, y: event.clientY };
}

function onDown(event: MouseEvent): void {
	pointer = { x: event.clientX, y: event.clientY };
	if (phase.value !== 'play' || !target) return;
	const rect = target.getBoundingClientRect();
	if (!isTargetHit({ left: rect.left, top: rect.top, width: rect.width, height: rect.height }, pointer)) return;
	score.value++;
	nextTarget();
}

function onKeydown(event: KeyboardEvent): void {
	if (event.key === 'Escape') {
		event.preventDefault();
		event.stopImmediatePropagation();
		if (phase.value === 'result') close(); else endGame();
		return;
	}
	// 結果の札の中のボタン操作（Tab・Enter）は通す。それ以外の場面ではショートカットで本物が動かないように止める
	if (phase.value === 'result' && event.target instanceof Node && rootEl.value?.contains(event.target)) return;
	event.preventDefault();
	event.stopImmediatePropagation();
}

function blockHomeClick(event: Event): void {
	event.preventDefault();
	event.stopPropagation();
}

function onVisibility(): void {
	if (window.document.visibilityState === 'hidden') finish();
}

function removeListeners(): void {
	window.removeEventListener('keydown', onKeydown, true);
	props.home.removeEventListener('click', blockHomeClick, true);
	window.document.removeEventListener('visibilitychange', onVisibility);
}

onMounted(() => {
	window.addEventListener('keydown', onKeydown, true);
	props.home.addEventListener('click', blockHomeClick, true);
	window.document.addEventListener('visibilitychange', onVisibility);
	void readDogGameRecord(misskeyApi).then(value => { previousRecord = value; record.value = value; });
	startRound();
});

onBeforeUnmount(() => {
	if (!finished) {
		finished = true;
		if (frame) window.cancelAnimationFrame(frame);
		window.clearTimeout(restoreTimer);
		restoreAll(true);
		removeListeners();
	}
});
</script>

<style lang="scss" module>
$ease: cubic-bezier(.2, .75, .2, 1);

.root {
	position: fixed;
	inset: 0;
	overflow: hidden;
	cursor: default;
	color: var(--hl-text, #2b1e16);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	touch-action: none;
	user-select: none;
}

.hud {
	position: absolute;
	left: 50%;
	top: 80px;
	translate: -50% 0;
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 6px 6px 6px 16px;
	border-radius: 999px;
	background: var(--hl-panel, #fff);
	border: 1px solid var(--hl-line2, #ccc);
	box-shadow: 0 12px 30px rgb(0 0 0 / 18%);
	animation: hudIn .45s $ease both;
}

@keyframes hudIn { from { opacity: 0; translate: -50% -10px; } to { opacity: 1; translate: -50% 0; } }

.score { min-width: 1.2em; font-family: Righteous, sans-serif; font-size: 26px; font-weight: 400; line-height: 1; text-align: center; font-variant-numeric: tabular-nums; }
.bar { width: 120px; height: 6px; border-radius: 999px; background: var(--hl-line, #ddd); overflow: hidden; > span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--hl-accent, #8a5a3b), #e5484d); } }
// キーの札のような小さなボタン
.esc { height: 28px; padding: 0 10px; border: 1px solid var(--hl-line2, #ccc); border-bottom-width: 2px; border-radius: 9px; background: transparent; color: var(--hl-sub, #444); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }

// 光る目印（柔らかく脈打つだけ。速い点滅はしない）。色はアクセントの補色（--dog-ring）
.ring { position: absolute; border-radius: 14px; box-shadow: 0 0 0 3px var(--dog-ring, #f2b63c); animation: ring 1.2s ease-in-out infinite; pointer-events: none; }
@keyframes ring { 0%, 100% { box-shadow: 0 0 0 3px var(--dog-ring, #f2b63c), 0 0 0 8px color-mix(in srgb, var(--dog-ring, #f2b63c) 28%, transparent); } 50% { box-shadow: 0 0 0 3px var(--dog-ring, #f2b63c), 0 0 0 16px transparent; } }
.ringTag { position: absolute; translate: -50% 0; padding: 2px 9px; border-radius: 999px; background: var(--dog-ring, #f2b63c); color: var(--dog-ring-on, #111); font-size: 11px; font-weight: 700; white-space: nowrap; pointer-events: none; }

// 目印が移るときの弧の跡：目印と同じ速さで描かれ（0.42 秒）、そのあと薄れて消える
.trailLayer { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.trail { fill: none; stroke: var(--dog-ring, #f2b63c); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; filter: drop-shadow(0 0 6px var(--dog-ring, #f2b63c)); animation: dogTrail .7s linear forwards; }
@keyframes dogTrail {
	0% { stroke-dashoffset: 1; opacity: .85; animation-timing-function: cubic-bezier(.33, 1, .68, 1); }
	60% { stroke-dashoffset: 0; opacity: .85; animation-timing-function: ease-out; }
	100% { stroke-dashoffset: 0; opacity: 0; }
}

.dog { position: absolute; left: 0; top: 0; pointer-events: none; filter: drop-shadow(0 6px 10px rgb(0 0 0 / 15%)); }
.leg { transform-box: fill-box; transform-origin: 50% 0; }
.legA { animation: leg .18s ease-in-out infinite alternate; }
.legB { animation: leg .18s ease-in-out infinite alternate-reverse; }
.tail { transform-origin: 8px 15px; animation: wag .2s ease-in-out infinite alternate; }
@keyframes leg { from { rotate: -14deg; } to { rotate: 14deg; } }
@keyframes wag { from { rotate: -12deg; } to { rotate: 14deg; } }
.streaks { opacity: .5; }

// 直す：犬が列の上を左から右へひと走り
.fixer { top: 66px; left: 20px; animation: fix 1.8s $ease both; }
@keyframes fix { 0% { translate: 0 0; opacity: 0; } 8% { opacity: 1; } 100% { translate: calc(100vw - 80px) 0; opacity: 0; } }

// マッハ
.boom { position: absolute; width: 120px; height: 120px; margin: -60px 0 0 -60px; border: 3px solid var(--hl-accent, #8a5a3b); border-radius: 999px; animation: boom 1.1s ease-out infinite; pointer-events: none; }
@keyframes boom { from { scale: .3; opacity: .9; } to { scale: 3.4; opacity: 0; } }
.machTag { position: absolute; left: 50%; top: 32%; translate: -50% 0; rotate: -6deg; font-family: Righteous, sans-serif; font-size: 64px; letter-spacing: .06em; color: var(--hl-accent, #8a5a3b); text-shadow: 4px 4px 0 var(--hl-accent-soft, rgb(0 0 0 / 10%)); pointer-events: none; }
.machSub { position: absolute; left: 50%; top: calc(32% + 80px); translate: -50% 0; rotate: -6deg; font-size: 14px; color: var(--hl-sub, #444); pointer-events: none; }

// 結果の札
.result {
	position: absolute;
	left: 50%;
	top: 50%;
	translate: -50% -50%;
	width: 340px;
	box-sizing: border-box;
	padding: 20px 22px 16px;
	border-radius: 24px;
	background: var(--hl-panel, #fff);
	border: 1px solid var(--hl-line2, #ccc);
	box-shadow: 0 24px 60px rgb(0 0 0 / 28%);
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	animation: resultIn .5s $ease both;

	> h3 { margin: 0; font-size: 20px; }
}

@keyframes resultIn { from { opacity: 0; scale: .94; } to { opacity: 1; scale: 1; } }
.big { font-family: Righteous, sans-serif; font-size: 48px; line-height: 1; }
.best { font-size: 12px; color: var(--hl-muted, #666); text-align: center; }
.buttons { display: flex; gap: 8px; width: 100%; margin-top: 6px; > button { flex: 1; height: 44px; border-radius: 999px; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; } }
.primary { border: 0; background: var(--hl-accent, #8a5a3b); color: var(--hl-on-accent, #fff); }
.ghost { border: 1px solid var(--hl-line2, #ccc); background: transparent; color: var(--hl-text, #2b1e16); }
</style>
