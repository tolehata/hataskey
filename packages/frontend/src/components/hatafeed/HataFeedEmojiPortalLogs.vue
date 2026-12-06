<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの操作の記録（キャンバス HataFeedEmojiManage* の logList）。
追加・更新・削除はモデレーションの記録から、うまくいかなかった操作はこの画面で覚えたものを出す。
-->
<template>
<div :class="$style.list">
	<p v-if="!state.allLogs.length" class="hfp-none">{{ state.logsLoading ? logsCopy.loading : logsCopy.noRecords }}</p>
	<div v-for="log in state.allLogs" :key="log.key" :class="$style.log">
		<span :class="$style.mark" :data-ok="log.ok"><HataFeedIcon :name="log.ok ? 'check' : 'alertCircle'" :size="15" :stroke="2.4"/></span>
		<span class="hfp-grow"><b>{{ log.text }}</b><span v-if="log.note" class="hfp-error">{{ log.note }}</span><small>{{ log.who }} ・ {{ formatEmojiTime(log.at) }}</small></span>
	</div>
</div>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { i18n } from '@/i18n.js';
const logsCopy = i18n.ts._hata._hatafeed._portalLogs;

defineProps<{ state: HataFeedEmojiPortalState }>();
</script>

<style module>
.list { display: flex; flex-direction: column; }

.log { padding: 12px 4px; display: flex; gap: 11px; font-size: 13px; }

.log + .log { border-top: 1px solid var(--hl-line); }

.log b { display: block; overflow-wrap: anywhere; }

.log small { font-size: 11.5px; color: var(--hl-muted); }

.mark { flex: none; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: color-mix(in srgb, var(--hfp-danger) 16%, transparent); color: var(--hfp-danger); }

.mark[data-ok='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); }
</style>
