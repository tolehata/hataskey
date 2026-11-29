<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-21 利用者の指示): 新しいデザイン（look）のスマホで、下のナビの＋のケースに開く「ToDo を作成」の欄。
カレンダーの「予定を作成」（HataskEventComposer）と同じ並び：見出し（印・タイトル・閉じる）→ 設定のカプセル（期限・フォルダ・優先度・繰り返しの2列）
→ 開いたカプセルの設定 → 下の段（テンプレート・メモとサブタスク・送る ↑）。
中身（書き方の読み取り・保存・テンプレート）は pages/hatask.vue のものをそのまま使い、ここは表示と入力だけ（変更は emit で返す）。
-->
<template>
<section ref="rootEl" :class="$style.root" data-hatask-todo-composer :aria-label="headingLabel">
	<div :class="$style.body">
		<header :class="$style.head">
			<span :class="$style.mark" :style="{ '--htc-mark': markColor }" aria-hidden="true"><i class="ti ti-circle-check"></i></span>
			<label :class="$style.titleField">
				<span :class="$style.titleLabel">{{ headingLabel }}</span>
				<input ref="titleEl" :value="draft.title" type="text" :placeholder="labels.titlePlaceholder" :disabled="readOnly" maxlength="300" @input="emit('title', ($event.target as HTMLInputElement).value)" @keydown.enter.exact.prevent="submit" @keydown.esc.stop="dismiss">
			</label>
			<button type="button" :class="$style.close" :aria-label="labels.dismiss" @click="dismiss"><i class="ti ti-x" aria-hidden="true"></i></button>
		</header>

		<div :class="$style.pills" role="group" :aria-label="labels.settings">
			<button
				v-for="pill in pills"
				:key="pill.id"
				type="button"
				:class="$style.pill"
				:data-set="pill.set || undefined"
				:aria-pressed="editor === pill.id"
				:aria-controls="editorId"
				:aria-label="`${pill.name}: ${pill.label}`"
				@click="toggleEditor(pill.id)"
			>
				<i :class="pill.icon" :style="pill.color ? { color: pill.color } : undefined" aria-hidden="true"></i><span>{{ pill.label }}</span>
			</button>
		</div>

		<div :id="editorId" :class="$style.editorCollapse" :data-open="editor !== null">
			<div :class="$style.editorInner">
				<div v-if="editor === 'due'" :class="$style.editor">
					<div :class="$style.fieldGrid">
						<label :class="$style.field"><span>{{ labels.dueDate }}</span><input :value="draft.due" type="date" :disabled="readOnly" @change="setDue(($event.target as HTMLInputElement).value)"></label>
						<label :class="$style.field" :data-disabled="!draft.due || undefined"><span>{{ labels.dueTime }}</span><input :value="draft.time" type="time" :disabled="readOnly || !draft.due" @change="emit('set', { time: ($event.target as HTMLInputElement).value })"></label>
					</div>
					<p v-if="!draft.due" :class="$style.notice">{{ labels.dueTimeNeedsDate }}</p>
					<div v-if="draft.due" :class="$style.chipRow">
						<button v-if="draft.time" type="button" :class="$style.dashed" :disabled="readOnly" @click="emit('set', { time: '' })">{{ labels.clearTime }}</button>
						<button type="button" :class="$style.dashed" :disabled="readOnly" @click="emit('set', { due: '', time: '' })">{{ labels.clearDue }}</button>
					</div>
				</div>

				<div v-else-if="editor === 'folder'" :class="$style.editor" role="radiogroup" :aria-label="labels.folder">
					<button type="button" role="radio" :class="$style.option" :aria-checked="!draft.folder" :disabled="readOnly" @click="emit('set', { folder: '' })">
						<i class="ti ti-folder-off" aria-hidden="true"></i><span :class="$style.optionText"><b>{{ labels.folderNone }}</b></span><i v-if="!draft.folder" class="ti ti-check" aria-hidden="true"></i>
					</button>
					<button v-for="folder in folders" :key="folder.id" type="button" role="radio" :class="$style.option" :aria-checked="draft.folder === folder.id" :disabled="readOnly" @click="emit('set', { folder: folder.id })">
						<i class="ti ti-folder-filled" :style="{ color: folder.color || undefined }" aria-hidden="true"></i>
						<span :class="$style.optionText"><b><span v-if="folder.emoji" :class="$style.folderEmoji">{{ folder.emoji }}</span>{{ folder.name }}</b></span>
						<i v-if="draft.folder === folder.id" class="ti ti-check" aria-hidden="true"></i>
					</button>
					<p v-if="folders.length === 0 && !creatingFolder" :class="$style.notice">{{ labels.folderEmpty }}</p>
					<!-- 旗鯖fork(2026-11-21 利用者の指示): ここで新しいフォルダも作れる（作ったらそのフォルダを選ぶ） -->
					<button v-if="!creatingFolder" type="button" :class="$style.dashed" :disabled="readOnly" data-new-folder @click="startFolder"><i class="ti ti-folder-plus" aria-hidden="true"></i> {{ labels.newFolder }}</button>
					<form v-else :class="$style.folderForm" :aria-label="labels.newFolder" @submit.prevent="createFolder">
						<label :class="$style.field"><span>{{ labels.folderName }}</span><input ref="folderNameEl" v-model="folderName" type="text" maxlength="40" :placeholder="labels.folderNamePlaceholder" :disabled="readOnly" @keydown.esc.stop.prevent="creatingFolder = false"></label>
						<div :class="$style.folderColors" role="radiogroup" :aria-label="labels.folderColor">
							<button type="button" role="radio" :class="$style.folderColor" :aria-checked="folderColor === ''" :aria-label="labels.folderColorNone" :disabled="readOnly" @click="folderColor = ''"><i class="ti ti-folder" aria-hidden="true"></i></button>
							<button v-for="color in folderColors" :key="color.value" type="button" role="radio" :class="$style.folderColor" :style="{ '--htc-folder-color': color.value }" :aria-checked="folderColor === color.value" :aria-label="color.label" :disabled="readOnly" @click="folderColor = color.value"><i class="ti ti-folder-filled" aria-hidden="true"></i></button>
						</div>
						<div :class="$style.chipRow">
							<button type="button" :class="$style.dashed" @click="creatingFolder = false">{{ labels.cancelFolder }}</button>
							<button type="submit" :class="$style.chip" :data-primary="true" :disabled="readOnly || !folderName.trim()">{{ labels.addFolder }}</button>
						</div>
					</form>
				</div>

				<div v-else-if="editor === 'priority'" :class="$style.editor" role="radiogroup" :aria-label="labels.priority">
					<button v-for="option in priorityOptions" :key="option.id" type="button" role="radio" :class="$style.option" :data-priority="option.id" :aria-checked="draft.priority === option.id" :disabled="readOnly" @click="emit('set', { priority: option.id })">
						<i :class="option.id === 'none' ? 'ti ti-flag' : 'ti ti-flag-filled'" :style="option.color ? { color: option.color } : undefined" aria-hidden="true"></i>
						<span :class="$style.optionText"><b>{{ option.label }}</b><span>{{ option.hint }}</span></span>
						<i v-if="draft.priority === option.id" class="ti ti-check" aria-hidden="true"></i>
					</button>
				</div>

				<div v-else-if="editor === 'repeat'" :class="$style.editor">
					<div :class="$style.chipRow" role="group" :aria-label="labels.repeat">
						<button v-for="frequency in frequencies" :key="frequency.id" type="button" :class="$style.chip" :aria-pressed="draft.recurrence === frequency.id" :disabled="readOnly" @click="emit('set', { recurrence: frequency.id })">{{ frequency.label }}</button>
					</div>
					<p v-if="draft.recurrence !== 'none'" :class="$style.notice">{{ labels.repeatHint }}</p>
				</div>

				<div v-else-if="editor === 'details'" :class="$style.editor">
					<label :class="$style.field"><span>{{ labels.comment }}</span><textarea :value="draft.comment" rows="2" :placeholder="labels.commentPlaceholder" :disabled="readOnly" maxlength="2000" @input="emit('set', { comment: ($event.target as HTMLTextAreaElement).value })"></textarea></label>
					<div :class="$style.subtasks" role="group" :aria-label="labels.subtasks">
						<span :class="$style.rowLabel">{{ labels.subtasks }}</span>
						<div v-for="subtask in draft.subtasks" :key="subtask.id" :class="$style.subtask">
							<input type="checkbox" :checked="subtask.done" :disabled="readOnly" :aria-label="labels.subtaskDone(subtask.text)" @change="emit('subtask', subtask.id, { done: ($event.target as HTMLInputElement).checked })">
							<input :value="subtask.text" type="text" :disabled="readOnly" maxlength="200" @input="emit('subtask', subtask.id, { text: ($event.target as HTMLInputElement).value })">
							<button type="button" :class="$style.subtaskRemove" :aria-label="labels.removeSubtask(subtask.text)" :disabled="readOnly" @click="emit('removeSubtask', subtask.id)"><i class="ti ti-x" aria-hidden="true"></i></button>
						</div>
						<form :class="$style.subtaskAdd" @submit.prevent="addSubtask">
							<input v-model="newSubtask" type="text" :placeholder="labels.subtaskPlaceholder" :disabled="readOnly" maxlength="200">
							<button type="submit" :aria-label="labels.addSubtask" :title="labels.addSubtask" :disabled="readOnly || !newSubtask.trim()"><i class="ti ti-plus" aria-hidden="true"></i></button>
						</form>
					</div>
				</div>

				<div v-else-if="editor === 'template'" :class="$style.editor">
					<div :class="$style.slotBox"><slot name="templates"></slot></div>
					<button type="button" :class="$style.dashed" :disabled="readOnly || !draft.title.trim()" @click="emit('saveTemplate')">{{ labels.saveTemplate }}</button>
				</div>
			</div>
		</div>

		<footer :class="$style.foot">
			<button type="button" :class="$style.tool" :aria-label="labels.templates" :title="labels.templates" :aria-pressed="editor === 'template'" :aria-controls="editorId" :disabled="templatesDisabled" @click="toggleEditor('template')"><i class="ti ti-template" aria-hidden="true"></i></button>
			<button type="button" :class="$style.tool" :data-set="hasDetails || undefined" :aria-label="labels.details" :title="labels.details" :aria-pressed="editor === 'details'" :aria-controls="editorId" @click="toggleEditor('details')"><i class="ti ti-notes" aria-hidden="true"></i></button>
			<span :class="$style.status" role="status" aria-live="polite">{{ statusText }}</span>
			<button type="button" :class="$style.submit" :data-state="state" :aria-label="submitLabel" :title="submitLabel" :aria-disabled="!canSubmit" @click="submit">
				<i v-if="state === 'saving'" class="ti ti-loader-2" :class="$style.spin" aria-hidden="true"></i>
				<i v-else-if="state === 'success'" class="ti ti-check" aria-hidden="true"></i>
				<i v-else class="ti ti-arrow-up" aria-hidden="true"></i>
			</button>
		</footer>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import type { HataskTodoComposerDraft, HataskTodoComposerFolder, HataskTodoComposerFolderColor, HataskTodoComposerFrequency, HataskTodoComposerLabels, HataskTodoComposerPriority, HataskTodoComposerSubtask } from './hatask-todo-composer.js';
