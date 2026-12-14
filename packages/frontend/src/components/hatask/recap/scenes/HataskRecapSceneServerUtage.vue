<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="base">
	<HataskRecapKicker who="server" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.serverUtage"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<p v-if="since" class="rc-note"><HataskRecapText :src="S.utageSince" :values="{ date: since }"/></p>
	<div class="rc-duo" aria-hidden="true">
		<div data-ok><small><i class="ti ti-confetti"></i>{{ S.succeeded }}</small><span class="rc-num">0</span><span class="rc-unit">{{ units.times }}</span></div>
		<div><small><i class="ti ti-hand-stop"></i>{{ S.failed }}</small><span class="rc-num">0</span><span class="rc-unit">{{ units.times }}</span></div>
	</div>
	<template v-if="total > 0">
		<div class="rc-ratio" aria-hidden="true"><i :style="{ '--w': `${okP}%` }"></i></div>
		<div class="rc-ratio-label"><span>{{ ratioLabels.ok }}</span><span>{{ ratioLabels.ng }}</span></div>
	</template>
	<div v-if="showsMine" class="rc-mine">
		<img v-if="ctx.avatarUrl" :src="ctx.avatarUrl" alt="" draggable="false"><span v-else class="rc-noavatar"></span>
		<p>
			<small><HataskRecapText :src="S.yourUtage" :values="{ name: ctx.userName }"/></small>
			<span class="rc-mstats"><span v-for="s in mineStats" :key="s.label">{{ s.label }} <b>{{ number(s.n) }}</b> {{ units.times }}</span></span>
		</p>
	</div>
	<div class="rc-grow"><img class="rc-art" :src="hatakyuAssetUrl('eatingSnack')" alt="" style="right:4cqw; bottom:0; width:40cqw"></div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import HataskRecapKicker from '../HataskRecapKicker.vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import { hataskRecapMonthDay } from './hatask-recap-format.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapPop, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { HATASK_RECAP_RECORD_ORIGINS, hataskRecapShowsMyUtage, hataskRecapShowsOriginNote } from '@/utility/hatask-recap.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// みんなの宴（モックの SCENES の server-utage）。成功・失敗の数と割合の帯、下に本人の成功・失敗・阻止。
// 割合の帯は、成功と失敗がどちらも 0 なら出さない。本人の行は、本人の成功・失敗・阻止のどれかがあるときだけ。
// 記録が途中からしか無い年（記録の始まりの日より前から数える年）だけ、「{日付}から数えています」を添える。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const utage = computed(() => props.ctx.recap.global.utage);
const total = computed(() => utage.value.succeeded + utage.value.failed);
const okP = computed(() => (total.value > 0 ? Math.round(utage.value.succeeded / total.value * 100) : 0));
const ratioLabels = computed(() => ({
	ok: i18n.tsx._hata._hatask._recap._scenes.succeededRatio({ n: okP.value }),
	ng: i18n.tsx._hata._hatask._recap._scenes.failedRatio({ n: 100 - okP.value }),
}));
const since = computed(() => {
	if (!hataskRecapShowsOriginNote('utage', props.ctx.year)) return null;
	const [, month, day] = HATASK_RECAP_RECORD_ORIGINS.utage.split('-').map(Number);
	return hataskRecapMonthDay(month, day);
});
const showsMine = computed(() => hataskRecapShowsMyUtage(props.ctx.recap.personal));
const mineStats = computed(() => {
	const u = props.ctx.recap.personal.utage;
	return [{ label: S.succeeded, n: u.succeeded }, { label: S.failed, n: u.failed }, { label: S.blocked, n: u.blocked }];
});
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.serverUtage({ succeeded: number(utage.value.succeeded), failed: number(utage.value.failed) }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-note'), 320, '1cqh');
	const cards = [...root.querySelectorAll<HTMLElement>('.rc-duo > div')];
	cards.forEach((c, i) => hataskRecapRise(tl, c, 450 + i * 120, '3cqh'));
	tl.count(cards[0]?.querySelector<HTMLElement>('.rc-num'), utage.value.succeeded, { delay: 700, dur: 1700 });
	tl.count(cards[1]?.querySelector<HTMLElement>('.rc-num'), utage.value.failed, { delay: 820, dur: 1700 });
	hataskRecapRise(tl, root.querySelector('.rc-ratio'), 1300, '1cqh');
	tl.anim(root.querySelector('.rc-ratio > i'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { dur: 900, delay: 1500 });
	hataskRecapRise(tl, root.querySelector('.rc-ratio-label'), 1900, '.5cqh');
	hataskRecapRise(tl, root.querySelector('.rc-mine'), 2500, '3cqh');
	hataskRecapPop(tl, root.querySelector('.rc-art'), 2800);
});
</script>
