<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- Misskey UI のサイドメニュー。以前の画面（pages/settings/navbar.vue）と違い、変えるたびに保存する -->
<template>
<div ref="rootEl" class="_gaps_m">
	<Sortable
		v-if="items.length > 0"
		tag="ul"
		:modelValue="items"
		itemKey="id"
		handle="[data-grip]"
		:ghostClass="$style.ghost"
		:animation="150"
		:class="$style.list"
		:aria-label="def.label"
		@update:modelValue="save"
	>
		<template #item="{ element, index }: { element: Item, index: number }">
			<li :class="$style.item" :data-menu-id="element.id">
				<button
					type="button"
					class="_button"
					:class="$style.grip"
					:aria-label="i18n.tsx._hata._settingsHub._order.grip({ name: nameOf(element.type), n: String(index + 1) })"
					aria-keyshortcuts="ArrowUp ArrowDown"
					:title="i18n.ts.rearrange"
					data-grip
					@keydown="onKeydown($event, index)"
				><i class="ti ti-menu" aria-hidden="true"></i></button>
				<HataAppNavIcon v-if="hataAppForMenuIcon(element.type)" :app="hataAppForMenuIcon(element.type)!" :size="22" :monochrome="store.r.darkMode.value"/>
				<i v-else class="ti-fw" :class="navbarItemDef[element.type]?.icon ?? 'ti ti-line-dashed'" aria-hidden="true"></i>
				<span :class="$style.name" aria-hidden="true">{{ nameOf(element.type) }}</span>
				<button
					type="button"
					class="_button"
					:class="$style.remove"
					:aria-label="i18n.tsx._hata._settingsHub._words.remove({ word: nameOf(element.type) })"
					:title="i18n.ts.delete"
					data-remove
					@click="remove(index)"
				><i class="ti ti-x" aria-hidden="true"></i></button>
			</li>
		</template>
	</Sortable>
	<MkResult v-else type="empty"/>
	<div class="_buttonsCenter">
		<MkButton primary rounded @click="add"><i class="ti ti-plus"></i> {{ i18n.ts.addItem }}</MkButton>
		<MkButton rounded @click="changer.reset(def)"><i class="ti ti-refresh"></i> {{ i18n.ts.resetToDefaultValue }}</MkButton>
	</div>
	<p role="status" :class="$style.status">{{ status }}</p>
</div>
</template>

<script lang="ts" setup>
import { inject, nextTick, ref, useTemplateRef, watch } from 'vue';
import Sortable from 'vuedraggable';
import HataAppNavIcon from '@/components/HataAppNavIcon.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { navbarItemDef } from '@/navbar.js';
import * as os from '@/os.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { store } from '@/store.js';
import { hataAppForMenuIcon } from '@/utility/hata-app-brand.js';
import { normalizeHatagoesMenu } from '@/utility/hatagoes-sidebar.js';

/** 分割線は何本でも置けるので、type のほかに id を付ける */
type Item = { id: number; type: string };

const STEPS: Readonly<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1 };

const changer = inject(settingChangerKey)!;
const rootEl = useTemplateRef('rootEl');
const def = settingDefs.get('navMenu')!;
const items = ref<Item[]>([]);
const status = ref('');
let lastId = 0;

// 廃止した項目（グループなど）が保存に残っていても並べない。実際のメニュー（ui/_common_/navbar.vue）と同じ条件
watch(() => normalizeHatagoesMenu(changer.valueOf(def)).filter(type => type === '-' || type in navbarItemDef), types => {
	// 自分で変えた並びは、もうこの形になっている
	if (types.length === items.value.length && types.every((type, i) => type === items.value[i].type)) return;
	items.value = types.map(type => ({ id: lastId++, type }));
}, { immediate: true });

function nameOf(type: string): string {
	return navbarItemDef[type]?.title ?? (type === '-' ? i18n.ts.divider : type);
}

function save(next: Item[]): void {
	items.value = next;
	void changer.change(def, next.map(item => item.type));
}

async function focusOn(id: number | undefined, part: 'grip' | 'remove'): Promise<void> {
	await nextTick();
	rootEl.value?.querySelector<HTMLElement>(`[data-menu-id="${id}"] [data-${part}]`)?.focus();
}

function onKeydown(ev: KeyboardEvent, index: number): void {
	const step = STEPS[ev.key];
	if (step == null || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	ev.preventDefault();
	if (items.value[index + step] == null) return;
	const next = [...items.value];
	const [moved] = next.splice(index, 1);
	next.splice(index + step, 0, moved);
	save(next);
	status.value = i18n.tsx._hata._settingsHub._order.moved({ name: nameOf(moved.type), n: String(index + step + 1) });
	void focusOn(moved.id, 'grip');
}

function remove(index: number): void {
	save(items.value.filter((_, i) => i !== index));
	// 押したボタンは消える
	void focusOn(items.value[Math.min(index, items.value.length - 1)]?.id, 'remove');
}

function add(ev: MouseEvent): void {
	// 外部通知は、連携している間、通知の次に自動で出る
	const rest = Object.keys(navbarItemDef).filter(type => type !== 'externalNotifications' && !items.value.some(item => item.type === type));
	void os.popupMenu([...rest, '-'].map(type => ({
		text: nameOf(type),
		icon: navbarItemDef[type]?.icon ?? 'ti ti-line-dashed',
		action: () => save([...items.value, { id: lastId++, type }]),
	})), ev.currentTarget ?? ev.target);
}
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.list {
	margin: 0;
	padding: 0;
	border-radius: 14px;
	background: var(--MI_THEME-panel);
	list-style: none;
	overflow: clip;
}

.item {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 46px;

	& + & {
		border-top: 1px solid var(--MI_THEME-divider);
	}
}

.ghost {
	opacity: .45;
}

.grip,
.remove {
	flex: none;
	width: 44px;
	height: 44px;
	color: var(--MI_THEME-fgMuted);

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: -4px;
		border-radius: 12px;
	}
}

.grip {
	cursor: grab;
	touch-action: none;
}

.name {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}

.status {
	@include hub.unseen;

	margin: 0;
}
</style>