import { focusEditable } from '@/utility/focus-editable.js';

// 優先度の色は ToDo の一覧（HataskTodoPlanner の .priority）と同じ
const PRIORITY_COLORS: Record<HataskTodoComposerPriority, string | null> = { none: null, low: 'var(--htc-accent)', medium: '#d28a22', high: 'var(--error, #d9485f)' };

const props = withDefaults(defineProps<{
	draft: HataskTodoComposerDraft;
	labels: HataskTodoComposerLabels;
	folders: readonly HataskTodoComposerFolder[];
	folderColors?: readonly HataskTodoComposerFolderColor[];
	/** 期限の表示（「今日」「明日 14:00」「11/22（日）」など。pages/hatask.vue の formatDue） */
	dueLabel: (date: string, time?: string) => string;
	editing?: boolean;
	state?: 'idle' | 'saving' | 'success' | 'error';
	readOnly?: boolean;
	templatesDisabled?: boolean;
}>(), { folderColors: () => [], editing: false, state: 'idle', readOnly: false, templatesDisabled: false });

const emit = defineEmits<{
	(ev: 'title', value: string): void;
	(ev: 'set', patch: Partial<Pick<HataskTodoComposerDraft, 'due' | 'time' | 'folder' | 'priority' | 'recurrence' | 'comment'>>): void;
	(ev: 'subtask', id: string, patch: Partial<Pick<HataskTodoComposerSubtask, 'text' | 'done'>>): void;
	(ev: 'addSubtask', text: string): void;
	(ev: 'removeSubtask', id: string): void;
	(ev: 'createFolder', folder: { name: string; color: string }): void;
	(ev: 'saveTemplate'): void;
	(ev: 'submit'): void;
	(ev: 'dismiss'): void;
}>();

