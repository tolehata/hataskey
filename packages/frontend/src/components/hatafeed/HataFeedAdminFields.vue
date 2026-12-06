<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed のイシューの管理の操作（キャンバス HataFeedIssueAdminPC / Mobile の右の列）。
状態9種 →（解決済み・見送りのとき）解決メモ → カテゴリ・優先度 → 固定 → 担当者。下に 受付の終了／再開・削除・元に戻す・変更を保存。
担当者を足す・外すのは、そのプロジェクトで許された人だけ（できない人には一覧だけ）。
-->
<template>
<div :class="$style.fields" :data-phone="phone || undefined">
	<fieldset :class="$style.set">
		<legend :class="$style.legend">{{ fieldsCopy.status }}</legend>
		<div role="radiogroup" :aria-label="fieldsCopy.status" :class="$style.statuses">
			<button v-for="status in editableStatusKeys" :key="status" type="button" role="radio" class="hfl-press" :class="$style.status" :aria-checked="draft.status === status" :disabled="!admin.canManage" @click="admin.setStatus(status)"><HataFeedIcon :name="HATAFEED_ADMIN_STATUS_ICON[status]" :size="17" :stroke="2"/><span>{{ statusLabel[status] }}</span></button>
		</div>
		<label v-if="hataFeedNeedsNote(draft.status)" class="hfl-drop" :class="$style.block"><span :class="$style.legend">{{ fieldsCopy.resolutionNote }}</span><textarea rows="3" maxlength="4096" :class="$style.note" :value="draft.note" :placeholder="draft.status === 'wontfix' ? fieldsCopy.reasonDeclining : fieldsCopy.whatWasDone" :disabled="!admin.canManage" @input="admin.setDraft({ note: ($event.target as HTMLTextAreaElement).value })"></textarea></label>
	</fieldset>
	<div :class="$style.pair">
		<label :class="$style.block"><span :class="$style.legend">{{ fieldsCopy.category }}</span><select :class="$style.field" :value="draft.category" :disabled="!admin.canManage" @change="admin.setDraft({ category: ($event.target as HTMLSelectElement).value as HataFeedCategory })"><option v-for="key in categoryKeys" :key="key" :value="key">{{ categoryLabel[key] }}</option></select></label>
		<div :class="$style.block"><span :class="$style.legend" aria-hidden="true">{{ fieldsCopy.priority }}</span><HataFeedAdminSegments :modelValue="draft.priority" :items="PRIORITIES" :label="fieldsCopy.priority" :phone="phone" :disabled="!admin.canManage" @update:modelValue="admin.setDraft({ priority: $event })"/></div>
	</div>
	<HataFeedAdminSwitch :on="draft.pinned" :label="fieldsCopy.pinTopList" icon="pin" :phone="phone" :disabled="!admin.canManage" @toggle="admin.setDraft({ pinned: !draft.pinned })"/>
	<div :class="$style.assign">
		<div :class="$style.assignHead"><span :id="`${uid}-assign`" :class="[$style.legend, $style.grow]">{{ fieldsCopy.assignees }}</span><span :class="$style.count">{{ admin.assignees.length }}</span></div>
		<ul v-if="admin.assignees.length" :aria-labelledby="`${uid}-assign`" :class="$style.people">
			<li v-for="user in admin.assignees" :key="user.id" :class="$style.person"><HfAvatar :user="user" :size="28"/><span class="hfl-ell" :class="$style.personName"><MkUserName :user="user"/></span><button v-if="admin.canAssign" type="button" class="hfl-press" :class="$style.remove" :aria-label="fieldsCopyX.removeAssignee({ p: user.name || user.username })" :title="fieldsCopy.removeFromAssignees" :disabled="admin.busy" @click="admin.removeAssignee(user)"><HataFeedIcon name="x" :size="15" :stroke="2.2"/></button></li>
		</ul>
		<div v-else :class="$style.unassigned">{{ fieldsCopy.unassigned }}</div>
		<form v-if="admin.canAssign" :class="$style.add" @submit.prevent="admin.addAssignee()">
			<input v-model="assignText" :class="$style.field" :aria-label="fieldsCopy.userAssign" :placeholder="fieldsCopy.username" autocomplete="off" autocapitalize="none" spellcheck="false" :aria-invalid="admin.assignError" :aria-describedby="admin.assignError ? `${uid}-error` : undefined">
			<button type="submit" class="hfl-press" :class="$style.addButton" :disabled="!assignText.trim() || admin.busy"><HataFeedIcon name="userPlus" :size="16" :stroke="2"/>{{ fieldsCopy.add }}</button>
		</form>
		<p v-else :class="$style.hint">{{ fieldsCopy.adminsChooseAssigneesProject }}</p>
		<p v-if="admin.assignError" :id="`${uid}-error`" role="alert" :class="$style.error">{{ fieldsCopy.userWasntFound }}</p>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedCategory, HataFeedPriority } from '@/utility/hatafeed.js';
