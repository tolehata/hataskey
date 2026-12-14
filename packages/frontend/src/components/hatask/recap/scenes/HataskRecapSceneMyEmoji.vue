<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="tint">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.myEmoji"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num mid">0</span><span class="rc-unit">{{ units.times }}</span></div>
	<div class="rc-grow" aria-hidden="true">
		<div v-if="top" class="rc-stamp"><span class="rc-ring"></span><span class="rc-emoji"><MkReactionIcon :reaction="top.reaction"/></span></div>
		<div class="rc-received"><div><div class="rc-label">{{ S.received }}</div><div class="rc-num small rc-recv">0</div></div></div>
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

// あなたのリアクション（モックの SCENES の my-emoji）。上は、いちばん使ったリアクションの判子（top）と、その絵文字を付けた回数（top.count）。
// top が無ければ判子を出さず、大きな数は付けたリアクションの数（given。ふつうは 0）にする。付けた総数は画面には出さず、読み上げの一文だけが読む。
// 下は、もらったリアクションの数（received）だけ。もらったリアクションの並び（モックの receivedTop）はデータに無いので出さない。
// 判子の絵文字・数は読み上げに出さず（絵文字の画像の alt が 2 度読まれないように）、絵文字の名前と数は .rc-sr が読む。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const reactions = computed(() => props.ctx.recap.personal.reactions);
const top = computed(() => reactions.value.top);
const bigNumber = computed(() => top.value?.count ?? reactions.value.given);
const srText = computed(() => {
	const a11y = i18n.tsx._hata._hatask._recap._a11y;
	const given = number(reactions.value.given);
	const received = number(reactions.value.received);
	const t = top.value;
	return t ? a11y.myEmojiTop({ emoji: getEmojiNameFromReaction(t.reaction), count: number(t.count), given, received }) : a11y.myEmoji({ given, received });
});

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	tl.anim(root.querySelector('.rc-stamp .rc-emoji'), [
		{ transform: 'scale(2.6) rotate(-16deg)', opacity: 0 },
		{ transform: 'scale(.9) rotate(-5deg)', opacity: 1, offset: .55 },
		{ transform: 'scale(1.04) rotate(-4deg)', offset: .78 },
		{ transform: 'scale(1) rotate(-4deg)', opacity: 1 },
	], { dur: 780, delay: 700, easing: 'cubic-bezier(.55,0,.45,1)' });
	// 押した瞬間の輪は 1 つだけ
	tl.anim(root.querySelector('.rc-stamp .rc-ring'), [{ transform: 'scale(.7)', opacity: 0 }, { transform: 'scale(.8)', opacity: .8, offset: .1 }, { transform: 'scale(1.35)', opacity: 0 }], { dur: 900, delay: 1130, easing: 'ease-out' });
	tl.count(root.querySelector<HTMLElement>('.rc-numrow .rc-num'), bigNumber.value, { delay: 900, dur: 1300 });
	hataskRecapRise(tl, root.querySelector('.rc-received'), 2100, '3cqh');
	tl.count(root.querySelector<HTMLElement>('.rc-recv'), reactions.value.received, { delay: 2300, dur: 1400 });
});
</script>
