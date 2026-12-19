<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」の見本の、本物のノート（MkNote）。並べ方はタイムラインと同じ入れ物（data-streaming-notes）にする。
	hovered は、マウスを重ねたときの形（重ねたときだけ出るボタン）を見せる。見本は押せないので、重ねた形を CSS で出す
-->
<template>
<div :class="$style.root">
	<div :class="$style.notes" data-streaming-notes data-hatasaba-normal="on" :data-bubble="bubble ? 'on' : undefined">
		<div :class="[$style.note, hovered && $style.hovered]">
			<MkNote :note="sample" :mock="true"/>
			<i v-if="hovered" class="ti ti-pointer" :class="$style.pointer" aria-hidden="true"></i>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { sampleNote } from '../scenes/sample-notes.js';
import type { SampleNoteId } from '../scenes/sample-notes.js';
import MkNote from '@/components/MkNote.vue';
// 吹き出しの見た目（data-bubble）は、この部品の CSS にある
import '@/components/MkStreamingNotesTimeline.vue';

const props = defineProps<{
	on: boolean;
	note: SampleNoteId;
	bubble?: boolean;
	hovered?: boolean;
}>();

const sample = sampleNote(props.note, Date.now());
</script>

<style lang="scss" module>
.root {
	width: 360px;
	border-radius: 16px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	overflow: clip;
	zoom: var(--help-zoom);
}

.notes {
	container-type: inline-size;
}

.note {
	position: relative;
	background: var(--MI-notes-surface, var(--MI_THEME-panel));
}

// 重ねたときだけ出るボタン（MkNote の showActionsOnlyHover）を、重ねた形で見せる
.hovered footer {
	visibility: visible !important;
}

.pointer {
	position: absolute;
	top: 46px;
	right: 34px;
	color: var(--MI_THEME-fg);
	font-size: 22px;
	filter: drop-shadow(0 1px 1px var(--MI_THEME-bg));
	pointer-events: none;
}
</style>
