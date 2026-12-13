<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene rc-cover" data-tone="ink">
	<h2 class="rc-lead" data-recap-heading><HataskRecapText :src="S.coverLead1" :values="names"/><br><HataskRecapText :src="S.coverLead2" :values="names"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-year" aria-hidden="true"><span v-for="(d, i) in digits" :key="i"><span>{{ d }}</span></span></div>
	<div class="rc-title" aria-hidden="true">{{ appName }}<svg viewBox="0 0 200 30" preserveAspectRatio="none"><path d="M4 18 C 50 8, 110 26, 196 12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle r="3.4" fill="currentColor" style="opacity: 0"/></svg></div>
	<img class="rc-art" :src="hatakyuAssetUrl('waving')" alt="">
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapDrawPath, hataskRecapPop, hataskRecapRise, hataskRecapSway } from '@/utility/hatask-recap-timeline.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import { i18n } from '@/i18n.js';

// 表紙（モックの SCENES の cover）。「{サーバー名}の 1 年と、{名前}さんの 1 年」、年の数字が桁ごとに下から出て、
// 「Recap」の下にペン先の一点が線をなぞる（光らせない）。ハタキュは手を振る。
// 年の桁は <i> ではなく <span> に入れる（名前のエスケープの試しが、場面の中の <i>・<b> を名前から来た物と見なすため）。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const S = { ...i18n.ts._hata._hatask._recap._scenes };
const appName = i18n.ts._hata._hatask._recap.appName;

const names = computed(() => ({ server: props.ctx.serverName, name: props.ctx.userName }));
const digits = computed(() => String(props.ctx.year).split(''));
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.cover({ server: props.ctx.serverName, name: props.ctx.userName, year: props.ctx.year }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-lead'), 150);
	root.querySelectorAll('.rc-year > span > span').forEach((d, i) => tl.anim(d, [{ transform: 'translateY(105%)' }, { transform: 'none' }], { dur: 760, delay: 380 + i * 90 }));
	hataskRecapRise(tl, root.querySelector('.rc-title'), 860, '2cqh');
	const path = root.querySelector<SVGPathElement>('.rc-title path');
	const dot = root.querySelector<SVGCircleElement>('.rc-title circle');
	if (path && dot) {
		const len = hataskRecapDrawPath(tl, path, 1300, 900);
		// ペン先の一点だけが線をなぞる（光らせない）
		tl.tick((t) => {
			const p = Math.min(1, Math.max(0, (t - 1300) / 900));
			const pt = path.getPointAtLength(len * (p < 1 ? 1 - Math.pow(1 - p, 2) : 1));
			dot.setAttribute('cx', String(pt.x));
			dot.setAttribute('cy', String(pt.y));
			dot.style.opacity = p <= 0 || p >= 1 ? '0' : '1';
		}, 2200);
	}
	const art = root.querySelector('.rc-art');
	hataskRecapPop(tl, art, 1500);
	hataskRecapSway(tl, art, 2200);
});
</script>
