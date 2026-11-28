<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataGoes リデザイン段階6.5。シェルの見出し・入れ物・下のナビで使う線のアイコン（キャンバスの SVG をそのまま使う）。 -->
<template>
<svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :data-shell-icon="name">
	<path v-if="name === 'close'" d="M6 6l12 12M18 6L6 18"/>
	<path v-else-if="name === 'back'" d="M15 6l-6 6 6 6"/>
	<template v-else-if="name === 'search'"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></template>
	<path v-else-if="name === 'bell'" d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6M9 17v1a3 3 0 0 0 6 0v-1"/>
	<template v-else-if="name === 'gear'"><path d="M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></template>
	<path v-else-if="name === 'plus'" d="M12 5v14M5 12h14"/>
	<path v-else-if="name === 'hand'" d="M7 11V6.5a1.5 1.5 0 0 1 3 0V11M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6.5 6.5 0 0 1-5.3-2.7L3.6 14.6a1.5 1.5 0 0 1 2.4-1.8L7 14"/>
	<template v-else-if="name === 'today'"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/></template>
	<path v-else-if="name === 'timeline'" d="M4 6.5h16M4 12h10M4 17.5h13"/>
	<path v-else-if="name === 'apps'" d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"/>
	<path v-else-if="name === 'home'" d="M5 12H3l9-9 9 9h-2M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6"/>
	<path v-else-if="name === 'harvest'" d="M5 20c4-1 7-4 7-9M12 11c0-3 2-6 6-7c0 4-2 7-6 7zM12 11c0-2-1.5-4-4.5-4.5C7.5 9 9 11 12 11z"/>
</svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
	name: 'close' | 'back' | 'search' | 'bell' | 'gear' | 'plus' | 'hand' | 'today' | 'timeline' | 'harvest' | 'apps' | 'home';
	size?: number;
	stroke?: number;
}>(), { size: 20, stroke: 1.8 });
</script>
