<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): まとめて追加の表の「取り込み」の列（キャンバス HataFeedEmojiZip* の actCell）。
取り込み中は状態、使えない名前は直すボタン、同じ名前は 上書きする／取り込まない、ほかは 新規／取り込まない。
-->
<template>
<span v-if="running || !row.image" class="hfp-chip" :data-tone="tone"><span :class="runState === 'run' ? 'hfp-spin' : $style.mark"><HataFeedIcon :name="icon" :size="13" :stroke="2.4"/></span>{{ label }}</span>
<span v-else-if="state.isDup(row)" class="hfp-cell-select hfp-act" :data-tone="info.tone"><select :value="row.act" :aria-label="actCopy.whatDoEmojiSame" @change="state.setAct(row.key, ($event.target as HTMLSelectElement).value as ImportAct)"><option v-if="row.act === 'add'" value="add" disabled>{{ actCopy.chooseOne }}</option><option value="over">{{ actCopy.overwrite }}</option><option value="skip">{{ actCopy.skip }}</option></select><HataFeedIcon name="chevronDown" :size="12" :stroke="2.2"/></span>
<button v-else-if="info.kind === 'bad'" type="button" class="hfl-press hfp-chip" data-tone="bad" :title="info.message" @click.stop="state.fix(row.key)"><HataFeedIcon name="pen" :size="13" :stroke="2.2"/><span class="hfl-ell">{{ actCopyX.renameTo({ p: state.fixedName(row) }) }}</span></button>
<span v-else class="hfp-cell-select hfp-act" :data-tone="info.tone"><select :value="row.act" :aria-label="actCopy.importNot" @change="state.setAct(row.key, ($event.target as HTMLSelectElement).value as ImportAct)"><option value="add">{{ actCopy.new }}</option><option value="skip">{{ actCopy.skip }}</option></select><HataFeedIcon name="chevronDown" :size="12" :stroke="2.2"/></span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedEmojiImportState, ImportAct, ImportRow, ImportState } from '@/utility/use-hatafeed-emoji-import.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const actCopy = i18n.ts._hata._hatafeed._importAct;
const actCopyX = i18n.tsx._hata._hatafeed._importAct;

const props = defineProps<{ state: HataFeedEmojiImportState; row: ImportRow }>();

const running = computed(() => props.state.phase === 'run');
const runState = computed<ImportState | null>(() => props.row.key in props.state.states ? props.state.states[props.row.key] : null);
const info = computed(() => props.state.infoOf(props.row));
const tone = computed(() => !running.value || runState.value == null ? 'off' : runState.value === 'done' ? 'accent' : runState.value === 'fail' ? 'bad' : runState.value === 'run' ? 'line' : 'off');
const icon = computed<HataFeedIconName>(() => !running.value || runState.value == null ? 'ban' : runState.value === 'done' ? 'check' : runState.value === 'fail' ? 'alertCircle' : runState.value === 'run' ? 'spin' : 'clock');
const label = computed(() => !running.value || runState.value == null ? props.row.image ? actCopy.skip : info.value.label : runState.value === 'done' ? actCopy.added : runState.value === 'fail' ? actCopy.failed : runState.value === 'run' ? actCopy.importing : actCopy.waiting);
</script>

<style module>
.mark { display: flex; }
</style>
