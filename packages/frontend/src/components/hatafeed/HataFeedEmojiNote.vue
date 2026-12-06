<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字がノートの中でどう見えるか（キャンバス HataFeedEmoji* の「いいね！◯です」）。
-->
<template>
<div :class="$style.note">
	<span v-if="face" :class="$style.face" aria-hidden="true"></span>
	<span :class="$style.body"><span v-if="face && bar" :class="$style.bar" aria-hidden="true"></span><span :class="$style.text">{{ i18n.ts._hata._hatafeed._emojiNote.before }}<img v-if="url" :src="url" :alt="alt" :class="$style.image"><span v-else :class="$style.empty" aria-hidden="true"></span>{{ i18n.ts._hata._hatafeed._emojiNote.after }}</span></span>
</div>
</template>

<script setup lang="ts">
import { i18n } from '@/i18n.js';
withDefaults(defineProps<{ url: string | null | undefined; alt?: string; face?: boolean; bar?: boolean }>(), { alt: '', face: true, bar: false });
</script>

<style module>
.note { min-width: 0; display: flex; gap: 10px; }

.face { flex: none; width: 30px; height: 30px; border-radius: 999px; background: #8fa7d9; }

.body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }

.bar { width: 64px; height: 8px; border-radius: 999px; background: var(--hl-line2); }

.text { font-size: 14px; line-height: 1.7; }

.image { height: 1.6em; max-width: 5em; margin: 0 2px; vertical-align: -0.4em; object-fit: contain; }

.empty { display: inline-block; box-sizing: border-box; width: 20px; height: 20px; margin: 0 2px; vertical-align: -4px; border: 1.5px dashed var(--hl-line2); border-radius: 6px; }
</style>
