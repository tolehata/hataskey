<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 関係の違う 4 人からのメッセージ。受け取らない相手の分は、自分まで届かない -->
<template>
<div :class="$style.root">
	<div :class="$style.people">
		<div v-for="{ key, icon, name, passes } in people" :key="key" :class="$style.person" :data-passes="passes">
			<span :class="$style.face">
				<img :src="hatakyuAssetUrl(key)" alt="">
				<span :class="$style.relation"><i :class="icon" aria-hidden="true"></i></span>
			</span>
			<span :class="$style.bubble">
				<b v-if="sender">{{ name }}</b>
				<span></span>
			</span>
			<i :class="[$style.way, passes ? 'ti ti-arrow-right' : 'ti ti-ban']" aria-hidden="true"></i>
		</div>
	</div>
	<MkAvatar v-if="me != null" :user="me" :class="$style.me"/>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleMe } from './use-sample-me.js';
import { useSampleValue } from './use-sample-value.js';
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const copy = i18n.ts._hata._settingsHub._sample;
const me = useSampleMe();
const valueOf = useSampleValue();
const sender = computed(() => valueOf<boolean>('chatSender'));

// 相互・自分だけがフォロー・相手だけがフォロー・どちらでもない
const people = computed(() => {
	const scope = valueOf<string>('chatScope');
	return [
		{ key: 'waving', icon: 'ti ti-arrows-left-right', name: copy.taro, passes: scope !== 'none' },
		{ key: 'vacation', icon: 'ti ti-arrow-right', name: copy.jiro, passes: scope === 'everyone' || scope === 'following' },
		{ key: 'handingInviteCode', icon: 'ti ti-arrow-left', name: copy.hana, passes: scope === 'everyone' || scope === 'followers' },
		{ key: 'computerChat', icon: 'ti ti-minus', name: '@user', passes: scope === 'everyone' },
	] as const;
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 22px;
	zoom: var(--st-zoom, 1);
}

.people {
	display: grid;
	gap: 8px;
}

.person {
	display: flex;
	align-items: center;
	gap: 14px;

	&[data-passes='false'] {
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

.relation {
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

.bubble {
	display: grid;
	align-content: center;
	gap: 5px;
	box-sizing: border-box;
	width: 176px;
	height: 42px;
	padding: 0 14px;
	border-radius: 16px 16px 16px 5px;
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

	[data-passes='false'] > & {
		color: var(--hl-muted);
	}
}

.me {
	width: 72px;
	height: 72px;
}
</style>
