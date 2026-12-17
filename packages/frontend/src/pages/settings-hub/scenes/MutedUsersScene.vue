<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 並んだ人のうち、ミュートとブロックをした相手。一覧は読み込まないので、人の分は例 -->
<template>
<div :class="$style.root">
	<div :class="$style.people">
		<span v-for="{ key, icon } in people" :key="key" :class="$style.person" :data-off="icon != null">
			<img :src="hatakyuAssetUrl(key)" alt="">
			<span v-if="icon != null" :class="$style.mark"><i :class="icon" aria-hidden="true"></i></span>
		</span>
	</div>
	<div v-if="servers.length > 0" :class="$style.servers">
		<span v-for="server in servers" :key="server" :class="$style.server" data-server><i class="ti ti-server-off" aria-hidden="true"></i><span>{{ server }}</span></span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const people: { key: HatakyuAssetKey; icon?: string }[] = [
	{ key: 'waving' },
	{ key: 'vacation', icon: 'ti ti-volume-off' },
	{ key: 'handingInviteCode' },
	{ key: 'computerChat', icon: 'ti ti-repeat-off' },
	{ key: 'chefCooking' },
	{ key: 'checkingTime', icon: 'ti ti-ban' },
];

const valueOf = useSampleValue();
const servers = computed(() => valueOf<string[]>('muteInstances').slice(0, 2));
</script>

<style lang="scss" module>
.root {
	display: grid;
	justify-items: center;
	align-content: center;
	gap: 16px;
	zoom: var(--st-zoom, 1);
}

.people {
	display: grid;
	grid-template-columns: repeat(3, 64px);
	gap: 16px 30px;
}

.person {
	position: relative;

	> img {
		display: block;
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background: var(--hl-panel);
		object-fit: cover;
	}

	&[data-off='true'] > img {
		opacity: .45;
	}
}

.mark {
	position: absolute;
	right: -6px;
	bottom: -4px;
	display: grid;
	place-items: center;
	width: 26px;
	height: 26px;
	border: 3px solid var(--st-soft);
	border-radius: 50%;
	background: var(--st-color);
	color: var(--hl-on-accent);
	font-size: 15px;
}

.servers {
	display: flex;
	gap: 8px;
}

.server {
	display: flex;
	align-items: center;
	gap: 6px;
	max-width: 170px;
	height: 28px;
	padding: 0 12px;
	border-radius: 14px;
	background: var(--hl-panel);
	color: var(--hl-sub);
	font-size: 12px;
	font-weight: 700;

	> i {
		flex: none;
		color: var(--st-color);
		font-size: 15px;
	}

	> span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}
</style>
