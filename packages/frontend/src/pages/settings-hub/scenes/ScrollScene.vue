<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- スクロールしている間のスマホの画面と、ほかのサーバーに見えるアイコンの形 -->
<template>
<div :class="$style.root">
	<div :class="$style.phone">
		<div :class="[$style.header, simpleHeader && $style.simple]" :data-hidden="hidden.header" data-part="header">
			<i v-if="!simpleHeader" class="ti ti-menu-2" aria-hidden="true"></i>
			<i class="ti ti-home" aria-hidden="true"></i>
			<i v-if="!simpleHeader" class="ti ti-dots" aria-hidden="true"></i>
		</div>
		<div :class="$style.notes">
			<MiniNote person="waving" :name="sample.taro" :class="$style.note"/>
			<MiniNote person="vacation" :name="sample.jiro" :class="$style.note"/>
			<MiniNote person="handingInviteCode" :name="sample.hana" :class="$style.note"/>
		</div>
		<span :class="$style.button" :data-hidden="hidden.button" data-part="button"><i class="ti ti-pencil" aria-hidden="true"></i></span>
		<div :class="$style.bar" :data-hidden="hidden.bar" data-part="bar">
			<i class="ti ti-home" aria-hidden="true"></i>
			<i class="ti ti-search" aria-hidden="true"></i>
			<i class="ti ti-bell" aria-hidden="true"></i>
		</div>
	</div>
	<div v-if="shape?.on" :class="$style.shape" :data-square="shape.square" data-shape>
		<img :src="hatakyuAssetUrl('waving')" alt="">
		<span :class="$style.world"><i class="ti ti-world-share" aria-hidden="true"></i></span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import MiniNote from './MiniNote.vue';
import { useSampleValue } from './use-sample-value.js';
import type { AvatarShape } from '@/settings/defs/look.js';
import { i18n } from '@/i18n.js';
import { isSettingShown, settingDefs } from '@/settings/catalog.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const sample = i18n.ts._hata._settingsHub._sample;
const valueOf = useSampleValue();
const simpleHeader = computed(() => valueOf<boolean>('mobileHeader'));

const hidden = computed(() => {
	const value = valueOf<string>('scrollHeader');
	return {
		header: ['hideHeaderOnly', 'hideHeaderFloatBtn', 'hide'].includes(value),
		button: ['hideHeaderFloatBtn', 'hideFloatBtnOnly', 'hideFloatBtnNavBar', 'hide'].includes(value),
		bar: ['hideFloatBtnNavBar', 'hide'].includes(value),
	};
});

const shape = computed(() => isSettingShown(settingDefs.get('avatarShapeFederation')!) ? valueOf<AvatarShape>('avatarShapeFederation') : null);
</script>

<style lang="scss" module>
.root {
	align-self: center;
	display: flex;
	align-items: center;
	gap: 44px;
	zoom: var(--st-zoom, 1);
}

.phone {
	position: relative;
	box-sizing: border-box;
	width: 250px;
	height: 196px;
	border: 2px solid var(--hl-line2);
	border-radius: 24px;
	background: var(--hl-panel2);
	overflow: clip;
}

.header,
.bar {
	position: absolute;
	right: 0;
	left: 0;
	display: flex;
	align-items: center;
	justify-content: space-between;
	height: 34px;
	padding: 0 18px;
	background: var(--hl-panel);
	font-size: 17px;
	transition: translate .3s;
}

.header {
	top: 0;

	&[data-hidden='true'] {
		translate: 0 -100%;
	}
}

.simple {
	justify-content: center;
}

.bar {
	bottom: 0;
	justify-content: space-around;

	&[data-hidden='true'] {
		translate: 0 100%;
	}
}

.notes {
	display: grid;
	gap: 8px;
	padding: 10px;
}

.notes > .note {
	width: 100%;
	padding: 8px 12px;
}

.button {
	position: absolute;
	right: 14px;
	bottom: 46px;
	display: grid;
	place-items: center;
	width: 38px;
	height: 38px;
	border-radius: 50%;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 19px;
	transition: scale .3s;

	&[data-hidden='true'] {
		scale: 0;
	}
}

.shape {
	position: relative;

	> img {
		display: block;
		width: 84px;
		height: 84px;
		border-radius: 50%;
		background: var(--st-soft);
		object-fit: cover;
	}

	&[data-square='true'] > img {
		border-radius: 20%;
	}
}

.world {
	position: absolute;
	right: -10px;
	bottom: -6px;
	display: grid;
	place-items: center;
	width: 34px;
	height: 34px;
	border-radius: 50%;
	background: var(--hl-panel);
	color: var(--st-color);
	font-size: 19px;
}
</style>
