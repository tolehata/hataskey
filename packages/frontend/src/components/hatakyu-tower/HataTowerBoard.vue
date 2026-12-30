<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" :class="[$style.root, { [$style.night]: night }]" role="group" tabindex="0" :aria-label="copy.board" @keydown="onKeydown">
	<canvas ref="canvasEl" :class="[$style.canvas, { [$style.playable]: canPlay }]" @pointerdown="onPointerdown" @pointermove="onPointermove" @pointerup="onPointerup" @pointercancel="dragging = false"></canvas>
	<div :class="$style.hud">
		<div :class="$style.start"><slot name="start"></slot></div>
		<div :class="$style.meter">
			<b>{{ formatHeight(height) }}</b>
			<span>{{ i18n.tsx._hata._games._tower.bestIs({ height: formatHeight(best) }) }}</span>
			<slot name="meter"></slot>
		</div>
		<div :class="$style.next">{{ copy.next }}<canvas ref="nextEl" :class="$style.nextCanvas" aria-hidden="true"></canvas></div>
	</div>
	<slot></slot>
	<div :class="$style.controls">
		<button type="button" class="_button" :aria-label="copy.rotateLeft" :title="copy.rotateLeft" :aria-disabled="!canPlay" @click="act('rotateLeft')"><i class="ti ti-rotate" aria-hidden="true"></i></button>
		<button type="button" class="_button" :aria-label="copy.drop" :title="copy.drop" :aria-disabled="!canPlay" @click="act('drop')"><i class="ti ti-arrow-down" aria-hidden="true"></i></button>
		<button type="button" class="_button" :aria-label="copy.rotateRight" :title="copy.rotateRight" :aria-disabled="!canPlay" @click="act('rotateRight')"><i class="ti ti-rotate-clockwise" aria-hidden="true"></i></button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import { HATA_TOWER } from 'misskey-bubble-game';
import type { HataTowerPiece } from 'misskey-bubble-game';
import type { TowerAction } from '@/utility/hata-tower/input.js';
import { i18n } from '@/i18n.js';
import { DecoFader, drawPiece, drawTower, isNightSky, viewHeight } from '@/utility/hata-tower/draw.js';
import { formatHeight } from '@/utility/hata-tower/format.js';
import { AIM_STEP, clampAim, keyToAction, pointerToAim, TURN_STEP, viewZoom } from '@/utility/hata-tower/input.js';
import { getSprite } from '@/utility/hata-tower/sprites.js';

const props = defineProps<{
	/** 描くたびに呼ぶ。毎回変わる駒の位置を、Vue の反応を通さずに受け取る */
	frame: (now: number) => { pieces: readonly HataTowerPiece[]; fallingId: number | null };
	queue: readonly string[];
	/** 落ち着いた塔の高さ（cm） */
	height: number;
	best: number;
	/** 塔の横に引く、最高記録の線（cm） */
	bestLine: number | null;
	canPlay: boolean;
	falling: boolean;
	/** ほかの人の狙い */
	remoteAim: { x: number; angle: number } | null;
	reduceMotion: boolean;
}>();

const emit = defineEmits<{
	(ev: 'aim', x: number, angle: number): void;
	(ev: 'drop', x: number, angle: number): void;
	(ev: 'land'): void;
}>();

const copy = i18n.ts._hata._games._tower;
const rootEl = useTemplateRef('rootEl');
const canvasEl = useTemplateRef('canvasEl');
const nextEl = useTemplateRef('nextEl');
const night = ref(false);

let x = 0;
let angle = 0;
let dragging = false;
let markTop = 0;

function act(action: TowerAction) {
	if (!props.canPlay) return;
	if (action === 'drop') {
		dragging = false;
		emit('drop', x, angle);
		return;
	}
	if (action === 'left' || action === 'right') x = clampAim(x + (action === 'left' ? -AIM_STEP : AIM_STEP));
	else angle += action === 'rotateLeft' ? -TURN_STEP : TURN_STEP;
	emit('aim', x, angle);
}

function onKeydown(ev: KeyboardEvent) {
	if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
	const action = keyToAction(ev.key);
	if (action == null) return;
	if (ev.key === ' ' && ev.target instanceof Element && ev.target.closest('button, a') != null) return;
	ev.preventDefault();
	ev.stopPropagation(); // 画面全体のショートカットに渡さない
	if (!(action === 'drop' && ev.repeat)) act(action);
}

function moveTo(ev: PointerEvent) {
	x = pointerToAim(ev.clientX, canvasEl.value!.getBoundingClientRect());
	emit('aim', x, angle);
}

function onPointerdown(ev: PointerEvent) {
	if (!props.canPlay || !ev.isPrimary || ev.button > 0) return;
	dragging = true;
	canvasEl.value!.setPointerCapture(ev.pointerId);
	moveTo(ev);
}

function onPointermove(ev: PointerEvent) {
	if (props.canPlay && ev.isPrimary && (dragging || ev.pointerType === 'mouse')) moveTo(ev);
}

function onPointerup(ev: PointerEvent) {
	if (!dragging || !ev.isPrimary) return;
	moveTo(ev);
	act('drop');
}

watch(() => props.canPlay, canPlay => {
	dragging = false;
	if (!canPlay) return;
	angle = 0;
	emit('aim', x, angle);
});

//#region 描画
const fader = new DecoFader();
let request: number | null = null;
let last = 0;
let cameraY: number | null = null;
let shownX = 0;
let shownAngle = 0;
let drawnNext = '';

