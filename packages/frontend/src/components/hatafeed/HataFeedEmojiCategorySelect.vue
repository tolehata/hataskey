<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルのカテゴリの選択欄。今のカテゴリから選ぶか、新しい名前を書く。表の中でも使う（cell）。
-->
<template>
<span v-if="writing" class="hfp-name" :class="$style.write"><input ref="input" :value="modelValue" type="text" maxlength="128" :aria-label="catCopy.newCategoryName2" :placeholder="catCopy.newCategory" @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" @keydown.esc.stop="stopWriting"><button type="button" class="hfl-press" :class="$style.close" :aria-label="catCopy.chooseFromCurrentCategories" :title="catCopy.chooseFromCurrentCategories" @click="stopWriting"><HataFeedIcon name="x" :size="14" :stroke="2.2"/></button></span>
<span v-else :class="cell ? 'hfp-cell-select' : 'hfp-select'"><select :value="modelValue" :aria-label="label" :data-changed="changed || undefined" @change="onSelect"><option v-if="keep" value="*">{{ catCopy.keepAs }}</option><option value="">{{ catCopy.noCategory }}</option><option v-for="item in options" :key="item" :value="item">{{ item }}</option><option :value="NEW_CATEGORY">{{ catCopy.newCategoryOption }}</option></select><HataFeedIcon name="chevronDown" :size="cell ? 13 : 14" :stroke="2"/></span>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const catCopy = i18n.ts._hata._hatafeed._categorySelect;

/** 選択肢の値が本物のカテゴリの名前と重ならないようにする */
const NEW_CATEGORY = '__hatafeed_new_category__';

const props = withDefaults(defineProps<{
	modelValue: string;
	categories: readonly string[];
	label?: string;
	/** 「そのまま」を選べる（まとめて編集） */
	keep?: boolean;
	cell?: boolean;
	changed?: boolean;
}>(), { label: () => i18n.ts._hata._hatafeed._categorySelect.category, keep: false, cell: false, changed: false });
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const writing = ref(false);
const input = ref<HTMLInputElement>();
const options = computed(() => props.modelValue !== '' && props.modelValue !== '*' && !props.categories.includes(props.modelValue) ? [...props.categories, props.modelValue] : props.categories);

async function onSelect(event: Event): Promise<void> {
	const value = (event.target as HTMLSelectElement).value;
	if (value !== NEW_CATEGORY) { emit('update:modelValue', value); return; }
	writing.value = true;
	emit('update:modelValue', '');
	await nextTick();
	input.value?.focus();
}

function stopWriting(): void { writing.value = false; }
</script>

<style module>
.write { height: 42px; }

.close { flex: none; width: 30px; height: 30px; margin-right: -6px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.close:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 1px; }
</style>
