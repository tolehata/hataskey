<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="base">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.together" :values="{ server: ctx.serverName }"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-cards" aria-hidden="true">
		<div v-if="together.issues > 0" class="rc-ccard">
			<HataskRecapFeatureMark feature="hatafeed"/>
			<div><small>{{ S.issues }}</small><span class="rc-num">0</span><span class="rc-unit">{{ units.issues }}</span><p><HataskRecapText :src="S.issuesSolved" slotAt="n"><b>{{ number(together.issuesSolved) }}</b></HataskRecapText></p></div>
		</div>
		<div v-if="together.emojiRequests > 0" class="rc-ccard">
			<span class="rc-ficon rc-glyph"><i class="ti ti-mood-plus"></i></span>
			<div><small>{{ S.emojiRequests }}</small><span class="rc-num">0</span><span class="rc-unit">{{ units.emoji }}</span><p><HataskRecapText :src="S.emojiApproved" slotAt="n"><b>{{ number(together.emojiApproved) }}</b></HataskRecapText></p></div>
		</div>
	</div>
	<div class="rc-grow"><img class="rc-art" :src="hatakyuAssetUrl('drawingIssue')" alt="" style="right:-2cqw; bottom:0; width:34cqw"></div>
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
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// いっしょに育てた（モックの SCENES の together）。送ったイシュー（うち解決）と、絵文字の申請（うち仲間入り）のカード。
// 数が 0 のほうのカードは出さない（両方 0 ならこの場面は出ない。hataskRecapScenes）。
// イシューのカードの絵は HataFeed の印、絵文字のカードの絵は ti-mood-plus のタイル。
// カードの中身は読み上げに出さず、あるカードの分だけを .rc-sr が読む。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const together = computed(() => props.ctx.recap.personal.together);
const srText = computed(() => {
	const t = together.value;
	const a11y = i18n.tsx._hata._hatask._recap._a11y;
	const issues = { issues: number(t.issues), solved: number(t.issuesSolved) };
	const emoji = { emoji: number(t.emojiRequests), approved: number(t.emojiApproved) };
	if (t.issues > 0 && t.emojiRequests > 0) return a11y.together({ ...issues, ...emoji });
	if (t.issues > 0) return a11y.togetherIssues(issues);
	if (t.emojiRequests > 0) return a11y.togetherEmoji(emoji);
	return '';
});

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	const t = together.value;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	// 出ているカードの数だけ、上から順に出す（数はカードごとの数）
	const counts = [t.issues > 0 ? t.issues : null, t.emojiRequests > 0 ? t.emojiRequests : null].filter((n): n is number => n != null);
	root.querySelectorAll('.rc-ccard').forEach((card, i) => {
		tl.anim(card, [{ opacity: 0, transform: 'translateX(12cqw)' }, { opacity: 1, transform: 'none' }], { dur: 700, delay: 600 + i * 260 });
		tl.count(card.querySelector<HTMLElement>('.rc-num'), counts[i] ?? 0, { delay: 900 + i * 260, dur: 1200 });
		hataskRecapRise(tl, card.querySelector('p'), 2000 + i * 200, '1cqh');
	});
	hataskRecapPop(tl, root.querySelector('.rc-art'), 2300);
});
</script>