/** 画面の大きさに合わせる。高精細の画面でも 2 倍までにして、負荷を抑える */
function fit(canvas: HTMLCanvasElement) {
	const rect = canvas.getBoundingClientRect();
	const ratio = Math.min(2, window.devicePixelRatio || 1);
	const width = Math.round(rect.width * ratio);
	const height = Math.round(rect.height * ratio);
	if (canvas.width === width && canvas.height === height) return false;
	canvas.width = width;
	canvas.height = height;
	// 目盛りの字の高さの分も空ける
	if (canvas === canvasEl.value && nextEl.value != null) markTop = (nextEl.value.getBoundingClientRect().bottom - rect.top + 14) * ratio;
	return true;
}

function drawNext() {
	const canvas = nextEl.value;
	const ctx = canvas?.getContext('2d');
	if (canvas == null || ctx == null) return;
	// 落ちている間は、先頭の駒がまだ上に現れていない
	const names = props.falling ? props.queue.slice(0, 3) : props.queue.slice(1, 4);
	const sprites = names.map(getSprite);
	const key = names.map((name, i) => `${name}:${sprites[i] != null}`).join();
	if (!fit(canvas) && key === drawnNext) return;
	drawnNext = key;
	const size = canvas.width;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, size, canvas.height);
	names.forEach((name, i) => {
		const scale = size / HATA_TOWER.SIZE * 0.92;
		ctx.setTransform(scale, 0, 0, scale, size / 2, size * (i + 0.5));
		drawPiece(ctx, name, sprites[i], 1);
	});
}

function render(now: number) {
	request = window.requestAnimationFrame(render);
	const dt = Math.min(50, now - last);
	last = now;
	const { pieces, fallingId } = props.frame(now);
	const canvas = canvasEl.value;
	const ctx = canvas?.getContext('2d');
	if (canvas == null || ctx == null) return;
	fit(canvas);
	const { width, height } = canvas;
	if (width === 0 || height === 0) return;

	const zoom = viewZoom(width, height);
	const half = height / zoom / 2;
	const dropY = -props.height * HATA_TOWER.CM - HATA_TOWER.DROP_GAP;
	// 次の駒が上に見える高さまで上がる。低い塔では、台が下の操作に隠れない所で止める
	const target = Math.min(dropY + half - 150, 150 - half);
	const ease = (ms: number) => props.reduceMotion ? 1 : Math.min(1, dt / ms);
	cameraY = cameraY == null ? target : cameraY + (target - cameraY) * ease(260);
	night.value = isNightSky(viewHeight(cameraY));

	const aim = props.canPlay ? { x, angle } : props.remoteAim;
	if (aim != null) {
		shownX = props.canPlay ? aim.x : shownX + (aim.x - shownX) * ease(90);
		shownAngle += (aim.angle - shownAngle) * ease(60);
	}
	if (fader.update(pieces, fallingId, dt)) emit('land');
	drawTower(ctx, {
		width, height, zoom, markTop, pieces, centerY: cameraY, sprite: getSprite, best: props.bestLine, bestLabel: copy.best,
		deco: id => fader.opacity(id),
		aim: aim == null || props.falling || props.queue.length === 0 ? null : {
			shape: props.queue[0], x: shownX, angle: shownAngle, groundY: -props.height * HATA_TOWER.CM,
			y: dropY + (props.reduceMotion ? 0 : Math.sin(now / 380) * 2),
		},
	});
	drawNext();
}

function start() {
	if (request != null) return;
	last = window.performance.now();
	request = window.requestAnimationFrame(render);
}

function stop() {
	if (request != null) window.cancelAnimationFrame(request);
	request = null;
}

onMounted(() => {
	start();
	rootEl.value?.focus({ preventScroll: true });
});
onActivated(start);
onDeactivated(stop);
onBeforeUnmount(stop);
//#endregion
</script>

<style module>
.root {
	position: relative;
	width: 100%;
	height: 100%;
	overflow: hidden;
	color: #143a6b;
	background: #bfe0ee;
	user-select: none;
	-webkit-user-select: none;

	&:focus-visible {
		outline: 3px solid var(--MI_THEME-focus);
		outline-offset: -3px;
	}
}

.canvas {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	touch-action: none;
}

.playable {
	cursor: grab;
}

.hud {
	position: relative;
	z-index: 2;
	display: grid;
	grid-template-columns: 1fr auto 1fr;
	align-items: start;
	padding: 12px 14px;
	pointer-events: none;

	button {
		pointer-events: auto;
	}
}

.meter {
	display: grid;
	justify-items: center;
	gap: 2px;
	font-size: 13px;
	line-height: 1.3;
	font-variant-numeric: tabular-nums;

	b {
		font-size: 32px;
		font-weight: 800;
		line-height: 1.15;
	}
}

.night .meter {
	color: #fff;
}

.next {
	justify-self: end;
	padding: 5px 6px 4px;
	border-radius: 12px;
	font-size: 12px;
	line-height: 1.2;
	text-align: center;
	background: #fff8e6;
}

.nextCanvas {
	display: block;
	width: 44px;
	height: 132px;
	margin: 0 auto;
}

.controls {
	position: absolute;
	z-index: 3;
	left: 50%;
	bottom: calc(16px + env(safe-area-inset-bottom));
	display: flex;
	overflow: hidden;
	border-radius: 16px;
	background: #fff8e6;
	translate: -50%;

	button {
		width: 66px;
		height: 54px;
		font-size: 20px;
		color: #143a6b;

		&:focus-visible {
			outline: 3px solid var(--MI_THEME-focus);
			outline-offset: -3px;
			border-radius: 16px;
		}

		&:active {
			background: #fbdc92;
		}

		&[aria-disabled='true'] {
			cursor: default;
			background: none;
			opacity: 0.35;
		}

		+ button {
			border-left: 1px solid #143a6b26;
		}
	}
}
</style>
