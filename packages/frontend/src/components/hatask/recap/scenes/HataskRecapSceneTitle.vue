<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene rc-title-scene" data-tone="ink">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-q" data-recap-heading><HataskRecapText :src="S.title" :values="{ name: ctx.userName }"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-card3d">
		<div class="rc-card3d-in">
			<div class="rc-face rc-front">
				<div class="rc-dial" aria-hidden="true">
					<svg viewBox="0 0 100 100"><line v-for="(l, i) in dial" :key="i" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" :data-max="l.max ? '' : undefined"/></svg>
					<div class="rc-dial-icon"><i :class="icon"></i></div>
				</div>
				<div class="rc-name" aria-hidden="true">{{ title.name }}</div>
				<div class="rc-why"><HataskRecapText :src="title.why" :values="title.values"/></div>
			</div>
			<div class="rc-face rc-back" aria-hidden="true">?</div>
		</div>
	</div>
	<img class="rc-art" :src="hatakyuAssetUrl('treasureFound')" alt="">
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPop, hataskRecapRise, hataskRecapSway } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_TITLE_ICONS, hataskRecapPeakIndex, hataskRecapTitle } from '@/utility/hatask-recap.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// 称号（モックの SCENES の title）。裏返ってくるカードに、時刻の文字盤・称号の名前・一言（why。{n} に称号の値）を載せる。
// 文字盤の 24 本の線は、その時に書いたノートの数（いちばん多い時を 1 とした割合。短くても DIAL_FLOOR）。いちばん多い時の線だけアクセントの色。
// ノートが 0 なら、どの線も下限の長さで、アクセントの線も無い。
// 出てくる箱（.rc-card3d。透明度）と裏返る箱（.rc-card3d-in。3D）は分ける（透明度が 3D を平らにしないように）。
// 名前は読み上げの一文（.rc-sr）が読むので読み上げに出さず、一言は読み上げにも出す。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const DIAL_FLOOR = 0.12;
const DIAL_INNER = 40;
const DIAL_REACH = 18;

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const TITLES = { ...i18n.ts._hata._hatask._recap._titles };

// 知らない称号（新しい版のサーバーが足した称号）は、値を使わない「マイペースな旅人」として出す（まとめ・共有の画像と同じ hataskRecapTitle で決める）
const shown = computed(() => hataskRecapTitle(props.ctx.recap.personal.title));
const title = computed(() => {
	const t = shown.value;
	const text = TITLES[t.id];
	return { name: text.name, why: text.why, values: t.value != null ? { n: number(t.value) } : undefined };
});
const icon = computed(() => HATASK_RECAP_TITLE_ICONS[shown.value.id]);

/** 小数 3 桁に丸める（SVG の属性を短くする） */
function round3(v: number): number {
	return Math.round(v * 1000) / 1000;
}

const dial = computed(() => {
	const hours = props.ctx.recap.personal.notes.hours;
	const max = Math.max(0, ...hours);
	const peak = hataskRecapPeakIndex(hours);
	return Array.from({ length: 24 }, (_, i) => {
		const v = max > 0 ? Math.max(DIAL_FLOOR, (hours[i] ?? 0) / max) : DIAL_FLOOR;
		const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
		const r1 = DIAL_INNER + v * DIAL_REACH;
		return {
			x1: round3(50 + Math.cos(a) * DIAL_INNER), y1: round3(50 + Math.sin(a) * DIAL_INNER),
			x2: round3(50 + Math.cos(a) * r1), y2: round3(50 + Math.sin(a) * r1),
			max: i === peak,
		};
	});
});
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.title({ name: props.ctx.userName, title: title.value.name }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	const ease = 'cubic-bezier(.45,0,.2,1)';
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-q'), 300);
	tl.anim(root.querySelector('.rc-card3d'), [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'scale(.9)', offset: .3 }, { opacity: 1, transform: 'none' }], { dur: 1500, delay: 700, easing: ease });
	tl.anim(root.querySelector('.rc-card3d-in'), [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: .25 }, { transform: 'rotateY(0deg)' }], { dur: 1500, delay: 700, easing: ease });
	root.querySelectorAll('.rc-dial line').forEach((l, i) => tl.anim(l, [{ opacity: 0 }, { opacity: 1 }], { dur: 240, delay: 2000 + i * 32 }));
	const art = root.querySelector('.rc-art');
	hataskRecapPop(tl, art, 2500);
	hataskRecapSway(tl, art, 3200);
});
</script>
