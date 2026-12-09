<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
Hatady・HataFeed の板の上の帯（設計 6.5.1［決定］。モックにない部品）。
Hatady と HataFeed の新しい見た目は、HataGoes の外枠の置き場（HATA_GOES_HOST の hatadyLook.actions・row2・pop・overlay、
feed.header・caseHost・overlay）に見出しのボタン・2 段目のタブ・ポップアップ・スマホの入れ物を入れて動く。帯はその置き場を持つ。
置き場の並び・高さ・余白は本物の外枠（pages/hatagoes.vue の .lookHeader・.lookCase・.lookCaseRow・.lookMobileCase）に合わせる:
  - 横長の Hatady：見出しの真ん中のカプセルに 2 段目（row2）と浮かぶ層（pop。カプセルが基準）、右に操作（actions）
  - 縦長の Hatady：見出しの右に操作、その下のスマホの入れ物の段に 2 段目
  - 縦長の HataFeed：見出しの左に「!」の置き場（header）、その下のスマホの入れ物の段に入れ物（caseHost）
  - 横長の HataFeed：外枠に置き場がないので、帯は出さない
  - 重ねる層（overlay）は、帯の外の、板の中いっぱいの層
帯は字もボタンも持たない（外枠のロゴ・タブ・通知・設定は、板の輪と UI V のまわりが受け持つ）。置き場は中の本物の画面が埋める。
地と縁と字の色は、ほかのガラスの部品と同じ（ガラスの層が --hl-panel・--hl-line・--hl-text をガラスの値にする）。
-->

<template>
<div :class="c('app-band')" :data-app="app" :data-narrow="!wide" :hidden="!shown">
	<div :class="c('ab-head')">
		<div :class="c('ab-left')">
			<span v-if="app === 'hatafeed' && !wide" ref="feedHeaderEl" :class="c('feed-header')"></span>
		</div>
		<div v-if="app === 'hatady' && wide" :class="c('ab-center')">
			<div :class="c('ab-case')">
				<div ref="row2El" :class="c('dy-row2')"></div>
				<div ref="popEl" :class="c('dy-pop')"></div>
			</div>
		</div>
		<div :class="c('ab-right')">
			<div v-if="app === 'hatady'" ref="actionsEl" :class="c('dy-actions')"></div>
		</div>
	</div>
	<div v-if="!wide" :class="c('ab-case-row')">
		<div :class="c('ab-mobile-case')">
			<div v-if="app === 'hatafeed'" ref="feedCaseEl" :class="c('feed-case')"></div>
			<div v-else ref="row2MobileEl" :class="c('dy-row-mobile')"></div>
		</div>
	</div>
</div>
<div ref="overlayEl" :class="c('feed-overlay')"></div>
</template>

<script lang="ts" setup>
import { computed, shallowRef, useCssModule } from 'vue';

const props = defineProps<{
	app: 'hatady' | 'hatafeed';
	/** 横長の並び（板が横長） */
	wide: boolean;
}>();

const css = useCssModule();
/** モジュールの class と、素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const feedHeaderEl = shallowRef<HTMLElement | null>(null);
const feedCaseEl = shallowRef<HTMLElement | null>(null);
const row2El = shallowRef<HTMLElement | null>(null);
const row2MobileEl = shallowRef<HTMLElement | null>(null);
const popEl = shallowRef<HTMLElement | null>(null);
const actionsEl = shallowRef<HTMLElement | null>(null);
const overlayEl = shallowRef<HTMLElement | null>(null);

/** 横長の HataFeed は外枠に置き場がない */
const shown = computed(() => props.app === 'hatady' || !props.wide);

/** HatagoesPane に渡す置き場（外枠の hatagoes.vue が渡すものと同じ名前） */
const hosts = computed(() => ({
	hatadyLookActions: props.app === 'hatady' ? actionsEl.value : null,
	hatadyLookRow2: props.app === 'hatady' ? (props.wide ? row2El.value : row2MobileEl.value) : null,
	hatadyLookPop: props.app === 'hatady' && props.wide ? popEl.value : null,
	feedHeader: props.app === 'hatafeed' && !props.wide ? feedHeaderEl.value : null,
	feedCase: props.app === 'hatafeed' && !props.wide ? feedCaseEl.value : null,
	feedOverlay: overlayEl.value,
}));

defineExpose({ hosts });
</script>

<style lang="scss" module>
/* 帯：外枠の見出し（.lookHeader）と、縦長のスマホの入れ物の段（.lookCaseRow）。地と縁はガラスの値 */
.app-band {
	position: relative;
	z-index: 6;
	flex-shrink: 0;
	box-sizing: border-box;
	border-bottom: 1px solid var(--hl-line);
	background: var(--hl-panel);
	color: var(--hl-text);
}

