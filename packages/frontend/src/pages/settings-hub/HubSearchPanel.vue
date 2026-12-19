<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- どのページからでも開ける検索と HATabo の板。外側の膜を押すと閉じる。閉じるボタンは、開いたボタン（HubSearchButton）が兼ねる。スマホの形では下から出るシートにする -->
<template>
<div :class="$style.veil" @click="emit('close')"></div>
<!-- 板の空いた所を押しても、フォーカスが板の外へ出ないように tabindex を付ける -->
<div ref="panelEl" role="dialog" tabindex="-1" :class="$style.panel" :aria-label="canUse ? copy.panel : copy.title">
	<HubHatabo inPanel :class="$style.search" @select="def => emit('select', def)">
		<HubQuick/>
		<HubRecent @select="def => emit('select', def)"/>
	</HubHatabo>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import HubHatabo from './HubHatabo.vue';
import HubQuick from './HubQuick.vue';
import HubRecent from './HubRecent.vue';
import type { SettingDef } from '@/settings/types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

const emit = defineEmits<{
	select: [def: SettingDef];
	close: [];
}>();

const copy = i18n.ts._hata._settingsHub._search;
const canUse = computed(() => $i?.policies.canUseHatabo === true);
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.veil {
	position: absolute;
	z-index: 10;
	inset: 0;
}

// 枠（index.vue の .root）の中で、検索のボタンのすぐ下か横に置く
.panel {
	--st-panel-top: 62px;

	position: absolute;
	z-index: 12;
	top: var(--st-panel-top);
	left: 126px;
	display: flex;
	box-sizing: border-box;
	width: 440px;
	max-height: calc(100% - var(--st-panel-top) - 88px - var(--st-tray)); // 下に重なる知らせと帯の分を空ける
	padding: 12px;
	border: 1px solid var(--hl-line2);
	border-radius: 26px;
	outline: none;
	background: var(--hl-panel);
	box-shadow: 0 10px 34px rgba(0, 0, 0, .16);
	transform-origin: 90px 0;
	animation: open .22s hub.$ease;
}

@keyframes open {
	from {
		opacity: 0;
		scale: .96;
	}
}

.search {
	flex: 1;
	min-width: 0;
}

@include hub.narrow {
	.panel {
		--st-panel-top: 14px;

		left: hub.$rail + 8px;
		transform-origin: 0 100px;
	}
}

@include hub.phone {
	.veil {
		background: rgba(0, 0, 0, .18);
	}

	// 下から出るシート。帯（--st-tray）があれば、その上に出す
	.panel {
		--st-panel-top: #{hub.$bar};

		top: auto;
		right: 0;
		bottom: var(--st-tray);
		left: 0;
		width: auto;
		max-height: calc(100% - var(--st-panel-top) - 8px - var(--st-tray));
		padding-bottom: 16px;
		border-bottom: none;
		border-radius: 26px 26px 0 0;
		animation-name: sheet;
	}
}

@keyframes sheet {
	from {
		translate: 0 100%;
	}
}

// 低い器では、知らせの分を空けずに使う
@container (height <= 640px) {
	.panel {
		max-height: calc(100% - var(--st-panel-top) - 12px - var(--st-tray));
	}
}
</style>
