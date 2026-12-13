<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="base">
	<HataskRecapKicker :who="who" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="text.heading"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.notes }}</span></div>
	<div ref="growEl" class="rc-grow">
		<div class="rc-bars12" aria-hidden="true">
			<div v-for="(m, i) in months" :key="i" :data-max="i === peak ? '' : undefined"><b :style="{ '--h': `${max > 0 ? Math.round(m / max * 100) : 0}%` }"></b><small>{{ i + 1 }}</small></div>
		</div>
		<div v-if="peak >= 0" ref="calloutEl" class="rc-callout"><small>{{ text.peak }}</small><b>{{ hataskRecapMonthName(peak + 1) }}</b>{{ number(months[peak]) }} {{ units.notes }}</div>
		<img class="rc-art" :src="hatakyuAssetUrl(who === 'server' ? 'rankingView' : 'computerChat')" alt="" style="left:-3cqw; top:-1cqh; width:26cqw">
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import { hataskRecapKeepCallout } from './hatask-recap-callout.js';
import { hataskRecapMonthName } from './hatask-recap-format.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_OUT_BACK, hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPeakIndex } from '@/utility/hatask-recap.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// 月ごとのノートの場面（モックの monthScene）。みんなのノート（who = server）とあなたのノート（who = you）で使う。
// 数は合計（notes.total）を数え上げ、12 本の棒が伸び、いちばん多い月の棒の真上に吹き出し。全部 0 なら吹き出しを出さない。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
	who: 'server' | 'you';
}>();

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const notes = computed(() => (props.who === 'server' ? props.ctx.recap.global.notes : props.ctx.recap.personal.notes));
const months = computed(() => notes.value.months);
const max = computed(() => Math.max(0, ...months.value));
const peak = computed(() => hataskRecapPeakIndex(months.value));
const text = computed(() => (props.who === 'server'
	? { heading: S.serverNotes, peak: S.serverNotesPeak }
	: { heading: S.myNotes, peak: S.myNotesPeak }));
const srText = computed(() => {
	const n = number(notes.value.total);
	const a11y = i18n.tsx._hata._hatask._recap._a11y;
	// 記録が無い（全部 0）ときは、いちばんの月が無いので、数だけの一文を読む（語順は訳の側で決める）
	if (peak.value < 0) return props.who === 'server' ? a11y.serverNotesEmpty({ n }) : a11y.myNotesEmpty({ n });
	const month = hataskRecapMonthName(peak.value + 1);
	return props.who === 'server' ? a11y.serverNotes({ n, month }) : a11y.myNotes({ n, month });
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
	tl.count(root.querySelector<HTMLElement>('.rc-num'), notes.value.total, { delay: 500, dur: 1700 });
	const bars = [...root.querySelectorAll<HTMLElement>('.rc-bars12 b')];
	bars.forEach((b, i) => tl.anim(b, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { dur: 700, delay: 900 + i * 70 }));
	const callout = calloutEl.value;
	const grow = growEl.value;
	const target = bars[peak.value];
	if (callout && grow && target) {
		stopCallout = hataskRecapKeepCallout(callout, target, grow, bars);
		tl.anim(callout, [{ opacity: 0, transform: 'translateY(8px) scale(.94)' }, { opacity: 1, transform: 'none' }], { dur: 520, delay: 2000, easing: HATASK_RECAP_OUT_BACK });
	}
	hataskRecapPop(tl, root.querySelector('.rc-art'), 1300);
});

onBeforeUnmount(() => {
	stopCallout?.();
});
</script>
