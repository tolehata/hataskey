<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ノートの見本。並べ方は、今の UI のタイムライン（MkStreamingNotesTimeline）に合わせる -->
<template>
<div :class="[$style.root, large && $style.large]">
	<div
		:class="[$style.notes, gap ? $style.apart : $style.joined]"
		data-streaming-notes
		:data-deck-ui="ui === 'deck' ? 'on' : undefined"
		:data-hatasaba-spacer="deckMode ? 'on' : undefined"
		:data-hatasaba-normal="ui === 'simple' && !deckMode ? 'on' : undefined"
		:data-bubble="bubble ? 'on' : undefined"
		:data-spacing="spacing"
		:data-classic-spacing="classicSpacing ? 'on' : undefined"
	>
		<div v-for="(note, i) in notes" :key="note.id" :class="$style.note" :data-arrival="i === 0 ? arrival : undefined">
			<MkNote :note="note" :mock="true"/>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { inject } from 'vue';
import { sceneFrameKey } from './frame.js';
import { sampleNote } from './sample-notes.js';
import type { SampleNoteId } from './sample-notes.js';
import MkNote from '@/components/MkNote.vue';
// 吹き出しと間隔の見た目（data-bubble など）は、この部品の CSS にある
import '@/components/MkStreamingNotesTimeline.vue';
import { miLocalStorage } from '@/local-storage.js';
import { prefer } from '@/preferences.js';

const props = defineProps<{
	samples: SampleNoteId[];
	/** 1 枚だけを大きく見せる */
	large?: boolean;
	/** 一番上のノートを、新しく届いたときの動きで見せる */
	arriving?: boolean;
	/** 何日前のノートにするか */
	daysAgo?: number;
}>();

const frame = inject(sceneFrameKey)!;
const now = frame.openedAt - (props.daysAgo ?? 0) * 86400_000;
const notes = props.samples.map(id => sampleNote(id, now));

// 設定が変わるたびに作り直されるので、どの値も作ったときに 1 度だけ読む
const ui = miLocalStorage.getItem('ui');
const deckMode = ui === 'simple' && prefer.s['simpleUi.deckMode'];
const gap = prefer.s.showGapBetweenNotesInTimeline;
const bubble = ui !== 'deck' && ui !== 'default' && !(deckMode && prefer.s['simpleUi.disableBubbleInHatasabaDeck']);
const classicSpacing = ui === 'simple' || ui === 'default' || prefer.s['simpleUi.classicNoteSpacing'];
const noteSpacing = prefer.s['simpleUi.noteSpacing'];
const spacing = ui === 'deck' ? 'wide' : ui === 'simple' && !deckMode && noteSpacing === 'compact' ? 'moderate' : noteSpacing;

const arrivals = ['top', 'left', 'right'];
let arrival: string | undefined;
if (props.arriving) {
	// 動かすのは、ページを開いたときと、現れ方を変えたときだけ。ほかの設定を変えて作り直しても動かさない
	const direction = prefer.s.timelineAnimationDirection;
	if (direction !== frame.arrival) arrival = direction === 'random' ? arrivals[Math.floor(Math.random() * arrivals.length)] : direction;
	frame.whenShown(() => {
		frame.arrival = direction;
	});
}
</script>

<style lang="scss" module>
// 半透明のカード（グラス UI）もあるので、タイムラインと同じく、テーマの地の上に置く
.root {
	align-self: start;
	width: 480px;
	margin-top: 22px;
	border-radius: 20px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	overflow: clip;
	zoom: calc(.72 * var(--st-zoom, 1));
}

.large {
	align-self: center;
	width: 440px;
	margin-top: 0;
	zoom: calc(1.04 * var(--st-zoom, 1));
}

.notes {
	container-type: inline-size;
}

.note {
	background: var(--MI-notes-surface, var(--MI_THEME-panel));

	// 見本が見えてから動かす。動きは、タイムラインに新しいノートが届いたときと同じ
	[data-shown] &[data-arrival] {
		animation: arrive .7s cubic-bezier(.23, 1, .32, 1) .25s backwards;
	}

	&[data-arrival='top'] {
		--st-arrive: 0 -64px;
	}

	&[data-arrival='left'] {
		--st-arrive: -64px 0;
	}

	&[data-arrival='right'] {
		--st-arrive: 64px 0;
	}
}

.apart {
	display: flex;
	flex-direction: column;
	gap: var(--MI-margin);

	> .note {
		border-radius: var(--MI-radius);
	}
}

.joined > .note {
	border-bottom: solid .5px var(--MI_THEME-divider);
}

@keyframes arrive {
	from {
		opacity: 0;
		translate: var(--st-arrive);
	}
}
</style>
