<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 自分のアカウントを読みに来る 3 つ。拒否した物は、途中で止まる -->
<template>
<div :class="$style.root">
	<div :class="$style.ways">
		<div v-for="{ key, icon, open } in ways" :key="key" :class="$style.way" :data-way="key" :data-open="open">
			<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
			<span :class="$style.line"></span>
			<i v-if="!open" class="ti ti-ban" :class="$style.stop" aria-hidden="true"></i>
		</div>
	</div>
	<div :class="$style.card">
		<MkAvatar v-if="me != null" :user="me" :class="$style.avatar"/>
		<span></span><span></span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleMe } from './use-sample-me.js';
import { useSampleValue } from './use-sample-value.js';

const me = useSampleMe();
const valueOf = useSampleValue();

const ways = computed(() => [
	{ key: 'explorable', icon: 'ti ti-compass', open: valueOf<boolean>('explorable') },
	{ key: 'noCrawle', icon: 'ti ti-search', open: !valueOf<boolean>('noCrawle') },
	{ key: 'noAi', icon: 'ti ti-robot', open: !valueOf<boolean>('noAi') },
]);
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	zoom: var(--st-zoom, 1);
}

.ways {
	display: grid;
	gap: 14px;
}

.way {
	position: relative;
	display: flex;
	align-items: center;
	color: var(--st-color);

	&[data-open='false'] {
		color: var(--hl-muted);
	}
}

.icon {
	display: grid;
	place-items: center;
	width: 50px;
	height: 50px;
	border-radius: 17px;
	background: var(--hl-panel);
	font-size: 25px;
}

.line {
	width: 130px;
	height: 2px;
	background: currentColor;

	[data-open='false'] > & {
		width: 48px;
		margin-right: 82px;
		opacity: .5;
	}
}

.stop {
	position: absolute;
	left: 104px;
	font-size: 22px;
}

.card {
	display: grid;
	justify-items: center;
	gap: 8px;
	width: 132px;
	padding: 24px 0;
	border-radius: 22px;
	background: var(--hl-panel);

	> span {
		width: 76px;
		height: 8px;
		border-radius: 4px;
		background: var(--hl-line2);
	}

	> span:last-child {
		width: 52px;
	}

	> .avatar {
		width: 68px;
		height: 68px;
		margin-bottom: 4px;
		border-radius: 50%;
		background: none;
	}
}
</style>
