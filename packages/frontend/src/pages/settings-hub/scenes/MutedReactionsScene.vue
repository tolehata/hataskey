<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- リアクションの付いたノートと、Bot のノート。ミュートしたユーザーのリアクションと Bot は、設定で消える -->
<template>
<div :class="$style.root">
	<MiniNote person="waving" :name="copy.taro">
		<span :class="$style.line"></span>
		<div :class="$style.reactions">
			<span v-for="{ icon, person, muted } in reactions" :key="icon" :class="$style.reaction" :data-muted="muted" data-reaction>
				<i :class="icon" aria-hidden="true"></i>
				<img :src="hatakyuAssetUrl(person)" alt="">
				<i v-if="muted" class="ti ti-volume-off" :class="$style.muted" aria-hidden="true"></i>
			</span>
		</div>
	</MiniNote>
	<div v-if="hideBots" :class="$style.hidden" data-hidden-sample><i class="ti ti-robot-off" aria-hidden="true"></i></div>
	<MiniNote v-else person="computerChat" name="Bot" bot/>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import MiniNote from './MiniNote.vue';
import { useSampleValue } from './use-sample-value.js';
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const copy = i18n.ts._hata._settingsHub._sample;
const valueOf = useSampleValue();
const hideBots = computed(() => valueOf<boolean>('hideBots'));

const all: { icon: string; person: HatakyuAssetKey; muted: boolean }[] = [
	{ icon: 'ti ti-heart', person: 'handingInviteCode', muted: false },
	{ icon: 'ti ti-mood-smile', person: 'vacation', muted: true },
	{ icon: 'ti ti-star', person: 'chefCooking', muted: false },
];
const reactions = computed(() => valueOf<boolean>('hideMutedReactions') ? all.filter(({ muted }) => !muted) : all);
</script>

<style lang="scss" module>
.root {
	display: grid;
	align-content: center;
	gap: 10px;
	zoom: var(--st-zoom, 1);
}

.line {
	width: 75%;
	height: 7px;
	border-radius: 4px;
	background: var(--hl-line2);
}

.reactions {
	display: flex;
	gap: 8px;
}

.reaction {
	position: relative;
	display: flex;
	align-items: center;
	gap: 7px;
	height: 32px;
	padding: 0 6px 0 11px;
	border-radius: 16px;
	background: var(--st-soft);
	color: var(--st-color);
	font-size: 18px;

	> img {
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--hl-panel);
		object-fit: cover;
	}

	&[data-muted='true'] {
		color: var(--hl-muted);
	}
}

.muted {
	font-size: 14px;
}

.hidden {
	display: grid;
	place-items: center;
	box-sizing: border-box;
	width: 360px;
	height: 40px;
	border-radius: 18px;
	box-shadow: inset 0 0 0 2px color-mix(in oklab, var(--st-color) 30%, transparent);
	color: var(--st-color);
	font-size: 18px;
}
</style>
