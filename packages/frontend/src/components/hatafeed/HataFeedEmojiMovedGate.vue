<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 従来のカスタム絵文字の管理の前に、ポータルへの移動のお知らせを出す（キャンバス HataFeedEmojiMoved*。利用者の指示：どの入口でも出す）。
中身（従来の画面）は消さない。「従来の管理画面を開く」で出し、上に「ポータルを開く」の帯だけを付ける。
ポータルを使えない人（権限が無い・HataFeed を開けない）には、お知らせを出さずに従来の画面をそのまま出す。
-->
<template>
<slot v-if="!gated"></slot>
<PageWithHeader v-else-if="!old" key="notice"><HataFeedEmojiMoved :beta="beta" @portal="openPortal" @old="old = true"/></PageWithHeader>
<div v-else key="old" :class="$style.old">
	<div role="note" :class="$style.bar"><i class="ti ti-sparkles" aria-hidden="true"></i><b>{{ gateCopy.oldAdminScreen }}</b><button type="button" class="_button" :class="$style.go" @click="openPortal">{{ gateCopy.openPortal }}<i class="ti ti-arrow-right" aria-hidden="true"></i></button></div>
	<div class="_pageContainer" :class="$style.body"><slot></slot></div>
</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import HataFeedEmojiMoved from '@/components/hatafeed/HataFeedEmojiMoved.vue';
import { mainRouter } from '@/router.js';
import { HATAFEED_PORTAL_PATH, canManageEmoji, canOpenHataFeed } from '@/utility/hatafeed-emoji-portal.js';
import { i18n } from '@/i18n.js';
const gateCopy = i18n.ts._hata._hatafeed._movedGate;

withDefaults(defineProps<{ beta?: boolean }>(), { beta: false });

const gated = canManageEmoji() && canOpenHataFeed();
const old = ref(false);

function openPortal(): void { mainRouter.pushByPath(HATAFEED_PORTAL_PATH); }
</script>

<style module>
.old { --hata-gate-bar: 68px; height: 100%; display: flex; flex-direction: column; }

.bar { flex: none; box-sizing: border-box; height: 54px; margin: 14px 16px 0; padding: 8px 8px 8px 16px; display: flex; align-items: center; gap: 12px; border: 1px solid var(--MI_THEME-accent); border-radius: 18px; background: var(--MI_THEME-accentedBg); font-size: 13.5px; }

.bar > i { color: var(--MI_THEME-accent); }

.bar > b { flex: 1; min-width: 0; white-space: nowrap; }

.go { flex: none; height: 38px; padding: 0 16px; display: flex; align-items: center; gap: 6px; border-radius: 999px; background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); font-size: 13px; font-weight: 700; }

.go:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }

.body { flex: 1; min-height: 0; }
</style>
