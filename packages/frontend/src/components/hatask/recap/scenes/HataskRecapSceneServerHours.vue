<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="tint">
	<HataskRecapKicker who="server" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.serverHours"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div v-if="peak >= 0" class="rc-numrow" aria-hidden="true"><span v-if="hourUnit.before" class="rc-unit">{{ hourUnit.before }}</span><span class="rc-num">0</span><span v-if="hourUnit.after" class="rc-unit">{{ hourUnit.after }}</span></div>
	<div ref="growEl" class="rc-grow">
		<div class="rc-hours" aria-hidden="true">
			<div v-for="(v, i) in hours" :key="i" :data-max="i === peak ? '' : undefined" :data-you="i === mine && i !== peak ? '' : undefined"><b :style="{ '--h': `${max > 0 ? Math.round(v / max * 100) : 0}%` }"></b></div>
		</div>
		<div class="rc-axis" aria-hidden="true">
			<span v-for="a in AXIS" :key="a.hour" :style="{ left: `${(a.hour + .5) / 24 * 100}%` }"><i v-if="a.icon" :class="a.icon"></i>{{ a.hour }}</span>
		</div>
		<div v-if="mine >= 0" ref="calloutEl" class="rc-callout"><small><HataskRecapText :src="S.yourHour" :values="{ name: ctx.userName }"/></small><b>{{ hataskRecapHourLabel(mine) }}</b></div>
		<p v-if="peak < 0" class="rc-empty"><HataskRecapText :src="S.serverOnlineEmpty"/></p>
		<img class="rc-art" :src="hatakyuAssetUrl('checkingTime')" alt="" style="left:-2cqw; top:0; width:24cqw">
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import { hataskRecapKeepCallout } from './hatask-recap-callout.js';
import { hataskRecapHourLabel, hataskRecapHourUnit } from './hatask-recap-format.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_OUT_BACK, hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPeakIndex } from '@/utility/hatask-recap.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import { i18n } from '@/i18n.js';

// いちばんにぎやかだった時間（モックの SCENES の server-hours）。みんなの 24 時間の棒と、いちばん多い時を数え上げる。
// 本人の吹き出し（「{名前}さんは」と時）は、本人のノートのいちばん多い時の棒の真上。本人のノートが 0 なら出さない。
// みんなのノートが 1 つも無い（全部 0）ときは、数の代わりに「まだ数えられる記録がありません」の一言を出す。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 下の目盛り（時と、朝・昼・夜の絵）。アイコンの名前は字のまま書く（本番はソースの ti-* だけを読み込む）
const AXIS: { hour: number; icon: string | null }[] = [
	{ hour: 0, icon: 'ti ti-moon' },
	{ hour: 6, icon: 'ti ti-sunrise' },
	{ hour: 12, icon: 'ti ti-sun' },
	{ hour: 18, icon: null },
	{ hour: 23, icon: null },
];

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const hourUnit = hataskRecapHourUnit();

const hours = computed(() => props.ctx.recap.global.notes.hours);
const max = computed(() => Math.max(0, ...hours.value));
const peak = computed(() => hataskRecapPeakIndex(hours.value));
const mine = computed(() => {
	const notes = props.ctx.recap.personal.notes;
	return notes.total > 0 ? hataskRecapPeakIndex(notes.hours) : -1;
});
const srText = computed(() => {
	const a11y = i18n.tsx._hata._hatask._recap._a11y;
	if (peak.value < 0) return S.serverOnlineEmpty.replaceAll('/', '');
	const server = a11y.serverHours({ hour: peak.value });
	return mine.value >= 0 ? `${server} ${a11y.serverHoursMine({ name: props.ctx.userName, hour: mine.value })}` : server;
});

const rootEl = ref<HTMLElement | null>(null);
const growEl = ref<HTMLElement | null>(null);
const calloutEl = ref<HTMLElement | null>(null);
let stopCallout: (() => void) | null = null;

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	tl.count(root.querySelector<HTMLElement>('.rc-num'), peak.value, { delay: 500, dur: 1200, format: n => String(Math.round(n)) });
	const bars = [...root.querySelectorAll<HTMLElement>('.rc-hours b')];
	bars.forEach((b, i) => tl.anim(b, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { dur: 620, delay: 800 + i * 40 }));
	const callout = calloutEl.value;
	const grow = growEl.value;
	const target = bars[mine.value];
	if (callout && grow && target) {
		stopCallout = hataskRecapKeepCallout(callout, target, grow, bars);
		tl.anim(callout, [{ opacity: 0, transform: 'translateY(8px) scale(.94)' }, { opacity: 1, transform: 'none' }], { dur: 520, delay: 2200, easing: HATASK_RECAP_OUT_BACK });
	}
	hataskRecapRise(tl, root.querySelector('.rc-empty'), 800, '1cqh');
	hataskRecapPop(tl, root.querySelector('.rc-art'), 1300);
});

onBeforeUnmount(() => {
	stopCallout?.();
});
</script>
