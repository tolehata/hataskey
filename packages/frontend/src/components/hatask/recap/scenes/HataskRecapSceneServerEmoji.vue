<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="tint">
	<HataskRecapKicker who="server" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.serverEmoji"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-grow">
		<div v-if="cols.length > 0" class="rc-podium" aria-hidden="true">
			<div v-for="c in cols" :key="c.rank" class="rc-col" :data-rank="c.rank">
				<span class="rc-emoji"><MkReactionIcon :reaction="c.reaction"/></span>
				<span class="rc-count">0</span>
				<div class="rc-block" :style="{ '--h': c.height }"><span class="rc-rank">{{ c.rank }}</span></div>
			</div>
		</div>
		<p v-else class="rc-empty"><HataskRecapText :src="S.serverEmojiEmpty"/></p>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { getEmojiNameFromReaction } from '@@/js/emoji-name.js';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// みんながいちばん使ったリアクション（モックの SCENES の server-emoji）。上から 3 つが、3 位 → 2 位 → 1 位の順に台へ落ちて弾む。
// 台は左から 2 位・1 位・3 位。3 つに満たなければ、ある分だけの台（いない順位の場所は空ける）。0 なら台を出さず一言。
// 絵文字は MkReactionIcon で出す（Unicode もローカルのカスタム絵文字も同じ部品）。
// 台はまるごと aria-hidden（絵文字の画像の alt が読み上げの一文と別に読まれないように）。1 位の絵文字と数は .rc-sr が読む。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 台の高さ（1 位・2 位・3 位）と、左からの並び（2 位・1 位・3 位）
const BLOCK_HEIGHTS = ['28cqh', '20cqh', '14cqh'];
const ORDER = [1, 0, 2];

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };

const top = computed(() => props.ctx.recap.global.reactions.slice(0, 3));
const cols = computed(() => ORDER.filter(i => i < top.value.length).map(i => ({
	rank: i + 1,
	reaction: top.value[i].reaction,
	count: top.value[i].count,
	height: BLOCK_HEIGHTS[i],
})));
const srText = computed(() => {
	const first = top.value[0];
	// 差し込みの無い文は tsx に無いので、ts から読む
	return first
		? i18n.tsx._hata._hatask._recap._a11y.serverEmoji({ emoji: getEmojiNameFromReaction(first.reaction), n: number(first.count) })
		: i18n.ts._hata._hatask._recap._a11y.serverEmojiEmpty;
});

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	const colEls = [...root.querySelectorAll<HTMLElement>('.rc-podium > .rc-col')];
	colEls.forEach((c, j) => tl.anim(c.querySelector('.rc-block'), [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { dur: 700, delay: 500 + j * 110 }));
	// 3 位 → 2 位 → 1 位の順に、上から落ちて弾む（いない順位は飛ばして詰める）
	const falls = [3, 2, 1].map(rank => colEls.find(c => c.dataset.rank === String(rank))).filter((c): c is HTMLElement => c != null);
	falls.forEach((col, k) => {
		const delay = 1100 + k * 520;
		tl.anim(col.querySelector('.rc-emoji'), [
			{ transform: 'translateY(-130cqh)', offset: 0 },
			{ transform: 'translateY(0) scale(1,1)', offset: .62, easing: 'ease-out' },
			{ transform: 'translateY(0) scale(1.16,.82)', offset: .72 },
			{ transform: 'translateY(-6%) scale(.96,1.05)', offset: .86 },
			{ transform: 'translateY(0) scale(1,1)', offset: 1 },
		], { dur: 900, delay, easing: 'cubic-bezier(.5,0,.75,0)' });
		const rank = Number(col.dataset.rank);
		tl.count(col.querySelector<HTMLElement>('.rc-count'), top.value[rank - 1]?.count ?? 0, { delay: delay + 560, dur: 900 });
	});
	hataskRecapRise(tl, root.querySelector('.rc-empty'), 500, '1cqh');
});
</script>
