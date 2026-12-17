<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 自分のアカウントまでの間にある、ログインの確認。使っている物に色が付く -->
<template>
<div :class="$style.root">
	<span v-for="{ icon, on } in locks" :key="icon" :class="$style.lock" :data-on="on">
		<i :class="icon" aria-hidden="true"></i>
		<span :class="$style.mark"><i :class="on ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i></span>
	</span>
	<MkAvatar v-if="me != null" :user="me" :class="$style.avatar"/>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleMe } from './use-sample-me.js';
import { $i } from '@/i.js';

const me = useSampleMe();

const locks = computed(() => [
	{ icon: 'ti ti-mail', on: $i?.email != null && $i.emailVerified === true },
	{ icon: 'ti ti-password', on: $i?.usePasswordLessLogin !== true },
	{ icon: 'ti ti-device-mobile', on: $i?.twoFactorEnabled === true },
	{ icon: 'ti ti-fingerprint', on: ($i?.securityKeysList?.length ?? 0) > 0 },
]);
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: flex;
	align-items: center;
	gap: 22px;
	zoom: var(--st-zoom, 1);

	// アカウントまでの道
	&::before {
		content: '';
		position: absolute;
		top: 50%;
		left: 20px;
		right: 20px;
		height: 2px;
		margin-top: -1px;
		background: color-mix(in oklab, var(--st-color) 40%, transparent);
	}
}

.lock {
	position: relative;
	display: grid;
	place-items: center;
	width: 64px;
	height: 64px;
	border-radius: 20px;
	background: var(--hl-panel);
	color: var(--hl-muted);
	font-size: 28px;
	line-height: 1;

	&[data-on='true'] {
		color: var(--st-color);
	}
}

.mark {
	position: absolute;
	right: -6px;
	bottom: -6px;
	display: grid;
	place-items: center;
	width: 24px;
	height: 24px;
	border: 3px solid var(--st-soft);
	border-radius: 50%;
	background: var(--hl-line2);
	color: var(--hl-text);
	font-size: 13px;
	box-sizing: content-box;

	[data-on='true'] > & {
		background: var(--st-color);
		color: var(--hl-on-accent);
	}
}

.avatar {
	position: relative;
	width: 56px;
	height: 56px;
}
</style>
