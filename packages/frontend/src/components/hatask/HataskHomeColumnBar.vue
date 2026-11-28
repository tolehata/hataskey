<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask 統合の段階⑥。ホームの列を並べ替えているあいだ、各列の上に出す帯。
列そのものをドラッグして入れ替えられるが、ドラッグできない人のために左右へ動かすボタンも置く。
-->
<template>
<div :class="$style.bar">
	<i class="ti ti-grip-vertical" aria-hidden="true"></i>
	<span :class="$style.label">{{ label }}</span>
	<button type="button" :class="$style.move" :aria-label="`${label}を左へ`" :disabled="first" @click="emit('move', -1)"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
	<button type="button" :class="$style.move" :aria-label="`${label}を右へ`" :disabled="last" @click="emit('move', 1)"><i class="ti ti-arrow-right" aria-hidden="true"></i></button>
</div>
</template>

<script lang="ts" setup>
defineProps<{ label: string; first: boolean; last: boolean }>();
const emit = defineEmits<{ move: [delta: -1 | 1] }>();
</script>

<style lang="scss" module>
.bar {
	flex: none;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 4px 4px 4px 12px;
	border-radius: 14px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	cursor: grab;
}

.label {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 13px;
	font-weight: 700;
}

.move {
	flex: none;
	width: 36px;
	height: 36px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: var(--hl-panel);
	color: var(--hl-text);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;

	&:disabled { opacity: 0.35; cursor: default; }
	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}
</style>
