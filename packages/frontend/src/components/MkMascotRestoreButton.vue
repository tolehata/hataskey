<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<button v-if="active && mobileMascotRestore" type="button" :class="$style.button" data-mascot-restore="navbar" :aria-label="mobileMascotRestore.label" :title="mobileMascotRestore.label" @click.stop="mobileMascotRestore.restore()">
	<img :src="mobileMascotRestore.imageUrl" :class="$style.image" :style="{ transform: mobileMascotRestore.flip ? 'scaleX(-1)' : undefined }" draggable="false" alt=""/>
</button>
</template>

<script lang="ts" setup>
import { useMobileMascotRestoreHost } from '@/utility/mascot-restore.js';

const props = withDefaults(defineProps<{ active?: boolean; priority?: boolean }>(), { active: true });
const mobileMascotRestore = useMobileMascotRestoreHost(() => props.active, props.priority);
</script>

<style lang="scss" module>
.button {
	display: flex;
	align-items: center;
	justify-content: center;
	flex: none;
	width: 44px;
	height: 44px;
	padding: 6px;
	border: 0;
	border-radius: 50%;
	box-sizing: border-box;
	background: transparent;
	color: inherit;
	cursor: pointer;
	&:hover { background: var(--MI_THEME-buttonHoverBg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}
.image {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: contain;
	pointer-events: none;
	user-select: none;
}
</style>
