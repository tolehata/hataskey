<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 3 つの通知の札。受け取らない物は薄くし、止まる -->
<template>
<div :class="$style.root">
	<div v-for="{ key, icon, name, off, face } in cards" :key="key" :class="$style.card" :data-off="off">
		<span :class="$style.face">
			<img :src="hatakyuAssetUrl(face)" alt="">
			<span :class="$style.kind"><i :class="icon" aria-hidden="true"></i></span>
		</span>
		<span :class="$style.text">
			<b>{{ name }}</b>
			<span></span>
		</span>
		<i :class="[$style.way, off ? 'ti ti-ban' : 'ti ti-bell']" aria-hidden="true"></i>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const types = i18n.ts._notification._types;
const valueOf = useSampleValue();

// Hatask のリマインドは 3 つのどれか、お花は受け取る設定、地震・津波は通知をオンにしているときに届く
const cards = computed(() => [
	{ key: 'hatask', icon: 'ti ti-checkbox', name: 'Hatask', face: 'waving', off: !(['htTodo', 'htShared', 'htMood'] as const).some(key => valueOf<boolean>(key)) },
	{ key: 'flower', icon: 'ti ti-flower', name: types.hataskFlowerReady, face: 'vacation', off: valueOf<{ type: string }>('rcv_flower').type === 'never' },
	{ key: 'quake', icon: 'ti ti-wave-sine', name: types.earthquake, face: 'handingInviteCode', off: !valueOf<boolean>('eqNotify') },
] as const);
</script>

<style lang="scss" module>
.root {
	display: grid;
	gap: 8px;
	zoom: var(--st-zoom, 1);
}

.card {
	display: flex;
	align-items: center;
	gap: 14px;

	&[data-off='true'] {
		opacity: .5;
	}
}

.face {
	position: relative;
	flex: none;

	> img {
		display: block;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		background: var(--hl-panel);
		object-fit: cover;
	}
}

.kind {
	position: absolute;
	right: -7px;
	bottom: -3px;
	display: grid;
	place-items: center;
	width: 20px;
	height: 20px;
	border-radius: 50%;
	background: var(--st-color);
	color: var(--hl-on-accent);
	font-size: 12px;
}

.text {
	display: grid;
	align-content: center;
	gap: 5px;
	box-sizing: border-box;
	width: 196px;
	height: 42px;
	padding: 0 14px;
	border-radius: 16px;
	background: var(--hl-panel);

	> b {
		overflow: hidden;
		font-size: 11px;
		line-height: 1.2;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	> span {
		width: 80%;
		height: 7px;
		border-radius: 4px;
		background: var(--hl-line2);
	}
}

.way {
	color: var(--st-color);
	font-size: 22px;

	[data-off='true'] > & {
		color: var(--hl-muted);
	}
}
</style>
