<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 自分のプロフィール。入力した字や選んだ画像は、反映する前から見える -->
<template>
<div :class="$style.root">
	<template v-if="me != null">
		<MkHataProfileBadges v-if="badges" :user="me" compact :class="$style.badges"/>
		<MkUserInfo :user="me" :class="$style.card"/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { useSampleMe } from './use-sample-me.js';
import MkHataProfileBadges from '@/components/MkHataProfileBadges.vue';
import MkUserInfo from '@/components/MkUserInfo.vue';

defineProps<{
	/** プロフィールに出す回数も見せる */
	badges?: boolean;
}>();

const me = useSampleMe();
</script>

<style lang="scss" module>
// 自己紹介は長さが決まっていないので、頭をそろえ、見出しの下の端で切る
.root {
	display: grid;
	align-content: start;
	justify-items: center;
	gap: 12px;
	width: 340px;
	padding-top: 18px;
	color: var(--MI_THEME-fg);
	zoom: calc(.94 * var(--st-zoom, 1));
}

.badges {
	width: 100%;
}

.card {
	width: 100%;
	overflow: clip;
}
</style>
