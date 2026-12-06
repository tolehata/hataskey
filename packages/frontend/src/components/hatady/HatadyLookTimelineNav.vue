<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8c): Hatady の PC のタイムラインのタブの、ナビの2段目（キャンバス HatadyPC の isTimeline の hd-ctx）。
左＝活動の種類（メニュー・左下に開く）、まんなか＝記録の範囲（選んだものだけ名前）、右＝期間・ジャンプ（右下に開く）。絞り込み中はボタンの右上に点。
メニューはカプセルの下の置き場（popTarget）へ出す。
-->
<template>
<div :class="$style.ctx">
	<div :class="$style.side">
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'kind' || kind !== 'all'" :aria-label="tlNavCopyX.kindWith({ label: kindDef.label })" :title="tlNavCopy.activityType" aria-haspopup="menu" :aria-expanded="pop.open.value === 'kind'" @click="pop.toggle('kind')"><HatadyIcon :name="kindDef.icon" :size="20"/><span v-if="kind !== 'all'" :class="$style.dot" aria-hidden="true"></span></button>
	</div>
	<div role="radiogroup" :aria-label="tlNavCopy.recordScope" :class="$style.group">
		<button v-for="option in scopes" :key="option.value" type="button" role="radio" :class="$style.seg" :aria-checked="option.value === scope" :aria-label="option.label" :title="option.label" @click="pop.close(); emit('update:scope', option.value)"><HatadyIcon :name="option.icon" :size="19"/><HataTabLabel :on="option.value === scope" :gap="6">{{ option.label }}</HataTabLabel></button>
	</div>
	<div :class="[$style.side, $style.sideRight]">
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'period' || periodActive" :aria-label="periodActive ? tlNavCopyX.periodJumpWith({ p: periodText }) : tlNavCopy.periodJump" :title="tlNavCopy.periodJump" aria-haspopup="dialog" :aria-expanded="pop.open.value === 'period'" @click="pop.toggle('period')"><HatadyIcon name="calendar" :size="20"/><span v-if="periodActive" :class="$style.dot" aria-hidden="true"></span></button>
	</div>
</div>
<Teleport v-if="popTarget" :to="popTarget">
	<div v-if="pop.open.value === 'kind'" data-hdl-pop role="menu" :aria-label="tlNavCopy.activityType" :class="[$style.pop, $style.popLeft]" style="width: 220px">
		<button v-for="item in kinds" :key="item.id" type="button" role="menuitemradio" :class="$style.menuRow" :aria-checked="item.id === kind" @click="pop.close(); emit('update:kind', item.id)"><HatadyIcon :name="item.icon" :size="17"/>{{ item.label }}<svg :class="$style.check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg></button>
	</div>
	<section v-if="pop.open.value === 'period'" data-hdl-pop role="dialog" :aria-label="tlNavCopy.periodJump" :class="[$style.pop, $style.popRight]" style="width: 340px; padding: 14px">
		<HatadyLookPeriodForm :since="sinceDraft" :until="untilDraft" :jump="jumpDraft" :error="periodError" @update:since="emit('update:sinceDraft', $event)" @update:until="emit('update:untilDraft', $event)" @update:jump="emit('update:jumpDraft', $event)" @apply="pop.close(); emit('applyPeriod')" @clear="pop.close(); emit('clearPeriod')" @preset="pop.close(); emit('presetPeriod', $event)" @jump="pop.close(); emit('jump')"/>
	</section>
</Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HatadyLookPeriodForm from '@/components/hatady/HatadyLookPeriodForm.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import { HATADY_LOOK_KINDS } from '@/utility/hatady-look.js';
import { useHatadyLookPop } from '@/utility/hatady-look-pop.js';
import { i18n } from '@/i18n.js';
const tlNavCopy = i18n.ts._hata._hatady._timelineNav;
const tlNavCopyX = i18n.tsx._hata._hatady._timelineNav;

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
	popTarget: HTMLElement | null;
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

const pop = useHatadyLookPop<'kind' | 'period'>();
const SCOPE_ICONS: Record<string, HatadyIconName> = { mine: 'profile', recent: 'users', following: 'userCheck', all: 'shield' };
const scopes = computed(() => props.scopeOptions.map(option => ({ ...option, icon: SCOPE_ICONS[option.value] ?? 'records' })));
const kinds = computed(() => [{ id: 'all', label: tlNavCopy.all, icon: 'records' as HatadyIconName }, ...HATADY_LOOK_KINDS, ...(props.kind === 'saved' ? [{ id: 'saved', label: tlNavCopy.savedFilter, icon: 'filter' as HatadyIconName }] : [])]);
const kindDef = computed(() => kinds.value.find(item => item.id === props.kind) ?? kinds.value[0]);
</script>

<style module src="./hatady-look-nav.module.css"></style>
