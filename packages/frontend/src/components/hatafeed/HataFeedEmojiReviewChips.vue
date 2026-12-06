<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 審査の絞り込みのカプセル（キャンバス HataFeedEmojiAdmin* の chips・chgChips・logChips）。選んだものだけ名前が開く。
PC は 32px をまとめた枠、スマホは 38px を1つずつ（横に送れる）。
-->
<template>
<div role="tablist" :aria-label="label" :class="$style.group" :data-phone="phone || undefined">
	<button v-for="item in items" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.chip" :aria-selected="modelValue === item.id" :aria-label="item.count == null ? item.label : chipsCopyX.chipCount({ label: item.label, count: item.count })" :title="item.label" @click="emit('update:modelValue', item.id)"><HataFeedIcon :name="item.icon" :size="phone ? 18 : 17" :stroke="2"/><HataTabLabel :on="modelValue === item.id" :gap="5">{{ item.label }}<template v-if="counts && item.count != null">{{ ' ' }}<span :class="$style.count">{{ item.count }}</span></template></HataTabLabel></button>
</div>
</template>

<script setup lang="ts" generic="T extends string">
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { i18n } from '@/i18n.js';
const chipsCopyX = i18n.tsx._hata._hatafeed._reviewChips;

withDefaults(defineProps<{
	modelValue: T;
	items: readonly { id: T; label: string; icon: HataFeedIconName; count?: number | null }[];
	label: string;
	/** 選んだものに件数も出す */
	counts?: boolean;
	phone?: boolean;
}>(), { counts: false, phone: false });
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<style module>
.group { flex: none; display: flex; gap: 2px; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); }

.group[data-phone='true'] { gap: 6px; padding: 12px 16px 2px; overflow-x: auto; border: 0; border-radius: 0; background: transparent; scrollbar-width: none; }

.group[data-phone='true']::-webkit-scrollbar { display: none; }

.chip { flex: none; box-sizing: border-box; height: 32px; min-width: 32px; padding: 0 7px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1); }

.group[data-phone='true'] > .chip { height: 38px; min-width: 38px; padding: 0 10px; border: 1px solid var(--hl-line); font-size: 13px; }

.chip[aria-selected='true'], .group[data-phone='true'] > .chip[aria-selected='true'] { padding: 0 12px 0 9px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.count { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 11px; opacity: 0.8; }

.chip:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) .chip { transition: none; }

@media (prefers-reduced-motion: reduce) { .chip { transition: none; } }
</style>
