<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="base">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.myFlowers"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true">
		<span class="rc-num">0</span><span class="rc-unit">{{ units.flowers }}</span><span class="rc-unit rc-zunit"><HataskRecapText :src="S.zukan" slotAt="n"><span class="rc-z">0</span></HataskRecapText></span>
	</div>
	<div class="rc-festival rc-wrap" aria-hidden="true">
		<i class="ti ti-droplet"></i><span>{{ S.myDrops }}</span><b class="rc-drops">0</b><span>{{ units.drops }}</span>
		<span v-if="flowers.dropsFestival > 0" class="rc-fsub"><HataskRecapText :src="S.myDropsFestival" slotAt="n"><b class="rc-dropsf">0</b></HataskRecapText></span>
	</div>
	<div class="rc-grow" aria-hidden="true">
		<div class="rc-zukan">
			<div v-for="(t, i) in tiles" :key="i" class="rc-zt"><div class="rc-flip"><span class="rc-face rc-back">?</span><span v-if="t.src" class="rc-face rc-front"><img :src="t.src" alt="" draggable="false"></span></div></div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { getHataskFlowerImageSource } from '@/utility/hatask-flower-image.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// あなたが咲かせた花（モックの SCENES の my-flowers）。収穫した花の数と図鑑の種の数、注いだしずく（うち、みんなの花壇へ）。
// みんなの花壇へのしずく（dropsFestival）が 0 なら、括弧の一言を出さない。
// 図鑑の 12 枚のカードは飾り。花の絵の 10 枚のうち、図鑑の種の数（多くても 10）の枚数だけを前から順に裏返す。
// 数の行・しずくの行・図鑑は読み上げに出さず、花・図鑑・しずくの数は .rc-sr が読む。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 図鑑のカードの表の絵（モックの files のまま。null は「?」のまま残すカード）
const ZUKAN = ['sp1', 'legacy-daisy', 'christmas-rose', 'sp4', 'legacy-lily', 'coneflower', null, 'legacy-iris', 'daffodil', null, 'legacy-gerbera', 'agapanthus'];
const FLIP_MAX = ZUKAN.filter(id => id != null).length;

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const flowers = computed(() => props.ctx.recap.personal.flowers);
const tiles = computed(() => {
	let left = Math.min(Math.max(0, flowers.value.species), FLIP_MAX);
	return ZUKAN.map((id) => {
		const src = id != null && left > 0 ? getHataskFlowerImageSource({ speciesId: id }) : null;
		if (src) left--;
		return { src };
	});
});
const srText = computed(() => {
	const f = flowers.value;
	const a11y = i18n.tsx._hata._hatask._recap._a11y;
	const values = { n: number(f.harvested), species: number(f.species), drops: number(f.drops) };
	return f.dropsFestival > 0 ? a11y.myFlowersFestival({ ...values, festival: number(f.dropsFestival) }) : a11y.myFlowers(values);
});

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	const f = flowers.value;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	hataskRecapRise(tl, root.querySelector('.rc-festival'), 480, '1.5cqh');
	tl.count(root.querySelector<HTMLElement>('.rc-drops'), f.drops, { delay: 600, dur: 1400 });
	tl.count(root.querySelector<HTMLElement>('.rc-dropsf'), f.dropsFestival, { delay: 700, dur: 1300 });
	const cards = [...root.querySelectorAll('.rc-zt')];
	cards.forEach((card, i) => hataskRecapRise(tl, card, 700 + i * 35, '2cqh'));
	// 表のあるカードだけを、前から順に裏返す
	let k = 0;
	for (const card of cards) {
		if (!card.querySelector('.rc-front')) continue;
		tl.anim(card.querySelector('.rc-flip'), [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], { dur: 620, delay: 1500 + k * 130, easing: 'cubic-bezier(.45,0,.2,1)' });
		k++;
	}
	tl.count(root.querySelector<HTMLElement>('.rc-numrow .rc-num'), f.harvested, { delay: 1300, dur: 1700 });
	// 裏返すのに合わせて図鑑の数を数える（裏返すカードが無いときも 0 で割らないよう、長さは 1 枚分を下限にする）
	tl.count(root.querySelector<HTMLElement>('.rc-z'), f.species, { delay: 1500, dur: 130 * Math.max(1, k) });
});
</script>
