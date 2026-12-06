<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の申請の手順2「名前と分類」（キャンバス HataFeedEmojiRequest の isStep2）。
名前（半角英小文字・数字・_）／カテゴリ（最後の「＋ 新しいカテゴリを作成」で名前の欄が開く）／タグ（Enter で追加・10個まで）。
-->
<template>
<div :class="$style.step" :data-phone="phone || undefined">
	<div :class="$style.field">
		<HataFeedEmojiHelpField :state="state" name="name"><label :for="`${uid}-name`">{{ nameCopy.name }}<span :class="$style.required" :aria-label="nameCopy.required">*</span></label></HataFeedEmojiHelpField>
		<div :class="$style.name" :data-bad="state.nameBad || undefined"><span aria-hidden="true">:</span><input :id="`${uid}-name`" :value="state.form.name" type="text" maxlength="128" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="hata_wave" :aria-invalid="state.nameBad" :aria-describedby="state.nameBad ? `${uid}-bad` : undefined" @input="state.patch({ name: ($event.target as HTMLInputElement).value.trim() })"><span aria-hidden="true">:</span><HataFeedIcon v-if="state.nameOk" :class="$style.ok" name="check" :size="18" :stroke="2.4"/></div>
		<span v-if="state.nameBad" :id="`${uid}-bad`" :class="$style.bad"><HataFeedIcon name="alertCircle" :size="14" :stroke="2.2"/>{{ state.nameMessage }}</span>
	</div>

	<div :class="$style.field">
		<HataFeedEmojiHelpField :state="state" name="category"><label :for="`${uid}-category`">{{ nameCopy.category }}</label></HataFeedEmojiHelpField>
		<span :class="$style.select"><select :id="`${uid}-category`" :value="state.form.newCategory != null ? NEW_CATEGORY : state.form.category" @change="setCategory"><option value="">{{ nameCopy.noCategory }}</option><option v-for="item in state.categories" :key="item" :value="item">{{ item }}</option><option :value="NEW_CATEGORY">{{ nameCopy.createCategory }}</option></select><HataFeedIcon name="chevronDown" :size="16" :stroke="2"/></span>
		<div v-if="state.form.newCategory != null" class="hfl-drop" :class="$style.newCategory">
			<div :class="$style.newBox" :data-empty="!state.categoryOk || undefined"><HataFeedIcon name="folderPlus" :size="18" :stroke="2"/><input ref="newInput" :value="state.form.newCategory" type="text" maxlength="32" :aria-label="nameCopy.newCategoryName" :placeholder="nameCopy.newCategoryName" @input="state.patch({ newCategory: ($event.target as HTMLInputElement).value })"><button type="button" class="hfl-press" :aria-label="nameCopy.chooseExistingCategory" :title="nameCopy.chooseExistingCategory" @click="state.patch({ newCategory: null, category: '' })"><HataFeedIcon name="x" :size="15" :stroke="2"/></button></div>
			<span :class="$style.hint"><HataFeedIcon name="info" :size="14" :stroke="2"/>{{ state.adding ? nameCopy.createdOnAdd : nameCopy.createdOnApprove }}</span>
		</div>
	</div>

	<div :class="$style.field">
		<HataFeedEmojiHelpField :state="state" name="tags"><span :id="`${uid}-tags`">{{ nameCopy.tags }}</span><template #after><span :class="$style.count">{{ state.form.tags.length }} / 10</span></template></HataFeedEmojiHelpField>
		<div :class="$style.tags">
			<span v-for="tag in state.form.tags" :key="tag" :class="$style.tag">{{ tag }}<button type="button" :aria-label="nameCopyX.removeTag({ tag })" @click="state.removeTag(tag)"><HataFeedIcon name="x" :size="13" :stroke="2.2"/></button></span>
			<form v-if="state.form.tags.length < 10" :class="$style.tagForm" @submit.prevent="state.addTags()"><input v-model="tagDraft" type="text" enterkeyhint="done" autocapitalize="none" :aria-label="nameCopy.addTag" placeholder="cat cute" @blur="state.addTags()"></form>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiRequestState } from '@/utility/use-hatafeed-emoji-request.js';
import HataFeedEmojiHelpField from '@/components/hatafeed/HataFeedEmojiHelpField.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const nameCopy = i18n.ts._hata._hatafeed._stepName;
const nameCopyX = i18n.tsx._hata._hatafeed._stepName;

