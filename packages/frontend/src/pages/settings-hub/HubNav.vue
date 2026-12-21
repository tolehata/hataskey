<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 左の一覧。幅が狭くなると絵だけになり、スマホの形では出さない（ホームが代わりになる） -->
<template>
<nav :class="$style.root" :aria-label="i18n.ts._hata._settingsHub._frame.categories">
	<div :class="$style.head" data-hub-nav-head>
		<button v-if="showExit" type="button" class="_button" :class="$style.exit" :inert="searchOpen" :aria-label="i18n.ts.goBack" :title="i18n.ts.goBack" @click="emit('exit')">
			<i class="ti ti-arrow-left" aria-hidden="true"></i>
		</button>
		<button type="button" class="_button" :class="$style.home" :inert="searchOpen" :aria-label="i18n.ts.settings" :title="i18n.ts.settings" :aria-current="current == null ? 'page' : undefined" @click="emit('go', HUB_HOME)">
			<i class="ti ti-settings" aria-hidden="true"></i><span>{{ i18n.ts.settings }}</span>
		</button>
		<HubSearchButton :expanded="current == null ? undefined : searchOpen" @click="emit('search')"/>
	</div>
	<div :class="$style.list" :inert="searchOpen">
		<button
			v-for="category in settingCategories"
			:key="category.id"
			type="button"
			class="_button"
			:class="$style.item"
			:style="{ '--st-hue': category.hue }"
			:aria-label="category.label"
			:title="category.label"
			:aria-current="category.id === current ? 'page' : undefined"
			@click="emit('go', hubPath(category.id))"
		>
			<span :class="$style.icon"><i :class="category.icon" aria-hidden="true"></i></span><span :class="$style.name">{{ category.label }}</span>
		</button>
	</div>
</nav>
</template>

<script lang="ts" setup>
import HubSearchButton from './HubSearchButton.vue';
import { HUB_HOME, hubPath } from './hub-route.js';
import { i18n } from '@/i18n.js';
import { settingCategories } from '@/settings/catalog.js';

defineProps<{
	/** 開いているカテゴリーの id。ホームなら null */
	current: string | null;
	showExit: boolean;
	searchOpen: boolean;
}>();

const emit = defineEmits<{
	go: [path: string];
	exit: [];
	search: [];
}>();
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	flex: none;
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	width: hub.$side;
	padding: 14px 12px 0;
	border-right: 1px solid var(--hl-line);
}

.head {
	display: flex;
	align-items: center;
	gap: 2px;
	margin-bottom: 8px;
}

.exit {
	@include hub.round-button;
}

.home {
	@include hub.control;

	flex: 1;
	min-height: 40px;
	padding: 0 8px;
	border-radius: 14px;
	font-size: 19px;
	font-weight: 700;
	text-align: start;

	> i {
		display: none;
	}
}

.list {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	margin: 10px -12px 0;
	padding: 0 12px 16px;
	scrollbar-width: none;
}

.item {
	@include hub.category;
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 11px;
	width: 100%;
	height: 44px;
	padding: 0 8px;
	border-radius: 14px;
	font-size: 13.5px;
	font-weight: 600;
	text-align: start;
	transition: background .3s;

	&:hover {
		background: var(--hl-panel2);
	}

	&[aria-current] {
		background: var(--st-soft);
		font-weight: 700;

		> .icon {
			background: var(--st-color);
			color: var(--hl-on-accent);
		}
	}
}

.icon {
	@include hub.icon;

	width: 30px;
	height: 30px;
	border-radius: 10px;
	background: var(--st-soft);
	color: var(--st-color);
	font-size: 18px;
	transition: background .3s, color .3s;
}

.name {
	min-width: 0;
	line-height: 1.35;
	text-wrap: balance;
}

@include hub.narrow {
	.root {
		width: hub.$rail;
	}

	.head {
		flex-direction: column;
	}

	.home {
		@include hub.round-button;

		padding: 0;

		&[aria-current] {
			background: var(--hl-accent-soft);
			color: var(--hl-accent);
		}

		> i {
			display: block;
		}

		> span {
			display: none;
		}
	}

	.item {
		justify-content: center;
		padding: 0;
	}

	.name {
		display: none;
	}
}

@include hub.phone {
	.root {
		display: none;
	}
}
</style>
