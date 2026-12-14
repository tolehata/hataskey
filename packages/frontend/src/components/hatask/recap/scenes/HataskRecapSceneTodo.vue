<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene" data-tone="panel">
	<HataskRecapKicker who="you" :ctx="ctx"/>
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.todo"/></h2>
	<p class="rc-sr">{{ srText }}</p>
	<div class="rc-numrow" aria-hidden="true"><span class="rc-num">0</span><span class="rc-unit">{{ units.todos }}</span></div>
	<p v-if="showsNote" class="rc-note"><HataskRecapText :src="S.todoNote"/></p>
	<div class="rc-grow" style="margin-top:3cqh" aria-hidden="true">
		<div class="rc-todos">
			<div v-for="(w, i) in ROW_WIDTHS" :key="i" class="rc-todo">
				<span class="rc-check"><svg viewBox="0 0 16 16"><path d="M3.5 8.4 L6.6 11.3 L12.6 4.9" fill="none" stroke="var(--hl-on-accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
				<span class="rc-text" :style="{ '--w': w }"><i></i></span>
			</div>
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
import { HATASK_RECAP_OUT_BACK, hataskRecapDrawPath, hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapShowsOriginNote } from '@/utility/hatask-recap.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// 片付けた ToDo（モックの SCENES の todo）。数は片付けた ToDo の数。下の 5 行に順にチェックが入り、取り消し線が引かれる。
// 行は飾りで、字を書かない（モックの例の ToDo の文は本人のものではないので使わない）。字の代わりに、長さの違う線を置く。
// 完了の記録が途中からしか無い年だけ、注記（todoNote）を添える。数の行と飾りの行は読み上げに出さない。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

// 字の代わりの線の長さ（モックの例の文の長さに合わせた割合）
const ROW_WIDTHS = ['72%', '54%', '66%', '48%', '58%'];

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const units = { ...i18n.ts._hata._hatask._recap._units };

const done = computed(() => props.ctx.recap.personal.todosDone);
const showsNote = computed(() => hataskRecapShowsOriginNote('todo', props.ctx.year));
const srText = computed(() => i18n.tsx._hata._hatask._recap._a11y.todo({ n: number(done.value) }));

const rootEl = ref<HTMLElement | null>(null);

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-kicker'), 100);
	hataskRecapRise(tl, root.querySelector('.rc-h'), 220);
	hataskRecapRise(tl, root.querySelector('.rc-numrow'), 380);
	hataskRecapRise(tl, root.querySelector('.rc-note'), 480, '1cqh');
	root.querySelectorAll('.rc-todo').forEach((row, i) => {
		hataskRecapRise(tl, row, 600 + i * 90, '3cqh');
		const d = 1200 + i * 360;
		tl.anim(row.querySelector('.rc-check'), [{ '--rc-f': 0 }, { '--rc-f': 1 }], { dur: 280, delay: d, easing: HATASK_RECAP_OUT_BACK });
		const tick = row.querySelector<SVGPathElement>('.rc-check path');
		if (tick) hataskRecapDrawPath(tl, tick, d + 120, 260);
		// 線を引き、字の代わりの線は薄くする（モックの、文の色が薄くなる所）
		tl.anim(row.querySelector('.rc-text'), [{ '--rc-strike': 0 }, { '--rc-strike': 1 }], { dur: 320, delay: d + 200 });
		tl.anim(row.querySelector('.rc-text > i'), [{ opacity: 1 }, { opacity: .5 }], { dur: 320, delay: d + 200 });
	});
	tl.count(root.querySelector<HTMLElement>('.rc-num'), done.value, { delay: 1200, dur: 1900 });
});
</script>
