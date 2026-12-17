<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 本文の見出し。スマホの形では上の帯が同じ名前を出すので、読み上げとフォーカスのためだけに残す -->
<template>
<header :class="$style.root">
	<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
	<h1 :class="$style.title" tabindex="-1">{{ label }}<span v-if="page" :class="$style.unseen"> {{ page }}</span></h1>
</header>
</template>

<script lang="ts" setup>
defineProps<{
	icon: string;
	label: string;
	/** 開いているページの名前。読み上げにだけ使う */
	page?: string;
}>();
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 20px 0 8px;
}

.icon {
	@include hub.icon;

	width: 52px;
	height: 52px;
	border-radius: 17px;
	background: var(--st-color);
	color: var(--hl-on-accent);
	font-size: 29px;
}

.title {
	margin: 0;
	font-size: 25px;
	font-weight: 800;
	line-height: 1.28;
	letter-spacing: -.01em;
	text-wrap: balance;

	&:focus-visible {
		outline: none;
	}
}

.unseen {
	@include hub.unseen;
}

@include hub.phone {
	.root {
		@include hub.unseen;
	}
}
</style>
