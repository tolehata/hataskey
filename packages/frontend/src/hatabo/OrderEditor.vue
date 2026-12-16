<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.editor">
	<draggable v-model="items" itemKey="id" handle=".hatabo-grip" :animation="motion ? 180 : 0" :disabled="busy">
		<template #item="{ element, index }">
			<div :class="$style.row">
				<button type="button" class="_button hatabo-grip" :class="$style.handle" :aria-label="copy.reorder + ' ' + element.label"
					aria-keyshortcuts="ArrowUp ArrowDown" :disabled="busy" @keydown.up.prevent="move(index, -1)" @keydown.down.prevent="move(index, 1)">
					<GripVertical :size="18"/>
				</button>
				<i :class="element.icon" aria-hidden="true"></i>
				<span>{{ element.label }}</span>
			</div>
		</template>
	</draggable>
	<div :class="$style.footer">
		<button type="button" class="_button" :disabled="busy || !changed" @click="items = [...draft.items]">{{ i18n.ts.reset }}</button>
		<button type="button" class="_button" :disabled="busy || !changed" @click="emit('apply', draft, items)">{{ i18n.ts.apply }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import { GripVertical } from '@lucide/vue';
import draggable from 'vuedraggable';
import { i18n } from '@/i18n.js';
import { motion } from '@/ui/chat/workspace.js';
import type { OrderDraft } from './types.js';

const copy = i18n.ts._hata._uiC;
const props = defineProps<{ draft: OrderDraft; busy?: boolean }>();
const emit = defineEmits<{ apply: [order: OrderDraft, items: OrderDraft['items']] }>();
const items = ref([...props.draft.items]);
const changed = computed(() => items.value.some((item, i) => props.draft.items[i]?.id !== item.id));

function move(index: number, by: number) {
	if (props.busy || index + by < 0 || index + by >= items.value.length) return;
	items.value.splice(index + by, 0, ...items.value.splice(index, 1));
}
</script>

<style lang="scss" module>
.editor { border-radius: 19px; background: var(--hl-panel); border: 1px solid var(--hl-line); padding: 7px; max-width: 440px; }
.row { display: flex; align-items: center; gap: 9px; min-height: 44px; font-size: 14px; border-radius: 13px; }
.row:hover, .row:focus-within { background: var(--hl-panel2); }
.row:global(.sortable-ghost) { opacity: .45; }
.row span { overflow-wrap: anywhere; }
.handle { cursor: grab; touch-action: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; flex: none; color: var(--hl-sub); }
.footer { display: flex; gap: 6px; justify-content: end; padding: 10px 4px 4px; border-top: 1px solid var(--hl-line); }
.footer button { padding: 8px 16px; border-radius: 20px; min-height: 38px; font-size: 13px; }
.footer button:last-child { background: var(--hl-accent-fill); color: var(--hl-on-accent); }
.footer button:disabled { opacity: .45; }
</style>
