<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8b): Hatady の新しいデザインの「期間・ジャンプ」（キャンバス HatadyPC の記録の日付のフォーム）。
開始〜終了 → 期間の候補・適用・解除 → 日付へ。値と動きは今の Hatady の期間（ページが持つ）をそのまま使う。
-->
<template>
<form aria-label="記録の日付" :class="$style.form" @submit.prevent="emit('apply')">
	<div role="group" aria-label="表示する期間" :class="$style.range">
		<label :class="$style.label">開始<input type="date" aria-label="開始日" :class="$style.field" :value="since" @input="emit('update:since', ($event.target as HTMLInputElement).value)"></label>
		<span aria-hidden="true" :class="$style.tilde">〜</span>
		<label :class="$style.label">終了<input type="date" aria-label="終了日" :class="$style.field" :value="until" @input="emit('update:until', ($event.target as HTMLInputElement).value)"></label>
	</div>
	<p v-if="error" role="alert" :class="$style.error">{{ error }}</p>
	<div :class="$style.row">
		<select aria-label="期間の候補" :class="$style.field" @change="pickPreset"><option value="">期間を選ぶ</option><option value="month">今月</option><option value="lastMonth">先月</option><option value="30days">過去30日</option></select>
		<button type="submit" class="hfl-press" :class="$style.apply">適用</button>
		<button type="button" class="hfl-press" :class="$style.clear" :aria-label="clearLabel" :title="clearLabel" @click="emit('clear')"><HatadyIcon name="close" :size="16" :stroke="2"/></button>
	</div>
	<label :class="$style.jump"><HatadyIcon name="calendarSearch" :size="18"/><span>日付へ</span><input type="date" aria-label="日付へジャンプ" :class="$style.field" :value="jump" @input="emit('update:jump', ($event.target as HTMLInputElement).value)" @change="emit('jump')"></label>
</form>
</template>

<script setup lang="ts">
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';

withDefaults(defineProps<{ since: string; until: string; jump: string; error?: string; clearLabel?: string }>(), { error: '', clearLabel: '期間を解除' });
const emit = defineEmits<{
	'update:since': [value: string];
	'update:until': [value: string];
	'update:jump': [value: string];
	apply: [];
	clear: [];
	preset: [value: string];
	jump: [];
}>();

function pickPreset(event: Event): void {
	const select = event.target as HTMLSelectElement;
	if (select.value) emit('preset', select.value);
	select.value = '';
}
</script>

<style module>
.form { display: flex; flex-direction: column; gap: 10px; }
.range { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: end; gap: 6px; }
.label { min-width: 0; display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--hl-muted); }
.tilde { padding-bottom: 11px; color: var(--hl-muted); }
.field { box-sizing: border-box; width: 100%; min-width: 0; height: 44px; padding: 0 10px; border: 1px solid var(--hl-line); border-radius: 12px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 14px; color-scheme: inherit; }
.row { display: flex; align-items: center; gap: 6px; }
.apply { flex: none; height: 44px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.clear { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 1px solid var(--hl-line); border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }
.jump { display: flex; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid var(--hl-line); font-size: 13px; color: var(--hl-sub); }
.jump > svg { flex: none; color: var(--hl-accent); }
.jump > span { flex: none; }
.error { margin: 0; font-size: 12px; color: var(--hl-accent); }
:is(.field, .apply, .clear):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
