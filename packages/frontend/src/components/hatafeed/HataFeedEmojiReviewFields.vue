<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 審査で直せる登録内容（キャンバス HataFeedEmojiAdmin* の「登録内容」「登録内容を編集」）。
PC はカテゴリを選択欄、スマホは丸い札で選ぶ。今までどおり、新しいカテゴリの名前も入れられる。
-->
<template>
<div v-if="fields" :class="$style.fields" :data-phone="phone || undefined">
	<label :class="$style.field">{{ rFieldsCopy.name }}<span :class="$style.name"><span aria-hidden="true">:</span><input :value="fields.name" type="text" maxlength="128" autocapitalize="off" autocomplete="off" spellcheck="false" :readonly="!editable" @input="state.patchFields({ name: ($event.target as HTMLInputElement).value })"><span aria-hidden="true">:</span></span></label>

	<div v-if="phone" :class="$style.field">
		<span :id="`${uid}-category`">{{ rFieldsCopy.category }}</span>
		<div role="radiogroup" :aria-labelledby="`${uid}-category`" :class="$style.chips"><button v-for="item in options" :key="item.value" type="button" role="radio" class="hfl-press" :class="$style.chip" :aria-checked="!writing && (fields.category ?? '') === item.value" :disabled="!editable" @click="choose(item.value)">{{ item.label }}</button><button type="button" role="radio" class="hfl-press" :class="$style.chip" :aria-checked="writing" :disabled="!editable" @click="write">{{ rFieldsCopy.newCategory }}</button></div>
	</div>
	<label v-else :class="$style.field">{{ rFieldsCopy.category }}<span :class="$style.select"><select :value="writing ? NEW_CATEGORY : fields.category ?? ''" :disabled="!editable" @change="onSelect"><option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option><option :value="NEW_CATEGORY">{{ rFieldsCopy.createCategory }}</option></select><HataFeedIcon name="chevronDown" :size="16" :stroke="2"/></span></label>
	<input v-if="writing" ref="newInput" class="hfl-drop" :class="$style.input" :value="fields.category ?? ''" type="text" maxlength="128" :aria-label="rFieldsCopy.newCategoryName" :placeholder="rFieldsCopy.newCategoryName" :readonly="!editable" @input="state.patchFields({ category: ($event.target as HTMLInputElement).value || null })">

	<label :class="$style.field">{{ rFieldsCopy.tags }}<input :class="$style.input" :value="fields.tagsRaw" type="text" :readonly="!editable" @input="state.patchFields({ tagsRaw: ($event.target as HTMLInputElement).value })"></label>
	<label :class="$style.field"><span :class="$style.license">{{ rFieldsCopy.authorSourceTerms }}<HataFeedIcon v-if="remote" name="alertCircle" :size="15" :stroke="2" role="img" aria-hidden="false" :aria-label="rFieldsCopy.remoteImage"/></span><textarea :class="$style.area" :data-warn="remote || undefined" :value="fields.license" rows="2" maxlength="1024" :readonly="!editable" @input="state.patchFields({ license: ($event.target as HTMLTextAreaElement).value })"></textarea></label>
	<div :class="$style.switches">
		<div><span>{{ rFieldsCopy.useServerOnly }}</span><HataFeedEmojiToggle :phone="phone" :on="fields.localOnly" :label="rFieldsCopy.useServerOnly" :disabled="!editable" @toggle="state.patchFields({ localOnly: !fields.localOnly })"/></div>
		<div><span>{{ rFieldsCopy.sensitive }}</span><HataFeedEmojiToggle :phone="phone" :on="fields.isSensitive" :label="rFieldsCopy.sensitive" :disabled="!editable" @toggle="state.patchFields({ isSensitive: !fields.isSensitive })"/></div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiReviewState } from '@/utility/use-hatafeed-emoji-review.js';
import HataFeedEmojiToggle from '@/components/hatafeed/HataFeedEmojiToggle.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const rFieldsCopy = i18n.ts._hata._hatafeed._reviewFields;
const rFieldsCopyX = i18n.tsx._hata._hatafeed._reviewFields;