/* 見出しの段（hatagoes.vue 2019〜2021・2052〜2069 行。Hatady・HataFeed の横長は padding: 14px 28px 0） */
.ab-head {
	position: relative;
	display: flex;
	align-items: center;
	gap: 16px;
	min-height: 52px;
	padding: 14px 28px 0;
}
.ab-left,
.ab-right {
	display: flex;
	flex: 1 1 0;
	align-items: center;
	min-width: max-content;
}
.ab-left { gap: 10px; }
.ab-right { justify-content: flex-end; gap: 4px; }
.ab-center {
	position: relative;
	display: flex;
	flex: 0 1 auto;
	align-items: flex-start;
	gap: 8px;
	min-width: 0;
	height: auto;
	min-height: 56px;
}
/* 横長の Hatady は上に寄せ、左右は 56px の高さ */
.app-band[data-app='hatady'][data-narrow='false'] .ab-head { align-items: flex-start; }
.app-band[data-app='hatady'][data-narrow='false'] :is(.ab-left, .ab-right) { height: 56px; }

/* 真ん中のカプセル（.lookCase。Hatady は min-height 56px・padding 5px・角 28px）。2 段目が空の間は、地も縁も出さない */
.ab-case {
	position: relative;
	isolation: isolate;
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	flex: 0 1 auto;
	min-width: 0;
	min-height: 56px;
	padding: 5px;
	border: 1px solid var(--hl-line);
	border-radius: 28px;
	background: var(--hl-panel);
	transition: width 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), border-radius 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), box-shadow 0.52s;

	&:has(> .dy-row2:empty) {
		border-color: transparent;
		background: transparent;
	}
}

/* 縦長の見出し（hatagoes.vue 2264〜2270 行の @container (max-width: 850px)） */
.app-band[data-narrow='true'] .ab-head {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
	gap: 0;
	min-height: 0;
	padding: 10px 10px 4px;
}
.app-band[data-narrow='true'] :is(.ab-left, .ab-right) {
	flex: none;
	gap: 0;
	/* 置き場が埋まる前と後で、帯の高さが変わらないように（ボタンは 44px） */
	min-height: 44px;
}
.app-band[data-narrow='true'] .ab-right { justify-self: end; }
.app-band[data-narrow='true'][data-app='hatafeed'] .ab-head { grid-template-columns: minmax(max-content, 1fr) auto minmax(max-content, 1fr); }
.app-band[data-narrow='true'][data-app='hatady'] .ab-head { grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 6px; }
.app-band[data-narrow='true'][data-app='hatady'] .dy-actions { gap: 6px; }

/* スマホの入れ物の段（.lookCaseRow・.lookMobileCase。HataFeed は min-height 50px・左右 16px、Hatady は 44px・左右 10px で地と縁なし） */
.ab-case-row {
	position: relative;
	z-index: 8;
	flex-shrink: 0;
	height: auto;
	min-height: 50px;
	margin: 0 16px 8px;
}
.app-band[data-app='hatady'] .ab-case-row {
	min-height: 44px;
	margin: 0 10px 8px;
}
.ab-mobile-case {
	position: relative;
	isolation: isolate;
	box-sizing: border-box;
	padding: 4px;
	border: 1px solid var(--hl-line);
	border-radius: 25px;
	background: var(--hl-panel);
	color: var(--hl-text);
}
/* HataFeed の入れ物は、中の投稿の箱が開くと縁が光る（hatagoes.vue 2092・2093 行） */
.app-band[data-app='hatafeed'] .ab-mobile-case {
	transition: border-color 0.4s, border-radius 0.5s cubic-bezier(0.2, 0.75, 0.2, 1), box-shadow 0.5s;

	&:has([data-feed-action='open']) {
		border-color: var(--hl-accent);
		border-radius: 26px;
		box-shadow: 0 16px 40px rgb(0 0 0 / 30%);
	}
}
.app-band[data-app='hatady'] .ab-mobile-case {
	padding: 0;
	border-color: transparent;
	background: transparent;
}

/* 置き場（hatagoes.vue 2071〜2094 行） */
.dy-row2 { display: block; }
.dy-row2:empty { display: none; }
.dy-pop { position: absolute; inset: 0; z-index: 40; pointer-events: none; }
.dy-pop > :global(*) { pointer-events: auto; }
.dy-actions { display: flex; align-items: center; gap: 4px; }
.dy-actions:empty { display: none; }
.dy-row-mobile { display: block; }
.feed-header { display: flex; }
.app-band[data-narrow='true'][data-app='hatafeed'] .feed-header > :global(*) { width: 40px; }
.feed-overlay { position: absolute; inset: 0; z-index: 30; pointer-events: none; }
</style>