type EditorId = 'due' | 'folder' | 'priority' | 'repeat' | 'details' | 'template';

const rootEl = ref<HTMLElement | null>(null);
const titleEl = ref<HTMLInputElement | null>(null);
const editor = ref<EditorId | null>(null);
const editorId = `hatask-todo-composer-editor-${useId()}`;
const newSubtask = ref('');
const creatingFolder = ref(false);
const folderName = ref('');
const folderColor = ref('');
const folderNameEl = ref<HTMLInputElement | null>(null);

const headingLabel = computed(() => props.editing ? props.labels.edit : props.labels.create);
const canSubmit = computed(() => !props.readOnly && props.state !== 'saving' && (props.draft.title.trim().length > 0 || props.editing));
const submitLabel = computed(() => props.state === 'success' ? props.labels.saved : props.editing ? props.labels.update : props.labels.submit);
const statusText = computed(() => props.state === 'saving' ? props.labels.saving : props.state === 'error' ? props.labels.failed : '');
const currentFolder = computed(() => props.folders.find(folder => folder.id === props.draft.folder) ?? null);
const markColor = computed(() => currentFolder.value?.color || PRIORITY_COLORS[props.draft.priority] || 'var(--htc-sub)');
const hasDetails = computed(() => props.draft.comment.trim().length > 0 || props.draft.subtasks.length > 0);

