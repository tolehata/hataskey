<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="panel">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.login"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.days }}</span></div>
	<div class="rc-grow" style="margin-top:2cqh" aria-hidden="true">
		<div class="rc-year-grid" :style="{ '--cols': cols }"><i v-for="n in cells" :key="n" :data-on="n <= on ? '' : undefined"></i></div>
		<p class="rc-streak-label"><HataskRecapText :src="S.streak" slotAt="n"><b>{{ number(login.longestStreak) }}</b></HataskRecapText></p>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_OUT_BACK, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// ログインした日（モックの SCENES の login）。点の升目は数える日数（countedDays。多くても CELLS_MAX）の数だけ並べ、前からログインした日の数だけを埋める。
// 日付の並びはデータに無いので、暦ではなく数の升目にする（最長の連続を囲む線も描かず、streak の一言だけ出す）。
// 升目は ROWS 段で縦に流し、列は少なくとも MIN_COLS 列（日数が少ない人も、点の大きさは 1 年分のときと同じ）。
// 数の行・升目・連続の一言は読み上げに出さず、日数と最長の連続は .rc-sr が読む。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const CELLS_MAX = 366;
const ROWS = 14;
const MIN_COLS = 26;

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const login = computed(() => props.ctx.recap.personal.login);
const cells = computed(() => Math.min(CELLS_MAX, Math.max(0, login.value.countedDays)));
const on = computed(() => Math.min(cells.value, Math.max(0, login.value.days)));
const usedCols = computed(() => Math.ceil(cells.value / ROWS));
const cols = computed(() => Math.max(MIN_COLS, usedCols.value));
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.login({ n: number(login.value.days), streak: number(login.value.longestStreak) }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	root.querySelectorAll('.rc-year-grid i').forEach((d, i) => tl.anim(d, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { dur: 320, delay: 600 + Math.floor(i / ROWS) * 55 + (i % ROWS) * 6, easing: HATASK_RECAP_OUT_BACK }));
	tl.count(root.querySelector<HTMLElement>('.rc-num'), login.value.days, { delay: 600, dur: usedCols.value * 55 + 300 });
	hataskRecapRise(tl, root.querySelector('.rc-streak-label'), 2600, '1cqh');
});
</script>
