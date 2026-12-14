<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="base">
	<HataskRecapKicker who="server" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.serverFlowers"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.flowers }}</span></div>
	<div class="rc-festival" aria-hidden="true"><i class="ti ti-droplet"></i><span>{{ S.serverDrops }}</span><b class="rc-drops">0</b><span>{{ units.drops }}</span></div>
	<div class="rc-festival rc-wrap" aria-hidden="true"><span>{{ S.festivals }}</span><span class="rc-dots"><i v-for="n in dots" :key="n"><span class="ti ti-check"></span></i></span><b class="rc-fcount">0</b><span>{{ units.times }}</span></div>
	<div class="rc-bouquet" aria-hidden="true"><img v-for="f in BOUQUET" :key="f.id" :src="getHataskFlowerImageSource({ speciesId: f.id }) ?? undefined" alt="" draggable="false" :style="{ left: f.left, width: f.width, zIndex: f.z }"></div>
	<img class="rc-art" :src="hatakyuAssetUrl('wateringFlower')" alt="" style="left:-3cqw; bottom:-1cqh; width:30cqw; z-index:4">
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_OUT_BACK, hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { getHataskFlowerImageSource } from '@/utility/hatask-flower-image.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// みんなで咲かせた花（モックの SCENES の server-flowers）。咲かせた花の数、注いだしずく、花まつりの満開の回数。
// 満開の点は festivalsBloomed 個（多くても MAX_DOTS 個まで描き、数は本当の数）。下に花束が開き、ハタキュが水をやる。
// 画面の数の行は aria-hidden なので、花・しずく・満開の回数はみな読み上げの一文（.rc-sr）で届ける。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const MAX_DOTS = 12;
// 花束（モックのまま。真ん中の花から順に開く）
const BOUQUET = [
	{ id: 'legacy-marguerite', left: '-2%', width: '30cqw', z: 1, order: 2 },
	{ id: 'christmas-rose', left: '18%', width: '34cqw', z: 2, order: 1 },
	{ id: 'daffodil', left: '38%', width: '38cqw', z: 3, order: 0 },
	{ id: 'coneflower', left: '58%', width: '32cqw', z: 2, order: 1 },
	{ id: 'legacy-forget-me-not', left: '74%', width: '28cqw', z: 1, order: 2 },
];

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const flowers = computed(() => props.ctx.recap.global.flowers);
const dots = computed(() => Math.min(MAX_DOTS, Math.max(0, flowers.value.festivalsBloomed)));
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.serverFlowers({
	n: number(flowers.value.harvested),
	drops: number(flowers.value.drops),
	festivals: number(flowers.value.festivalsBloomed),
}));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	tl.count(root.querySelector<HTMLElement>('.rc-num'), flowers.value.harvested, { delay: 500, dur: 1700 });
	root.querySelectorAll('.rc-bouquet img').forEach((img, i) => tl.anim(img, [
		{ transform: 'scale(.2) rotate(-14deg)', opacity: 0 },
		{ transform: 'scale(1.06) rotate(3deg)', opacity: 1, offset: .7 },
		{ transform: 'scale(1) rotate(0deg)', opacity: 1 },
	], { dur: 900, delay: 900 + BOUQUET[i].order * 180 }));
	hataskRecapPop(tl, root.querySelector('.rc-art'), 1500);
	const rows = root.querySelectorAll('.rc-festival');
	hataskRecapRise(tl, rows[0], 1700, '2cqh');
	tl.count(root.querySelector<HTMLElement>('.rc-drops'), flowers.value.drops, { delay: 1800, dur: 1500 });
	hataskRecapRise(tl, rows[1], 2100, '2cqh');
	root.querySelectorAll('.rc-dots i').forEach((d, i) => tl.anim(d, [{ '--rc-f': 0 }, { '--rc-f': 1 }], { dur: 360, delay: 2500 + i * 260, easing: HATASK_RECAP_OUT_BACK }));
	// 点が埋まるのに合わせて数える（点が無いときも 0 で割らないよう、長さは 1 つ分を下限にする）
	tl.count(root.querySelector<HTMLElement>('.rc-fcount'), flowers.value.festivalsBloomed, { delay: 2500, dur: 260 * Math.max(1, dots.value) });
});
</script>