const priorityOptions = computed(() => ([
	{ id: 'none' as const, label: props.labels.priorityNone, hint: props.labels.priorityNoneHint },
	{ id: 'low' as const, label: props.labels.priorityLow, hint: props.labels.priorityLowHint },
	{ id: 'medium' as const, label: props.labels.priorityMedium, hint: props.labels.priorityMediumHint },
	{ id: 'high' as const, label: props.labels.priorityHigh, hint: props.labels.priorityHighHint },
]).map(option => ({ ...option, color: PRIORITY_COLORS[option.id] })));

const frequencies = computed<{ id: HataskTodoComposerFrequency; label: string }[]>(() => [
	{ id: 'none', label: props.labels.repeatNone },
	{ id: 'daily', label: props.labels.daily },
	{ id: 'weekly', label: props.labels.weekly },
	{ id: 'monthly', label: props.labels.monthly },
	{ id: 'yearly', label: props.labels.yearly },
]);

const pills = computed(() => {
	const draft = props.draft;
	const priority = priorityOptions.value.find(option => option.id === draft.priority);
	const frequency = frequencies.value.find(item => item.id === draft.recurrence);
	return [
		{ id: 'due' as const, name: props.labels.due, icon: draft.time ? 'ti ti-clock' : 'ti ti-calendar-event', label: draft.due ? props.dueLabel(draft.due, draft.time || undefined) : props.labels.dueNone, set: Boolean(draft.due), color: null },
		{ id: 'folder' as const, name: props.labels.folder, icon: currentFolder.value ? 'ti ti-folder-filled' : 'ti ti-folder', label: currentFolder.value?.name ?? props.labels.folderNone, set: currentFolder.value != null, color: currentFolder.value?.color || null },
		{ id: 'priority' as const, name: props.labels.priority, icon: draft.priority === 'none' ? 'ti ti-flag' : 'ti ti-flag-filled', label: draft.priority === 'none' ? props.labels.priorityNone : `${props.labels.priority} ${priority?.label ?? ''}`, set: draft.priority !== 'none', color: priority?.color ?? null },
		{ id: 'repeat' as const, name: props.labels.repeat, icon: 'ti ti-repeat', label: frequency?.label ?? props.labels.repeatNone, set: draft.recurrence !== 'none', color: null },
	];
});

function toggleEditor(id: EditorId): void {
	editor.value = editor.value === id ? null : id;
}

// 期限の日を消したら時刻も消す（時刻だけの期限は保存しない）
function setDue(value: string): void {
	emit('set', value ? { due: value } : { due: '', time: '' });
}

function startFolder(): void {
	creatingFolder.value = true;
	folderName.value = '';
	folderColor.value = '';
	void nextTick(() => focusEditable(folderNameEl.value));
}

function createFolder(): void {
	const name = folderName.value.trim();
	if (!name || props.readOnly) return;
	emit('createFolder', { name, color: folderColor.value });
	creatingFolder.value = false;
}

function addSubtask(): void {
	const text = newSubtask.value.trim();
	if (!text || props.readOnly) return;
	emit('addSubtask', text);
	newSubtask.value = '';
}

function dismiss(): void {
	editor.value = null;
	emit('dismiss');
}

