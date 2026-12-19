<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 検索と HATabo のボタン。HATabo を使える人には、HATabo の顔と虫眼鏡が交互に入れ替わる。板が開いている間は、このボタンが × になる -->
<template>
<button
	type="button"
	class="_button"
	:class="$style.root"
	:aria-label="label"
	:title="expanded ? i18n.ts.close : hatabo ? copy.short : copy.title"
	:aria-haspopup="expanded == null ? undefined : 'dialog'"
	:aria-expanded="expanded"
	data-hub-search
>
	<i v-if="expanded" class="ti ti-x" aria-hidden="true"></i>
	<span v-else-if="hatabo" :class="$style.glyph" aria-hidden="true" data-hub-glyph>
		<span><HataAppLogo app="hatabo" :size="24" :class="$style.face"/></span>
		<span><i class="ti ti-search"></i></span>
	</span>
	<i v-else class="ti ti-search" aria-hidden="true"></i>
</button>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import HataAppLogo from '@/components/HataAppLogo.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

withDefaults(defineProps<{
	/** 板が開いているか。ホームでは板を開かず、本文の欄へ移るだけなので、渡さない */
	expanded?: boolean;
}>(), { expanded: undefined });

const copy = i18n.ts._hata._settingsHub._search;
// 使えないロールでは、HATabo の顔を出さず、検索だけのボタンにする
const hatabo = computed(() => $i?.policies.canUseHatabo === true);
// 開いても名前は変えず、開いているかは aria-expanded で伝える
const label = computed(() => hatabo.value ? copy.open : copy.title);
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	@include hub.round-button;

	// 板の後ろの膜より上に出す
	position: relative;
	z-index: 12;
}

// 7 秒で 1 周。顔が上へ抜け、虫眼鏡が下から入る。設定画面は動きを減らす設定でも動かす
.glyph {
	display: grid;
	width: 1.5em;
	height: 1.5em;
	overflow: hidden;

	> span {
		grid-area: 1 / 1;
		display: grid;
		place-items: center;
		animation: face 7s infinite;
	}

	> span + span {
		translate: 0 110%;
		animation-name: lens;
	}
}

.face {
	border-radius: 8px;
}

@keyframes face {
	0%, 43% { translate: 0 0; animation-timing-function: cubic-bezier(.5, 0, .2, 1); }
	50% { translate: 0 -110%; animation-timing-function: step-end; }
	50.1%, 93% { translate: 0 110%; animation-timing-function: cubic-bezier(.5, 0, .2, 1); }
	100% { translate: 0 0; }
}

@keyframes lens {
	0%, 43% { translate: 0 110%; animation-timing-function: cubic-bezier(.5, 0, .2, 1); }
	50%, 93% { translate: 0 0; animation-timing-function: cubic-bezier(.5, 0, .2, 1); }
	100% { translate: 0 -110%; }
}
</style>
