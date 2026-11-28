<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): まとめて追加の表の「列をまとめて設定」（キャンバス HataFeedEmojiZip* の popBody）。
入れる値と、範囲（表示中／空のところ／選択）を選んで入れる。
-->
<template>
<h3><HataFeedIcon :name="IMPORT_COLUMNS[column].icon" :size="17" :stroke="2"/><span>{{ IMPORT_COLUMNS[column].label }}をまとめて設定</span></h3>
<HataFeedEmojiCategorySelect v-if="column === 'category'" v-model="text" :categories="categories"/>
<template v-else-if="column === 'tags' || column === 'license'">
	<div v-if="column === 'tags'" role="group" aria-label="タグの変え方" class="hfp-seg"><button type="button" :aria-pressed="mode === 'add'" @click="mode = 'add'">追加</button><button type="button" :aria-pressed="mode === 'set'" @click="mode = 'set'">置き換え</button></div>
	<input ref="input" v-model="text" class="hfp-in" type="text" maxlength="1024" :aria-label="IMPORT_COLUMNS[column].label" :placeholder="column === 'tags' ? 'スペースで区切る' : '例：自分で描いたもの・自由に使えます'" @keydown.enter.prevent="apply">
</template>
<div v-else role="group" :aria-label="IMPORT_COLUMNS[column].label" class="hfp-seg"><button type="button" :aria-pressed="on" @click="on = true">オン</button><button type="button" :aria-pressed="!on" @click="on = false">オフ</button></div>
<div role="group" aria-label="設定する範囲" class="hfp-seg"><button v-for="item in scopes" :key="item.id" type="button" :aria-pressed="scope === item.id" @click="scope = item.id">{{ item.label }}</button></div>
<div :class="$style.buttons"><button type="button" class="hfl-press hfp-sec" @click="emit('close')">やめる</button><button type="button" class="hfl-press hfp-pri" :class="$style.apply" :disabled="!ready" @click="apply"><HataFeedIcon name="fill" :size="17" :stroke="2.2"/>{{ count }}件に設定</button></div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedEmojiImportState, ImportColumn, ImportScope } from '@/utility/use-hatafeed-emoji-import.js';
import HataFeedEmojiCategorySelect from '@/components/hatafeed/HataFeedEmojiCategorySelect.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { IMPORT_COLUMNS } from '@/utility/use-hatafeed-emoji-import.js';

const props = defineProps<{ state: HataFeedEmojiImportState; column: ImportColumn; categories: readonly string[]; initialScope: ImportScope }>();
const emit = defineEmits<{ close: [] }>();

const input = ref<HTMLInputElement>();
const text = ref('');
const mode = ref<'add' | 'set'>('add');
const on = ref(true);
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いたときの範囲。あとは画面で選ぶ
const scope = ref<ImportScope>(props.initialScope);

const scopes = computed<{ id: ImportScope; label: string }[]>(() => [
	{ id: 'shown', label: `表示中 ${props.state.shownImages.length}` },
	...(props.column === 'sensitive' || props.column === 'local' ? [] : [{ id: 'empty' as const, label: '空のところ' }]),
	{ id: 'picked', label: `選択 ${props.state.picked.length}` },
]);
const count = computed(() => props.state.scopeRows(props.column, scope.value).length);
const ready = computed(() => count.value > 0 && (props.column === 'tags' || props.column === 'license' ? text.value.trim() !== '' : true));

function apply(): void {
	if (!ready.value) return;
	props.state.setColumn(props.column, scope.value, { text: text.value, mode: mode.value, on: on.value });
	emit('close');
}

onMounted(() => input.value?.focus({ preventScroll: true }));
</script>

<style module>
.buttons { display: flex; gap: 8px; }

.buttons > * { height: 40px; }

.apply { flex: 1; }
</style>
