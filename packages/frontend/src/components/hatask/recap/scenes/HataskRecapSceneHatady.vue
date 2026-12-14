<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="tint">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.hatady"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.studyHours }}</span></div>
	<p class="rc-sub" aria-hidden="true"><HataskRecapText :src="S.books" slotAt="n"><b class="rc-books">0</b></HataskRecapText></p>
	<div class="rc-grow" aria-hidden="true">
		<div class="rc-shelf"><i v-for="(b, i) in shelf" :key="i" :style="b"></i></div>
		<img class="rc-art" :src="hatakyuAssetUrl('usingHatady')" alt="" style="right:-2cqw; bottom:calc(6cqh + 3px); width:32cqw">
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// Hatady（モックの SCENES の hatady）。記録した時間（分を時間に切り捨て）と、読み終えた本の数。
// 棚に落ちてくる本の絵は、読み終えた本の数（多くても SHELF_MAX 冊）。本の幅・高さ・色はモックの並びを繰り返す（色はテーマのトークン）。
// 数の行・本の一言・棚は読み上げに出さず、時間と本の数は .rc-sr が読む。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const SHELF_MAX = 9;
const BOOK_WIDTHS = [7, 5.6, 7.8, 6.2, 5.2, 7.4, 6, 6.8, 8];
const BOOK_HEIGHTS = [70, 58, 80, 64, 54, 74, 66, 84, 62];
const BOOK_COLORS = ['var(--hl-accent)', 'var(--hl-line2)', 'var(--hl-text)', 'color-mix(in srgb, var(--hl-accent) 55%, var(--hl-panel))', 'var(--hl-sub)'];

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const hatady = computed(() => props.ctx.recap.personal.hatady);
const hours = computed(() => Math.floor(Math.max(0, hatady.value.minutes) / 60));
const books = computed(() => Math.max(0, hatady.value.booksFinished));
const shelf = computed(() => Array.from({ length: Math.min(books.value, SHELF_MAX) }, (_, i) => ({
	'--w': `${BOOK_WIDTHS[i % BOOK_WIDTHS.length]}cqw`,
	'--h': `${BOOK_HEIGHTS[i % BOOK_HEIGHTS.length]}%`,
	'--c': BOOK_COLORS[i % BOOK_COLORS.length],
})));
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.hatady({ hours: number(hours.value), books: number(books.value) }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	tl.count(root.querySelector<HTMLElement>('.rc-num'), hours.value, { delay: 500, dur: 1700 });
	hataskRecapRise(tl, root.querySelector('.rc-sub'), 1600, '1cqh');
	root.querySelectorAll('.rc-shelf i').forEach((b, i) => tl.anim(b, [
		{ transform: 'translateY(-90cqh) rotate(-8deg)' },
		{ transform: 'translateY(0) rotate(0deg) scaleY(1)', offset: .7 },
		{ transform: 'translateY(0) scaleY(.92)', offset: .82 },
		{ transform: 'none' },
	], { dur: 760, delay: 1700 + i * 140, easing: 'cubic-bezier(.5,0,.6,1)' }));
	// 本が落ちるのに合わせて数える（本の絵が無いときも 0 で割らないよう、長さは 1 冊分を下限にする）
	tl.count(root.querySelector<HTMLElement>('.rc-books'), books.value, { delay: 1900, dur: 140 * Math.max(1, Math.min(books.value, SHELF_MAX)) });
	hataskRecapPop(tl, root.querySelector('.rc-art'), 1000);
});
</script>