/** 選択肢の値が本物のカテゴリの名前と重ならないようにする */
const NEW_CATEGORY = '__hatafeed_new_category__';

const props = withDefaults(defineProps<{ state: HataFeedEmojiRequestState; phone?: boolean }>(), { phone: false });

const uid = useId();
const newInput = ref<HTMLInputElement>();
const tagDraft = computed({
	get: () => props.state.tagDraft,
	set: value => { props.state.tagDraft = value; },
});

async function setCategory(event: Event): Promise<void> {
	const value = (event.target as HTMLSelectElement).value;
	if (value !== NEW_CATEGORY) { props.state.patch({ category: value, newCategory: null }); return; }
	props.state.patch({ newCategory: '', category: '' });
	await nextTick();
	newInput.value?.focus();
}
</script>

<style module>
.step { display: flex; flex-direction: column; gap: 18px; }

.step[data-phone='true'] { gap: 16px; }

.field { display: flex; flex-direction: column; gap: 6px; }

.required { margin-left: 4px; color: var(--hl-accent); }

.name { box-sizing: border-box; height: 52px; padding: 0 16px; display: flex; align-items: center; gap: 6px; border: 1.5px solid var(--hl-line2); border-radius: 16px; background: var(--hl-panel2); }

.step[data-phone='true'] .name { background: var(--hl-panel); }

.name[data-bad='true'] { border-color: var(--hl-accent); }

.name > span { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 18px; color: var(--hl-muted); }

.name > input { flex: 1; min-width: 0; padding: 0; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 16px; font-weight: 700; }

.ok { flex: none; color: var(--hl-accent); }

.bad { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700; color: var(--hl-accent); }

.select { position: relative; display: flex; }

.select > select { flex: 1; min-width: 0; height: 48px; padding: 0 40px 0 14px; border: 1.5px solid var(--hl-line2); border-radius: 14px; appearance: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 14px; cursor: pointer; }

.step[data-phone='true'] .select > select { height: 52px; border-radius: 16px; background: var(--hl-panel); font-size: 15px; }

.select > svg { position: absolute; top: 50%; right: 14px; margin-top: -8px; color: var(--hl-muted); pointer-events: none; }

.newCategory { margin-top: 2px; display: flex; flex-direction: column; gap: 6px; }

.newBox { box-sizing: border-box; height: 48px; padding: 0 4px 0 14px; display: flex; align-items: center; gap: 8px; border: 1.5px solid var(--hl-line2); border-radius: 14px; background: var(--hl-panel2); }

.step[data-phone='true'] .newBox { height: 52px; border-radius: 16px; background: var(--hl-panel); }

.newBox[data-empty='true'] { border-color: var(--hl-accent); }

.newBox > svg { flex: none; color: var(--hl-accent); }

.newBox > input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 14px; }

.step[data-phone='true'] .newBox > input { font-size: 15px; }

.newBox > button { flex: none; width: 38px; height: 38px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.hint { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--hl-muted); }

.count { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 12px; color: var(--hl-muted); }

.tags { box-sizing: border-box; min-height: 50px; padding: 6px 8px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; border: 1.5px solid var(--hl-line2); border-radius: 14px; background: var(--hl-panel2); }

.step[data-phone='true'] .tags { border-radius: 16px; background: var(--hl-panel); }

.tag { min-width: 0; max-width: 100%; min-height: 32px; padding: 0 4px 0 12px; box-sizing: border-box; display: inline-flex; align-items: center; gap: 2px; overflow-wrap: anywhere; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); font-size: 13px; }

.step[data-phone='true'] .tag { min-height: 34px; padding-right: 2px; border: 0; background: var(--hl-panel2); font-size: 14px; }

.tag > button { flex: none; width: 24px; height: 24px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.step[data-phone='true'] .tag > button { width: 32px; height: 32px; }

.tagForm { flex: 1; min-width: 140px; display: flex; }

.step[data-phone='true'] .tagForm { min-width: 110px; }

.tagForm > input { flex: 1; min-width: 0; height: 32px; padding: 0 4px; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; }

.step[data-phone='true'] .tagForm > input { height: 36px; font-size: 14px; }

:is(.name, .newBox, .tags):focus-within { border-color: var(--hl-accent); }

:is(.select > select, .newBox > button, .tag > button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
