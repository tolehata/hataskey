<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene rc-fav" data-tone="ink">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-q" data-recap-heading><HataskRecapText :src="S.favorite"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div v-if="favorite" class="rc-fav-card" aria-hidden="true">
		<HataskRecapFeatureMark :feature="favorite.key"/>
		<div class="rc-fav-name">{{ favorite.name }}</div>
		<div class="rc-fav-days"><HataskRecapText :src="S.favoriteDays" slotAt="n"><b>{{ number(favorite.days) }}</b></HataskRecapText></div>
	</div>
	<img class="rc-art" :src="hatakyuAssetUrl('heartHug')" alt="">
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapFeatureMark from '../HataskRecapFeatureMark.vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPop, hataskRecapRise, hataskRecapSway, HATASK_RECAP_OUT_BACK } from '@/utility/hatask-recap-timeline.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// お気に入りの機能（モックの SCENES の favorite）。使った日がいちばん多い機能（API の並びの先頭。0 日の機能は除く）を、カードに大きく出す。
// 使った機能が無ければこの場面は出ない（hataskRecapScenes）。カードの中身は読み上げの一文（.rc-sr）と同じなので読み上げに出さない。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const FEATURE_NAMES = { ...i18n.ts._hata._hatask._recap._features };

const favorite = computed(() => {
	const f = props.ctx.recap.personal.features.find(x => x.days > 0);
	return f ? { key: f.key, days: f.days, name: FEATURE_NAMES[f.key] } : null;
});
const srText = computed(() => {
	const f = favorite.value;
	return f ? i18n.tsx._hata._hatask._recap._a11y.favorite({ feature: f.name, days: number(f.days) }) : '';
});

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-q'), 300);
	tl.anim(root.querySelector('.rc-fav-card'), [{ opacity: 0, transform: 'translateY(8cqh) scale(.9)' }, { opacity: 1, transform: 'none' }], { dur: 760, delay: 900, easing: HATASK_RECAP_OUT_BACK });
	tl.anim(root.querySelector('.rc-fav-card .rc-ficon'), [{ transform: 'scale(.4) rotate(-12deg)' }, { transform: 'scale(1.06) rotate(3deg)', offset: .7 }, { transform: 'none' }], { dur: 820, delay: 1150 });
	hataskRecapRise(tl, root.querySelector('.rc-fav-name'), 1500, '1.5cqh');
	hataskRecapRise(tl, root.querySelector('.rc-fav-days'), 1650, '1cqh');
	const art = root.querySelector('.rc-art');
	hataskRecapPop(tl, art, 2000);
	hataskRecapSway(tl, art, 2700);
});
</script>
