<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): まとめて追加の、選んだ行の気をつけるところ（キャンバス HataFeedEmojiZip* の notes / oldNew）。
名前の誤り・同じ名前・出典なし。上書きするときは、今の絵と新しい絵を並べ、今の値を残す項目を出す。
-->
<template>
<div v-if="row.image" :class="$style.notes">
	<div v-if="info.message || dup || noLicense || kept" class="hfp-rows">
		<div v-if="info.message" :class="$style.warn"><HataFeedIcon name="alertCircle" :size="16" :stroke="2.2"/><span class="hfp-grow">{{ info.message }}</span></div>
		<div v-else-if="dup" :class="$style.warn"><HataFeedIcon name="copy" :size="16" :stroke="2.2"/><span class="hfp-grow">{{ notesCopy.emojiSameNameExists }}</span></div>
		<div v-if="noLicense" :class="$style.warn"><HataFeedIcon name="license" :size="16" :stroke="2.2"/><span class="hfp-grow">{{ notesCopy.noSourceGiven }}</span></div>
		<div v-if="kept"><HataFeedIcon name="history" :size="16" :stroke="2"/><span class="hfp-grow">{{ notesCopyX.keepCurrent({ kept }) }}</span></div>
		<div v-if="info.kind === 'bad'"><button type="button" class="hfl-press hfp-chip" data-tone="line" @click="state.fix(row.key)"><HataFeedIcon name="pen" :size="13" :stroke="2.2"/><span class="hfl-ell">{{ notesCopyX.renameTo({ p: state.fixedName(row) }) }}</span></button></div>
	</div>
	<div v-if="dup && now" :class="$style.compare"><span><img :src="now" alt="" loading="lazy">{{ notesCopy.now }}</span><HataFeedIcon name="arrowRight" :size="18" :stroke="2"/><span><img v-if="row.url" :src="row.url" alt="" loading="lazy">{{ notesCopy.newImage }}</span></div>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedEmojiImportState, ImportRow } from '@/utility/use-hatafeed-emoji-import.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { customEmojisMap } from '@/custom-emojis.js';
import { IMPORT_FIELDS } from '@/utility/use-hatafeed-emoji-import.js';
import { i18n } from '@/i18n.js';
const notesCopy = i18n.ts._hata._hatafeed._importNotes;
const notesCopyX = i18n.tsx._hata._hatafeed._importNotes;

const props = defineProps<{ state: HataFeedEmojiImportState; row: ImportRow }>();

const info = computed(() => props.state.infoOf(props.row));
const dup = computed(() => props.state.isDup(props.row));
const noLicense = computed(() => props.row.act !== 'skip' && props.row.license.trim() === '');
const kept = computed(() => props.state.keptOf(props.row).map(field => IMPORT_FIELDS[field]).join('・'));
const now = computed(() => customEmojisMap.get(props.row.name)?.url ?? null);
</script>

<style module>
.notes { display: flex; flex-direction: column; gap: 12px; }

.notes > :global(.hfp-rows) { background: var(--hl-panel); }

.warn { font-weight: 700; color: var(--hfp-danger); }

.notes .warn > svg { color: var(--hfp-danger); }

.compare { padding: 12px; display: flex; align-items: center; justify-content: center; gap: 12px; border-radius: 16px; background: var(--hl-panel); font-size: 11px; color: var(--hl-muted); }

.compare > span { display: flex; flex-direction: column; align-items: center; gap: 4px; }

.compare img { max-width: 72px; height: 44px; object-fit: contain; }
</style>
