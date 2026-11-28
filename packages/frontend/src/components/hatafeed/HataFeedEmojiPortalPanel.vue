<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの、スマホの横から滑り込む面の中身。開いたときに読み、閉じると片付ける。
-->
<template>
<HataFeedEmojiPortalMobile :state="state" :overlay="overlay" @close="emit('close')" @add="emit('add')" @importRemote="emit('importRemote', $event)"/>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import type { PortalRemoteEmoji } from '@/utility/hatafeed-emoji-portal.js';
import HataFeedEmojiPortalMobile from '@/components/hatafeed/HataFeedEmojiPortalMobile.vue';
import { useHataFeedEmojiPortal } from '@/utility/use-hatafeed-emoji-portal.js';

defineProps<{ overlay: HTMLElement | null }>();
const emit = defineEmits<{ close: []; add: []; importRemote: [emojis: PortalRemoteEmoji[]]; changed: [] }>();

const state = useHataFeedEmojiPortal({ onChanged: () => emit('changed') });

onMounted(() => { void state.load(); });

defineExpose({ reload: () => state.refreshNewest(), markImported: (remote: Record<string, string>) => state.onImported(remote) });
</script>
