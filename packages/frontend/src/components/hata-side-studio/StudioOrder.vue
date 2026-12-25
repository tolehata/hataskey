<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の並び順の一覧。矢印で 1 つずつ動かし、握りからはプレビューへも動かせる -->
<template>
<div class="hst-cardhead"><h2><span class="hst-mark"><i class="ti ti-arrows-sort"></i></span>{{ copy.order }}<span class="hst-count">{{ studio.counts.value.items }}</span></h2></div>
<div v-if="dragging" class="hst-trash" data-studio-trash :data-on="drag.target.value?.remove || undefined"><i class="ti ti-trash-x"></i>{{ copy.dropHereToDelete }}</div>
<div ref="list" class="hst-list hst-scroll" role="list" :aria-label="copy.order">
	<template v-for="entry in entries" :key="entry.key">
		<div v-if="entry.gap" class="hst-gap" :data-studio-gap="entry.containerId" :data-index="entry.index" :data-child="entry.child || undefined" :data-off="!drag.canDropInto(entry.containerId) || undefined" :data-on="isAimed(entry.key) || undefined"><i class="ti ti-plus"></i>{{ copy.insertHere }}</div>
		<div v-else class="hst-row" role="listitem" :data-row="entry.node.id" :data-group="entry.node.type === 'group' || undefined" :data-child="entry.child || undefined" :data-selected="studio.selectedId.value === entry.node.id || undefined" :data-moving="dragging?.id === entry.node.id || undefined">
			<button type="button" class="_button hst-rowmain" :aria-current="studio.selectedId.value === entry.node.id || undefined" @click="choose(entry.node.id)"><StudioIcon :icon="studioNodeIcon(entry.node)" :menuId="entry.node.type === 'button' ? entry.node.menuId : undefined"/><span>{{ studioNodeName(entry.node) }}</span></button>
			<span class="hst-rowtools">
				<button type="button" class="_button" :disabled="entry.first" :aria-label="copyx.moveItemUp({ item: studioNodeName(entry.node) })" @click="studio.stepNode(entry.node.id, -1)"><i class="ti ti-arrow-up"></i></button>
				<button type="button" class="_button" :disabled="entry.last" :aria-label="copyx.moveItemDown({ item: studioNodeName(entry.node) })" @click="studio.stepNode(entry.node.id, 1)"><i class="ti ti-arrow-down"></i></button>
				<span v-if="!studio.phone.value" class="hst-grip" :title="entry.node.type === 'group' ? copy.moveGroup : copy.moveItem" @pointerdown.prevent="drag.grab($event, entry.node.id, 'list')"><i class="ti ti-grip-vertical"></i></span>
			</span>
		</div>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, watch } from 'vue';
import StudioIcon from './StudioIcon.vue';
import { studioNodeIcon, studioNodeName, useStudio } from './studio.js';
import { studioGapKey } from './studio-drag.js';
import type { HataSideNode } from '@/utility/hata-side-studio.js';
import { i18n } from '@/i18n.js';

type Entry = { key: string } & (
	| { gap: true; containerId: string; index: number; child: boolean }
	| { gap: false; node: HataSideNode; child: boolean; first: boolean; last: boolean }
);

const copy = i18n.ts._hata._hataSideStudio._main;
const copyx = i18n.tsx._hata._hataSideStudio._main;
const studio = useStudio();
const { drag } = studio;
const dragging = computed(() => drag.dragging.value);
const list = ref<HTMLElement | null>(null);

const entries = computed(() => {
	const rows: Entry[] = [];
	const gaps = dragging.value != null;

	function add(nodes: readonly HataSideNode[], containerId: string, child: boolean) {
		nodes.forEach((node, index) => {
			if (gaps) rows.push({ key: studioGapKey(containerId, index), gap: true, containerId, index, child });
			rows.push({ key: node.id, gap: false, node, child, first: index === 0, last: index === nodes.length - 1 });
			// グループは外側にしか置けないので、動かしている間は中の行をたたむ
			if (node.type === 'group' && !drag.movingGroup.value) add(node.children, node.id, true);
		});
		if (gaps) rows.push({ key: studioGapKey(containerId, nodes.length), gap: true, containerId, index: nodes.length, child });
	}

	add(drag.shown.value, studio.editMode.value === 'collapsed' ? 'collapsed' : 'root', false);
	return rows;
});

function isAimed(key: string): boolean {
	const target = drag.target.value;
	return target != null && !target.remove && target.gap === key;
}

function choose(id: string) {
	studio.selectNode(id);
	drag.reveal(id);
}

/** 選んだ行・動かしている行を、一覧の中だけを動かして見せる */
async function follow() {
	await nextTick();
	const id = dragging.value?.id ?? studio.selectedId.value;
	const area = list.value;
	const row = id == null || !area ? null : [...area.querySelectorAll<HTMLElement>('[data-row]')].find(element => element.dataset.row === id);
	if (!row || !area) return;
	const outer = area.getBoundingClientRect();
	const inner = row.getBoundingClientRect();
	if (inner.top < outer.top) area.scrollTop += inner.top - outer.top - 8;
	else if (inner.bottom > outer.bottom) area.scrollTop += inner.bottom - outer.bottom + 8;
}

watch(studio.selectedId, follow, { immediate: true });
watch(drag.spot, () => { if (dragging.value?.origin === 'preview' && drag.over.value) void follow(); });
</script>
