<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
臨時のページの [拡大｜×] のカプセルを、上のナビの段（左上のカプセルと右上の島のあいだ）に出す（2026-12-09 利用者の頼み）。
板の外に浮かべた丸い × は大きく、場所を取って板の背を縮めていた。ナビの段に入るなら、ここに出して板の上の場所を空ける
（placed を知らせ、virtual.vue が板を置く場所から × の分を外し、板の外のカプセル（scene/glass-pages.js の .gp-ctrl）を隠す）。
入らなければ（スマホの幅など）出さず、板の外のカプセルを使う。置ける場所の決め方は temp-controls.ts。
形は、上のナビのカプセルと同じ高さのガラスの 1 本のカプセルに、絵だけのボタン 2 つと仕切り。高さとボタンの大きさは右上の並びに合わせる（詰めたときも）。
VChrome の既定の口に置く（#v-chrome の直下。左上のカプセル・右上の並びを兄弟として測る）。3 秒ほど操作がないとほかのまわりと一緒に薄れる。
-->

<template>
<div v-show="open && place" ref="rootEl" :class="[$style.root, 'temp-ctrl']" :style="placeStyle" role="group" :aria-label="T.controls">
	<button type="button" :class="[$style.btn, 'icon-btn']" :aria-label="maxed ? T.restore : T.maximize" :title="maxed ? T.restore : T.maximize" :aria-pressed="maxed" @click="emit('max')">
		<i :class="['ti', maxed ? 'ti-arrows-minimize' : 'ti-arrows-maximize']" aria-hidden="true"></i>
	</button>
	<span :class="$style.sep" aria-hidden="true"></span>
	<button type="button" :class="[$style.btn, 'icon-btn']" :aria-label="T.close" :title="T.close" @click="emit('close')">
		<i class="ti ti-x" aria-hidden="true"></i>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { placeTempControls, settledClusterLeft } from './temp-controls.js';
import type { CSSProperties } from 'vue';
import { i18n } from '@/i18n.js';

defineProps<{
	/** 今のページが臨時のページ（出すとき） */
	open: boolean;
	/** 板を大きくしているか（絵と名前が「戻す」になる） */
	maxed: boolean;
}>();

const emit = defineEmits<{
	close: [];
	max: [];
	/** 上のナビの段に置けるかが変わった（出していないときも測る。板を置く場所を先に決めるため） */
	placed: [placed: boolean];
}>();

const T = i18n.ts._hata._uiV.temp;

const rootEl = ref<HTMLElement | null>(null);
/** 置く場所（画面の px）。置けなければ null */
const place = ref<{ left: number; top: number; height: number; button: number } | null>(null);

const placeStyle = computed<CSSProperties>(() => place.value
	? { left: `${place.value.left}px`, top: `${place.value.top}px`, height: `${place.value.height}px`, '--tc-btn': `${place.value.button}px` }
	: {});

/** 左上のカプセルの行と右上の並び（#v-chrome の直下の兄弟） */
function neighbours(): { row: HTMLElement | null; cluster: HTMLElement | null } {
	const chrome = rootEl.value?.parentElement ?? null;
	return {
		row: chrome?.querySelector<HTMLElement>(':scope > .lc-cap .lc-row') ?? null,
		cluster: chrome?.querySelector<HTMLElement>(':scope > .top-right') ?? null,
	};
}

function measure() {
	const { row, cluster } = neighbours();
	if (!row || !cluster) {
		place.value = null;
		return;
	}
	const r = row.getBoundingClientRect();
	const c = cluster.getBoundingClientRect();
	// 右上の並びの左端は、焚き火へ戻るボタン（とお知らせのボタン）が伸びきったときの位置で見積もる（temp-controls.ts の settledClusterLeft）
	const btn = (sel: string) => {
		const b = cluster.querySelector<HTMLElement>(`:scope > ${sel}`);
		if (!b) return null;
		const cs = getComputedStyle(b);
		return { width: b.getBoundingClientRect().width, margin: parseFloat(sel === '.cap-home' ? cs.marginRight : cs.marginLeft) || 0 };
	};
	const ann = btn('.cap-ann');
	const clusterLeft = settledClusterLeft({
		left: c.left,
		tight: cluster.classList.contains('tight'),
		home: btn('.cap-home'),
		ann: ann && { ...ann, shown: cluster.classList.contains('ann') },
	});
	// ボタンの大きさは右上の並びの高さ（ふだん 42px、詰めたとき 38px）。カプセルはその上下に 5px（右上の島の頭と同じ）
	const button = c.height;
	// 幅：ボタン 2 つ＋仕切り（1＋左右 3.5）＋左右の内側 4＋縁の線 1×2
	const width = 2 * button + 8 + 8 + 2;
	// 右上の島の頭は並びの外へ 5px 出る
	const left = placeTempControls({ left: r.right, right: clusterLeft - 5, viewportWidth: window.innerWidth, width });
	place.value = left == null ? null : { left: Math.round(left), top: Math.round(c.top - 5), height: Math.round(button + 10), button };
}