import type { HataFeedAdminDraft, HataFeedIssueAdmin } from '@/utility/hatafeed-issue-admin.js';
import HfAvatar from '@/components/HfAvatar.vue';
import HataFeedAdminSegments from '@/components/hatafeed/HataFeedAdminSegments.vue';
import HataFeedAdminSwitch from '@/components/hatafeed/HataFeedAdminSwitch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_ADMIN_STATUS_ICON, hataFeedNeedsNote } from '@/utility/hatafeed-issue-admin.js';
import { categoryKeys, categoryLabel, editableStatusKeys, statusLabel } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const fieldsCopy = i18n.ts._hata._hatafeed._adminFields;
const fieldsCopyX = i18n.tsx._hata._hatafeed._adminFields;

const PRIORITIES: readonly { id: HataFeedPriority; label: string; strong?: boolean }[] = [{ id: 'low', label: fieldsCopy.low }, { id: 'normal', label: fieldsCopy.normal }, { id: 'high', label: fieldsCopy.high, strong: true }];

const props = withDefaults(defineProps<{ admin: HataFeedIssueAdmin; phone?: boolean }>(), { phone: false });

const uid = useId();
const draft = computed(() => props.admin.draft as HataFeedAdminDraft);
const assignText = computed({
	get: () => props.admin.assignText,
	// eslint-disable-next-line vue/no-mutating-props -- admin は画面で1つの共有の状態（reactive）。値は持ち主の中で変わる
	set: value => { props.admin.assignText = value; props.admin.assignError = false; },
});
</script>

<style module>
.fields { display: flex; flex-direction: column; gap: 16px; }

.fields[data-phone='true'] { gap: 18px; }

.set { min-width: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; border: 0; }

.legend { margin: 0 0 2px; padding: 0; font-size: 12px; font-weight: 700; color: var(--hl-muted); }

.grow { flex: 1; }

.statuses { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }

.status {
	box-sizing: border-box;
	min-height: 56px;
	padding: 4px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 3px;
	border: 1px solid var(--hl-line);
	border-radius: 12px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	text-align: center;
	cursor: pointer;
}

.fields[data-phone='true'] .status { min-height: 60px; }

.status > span { font-size: 11.5px; font-weight: 700; line-height: 1.25; }

.status[aria-checked='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }

.status:disabled { cursor: default; opacity: 0.6; }

.block { min-width: 0; display: flex; flex-direction: column; gap: 6px; }

.set > .block { margin-top: 2px; }

.note {
	box-sizing: border-box;
	width: 100%;
	padding: 10px 12px;
	border: 1px solid var(--hl-line2);
	border-radius: 12px;
	background: var(--hl-bg);
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
	line-height: 1.7;
	resize: vertical;
}

.fields[data-phone='true'] .note { background: var(--hl-panel); font-size: 15px; }

.pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }

.fields[data-phone='true'] > .pair { grid-template-columns: minmax(0, 1fr); gap: 18px; }

.field {
	box-sizing: border-box;
	width: 100%;
	height: 40px;
	padding: 0 12px;
	border: 1px solid var(--hl-line2);
	border-radius: 12px;
	background: var(--hl-bg);
	color: var(--hl-text);
	font: inherit;
	font-size: 14px;
}

.fields[data-phone='true'] .field { height: 46px; font-size: 15px; }

.assign { display: flex; flex-direction: column; gap: 8px; }

.assignHead { display: flex; align-items: center; gap: 6px; }

.count {
	box-sizing: border-box;
	min-width: 20px;
	height: 20px;
	padding: 0 5px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1.5px solid var(--hl-accent);
	border-radius: 999px;
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-size: 11px;
	line-height: 1;
}

.people { margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; list-style: none; }

.person { height: 44px; padding: 0 4px 0 8px; display: flex; align-items: center; gap: 10px; border-radius: 12px; background: var(--hl-panel2); }

.fields[data-phone='true'] .person { height: 50px; padding: 0 4px 0 10px; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel); }

.personName { flex: 1; min-width: 0; font-size: 14px; }

.fields[data-phone='true'] .personName { font-size: 15px; }

.remove { flex: none; width: 36px; height: 36px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.fields[data-phone='true'] .remove { width: 44px; height: 44px; }

.unassigned { height: 44px; display: flex; align-items: center; justify-content: center; border: 1px dashed var(--hl-line2); border-radius: 12px; color: var(--hl-muted); font-size: 13px; }

.fields[data-phone='true'] .unassigned { height: 50px; border-radius: 14px; font-size: 14px; }

.add { display: flex; gap: 6px; }

.add > .field { flex: 1; min-width: 0; width: auto; }

.add > .field[aria-invalid='true'] { border-color: var(--hl-accent); }

.addButton { flex: none; height: 40px; padding: 0 14px 0 11px; display: flex; align-items: center; gap: 5px; border: 1px solid var(--hl-line2); border-radius: 12px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }

.fields[data-phone='true'] .addButton { height: 46px; font-size: 14px; }

.addButton:disabled { opacity: 0.5; cursor: default; }

.hint { margin: 0; font-size: 12px; color: var(--hl-muted); }

.error { margin: 0; font-size: 12px; color: var(--hl-accent); }

.fields[data-phone='true'] .error { font-size: 13px; }

:is(.status, .note, .field, .remove, .addButton):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
