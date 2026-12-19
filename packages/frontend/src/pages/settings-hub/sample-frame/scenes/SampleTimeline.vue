<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- テーマの見本：タイムライン。ノートは見本のデータ（mock）で、押しても何も送らない -->
<template>
<div :class="$style.root" :data-device="device">
	<div :class="$style.column">
		<div v-for="note in notes" :key="note.id" :class="$style.note" data-sample-note>
			<MkNote :note="note" :mock="true"/>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { provide, ref } from 'vue';
import { sampleNote } from '../../scenes/sample-notes.js';
import type { SampleNoteId } from '../../scenes/sample-notes.js';
import type { SampleDevice } from './index.js';
import MkNote from '@/components/MkNote.vue';

defineProps<{ device: SampleDevice }>();

provide('inTimeline', true);
provide('tl_withSensitive', ref(true));
provide('forceNoteRealtimeCapture', false);

const now = Date.now();
const notes = (['renote', 'lunch', 'long', 'image'] satisfies SampleNoteId[]).map(id => sampleNote(id, now));
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	min-height: 100vh;
	padding: 16px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
}

.column {
	max-width: 600px;
	margin: 0 auto;
	overflow: clip;
	border-radius: 16px;
	background: var(--MI_THEME-panel);
}

.root[data-device="phone"] {
	padding: 0;

	.column {
		border-radius: 0;
	}
}

.note + .note {
	border-top: solid 0.5px var(--MI_THEME-divider);
}
</style>