watch(() => place.value != null, v => emit('placed', v), { immediate: true });

let ro: ResizeObserver | null = null;
onMounted(() => {
	measure();
	window.addEventListener('resize', measure);
	// 左上のカプセル（人の所の出し入れ）と右上の並び（焚き火へ戻るボタンの伸び縮み・詰め）の幅は動くので、変わるたびに測り直す
	if (typeof ResizeObserver !== 'undefined') {
		ro = new ResizeObserver(() => measure());
		const { row, cluster } = neighbours();
		if (row) ro.observe(row);
		if (cluster) ro.observe(cluster);
	}
});
onBeforeUnmount(() => {
	window.removeEventListener('resize', measure);
	ro?.disconnect();
});

defineExpose({ measure });
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 上のナビのカプセル（右上の島の頭のガラス .ni-glass と同じ地）。高さとボタンの大きさは右上の並びに合わせる（script の measure） */
.root {
	position: absolute;
	z-index: 2;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	padding: 0 4px;
	border: 1px solid rgba(255,255,255,.16);
	border-radius: 999px;
	color: var(--ink);
	background: linear-gradient(170deg, rgba(255,255,255,calc(.13 * var(--rd-sheen,1))), rgba(255,255,255,calc(.04 * var(--rd-sheen,1))) 46%, rgba(255,214,170,calc(.05 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), rgba(14,18,28,.3);
	-webkit-backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.5);
	backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.5);
	transition: opacity .6s ease;

	@include g.readability-ink-dim;
	@include g.readability-text-shadow;

	:global(html.no-blur) & {
		-webkit-backdrop-filter: none;
		backdrop-filter: none;
		background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), rgba(14,18,28,.78);
	}
}

/* 3 秒ほど操作がないと、ほかのまわり（左上・右上・ページの点）と一緒に薄れる */
:global(#v-chrome.idle) > .root { opacity: 0; pointer-events: none; }
/* 景色の空いた所を軽く押してまわりを隠したとき（html.chrome-hidden。VChrome の左上・右上と同じ）も一緒に隠れる（2026-12-10 の見直し：
   カプセルだけが上の段にぽつんと残っていた） */
:global(html.chrome-hidden) .root { opacity: 0 !important; pointer-events: none !important; }
:global(html.chrome-quick) .root { transition-duration: .25s; }

/* 絵だけのボタン（右上の並びの中のボタンと同じく地を消し、乗せたとき・押した状態だけ薄く明るくする） */
.btn {
	@include g.glass-btn;
	@include g.icon-btn;
	width: var(--tc-btn, 42px);
	height: var(--tc-btn, 42px);
	background: transparent;
	border-color: transparent;

	&:hover { background: rgba(255,255,255,.1); }
	&[aria-pressed="true"] { background: rgba(255,255,255,.14); }
	/* ぼかしを切ったとき（低い画質を含む）も地を消したまま。mixin の no-blur の暗い地（0,2,1）に、同じ詳しさであとから勝つ。
	   乗せたとき・押した状態も同じ形で書き直す（2026-12-10） */
	:global(html.no-blur) & { background: transparent; }
	:global(html.no-blur) &:hover { background: rgba(255,255,255,.1); }
	:global(html.no-blur) &[aria-pressed="true"] { background: rgba(255,255,255,.14); }
}

/* 仕切り（左上のカプセルの .lc-sep と同じ値） */
.sep { flex: none; width: 1px; height: 18px; margin: 0 3.5px; border-radius: 1px; background: rgba(255,255,255,.14); }
</style>
