<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 「？」の見本の図。後ろの絵の上に、パネルを重ねる。すりガラスにすると、パネルを透かして後ろがぼけて見える -->
<template>
<div :class="$style.root">
	<span :class="[$style.shape, $style.a]"></span>
	<span :class="[$style.shape, $style.b]"></span>
	<span :class="[$style.shape, $style.c]"></span>
	<div :class="[$style.panel, on && $style.glass]">
		<span :class="$style.bar"></span>
		<span :class="[$style.bar, $style.short]"></span>
		<span :class="[$style.bar, $style.shorter]"></span>
	</div>
</div>
</template>

<script lang="ts" setup>
defineProps<{
	on: boolean;
}>();
</script>

<style lang="scss" module>
.root {
	position: relative;
	box-sizing: border-box;
	width: 360px;
	height: 220px;
	border-radius: 18px;
	background: var(--MI_THEME-bg);
	overflow: hidden;
	zoom: var(--help-zoom);
}

.shape {
	position: absolute;
	border-radius: 50%;
}

.a {
	top: 22px;
	left: 40px;
	width: 120px;
	height: 120px;
	background: var(--MI_THEME-accent);
}

.b {
	right: 34px;
	bottom: 20px;
	width: 140px;
	height: 140px;
	background: color-mix(in oklab, var(--MI_THEME-accent) 40%, var(--MI_THEME-fg));
}

.c {
	top: 120px;
	left: 120px;
	width: 70px;
	height: 70px;
	border-radius: 18px;
	background: color-mix(in oklab, var(--MI_THEME-accent) 55%, var(--MI_THEME-bg));
	rotate: 18deg;
}

.panel {
	position: absolute;
	inset: 50px 54px;
	display: grid;
	align-content: center;
	gap: 12px;
	padding: 0 22px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 18px;
	background: var(--MI_THEME-panel);
}

.glass {
	background: color-mix(in srgb, var(--MI_THEME-panel) 50%, transparent);
	backdrop-filter: blur(14px) saturate(1.2);
}

.bar {
	width: 100%;
	height: 10px;
	border-radius: 5px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 30%, transparent);
}

.short {
	width: 72%;
}

.shorter {
	width: 46%;
}
</style>
