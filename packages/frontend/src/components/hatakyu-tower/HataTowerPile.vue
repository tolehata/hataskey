<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<canvas ref="canvasEl" :class="$style.root" aria-hidden="true"></canvas>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { drawPiece } from '@/utility/hata-tower/draw.js';
import { getSprite, loadSprite } from '@/utility/hata-tower/sprites.js';

// 入口に飾る 6 匹の置き方（真ん中の下が原点）
const PILE: [name: string, x: number, y: number, angle: number][] = [
	['treasure-found', -92, -44, 0], ['bow-simple', 0, -46, 0], ['dog-paw-up', 94, -46, 0],
	['reading-book', -48, -122, -0.08], ['heart-hug', 46, -124, 0.1], ['surprised', 2, -200, 0.22],
];

const canvasEl = useTemplateRef('canvasEl');

function draw() {
	const canvas = canvasEl.value;
	const ctx = canvas?.getContext('2d');
	if (canvas == null || ctx == null) return;
	const rect = canvas.getBoundingClientRect();
	const ratio = Math.min(2, window.devicePixelRatio || 1);
	canvas.width = Math.round(rect.width * ratio);
	canvas.height = Math.round(rect.height * ratio);
	const zoom = Math.min(canvas.width / 380, canvas.height / 250);
	for (const [name, x, y, angle] of PILE) {
		const sprite = getSprite(name);
		if (sprite == null) continue;
		ctx.setTransform(zoom, 0, 0, zoom, canvas.width / 2, canvas.height);
		ctx.translate(x, y);
		ctx.rotate(angle);
		drawPiece(ctx, name, sprite, 0);
	}
}

const observer = new ResizeObserver(draw);
onMounted(async () => {
	await Promise.all(PILE.map(([name]) => loadSprite(name)));
	if (canvasEl.value != null) observer.observe(canvasEl.value); // 見始めたときにも 1 回呼ばれる
});
onBeforeUnmount(() => observer.disconnect());
</script>

<style module>
.root {
	display: block;
	width: 100%;
	height: 220px;
}
</style>
