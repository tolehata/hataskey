<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="base">
	<HataskRecapKicker who="server" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.serverOnline"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.people }}</span></div>
	<p v-if="when" class="rc-sub"><HataskRecapText :src="S.serverOnlineWhen" :values="when"/></p>
	<div class="rc-grow">
		<template v-if="line">
			<div class="rc-line" aria-hidden="true">
				<svg :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none"><path class="rc-area" :d="line.area" fill="var(--hl-accent-soft)"/><path class="rc-stroke" :d="line.stroke" fill="none" stroke="var(--hl-accent)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
				<template v-if="line.peak"><span class="rc-peak-line" :style="{ left: line.peak.left, height: line.peak.height }"></span><span class="rc-peak-dot" :style="{ left: line.peak.left, top: line.peak.top }"></span></template>
			</div>
			<div class="rc-axis" aria-hidden="true"><span v-for="hr in AXIS" :key="hr" :style="{ left: `${hr / (line.count - 1) * 100}%` }">{{ hr }}</span></div>
		</template>
		<p v-else class="rc-empty"><HataskRecapText :src="S.serverOnlineEmpty"/></p>
		<img class="rc-art" :src="hatakyuAssetUrl('chatting')" alt="" style="left:-3cqw; top:0; width:28cqw">
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import { hataskRecapMonthDay } from './hatask-recap-format.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_OUT_BACK, hataskRecapDrawPath, hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPeakIndex, hataskRecapZoned } from '@/utility/hatask-recap.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// いちばん人が多かった 1 時間（モックの SCENES の server-online）。同時の人数ではないので、見出しに「同時」と書かない。
// 数は activePeak.count、その日時（Asia/Tokyo）を下の一言に、その日の 1 時間ごとの人数（24 点）を線にして頂に点を打つ。
// 記録が無い（activePeak.at が null）ときは、数は 0 で、線の代わりに「まだ数えられる記録がありません」の一言を出す。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 線の箱（viewBox）の大きさと、下の目盛りの時
const W = 300;
const H = 100;
const AXIS = [0, 6, 12, 18, 23];

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const peakAt = computed(() => {
	const at = props.ctx.recap.global.activePeak.at;
	// hataskRecapZoned は読めない時刻で投げるので、先に確かめる
	if (at == null || Number.isNaN(Date.parse(at))) return null;
	return hataskRecapZoned(at);
});
const when = computed(() => (peakAt.value ? { date: hataskRecapMonthDay(peakAt.value.month, peakAt.value.day), hour: String(peakAt.value.hour) } : null));
const count = computed(() => (peakAt.value ? props.ctx.recap.global.activePeak.count : 0));

const line = computed(() => {
	const hours = props.ctx.recap.global.activePeak.hours;
	if (!peakAt.value || hours.length < 2) return null;
	// 頂を箱の 92% の高さにする（モックのまま）。左右は 0 時から 23 時まで
	const top = Math.max(1, ...hours);
	const x = (i: number) => i / (hours.length - 1) * W;
	const y = (v: number) => H - v / top * H * .92;
	const stroke = hours.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
	const area = `${stroke} L${W} ${H} L0 ${H} Z`;
	const p = hataskRecapPeakIndex(hours);
	const peak = p < 0 ? null : {
		left: `${p / (hours.length - 1) * 100}%`,
		top: `${y(hours[p]) / H * 100}%`,
		height: `${(1 - y(hours[p]) / H) * 100}%`,
	};
	return { stroke, area, peak, count: hours.length };
});

const srText = computed(() => {
	// 差し込みの無い文は tsx に無いので、ts から読む
	return when.value
		? i18n.tsx._hata._hatask._recap._a11y.serverOnline({ ...when.value, n: number(count.value) })
		: i18n.ts._hata._hatask._recap._a11y.serverOnlineEmpty;
});

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	hataskRecapRise(tl, root.querySelector('.rc-sub'), 480, '1cqh');
	tl.count(root.querySelector<HTMLElement>('.rc-num'), count.value, { delay: 600, dur: 2200 });
	const stroke = root.querySelector<SVGPathElement>('.rc-stroke');
	if (stroke) hataskRecapDrawPath(tl, stroke, 700, 2100, 4);
	tl.anim(root.querySelector('.rc-area'), [{ opacity: 0 }, { opacity: 1 }], { dur: 900, delay: 1500 });
	tl.anim(root.querySelector('.rc-peak-line'), [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { dur: 420, delay: 2700 });
	tl.anim(root.querySelector('.rc-peak-dot'), [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { dur: 420, delay: 2850, easing: HATASK_RECAP_OUT_BACK });
	hataskRecapRise(tl, root.querySelector('.rc-empty'), 700, '1cqh');
	hataskRecapPop(tl, root.querySelector('.rc-art'), 1300);
});
</script>
