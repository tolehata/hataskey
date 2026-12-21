<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- タイムラインと、表示するノートの絞り込み -->
<template>
<div :class="$style.root" :data-bambu="sky ? 'on' : undefined">
	<HataBambuSky v-if="sky" :class="$style.sky" :time="sky"/>
	<NoteScene v-if="samples.length > 0" :samples="samples"/>
	<ul :class="$style.filters">
		<li v-for="{ key, label, icon, def } in filters" :key="key" :class="$style.filter" :data-on="def.store?.get() === true">
			<i :class="icon" aria-hidden="true"></i><span :class="$style.name">{{ label ?? def.label }}</span><span :class="$style.mark"></span>
		</li>
	</ul>
</div>
</template>

<script lang="ts" setup>
import { computed, provide, ref } from 'vue';
import NoteScene from './NoteScene.vue';
import { useSampleValue } from './use-sample-value.js';
import type { SampleNoteId } from './sample-notes.js';
import HataBambuSky from '@/components/HataBambuSky.vue';
import { activeBambuSky } from '@/theme/bambu-theme.js';
import { currentUiId } from '@/settings/current-ui.js';
import { pageOf, shownItems } from '@/settings/catalog.js';

const sampleValue = useSampleValue();
const sky = computed(() => currentUiId() === 'simple' ? activeBambuSky(sampleValue('glassTheme')) : null);

const FILTERS = new Set(['fRenote', 'fReply', 'fNsfw', 'fFiles', 'fCats']);

const rows = pageOf('timeline/timeline')!.groups.flatMap(group => group.rows);
const filters = shownItems(rows.flatMap(row => row.as === 'tiles' ? row.items : []).filter(item => FILTERS.has(item.key)));
const valueOf = (key: string) => filters.find(item => item.key === key)?.def.store?.get();

// センシティブなファイル付きのノートは、タイムラインでは、隠したことだけを出す（MkNote）
provide('inTimeline', true);
provide('tl_withSensitive', ref(valueOf('fNsfw') !== false));

/** 絞り込みに合うノートだけを並べる。キャットは、リノートした「はた次郎」だけ */
const samples = (['renote', 'lunch', 'long', 'image'] satisfies SampleNoteId[]).filter(id =>
	(id !== 'renote' || valueOf('fRenote') !== false)
	&& (id === 'image') === (valueOf('fFiles') === true)
	&& (id === 'renote' || valueOf('fCats') !== true));
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 16px;
	height: 100%;
}

.root[data-bambu] {
	position: relative;
	isolation: isolate;
	overflow: hidden;
	border-radius: 18px;
}

.sky {
	z-index: -1;
	opacity: .63;
}

.filters {
	flex: none;
	display: grid;
	max-width: 184px;
	gap: 2px;
	margin: 0;
	padding: 8px 0;
	border-radius: 16px;
	background: var(--hl-panel);
	list-style: none;
	zoom: calc(.9 * var(--st-zoom, 1));
}

.filter {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 12px;
	font-size: 12px;
	font-weight: 700;
	line-height: 1.35;

	> i {
		color: var(--hl-sub);
		font-size: 16px;
	}

	&[data-on='true'] > i {
		color: var(--st-color);
	}
}

.name {
	flex: 1;
	min-width: 0;
}

.mark {
	flex: none;
	width: 26px;
	height: 16px;
	border-radius: 8px;
	background: var(--hl-line2);

	&::after {
		content: '';
		display: block;
		width: 10px;
		height: 10px;
		margin: 3px;
		border-radius: 50%;
		background: var(--hl-panel);
	}

	[data-on='true'] > & {
		background: var(--st-color);

		&::after {
			margin-left: 13px;
		}
	}
}

// 並べて置けない幅では、ノートだけにする
@container st-scene (width < 430px) {
	.filters {
		display: none;
	}
}
</style>
