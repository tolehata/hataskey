<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="$style.root" :aria-label="title">
	<canvas ref="canvasEl" :class="$style.canvas" aria-hidden="true"></canvas>
	<h2 ref="titleEl" :class="$style.title" tabindex="-1">{{ title }}</h2>
	<div :class="$style.detail"><slot name="detail"></slot></div>
	<div :class="$style.actions"><slot name="actions"></slot></div>
</section>
</template>

<script lang="ts" setup>
import { onMounted, useTemplateRef } from 'vue';
import type { HataTowerPiece } from 'misskey-bubble-game';
import { drawWholeTower } from '@/utility/hata-tower/draw.js';
import { getSprite, loadSprite } from '@/utility/hata-tower/sprites.js';

const props = defineProps<{ title: string; pieces: readonly HataTowerPiece[] }>();

const canvasEl = useTemplateRef('canvasEl');
const titleEl = useTemplateRef('titleEl');

onMounted(async () => {
	titleEl.value?.focus({ preventScroll: true }); // 結果を読み上げ、キーの操作もここから続ける
	await Promise.all(props.pieces.map(piece => loadSprite(piece.shape)));
	const canvas = canvasEl.value;
	const ctx = canvas?.getContext('2d');
	if (canvas == null || ctx == null) return;
	const rect = canvas.getBoundingClientRect();
	const ratio = Math.min(2, window.devicePixelRatio || 1);
	canvas.width = Math.round(rect.width * ratio);
	canvas.height = Math.round(rect.height * ratio);
	if (canvas.width > 0 && canvas.height > 0) drawWholeTower(ctx, canvas.width, canvas.height, props.pieces, getSprite);
});
</script>

<style module>
.root {
	position: absolute;
	inset: 0;
	z-index: 5;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12px;
	padding: 18px 22px calc(20px + env(safe-area-inset-bottom));
	overflow: auto;
	color: var(--MI_THEME-fg);
	background: var(--MI_THEME-bg);
	word-break: auto-phrase;
	line-break: strict;
}

.canvas {
	flex: 1 1 160px;
	width: 100%;
	max-width: 560px;
	min-height: 160px;
	border-radius: 14px;
	background: #bfe0ee;
}

.title {
	margin: 0;
	font-size: 25px;
	line-height: 1.3;
	text-align: center;
	text-wrap: balance;
	outline: none;
}

.detail {
	display: grid;
	justify-items: center;
	gap: 6px;
	text-align: center;
	text-wrap: pretty;
}

.actions {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 10px;
	width: 100%;
	max-width: 420px;

	> :first-child,
	> :last-child:nth-child(even) {
		grid-column: 1 / -1;
	}
}
</style>
