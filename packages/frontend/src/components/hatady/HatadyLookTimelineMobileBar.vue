<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-27 段階8g): スマホのタイムラインの上の段（キャンバス HatadyMobile の isTimeline）。
左＝期間・ジャンプ、まんなか＝記録の範囲（選んだものだけ名前）、右＝活動の種類。押すと下に開く（期間のフォーム・種類のチップ。片方ずつ）。
期間を選んでいる間はその札（×で解除）。値と動きは PC と同じくページが持つ（HatadyLookTimelineNav と同じ出入り）。
-->
<template>
<div :class="$style.root">
	<div :class="$style.row" data-tl-row>
		<button type="button" class="hfl-press" :class="$style.filter" :data-on="open === 'period' || periodActive" :aria-label="tlBarCopy.periodJump" :title="tlBarCopy.periodJump" :aria-expanded="open === 'period'" @click="toggle('period')"><HatadyIcon name="calendar" :size="20" :stroke="1.9"/></button>
		<div role="radiogroup" :aria-label="tlBarCopy.recordScope" :class="$style.scopes">
			<button v-for="option in scopes" :key="option.value" type="button" role="radio" class="hfl-press" :class="$style.scope" :aria-checked="option.value === scope" :aria-label="option.label" :title="option.label" @click="emit('update:scope', option.value)"><HatadyIcon :name="option.icon" :size="20" :stroke="1.9"/><HataTabLabel :on="option.value === scope" :gap="5">{{ option.label }}</HataTabLabel></button>
		</div>
		<button type="button" class="hfl-press" :class="$style.filter" :data-on="open === 'kind' || kind !== 'all'" :aria-label="tlBarCopyX.kindWith({ label: kindDef.label })" :title="tlBarCopyX.kindWith({ label: kindDef.label })" :aria-expanded="open === 'kind'" @click="toggle('kind')"><HatadyIcon :name="kindDef.icon" :size="20" :stroke="1.9"/></button>
	</div>
	<div v-if="open === 'period'" class="hfl-drop" :class="$style.drop">
		<HatadyLookPeriodForm :since="sinceDraft" :until="untilDraft" :jump="jumpDraft" :error="periodError" @update:since="emit('update:sinceDraft', $event)" @update:until="emit('update:untilDraft', $event)" @update:jump="emit('update:jumpDraft', $event)" @apply="open = null; emit('applyPeriod')" @clear="open = null; emit('clearPeriod')" @preset="open = null; emit('presetPeriod', $event)" @jump="open = null; emit('jump')"/>
	</div>
	<div v-if="open === 'kind'" role="radiogroup" :aria-label="tlBarCopy.activityType" class="hfl-drop" :class="[$style.drop, $style.kinds]">
		<button v-for="item in kinds" :key="item.id" type="button" role="radio" class="hfl-press" :class="$style.kindChip" :aria-checked="item.id === kind" @click="open = null; emit('update:kind', item.id)"><HatadyIcon :name="item.icon" :size="16" :stroke="2"/>{{ item.label }}</button>
	</div>
	<p v-if="periodActive" :class="$style.periodChip" data-tl-period-chip><HatadyIcon name="calendar" :size="14" :stroke="2"/>{{ periodText }}<button type="button" class="hfl-press" :aria-label="tlBarCopy.clearPeriod" @click="emit('clearPeriod')"><HatadyIcon name="close" :size="14" :stroke="2.2"/></button></p>
</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HatadyLookPeriodForm from '@/components/hatady/HatadyLookPeriodForm.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import { HATADY_LOOK_KINDS } from '@/utility/hatady-look.js';
import { i18n } from '@/i18n.js';
const tlBarCopy = i18n.ts._hata._hatady._timelineMobileBar;
const tlBarCopyX = i18n.tsx._hata._hatady._timelineMobileBar;

const props = defineProps<{
	scope: string;
	scopeOptions: readonly { value: string; label: string }[];
	kind: string;
	periodActive: boolean;
	periodText: string;
	periodError: string;
	sinceDraft: string;
	untilDraft: string;
	jumpDraft: string;
}>();
const emit = defineEmits<{
	'update:scope': [value: string];
	'update:kind': [value: string];
	'update:sinceDraft': [value: string];
	'update:untilDraft': [value: string];
	'update:jumpDraft': [value: string];
	applyPeriod: [];
	clearPeriod: [];
	presetPeriod: [value: string];
	jump: [];
}>();

const open = ref<'period' | 'kind' | null>(null);
// 範囲・種類の絵は PC のナビの2段目（HatadyLookTimelineNav）と同じ
const SCOPE_ICONS: Record<string, HatadyIconName> = { mine: 'profile', recent: 'users', following: 'userCheck', all: 'shield' };
const scopes = computed(() => props.scopeOptions.map(option => ({ ...option, icon: SCOPE_ICONS[option.value] ?? 'records' })));
const kinds = computed(() => [{ id: 'all', label: tlBarCopy.all, icon: 'records' as HatadyIconName }, ...HATADY_LOOK_KINDS, ...(props.kind === 'saved' ? [{ id: 'saved', label: tlBarCopy.savedFilter, icon: 'filter' as HatadyIconName }] : [])]);
const kindDef = computed(() => kinds.value.find(item => item.id === props.kind) ?? kinds.value[0]);

function toggle(which: 'period' | 'kind'): void {
	open.value = open.value === which ? null : which;
}
</script>

<style module>
.root { flex: none; display: flex; flex-direction: column; gap: 12px; }
.row { display: flex; align-items: center; gap: 6px; }
.filter { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; box-sizing: border-box; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-sub); cursor: pointer; transition: background-color .3s, color .3s, border-color .3s; }
.filter[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }
.scopes { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }
/* 選んだ範囲は幅が開いて地を塗り、名前が滑り込む（キャンバスの hm-tab と tlMove）。ほかは絵だけ */
.scope { flex: 0 0 44px; display: flex; align-items: center; justify-content: center; min-width: 44px; height: 44px; padding: 0; box-sizing: border-box; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: flex-grow .46s cubic-bezier(.3, .7, .2, 1) .1s, background-color .4s cubic-bezier(.2, .75, .2, 1), color .4s, padding .45s cubic-bezier(.2, .75, .2, 1); }
.scope[aria-checked='true'] { flex: 1 1 0; padding: 0 12px 0 9px; background: var(--hl-accent); color: var(--hl-on-accent); transition-delay: 0s; }
.drop { padding: 12px; border: 1px solid var(--hl-line2); border-radius: 18px; background: var(--hl-panel); }
.kinds { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px; }
.kindChip { display: flex; align-items: center; gap: 6px; height: 40px; padding: 0 12px 0 10px; box-sizing: border-box; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.kindChip[aria-checked='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }
.periodChip { flex: none; margin: 0; align-self: flex-start; display: flex; align-items: center; gap: 5px; height: 36px; padding: 0 2px 0 12px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 12px; font-weight: 700; }
.periodChip > button { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; }
:is(.filter, .scope, .kindChip, .periodChip > button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
:global([data-motion='false']) .scope, :global([data-motion='false']) .filter { transition: none; }
@media (prefers-reduced-motion: reduce) { .scope, .filter { transition: none; } }
</style>
