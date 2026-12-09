<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
お気に入りの選ぶ画面の、カードの見本（VFavoritesPage の見本の箱 .fav-peek・.fav-thumb-mini の中身）。
モックは本物のカードの写し（cardClone）を縮めて見せていた。本物のカードを 1 枚ずつ描くには、カードごとに本物のホーム
（HatagoesPane と pages/hatask.vue のデータの読み込み）が 1 つ要り、最大 15 個になって重すぎるので、ここは名前と絵だけを
本物のカードの箱の形（HataskNewHome.vue のスマホの .card と見出しの .title の値）で出す。
あとで本物のカードを描き直すときは、この部品だけを替える（見本の箱の側は変えない）。
-->

<template>
<div :class="c('fav-sample')" :data-fav-sample="id">
	<i :class="['ti', icon]" aria-hidden="true"></i>
	<span :class="c('fav-sample-name')">{{ name }}</span>
</div>
</template>

<script lang="ts" setup>
import { computed, useCssModule } from 'vue';
import { favoriteIcon, favoriteName } from '../data/favorites-cards.js';

const props = defineProps<{
	/** カードの名前（data/favorites-cards.ts の id） */
	id: string;
}>();

const css = useCssModule();
/** モジュールの class と、素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const icon = computed(() => favoriteIcon(props.id));
const name = computed(() => favoriteName(props.id));
</script>

<style lang="scss" module>
/* 本物のスマホのカード（HataskNewHome.vue の .card と .root[data-layout='mobile'] の角）。下は見本の箱の薄れで消えるので、カードの背丈を少し持たせる */
.fav-sample {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 120px;
	align-content: flex-start;
	flex-wrap: wrap;
	padding: 12px 14px;
	background: var(--hl-panel);
	border: 1px solid var(--hl-line);
	border-radius: 18px;
	color: var(--hl-text);

	> :global(.ti) {
		font-size: 20px;
		line-height: 1;
		color: var(--hl-accent);
	}
}

/* 本物のカードの見出し（.title） */
.fav-sample-name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 17px;
	letter-spacing: 0.02em;
}
</style>
