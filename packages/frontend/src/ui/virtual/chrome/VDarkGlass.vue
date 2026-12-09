<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
板の中身の暗いガラスの外枠（設計 6.5.1。アプリの板 VGlassPage・タイムラインのページ VTimelinePage と、臨時のページ（Task 28）が使う）。
モック ui/snap-page.js の写しの箱（.snap-scale）と同じ組み：板の大きさ（logic/panel-size.js の panelSize）を倍率で割った大きさに組み、倍率で広げる。
中は本物の画面なので、使う人のテーマ（明るい・別の新しい見た目）に関わらず、暗い既定のテーマの変数（glass/dark-base.ts の darkBaseVars）を置き、
ガラスの層（glass/glass-skin.scss の .v-glass-skin）をかける（Review Focus 2）。
字の組みは本物の html の値に戻す（モックの写しは、写しの根に本物の html の CSS を持っていた。景色の .gpage の字は中へ持ち込まない）。
本物の部品の入れ物の印（.v-real）を付け、UI V の部品の土台（glass/v-base.scss の border-box・16px・行の高さ normal）を中に当てない（絵も style.scss の .ti のまま）。
中身は縦に並べる（帯と本物の画面を重ねず、合わせて板の大きさになる）。
flow（タイムライン）のときは板に重ねず、置かれた所の流れの中で倍率だけを zoom でかける（モック timeline-fake.js の .tl-snap-scale と同じ。
上のナビの下の投稿の一覧が縦に送られるので、大きさは決めない）。
-->

<template>
<div :class="c('snap-scale', glassSkinClass, realContentClass)" :style="frameStyle">
	<slot/>
</div>
</template>

<script lang="ts" setup>
import { computed, useCssModule } from 'vue';
import { darkBaseVars, glassSkinClass, realContentClass } from '../glass/index.js';
import { panelSize } from '../logic/panel-size.js';
import type { CSSProperties } from 'vue';

const props = defineProps<{
	/** 板の大きさを決めるページの種類（logic/panel-size.js の page。臨時のページは 'home'） */
	page: string;
	portrait: boolean;
	/** 流れの中に置き、倍率は zoom で（タイムラインの投稿の一覧） */
	flow?: boolean;
	/** 大きさを決めず、入れ物（板）いっぱいに組む（臨時のページ。板を大きくしたとき、中の画面も広げる。scene/glass-pages.js の setMax） */
	fill?: boolean;
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

// 暗い既定のテーマの変数は、どの板でも同じなので 1 度だけ作る
const darkVars = darkBaseVars();

// モックの snap-page.js：position:absolute;left:0;top:0;width;height;transform-origin:0 0;transform:scale(倍率)
const frameStyle = computed<CSSProperties>(() => {
	const { box, scale } = panelSize({ page: props.page, portrait: props.portrait });
	// モックの timeline-fake.js：scale.style.zoom = String(snapLayout(...).scale)
	if (props.flow) return { ...darkVars, zoom: String(scale) };
	return {
		...darkVars,
		position: 'absolute',
		left: '0px',
		top: '0px',
		width: props.fill ? `${100 / scale}%` : `${Math.round(box[0] / scale)}px`,
		height: props.fill ? `${100 / scale}%` : `${Math.round(box[1] / scale)}px`,
		transformOrigin: '0 0',
		transform: `scale(${scale})`,
	};
});
</script>

<style lang="scss" module>
@use '../glass/v-real-type' as t;

.snap-scale {
	display: flex;
	flex-direction: column;
	/* 本物の html の字の組み（glass/_v-real-type.scss。ページを並べる画面の中と同じ） */
	@include t.real-html-type;
}

/* 板の上の横のなぞりで輪が回るように、本物の CSS の touch-action（manipulation など）より強くする（モック snap-page.js の TOUCH_CSS） */
.snap-scale,
.snap-scale :global(*) {
	touch-action: pan-y !important;
}
</style>
