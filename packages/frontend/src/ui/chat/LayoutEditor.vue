<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div v-if="layoutError" role="alert" :class="$style.error">
		{{ layoutError }}
		<button type="button" class="_button" @click="ensureWorkspace(true)">{{ i18n.ts.retry }}</button>
	</div>
	<MkLoading v-if="!workspace && !layoutError"/>
	<template v-if="workspace">
		<section v-for="key in sections" :key="key" :aria-label="key === 'menu' ? copy.features : copy[key]" :data-settings-search-id="'settings.control.ui-c.' + key">
			<div :class="$style.heading">
				<h3 tabindex="-1">{{ key === 'menu' ? copy.features : copy[key] }}</h3>
				<span v-if="key === 'threads' && (threadsOnly || workspace.threads.length >= maxThreads)">{{ workspace.threads.length }} / {{ maxThreads }}</span>
				<button v-if="key === 'timelines'" type="button" class="_button" :class="$style.action" :aria-label="copy.addTimeline" @click="addTimeline"><i class="ti ti-plus"></i></button>
			</div>
			<p v-if="key === 'threads' && !workspace.threads.length" :class="$style.hint">{{ copy.emptyThreads }}</p>
			<draggable :modelValue="editable[key]" itemKey="id" handle=".chat-reorder" :animation="motion ? 180 : 0" :disabled="layoutSaving" @update:modelValue="reorder(key, $event)">
				<template #item="{ element: item, index }">
					<div :class="$style.row" :data-hidden="!item.visible" :data-item="item.id">
						<button type="button" class="_button chat-reorder" :class="$style.drag" :aria-label="copy.reorder + ' ' + label(item, key)" aria-keyshortcuts="ArrowUp ArrowDown" @keydown.up.prevent="move(key, index, -1)" @keydown.down.prevent="move(key, index, 1)"><i class="ti ti-grip-vertical"></i></button>
						<i :class="icon(item, key)" aria-hidden="true"></i>
						<span :class="[$style.name, item.id === 'hatabo' && $style.brand]">{{ label(item, key) }}</span>
						<button v-if="key === 'threads' || item.id.includes(':')" type="button" class="_button" :class="$style.action" :aria-label="i18n.ts.rename + ' ' + label(item, key)" @click="renameItem(key, item)"><i class="ti ti-pencil"></i></button>
						<button v-if="key === 'threads' || (key === 'timelines' && item.id.includes(':'))" type="button" class="_button" :class="$style.action" :aria-label="i18n.ts.delete + ' ' + label(item, key)" @click="remove(key, item, $event)"><i class="ti ti-trash"></i></button>
						<MkSwitch :modelValue="item.visible" :ariaLabel="i18n.ts.show + ' ' + label(item, key)" compact flat noBody @update:modelValue="set(key, item, { visible: $event })"/>
					</div>
				</template>
			</draggable>
		</section>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted } from 'vue';
import draggable from 'vuedraggable';
import { addTimeline, removeItem, renameItem } from './items.js';
import { maxThreads } from './layout-model.js';
import type { ChatItem, Section } from './layout-model.js';
import { allowedMenu, allowedTimeline, workspace, editWorkspace, ensureWorkspace, layoutError, layoutSaving, motion, label, icon, updateItem } from './workspace.js';
import MkSwitch from '@/components/MkSwitch.vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{ threadsOnly?: boolean }>();
const sections = computed<Section[]>(() => props.threadsOnly ? ['threads'] : ['timelines', 'menu', 'threads']);
const copy = i18n.ts._hata._uiC;
const editable = computed(() => ({
	menu: workspace.value?.menu.filter(item => item.id !== 'hatabo' || allowedMenu(item)) ?? [],
	timelines: workspace.value?.timelines.filter(allowedTimeline) ?? [],
	threads: workspace.value?.threads ?? [],
}));

onMounted(() => ensureWorkspace());

async function remove(section: Section, item: ChatItem, event: MouseEvent) {
	const trigger = event.currentTarget as HTMLButtonElement;
	const row = trigger.closest('[data-item]');
	const adjacent = row?.nextElementSibling ?? row?.previousElementSibling;
	const heading = trigger.closest('section')?.querySelector('h3');
	await removeItem(section, item);
	await nextTick();
	if (window.document.activeElement !== window.document.body) return;
	// 削除後に次の削除を誤って確定しないよう、隣の行の先頭か空になった一覧の見出しへ。
	const target = trigger.isConnected ? trigger : adjacent?.querySelector<HTMLElement>('.chat-reorder') ?? heading;
	target?.focus();
}

function set(section: Section, item: ChatItem, change: Partial<ChatItem>) {
	void updateItem(section, item.id, change).catch(() => {});
}

function reorder(section: Section, items: ChatItem[]) {
	const ids = items.map(t => t.id);
	void editWorkspace(next => {
		// 権限のないタイムラインは保存済みの位置と表示設定を保つ。
		const originals = new Map(next[section].map(item => [item.id, item]));
		const moved = ids.map(id => originals.get(id));
		if (moved.some(item => !item || section === 'timelines' && !allowedTimeline(item))) return;
		const changing = new Set(ids);
		let i = 0;
		next[section] = next[section].map(item => changing.has(item.id) ? moved[i++]! : item);
	}).catch(() => {});
}

function move(section: Section, index: number, offset: number) {
	const rows = editable.value[section].slice();
	if (!rows[index + offset]) return;
	rows.splice(index + offset, 0, ...rows.splice(index, 1));
	reorder(section, rows);
}
</script>

<style lang="scss" module>
.root { display: grid; gap: 20px; min-width: 0; }
.heading, .row { display: flex; align-items: center; gap: 5px; }
.heading { justify-content: space-between; min-height: 38px; }
.heading h3 { font-size: 1em; margin: 0; }
.row {
	min-height: 46px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	&[data-hidden=true] .name { opacity: .5; }
}
.action, .drag {
	display: grid;
	place-items: center;
	min-width: 32px;
	min-height: 36px;
	border-radius: 9px;
	font-size: 16px;
	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}
.drag { cursor: grab; touch-action: none; opacity: .55; }
.brand { font-family: 'Righteous', system-ui, sans-serif; font-weight: 400; }
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-inline-start: 4px; }
.hint { color: var(--MI_THEME-fgTransparentWeak); margin: 6px 0; font-size: .93em; }
.error { color: var(--MI_THEME-error); }
.error button { text-decoration: underline; }
</style>
