<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene rc-me" data-tone="ink">
	<div class="rc-avatar" aria-hidden="true">
		<img v-if="ctx.avatarUrl" class="rc-pic" :src="ctx.avatarUrl" alt="" draggable="false">
		<span v-else class="rc-pic rc-nopic"><i class="ti ti-user"></i></span>
		<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" transform="rotate(-90 50 50)"/></svg>
	</div>
	<div class="rc-name" aria-hidden="true">{{ ctx.userName }}</div>
	<div class="rc-acct">{{ ctx.acct }}</div>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.me" :values="{ name: ctx.userName }" aria-hidden="true"/><span class="rc-sr">{{ srText }}</span></h2>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapDrawPath, hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { i18n } from '@/i18n.js';

// ここから（モックの SCENES の me）。アバターが跳ねて出て、まわりの輪が描かれ、名前・acct・「ここからは、{名前}さんの 1 年」が続く。
// アバターが無ければ、パネルの色の丸に ti-user。アバターと名前は読み上げの一文（.rc-sr）と同じことなので読み上げに出さない。
// acct は一文に入っていないので、隠さずにそのまま読ませる。
// 見出しの文は読み上げの一文と同じなので、2 度読ませないよう、見える字は隠して一文（.rc-sr）を見出しの中に置く。
// 見出しそのものは隠さない（場面が変わるとリールが焦点を移す先なので、見出しとして読ませる）。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };

const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.me({ name: props.ctx.userName }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapPop(tl, root.querySelector('.rc-pic'), 150);
	const ring = root.querySelector<SVGCircleElement>('.rc-avatar circle');
	if (ring) hataskRecapDrawPath(tl, ring, 450, 1100);
	hataskRecapRise(tl, root.querySelector('.rc-name'), 700, '1.5cqh');
	hataskRecapRise(tl, root.querySelector('.rc-acct'), 800, '1.5cqh');
	hataskRecapRise(tl, root.querySelector('.rc-h'), 1200);
});
</script>
