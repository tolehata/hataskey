<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の申請の手順4「最終確認」（キャンバス HataFeedEmojiRequest の isStep4）。内容は2列（スマホは1行ずつ）。鉛筆でその手順へ戻る。
-->
<template>
<div :class="$style.step" :data-phone="phone || undefined">
	<div v-if="!phone" :class="$style.head"><HataFeedEmojiPair :class="$style.pair" :url="state.previewUrl" :height="76" :image="48" :radius="16"/><span :class="$style.headText"><b>:{{ state.form.name }}:</b><span>{{ state.categoryLabel || confirmCopy.noCategory }}</span></span></div>
	<dl :class="$style.list">
		<div v-for="item in state.summary" :key="item.label" :class="$style.row"><HataFeedIcon :class="$style.icon" :name="item.icon" :size="17" :stroke="2"/><dt>{{ item.label }}</dt><dd class="hfl-ell" :title="item.value">{{ item.value }}</dd><button type="button" class="hfl-press" :class="$style.edit" :aria-label="confirmCopyX.editLabel({ label: item.label })" :title="confirmCopy.edit" @click="state.go(item.step)"><HataFeedIcon name="pen" :size="16" :stroke="2"/></button></div>
	</dl>
</div>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiRequestState } from '@/utility/use-hatafeed-emoji-request.js';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const confirmCopy = i18n.ts._hata._hatafeed._stepConfirm;
const confirmCopyX = i18n.tsx._hata._hatafeed._stepConfirm;

withDefaults(defineProps<{ state: HataFeedEmojiRequestState; phone?: boolean }>(), { phone: false });
</script>

<style module>
.step { display: flex; flex-direction: column; gap: 16px; }

.head { padding: 16px; display: flex; align-items: center; gap: 16px; border-radius: 18px; background: var(--hl-panel2); }

.pair { flex: none; width: 154px; }

.headText { min-width: 0; display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--hl-muted); }

.headText > b { font-size: 20px; color: var(--hl-text); overflow-wrap: anywhere; }

.list { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border: 1px solid var(--hl-line); border-radius: 16px; }

.step[data-phone='true'] .list { grid-template-columns: minmax(0, 1fr); border-radius: 18px; background: var(--hl-panel); }

.row { min-width: 0; padding: 8px 6px 8px 12px; display: grid; grid-template-columns: 22px minmax(0, 1fr) 34px; grid-template-rows: auto auto; align-items: center; column-gap: 8px; }

.row:nth-child(n + 3) { border-top: 1px solid var(--hl-line); }

.row:nth-child(even) { border-left: 1px solid var(--hl-line); }

.step[data-phone='true'] .row { padding: 3px 4px 3px 14px; grid-template-columns: 22px minmax(0, 1fr) 44px; column-gap: 12px; border-left: 0; }

.step[data-phone='true'] .row + .row { border-top: 1px solid var(--hl-line); }

.icon { grid-row: 1 / 3; color: var(--hl-muted); }

.row > dt { grid-column: 2; font-size: 11px; color: var(--hl-muted); }

.row > dd { grid-column: 2; margin: 0; font-size: 14px; }

.edit { grid-column: 3; grid-row: 1 / 3; width: 34px; height: 34px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-accent); cursor: pointer; }

.step[data-phone='true'] .edit { width: 44px; height: 44px; }

.edit:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
