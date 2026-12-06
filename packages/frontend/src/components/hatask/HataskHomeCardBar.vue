<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-29 利用者の指示): Hatask のホームを並べ替えているあいだ、カード1枚ずつの上に出す帯。
カードそのものをつかんで好きな列の好きな位置へ落とせるが、ドラッグできない人のために、上下（列の中）・左右（隣の列）へ動かすボタンも置く。
moved は、並べ替え中は置いたとおりに出しているが、ふだんは画面の高さに入りきらずに隣の列へ送られるカード（置き場所は変えていない）。
-->
<template>
<div :class="$style.bar" data-home-card-bar>
	<i class="ti ti-grip-vertical" aria-hidden="true"></i>
	<span :class="$style.label">{{ label }}<small v-if="moved" :class="$style.moved" data-home-card-moved>{{ cardBarCopy.moved }}</small></span>
	<button v-for="item in MOVES" :key="item.direction" type="button" :class="$style.move" :aria-label="cardBarCopyX.moveCard({ label, label2: item.label })" :title="cardBarCopyX.moveTo({ label: item.label })" :disabled="!can[item.direction]" :data-move="item.direction" @click.stop="emit('move', item.direction)"><i :class="item.icon" aria-hidden="true"></i></button>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
const cardBarCopy = i18n.ts._hata._hatask._homeCardBar;
const cardBarCopyX = i18n.tsx._hata._hatask._homeCardBar;
export type HataskHomeCardMove = 'up' | 'down' | 'left' | 'right';

defineProps<{ label: string; can: Record<HataskHomeCardMove, boolean>; moved?: boolean }>();
const emit = defineEmits<{ move: [direction: HataskHomeCardMove] }>();

const MOVES: readonly { direction: HataskHomeCardMove; label: string; icon: string }[] = [
	{ direction: 'left', label: cardBarCopy.left, icon: 'ti ti-arrow-left' },
	{ direction: 'up', label: cardBarCopy.up, icon: 'ti ti-arrow-up' },
	{ direction: 'down', label: cardBarCopy.down, icon: 'ti ti-arrow-down' },
	{ direction: 'right', label: cardBarCopy.right, icon: 'ti ti-arrow-right' },
];
</script>

<style lang="scss" module>
.bar {
	flex: none;
	display: flex;
	align-items: center;
	gap: 2px;
	padding: 3px 3px 3px 8px;
	border-radius: 12px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	cursor: grab;
}

.label {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	font-size: 12px;
	font-weight: 700;
	line-height: 1.25;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.moved { font-size: 10px; font-weight: 400; white-space: normal; }

.move {
	flex: none;
	width: 26px;
	height: 26px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: var(--hl-panel);
	color: var(--hl-text);
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 13px;
	cursor: pointer;

	&:disabled { opacity: 0.35; cursor: default; }
	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}
</style>
