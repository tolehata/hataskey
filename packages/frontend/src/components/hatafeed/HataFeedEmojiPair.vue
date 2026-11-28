<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字を明るい背景と暗い背景に並べて見せる（キャンバス HataFeedEmoji* の2枚組）。
背景の色は、どのテーマでも同じ（#FFFFFF と #14161C）。画像が無いときは点線の四角。
-->
<template>
<div :class="$style.pair" :data-strong="strong || undefined" :style="{ '--hfe-height': `${height}px`, '--hfe-image': `${image}px`, '--hfe-radius': `${radius}px` }">
	<div v-for="tone in (['light', 'dark'] as const)" :key="tone" :class="$style.half" :data-tone="tone">
		<template v-if="url"><img :src="url" :alt="tone === 'light' ? alt : ''" :class="$style.image"><img v-if="small" :src="url" alt="" :class="$style.small"></template>
		<span v-else :class="$style.empty" aria-hidden="true"></span>
	</div>
</div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
	url: string | null | undefined;
	alt?: string;
	/** 1枚の高さと、絵文字の高さ */
	height: number;
	image: number;
	radius?: number;
	/** 小さいもの（ノートの中の大きさ）も並べる */
	small?: boolean;
	/** 太い枠（新しい画像） */
	strong?: boolean;
}>(), { alt: '', radius: 18, small: false, strong: false });
</script>

<style module>
.pair { min-width: 0; display: flex; overflow: hidden; border: 1px solid var(--hl-line); border-radius: var(--hfe-radius); }

.pair[data-strong='true'] { border: 2px solid var(--hl-accent); }

.half { flex: 1; min-width: 0; height: var(--hfe-height); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; }

.half[data-tone='light'] { background: #fff; }

.half[data-tone='dark'] { background: #14161c; }

.image { max-width: 86%; height: var(--hfe-image); object-fit: contain; }

.small { max-width: 60%; height: 24px; object-fit: contain; }

.empty { box-sizing: border-box; width: 48px; max-width: 60%; height: 48px; max-height: 60%; border: 1.5px dashed #cfc8bc; border-radius: 14px; }

.half[data-tone='dark'] > .empty { border-color: #353d4e; }
</style>