/** 選択肢の値が本物のカテゴリの名前と重ならないようにする */
const NEW_CATEGORY = '__hatafeed_new_category__';

const props = withDefaults(defineProps<{ state: HataFeedEmojiReviewState; phone?: boolean }>(), { phone: false });

const uid = useId();
const newInput = ref<HTMLInputElement>();
const writing = ref(false);

const fields = computed(() => props.state.fields);
const editable = computed(() => props.state.inQueue && !props.state.busy);
const remote = computed(() => props.state.current?.sourceType === 'remote');
// 申請者が提案した、まだ無いカテゴリも選べるようにする
const proposed = computed(() => props.state.current?.category ?? null);
const options = computed(() => [
	{ value: '', label: rFieldsCopy.noCategory },
	...props.state.categories.map(value => ({ value, label: value })),
	...[...new Set([proposed.value, writing.value ? null : fields.value?.category ?? null])].flatMap(value => value && !props.state.categories.includes(value) ? [{ value, label: rFieldsCopyX.newValue({ value }) }] : []),
]);

function choose(value: string): void {
	writing.value = false;
	props.state.patchFields({ category: value || null });
}

async function write(): Promise<void> {
	writing.value = true;
	props.state.patchFields({ category: null });
	await nextTick();
	newInput.value?.focus();
}

function onSelect(event: Event): void {
	const value = (event.target as HTMLSelectElement).value;
	if (value === NEW_CATEGORY) void write();
	else choose(value);
}

watch(() => props.state.current?.id, () => { writing.value = false; });
</script>

<style module>
.fields { display: flex; flex-direction: column; gap: 14px; }

.fields[data-phone='true'] { gap: 12px; }

.field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 700; }

.name { box-sizing: border-box; height: 44px; padding: 0 12px; display: flex; align-items: center; gap: 4px; border: 1px solid var(--hl-line2); border-radius: 12px; background: var(--hl-panel2); color: var(--hl-muted); font-weight: 400; }

.fields[data-phone='true'] .name { height: 46px; }

.name > input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 14px; font-weight: 700; }

.fields[data-phone='true'] .name > input { font-size: 15px; }

.select { position: relative; display: flex; }

.select > select { flex: 1; min-width: 0; height: 44px; padding: 0 36px 0 12px; border: 1px solid var(--hl-line2); border-radius: 12px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 400; appearance: none; cursor: pointer; }

.select > svg { position: absolute; top: 14px; right: 12px; pointer-events: none; color: var(--hl-sub); }

.chips { display: flex; flex-wrap: wrap; gap: 6px; }

.chip { height: 38px; padding: 0 14px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; cursor: pointer; }

.chip[aria-checked='true'] { border-color: transparent; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font-weight: 700; }

.input { box-sizing: border-box; width: 100%; height: 42px; padding: 0 12px; border: 1px solid var(--hl-line2); border-radius: 12px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 400; }

.fields[data-phone='true'] .input { height: 44px; font-size: 15px; }

.license { display: flex; align-items: center; gap: 6px; }

.license > svg { color: var(--hl-accent); }

.area { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 1px solid var(--hl-line2); border-radius: 12px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 400; line-height: 1.6; resize: none; }

.fields[data-phone='true'] .area { font-size: 15px; }

.area[data-warn='true'] { border-color: var(--hl-accent); }

:is(.input, .area, .select > select):focus, .name:focus-within { border-color: var(--hl-accent); }

.switches { display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 14px; }

.switches > div { padding: 10px 12px; display: flex; align-items: center; gap: 10px; font-size: 13px; }

.switches > div > span { flex: 1; }

.switches > div + div { border-top: 1px solid var(--hl-line); }

.fields[data-phone='true'] .switches { border: 0; }

.fields[data-phone='true'] .switches > div { padding: 6px 0; border: 0; }

.chip:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
