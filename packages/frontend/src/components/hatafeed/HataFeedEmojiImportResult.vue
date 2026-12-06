<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): まとめて追加の結果（キャンバス HataFeedEmojiZip* の result）。失敗した分だけ表に戻せる。
-->
<template>
<div :class="$style.result" :data-phone="phone || undefined" role="status">
	<span class="hfp-popin" :class="$style.mark" :data-none="!state.okRows.length || undefined"><HataFeedIcon :name="state.okRows.length ? 'check' : 'alertCircle'" :size="40" :stroke="2.8"/></span>
	<h2 class="hfl-rise"><I18n v-if="state.okRows.length" :src="resultCopy.added" tag="span"><template #n><span class="hfp-latin">{{ state.okRows.length }}</span></template></I18n><template v-else>{{ resultCopy.couldNotAdd }}</template></h2>
	<span class="hfp-thumbs" :class="$style.thumbs"><span v-for="(row, index) in state.okRows.slice(0, MAX)" :key="row.key" class="hfp-popin" :style="{ '--hfp-d': `${0.1 + Math.min(index, 24) * 0.03}s` }"><img v-if="row.url" :src="row.url" :alt="`:${row.name}:`"></span><span v-if="state.okRows.length > MAX" class="hfp-latin">+{{ state.okRows.length - MAX }}</span></span>
	<div v-if="state.failRows.length" class="hfl-rise" :class="$style.fail">
		<ul><li v-for="row in state.failRows" :key="row.key"><img v-if="row.url" :src="row.url" alt=""><span class="hfp-grow"><b>:{{ row.name }}:</b><span>{{ state.errors[row.key] }}</span></span></li></ul>
		<button type="button" class="hfl-press hfp-sec" @click="state.retry()"><HataFeedIcon name="table" :size="16" :stroke="2"/>{{ resultCopy.backTable }}</button>
	</div>
	<div :class="$style.buttons"><button type="button" class="hfl-press hfp-sec" @click="emit('again')"><HataFeedIcon name="plus" :size="17" :stroke="2.2"/>{{ resultCopy.addMore }}</button><button type="button" class="hfl-press hfp-pri" @click="emit('portal')"><HataFeedIcon name="grid" :size="17" :stroke="2"/>{{ resultCopy.viewCustomEmoji }}</button></div>
</div>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedEmojiImportState } from '@/utility/use-hatafeed-emoji-import.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
import I18n from '@/components/global/I18n.vue';
const resultCopy = i18n.ts._hata._hatafeed._importResult;

/** 並べる絵の数 */
const MAX = 60;

withDefaults(defineProps<{ state: HataFeedEmojiImportState; phone?: boolean }>(), { phone: false });
const emit = defineEmits<{ again: []; portal: [] }>();
</script>

<style module>
.result { flex: 1; min-height: 0; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: 16px; overflow-y: auto; text-align: center; }

.result > * { flex: none; }

.result > h2 { margin: 0; font-size: 22px; }

.result > h2 > span { font-size: 28px; color: var(--hl-accent); }

.mark { width: 84px; height: 84px; display: flex; align-items: center; justify-content: center; border-radius: 28px; background: var(--hl-accent); color: var(--hl-on-accent); }

.mark[data-none='true'] { background: color-mix(in srgb, var(--hfp-danger) 16%, transparent); color: var(--hfp-danger); }

.thumbs { max-width: 620px; justify-content: center; }

.fail { box-sizing: border-box; width: 100%; max-width: 520px; padding: 12px 14px; display: flex; align-items: center; gap: 12px; border: 1px solid var(--hfp-danger); border-radius: 18px; text-align: left; font-size: 13px; }

.fail > ul { flex: 1; min-width: 0; max-height: 160px; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; list-style: none; }

.fail li { display: flex; align-items: center; gap: 10px; }

.fail img { flex: none; width: 34px; height: 34px; object-fit: contain; }

.fail b { display: block; font-size: 14px; overflow-wrap: anywhere; }

.fail li span span { color: var(--hfp-danger); }

.buttons { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }

.buttons > * { height: 48px; }

.result[data-phone='true'] .buttons { width: 100%; flex-direction: column; }

.result[data-phone='true'] .buttons > * { width: 100%; height: 52px; }

.result[data-phone='true'] .fail { flex-direction: column; align-items: stretch; }
</style>
