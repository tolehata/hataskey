<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの進捗（受付→対応予定→対応中→解決。キャンバスの steps）。PC とスマホの詳細で共通。
着いた段＝アクセントで塗る、今の段＝アクセントの輪、解決済みは全部 sub で塗る。
-->
<template>
<ol :aria-label="stepsCopyX.progress({ p: statusLabel[status] })" :class="$style.steps">
	<li v-for="(step, index) in HATAFEED_STEPS" :key="step.label" :data-state="stateOf(index)">
		<span :class="[$style.line, $style.lineLeft]" :data-on="index > 0 && stage >= index + 1" :data-done="stage === 4" :data-edge="index === 0" aria-hidden="true"></span>
		<span :class="[$style.line, $style.lineRight]" :data-on="index < 3 && stage > index + 1" :data-done="stage === 4" :data-edge="index === 3" aria-hidden="true"></span>
		<span :class="$style.node"><HataFeedIcon :name="step.icon" :size="16" :stroke="2.2"/></span>
		<span :class="$style.label">{{ step.label }}</span>
	</li>
</ol>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { HataFeedStatus } from '@/utility/hatafeed.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_STAGE, HATAFEED_STEPS } from '@/utility/hatafeed-look.js';
import { statusLabel } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const stepsCopyX = i18n.tsx._hata._hatafeed._steps;

const props = defineProps<{ status: HataFeedStatus }>();

const stage = computed(() => HATAFEED_STAGE[props.status]);

function stateOf(index: number): 'reached' | 'now' | 'done' | 'wait' {
	if (stage.value === 4) return 'done';
	if (stage.value === index + 1) return 'now';
	return stage.value > index + 1 ? 'reached' : 'wait';
}
</script>

<style module>
.steps { margin: 0; padding: 12px 6px 8px; list-style: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-radius: 16px; background: var(--hl-panel2); }

.steps > li { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; }

.line { position: absolute; top: 16px; width: 50%; height: 2px; background: var(--hl-line2); }

.lineLeft { left: 0; }

.lineRight { right: 0; }

.line[data-on='true'] { background: var(--hl-accent); }

.line[data-on='true'][data-done='true'] { background: var(--hl-sub); }

.line[data-edge='true'] { background: transparent; }

.node { position: relative; z-index: 1; box-sizing: border-box; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; border: 1.5px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel); color: var(--hl-muted); }

li[data-state='reached'] > .node { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); }

li[data-state='now'] > .node { border: 2px solid var(--hl-accent); color: var(--hl-accent); }

li[data-state='done'] > .node { border: 0; background: var(--hl-sub); color: var(--hl-panel); }

.label { font-size: 11px; color: var(--hl-muted); }

li[data-state='now'] > .label { color: var(--hl-text); font-weight: 700; }
</style>
