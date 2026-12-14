<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="panel">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.features"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.features }}</span></div>
	<p v-if="showsNote" class="rc-note"><HataskRecapText :src="S.featuresNote"/></p>
	<div class="rc-feats">
		<div v-for="f in rows" :key="f.key" class="rc-feat">
			<HataskRecapFeatureMark :feature="f.key"/><span class="rc-fname">{{ f.name }}</span><span class="rc-fbar" aria-hidden="true"><i :style="{ '--w': f.width }"></i></span><span class="rc-fdays"><span>0</span><em>{{ units.days }}</em></span>
		</div>
	</div>
	<p v-if="rest.length > 0" class="rc-more"><HataskRecapText :src="S.featuresMore" :values="{ names: restNames }"/></p>
	<div class="rc-grow"><img class="rc-art" :src="hatakyuAssetUrl('usingHatask')" alt="" style="right:-2cqw; bottom:-1cqh; width:30cqw"></div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapFeatureMark from '../HataskRecapFeatureMark.vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapShowsOriginNote } from '@/utility/hatask-recap.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// 使った Hataskey の機能（モックの SCENES の features）。数は使った機能（使った日が 1 日以上）の数。
// 上から ROWS_MAX 個は、機能の絵・名前・棒・日数の行。残りは「ほかに、」の後に名前だけを、表示の言語のつなぎ字（namesSeparator。ja は中黒、en は「, 」、zh は「、」）でつなぐ。並びは API のまま（使った日の多い順）。
// 使った日を数える記録が途中からしか無い年だけ、注記（featuresNote）を添える。
// 数の行は読み上げに出さない（.rc-sr が読む）。行は、機能の名前と日数（「182日」）を読み上げでも読めるよう隠さず、隠すのは棒と絵だけ。
// 行の日数は数え上げで動くが、ほかに読める所が無いので例外として隠さない（多い順に、名前・日数の順で読まれる）。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const ROWS_MAX = 5;

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };
const FEATURE_NAMES = { ...i18n.ts._hata._hatask._recap._features };
const NAMES_SEPARATOR = i18n.ts._hata._hatask._recap.namesSeparator;

const used = computed(() => props.ctx.recap.personal.features.filter(f => f.days > 0));
const rows = computed(() => {
	const top = used.value.slice(0, ROWS_MAX);
	const max = Math.max(1, ...top.map(f => f.days));
	return top.map(f => ({ key: f.key, days: f.days, name: FEATURE_NAMES[f.key], width: `${Math.round(f.days / max * 100)}%` }));
});
const rest = computed(() => used.value.slice(ROWS_MAX));
const restNames = computed(() => rest.value.map(f => FEATURE_NAMES[f.key]).join(NAMES_SEPARATOR));
const showsNote = computed(() => hataskRecapShowsOriginNote('features', props.ctx.year));
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.features({ n: number(used.value.length) }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	hataskRecapRise(tl, root.querySelector('.rc-note'), 480, '1cqh');
	tl.count(root.querySelector<HTMLElement>('.rc-numrow .rc-num'), used.value.length, { delay: 500, dur: 1000 });
	root.querySelectorAll('.rc-feat').forEach((row, i) => {
		hataskRecapRise(tl, row, 800 + i * 140, '2.4cqh');
		tl.anim(row.querySelector('.rc-fbar > i'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { dur: 800, delay: 1000 + i * 140 });
		tl.count(row.querySelector<HTMLElement>('.rc-fdays > span'), rows.value[i]?.days ?? 0, { delay: 1000 + i * 140, dur: 900 });
	});
	hataskRecapRise(tl, root.querySelector('.rc-more'), 1800, '1cqh');
	hataskRecapPop(tl, root.querySelector('.rc-art'), 2000);
});
</script>
