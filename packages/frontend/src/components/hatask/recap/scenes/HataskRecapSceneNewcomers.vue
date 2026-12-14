<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="panel">
	<HataskRecapKicker who="server" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.newcomers" :values="{ server: ctx.serverName }"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.people }}</span></div>
	<p class="rc-sub"><HataskRecapText :src="S.welcome" :values="{ server: ctx.serverName }"/></p>
	<div class="rc-grow">
		<div class="rc-crowd" aria-hidden="true"><i v-for="(p, i) in people" :key="i" :style="p.style" :data-soft="p.soft ? '' : undefined"><span class="ti ti-user"></span></i></div>
		<img class="rc-art" :src="hatakyuAssetUrl('handingInviteCode')" alt="" style="right:-3cqw; bottom:-2cqh; width:30cqw">
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_OUT_BACK, hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// 今年来てくれた人（モックの SCENES の newcomers）。数は「+人数」、人の絵は多くても CROWD_MAX 人で、四方から集まる。
// 人の並びと集まってくる向きは、モックと同じ種の決まった乱数で決める（何度開いても同じ並び）。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const CROWD_MAX = 22;

// 決まった乱数（モックの rng。mulberry32）
function rng(seed: number): () => number {
	let s = seed;
	return () => {
		s |= 0;
		s = s + 0x6D2B79F5 | 0;
		let t = Math.imul(s ^ s >>> 15, 1 | s);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}

// 6 列 × 4 段の升目に 1 人ずつ。升目の中で少しずらすだけなので、重ならない。
// 乱数を引く順はモックのまま（22 人の位置を先に引き、そのあと 22 人の向き）。人数が少なくても、前から順に同じ位置を使う
const CROWD = (() => {
	const r = rng(11);
	const cell = 100 / 6;
	const spots = Array.from({ length: CROWD_MAX }, (_, i) => {
		const col = i % 6;
		const row = Math.floor(i / 6);
		const s = 9 + r() * 4;
		const left = `calc(${(col * cell).toFixed(2)}% + ${(r() * (16.6 - s) * 0.9).toFixed(2)}cqw)`;
		const top = `${(row * 24 + r() * 6).toFixed(1)}%`;
		const soft = r() > 0.55;
		return { style: { '--s': `${s.toFixed(1)}cqw`, left, top }, soft };
	});
	return spots.map(p => ({ ...p, angle: r() * Math.PI * 2 }));
})();

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const count = computed(() => Math.max(0, props.ctx.recap.global.newcomers));
const people = computed(() => CROWD.slice(0, Math.min(count.value, CROWD_MAX)));
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.newcomers({ n: number(count.value) }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	root.querySelectorAll('.rc-crowd > i').forEach((p, i) => {
		const a = CROWD[i].angle;
		tl.anim(p, [{ transform: `translate(${Math.cos(a) * 60}cqw, ${Math.sin(a) * 60}cqh) scale(.4)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { dur: 900, delay: 600 + i * 55, easing: HATASK_RECAP_OUT_BACK });
	});
	tl.count(root.querySelector<HTMLElement>('.rc-num'), count.value, { delay: 600, dur: 1800, format: n => `+${number(Math.round(n))}` });
	hataskRecapRise(tl, root.querySelector('.rc-sub'), 2400, '1cqh');
	hataskRecapPop(tl, root.querySelector('.rc-art'), 2200);
});
</script>