function submit(): void {
	if (!canSubmit.value) {
		if (!props.draft.title.trim()) titleEl.value?.focus();
		return;
	}
	emit('submit');
}

watch(() => props.state, state => {
	if (state === 'success') { editor.value = null; creatingFolder.value = false; }
});

defineExpose({
	focus: () => focusEditable(titleEl.value),
	openEditor: (id: EditorId) => { editor.value = id; },
});
</script>

<style lang="scss" module>
.root {
	--htc-panel: var(--hl-panel, var(--surface));
	--htc-panel2: var(--hl-panel2, var(--bg));
	--htc-line: var(--hl-line, var(--rule));
	--htc-line2: var(--hl-line2, var(--rule));
	--htc-text: var(--hl-text, var(--fg));
	--htc-sub: var(--hl-sub, var(--fg-2));
	--htc-accent: var(--hl-accent, var(--accent));
	--htc-on-accent: var(--hl-on-accent, var(--on-accent));
	--htc-soft: var(--hl-accent-soft, color-mix(in srgb, var(--htc-accent) 12%, transparent));
	box-sizing: border-box;
	min-width: 0;
	color: var(--htc-text);
	font-size: 14px;
	line-height: 1.55;
}

.body {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 12px;
}

.head {
	display: flex;
	align-items: center;
	gap: 8px;
}

/* ToDo の印（チェックの丸）。フォルダの色、なければ優先度の色 */
.mark {
	flex: none;
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 16px;
	background: color-mix(in srgb, var(--htc-mark) 16%, transparent);
	box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--htc-mark) 70%, transparent);
	color: var(--htc-mark);
	font-size: 22px;
}

.titleField {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;

	input {
		height: 26px;
		padding: 0;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--htc-text);
		font: inherit;
		font-size: 16px;
		font-weight: 700;

		&::placeholder { color: var(--htc-sub); font-weight: 500; }
	}
}

/* フォーカスは枠ではなく、タイトルの下線で見せる（予定の作成欄と同じ） */
.root[data-hatask-todo-composer] .titleField input:focus-visible {
	outline: none;
	box-shadow: inset 0 -2px 0 var(--htc-accent);
}

.titleLabel {
	font-size: 11px;
	font-weight: 700;
	color: var(--htc-sub);
}

.close {
	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border: 0;
	border-radius: 999px;
	background: var(--htc-panel2);
	color: var(--htc-text);
	font-size: 18px;
	cursor: pointer;
}

.pills {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 6px;
}

.pill, .chip {
	box-sizing: border-box;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	border: 1px solid var(--htc-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--htc-text);
	font: inherit;
	font-size: 13px;
	white-space: nowrap;
	cursor: pointer;
	transition: background-color .2s, border-color .2s, color .2s;

	&[aria-pressed='true'] { border-color: var(--htc-accent); background: var(--htc-accent); color: var(--htc-on-accent); font-weight: 700; }
	&:disabled { opacity: .45; cursor: default; }
}

.pill {
	width: 100%;
	height: 38px;
	padding: 0 12px;
	font-weight: 500;

	i { flex: none; font-size: 15px; }
	span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

	/* 何も決めていないカプセルは文字を控えめに */
	&:not([data-set]):not([aria-pressed='true']) span { color: var(--htc-sub); }
	&[aria-pressed='true'] i { color: inherit !important; }
}

.chip {
	height: 36px;
	padding: 0 12px;
	font-weight: 700;
}

.editorCollapse {
	display: grid;
	grid-template-rows: 0fr;
	transition: grid-template-rows .4s cubic-bezier(.2, .8, .2, 1);
}

.editorCollapse[data-open='true'] { grid-template-rows: 1fr; }

.editorInner { min-height: 0; overflow: hidden; }

.editor {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding-top: 2px;
}

.fieldGrid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 2px;
	padding: 8px 12px;
	border: 1px solid var(--htc-line);
	border-radius: 14px;
	background: var(--htc-panel2);

	> span { font-size: 11px; font-weight: 700; color: var(--htc-sub); }

	input, textarea {
		min-width: 0;
		padding: 0;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--htc-text);
		color-scheme: inherit;
		font: inherit;
	}

	input {
		height: 26px;
		font-size: 15px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	textarea {
		resize: vertical;
		min-height: 44px;
		font-size: 14px;
	}

	&[data-disabled] { opacity: .5; }
}

.chipRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.rowLabel {
	font-size: 12px;
	font-weight: 700;
	color: var(--htc-sub);
}

.option {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 48px;
	padding: 6px 14px;
	border: 1px solid var(--htc-line);
	border-radius: 16px;
	background: var(--htc-panel2);
	color: var(--htc-text);
	font: inherit;
	text-align: left;
	cursor: pointer;

	> i { flex: none; font-size: 18px; }
	&[aria-checked='true'] { border-color: var(--htc-accent); box-shadow: inset 0 0 0 1px var(--htc-accent); }
	&:disabled { opacity: .45; cursor: default; }
}

.optionText {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;

	b { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	span { font-size: 12px; font-weight: 400; color: var(--htc-sub); }
}

.folderEmoji { margin-right: 6px; }

.folderForm {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px;
	border: 1px dashed var(--htc-line2);
	border-radius: 16px;
}

.folderColors {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	padding: 3px;
}

.folderColor {
	display: grid;
	place-items: center;
	width: 38px;
	height: 38px;
	border: 1px solid var(--htc-line);
	border-radius: 999px;
	background: var(--htc-panel2);
	color: var(--htc-folder-color, var(--htc-sub));
	font-size: 18px;
	cursor: pointer;

	&[aria-checked='true'] { box-shadow: 0 0 0 2px var(--htc-panel), 0 0 0 4px var(--htc-text); }
	&:disabled { opacity: .45; cursor: default; }
}

.chip[data-primary] { border-color: var(--htc-accent); background: var(--htc-accent); color: var(--htc-on-accent); }
.chip[data-primary]:disabled { border-color: var(--htc-line2); background: transparent; color: var(--htc-sub); }

.notice {
	margin: 0;
	padding: 10px 12px;
	border-radius: 14px;
	background: var(--htc-panel2);
	color: var(--htc-sub);
	font-size: 12.5px;
}

.subtasks {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.subtask, .subtaskAdd {
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 40px;
	padding: 0 6px 0 12px;
	border: 1px solid var(--htc-line);
	border-radius: 14px;
	background: var(--htc-panel2);

	input[type='text'] {
		flex: 1;
		min-width: 0;
		height: 36px;
		padding: 0;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--htc-text);
		font: inherit;
		font-size: 14px;
	}

	input[type='checkbox'] { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--htc-accent); }
}

.subtaskAdd { border-style: dashed; background: transparent; }

.subtaskRemove, .subtaskAdd button {
	flex: none;
	display: grid;
	place-items: center;
	width: 32px;
	height: 32px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--htc-sub);
	font-size: 16px;
	cursor: pointer;

	&:disabled { opacity: .45; cursor: default; }
}

.subtaskAdd button:not(:disabled) { background: var(--htc-accent); color: var(--htc-on-accent); }

.slotBox {
	min-width: 0;
	padding: 10px;
	border-radius: 16px;
	background: var(--htc-panel2);
}

.dashed {
	height: 36px;
	padding: 0 14px;
	border: 1px dashed var(--htc-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--htc-text);
	font: inherit;
	font-size: 13px;
	cursor: pointer;

	&:disabled { opacity: .45; cursor: default; }
}

.foot {
	display: flex;
	align-items: center;
	gap: 6px;
}

.tool {
	position: relative;
	display: grid;
	place-items: center;
	flex: none;
	width: 44px;
	height: 44px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--htc-text);
	font-size: 20px;
	cursor: pointer;

	&[aria-pressed='true'] { background: var(--htc-soft); box-shadow: inset 0 0 0 1.5px var(--htc-accent); }
	&:disabled { opacity: .45; cursor: default; }

	/* メモ・サブタスクが入っているときの小さな点 */
	&[data-set]::after { content: ''; position: absolute; top: 9px; right: 9px; width: 7px; height: 7px; border-radius: 999px; background: var(--htc-accent); }
}

.status {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	color: var(--htc-sub);
	font-size: 12px;
}

.submit {
	display: grid;
	place-items: center;
	flex: none;
	width: 48px;
	height: 48px;
	border: 0;
	border-radius: 999px;
	background: var(--htc-accent);
	color: var(--htc-on-accent);
	font-size: 22px;
	cursor: pointer;
	transition: background-color .3s, color .3s;

	&[aria-disabled='true'] { background: var(--htc-panel2); color: var(--htc-sub); cursor: default; }
}

.spin { animation: htcSpin 1s linear infinite; }

@keyframes htcSpin { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
	.editorCollapse, .pill, .chip, .submit { transition: none !important; }
	.spin { animation: none; }
}
</style>
