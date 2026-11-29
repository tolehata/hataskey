<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-20 利用者の指示): 新しいデザイン（look）のカレンダーの「予定を作成」の欄。キャンバス「Hatask カレンダー（PC/スマホ）：作り直し案」の形。
見出し（絵文字・タイトル・閉じる）→ 設定のカプセル（日時・公開範囲・くり返し・通知の2列）→ 開いたカプセルの設定 → 下の段（テンプレート・絵文字と色・送る ↑）。
中身（日付の検証・保存・テンプレート・メンバー選び）は pages/hatask.vue のものをそのまま使い、ここは表示と入力だけ（変更は emit で返す）。
PC はカレンダーの右のパネルの上で、閉じているあいだは「＋ 予定を作成」の1本のピル（collapsible）。スマホは下のナビのケース（作成の面）の中に開いたまま出る。
-->
<template>
<section
	ref="rootEl"
	:class="$style.root"
	:data-open="isOpen"
	:data-collapsible="collapsible"
	data-hatask-event-composer
	:aria-label="headingLabel"
>
	<div v-if="collapsible" :class="$style.closedRow" :inert="isOpen" :aria-hidden="isOpen">
		<button type="button" :class="$style.openButton" :disabled="readOnly" :aria-label="`${dateLabel} ${labels.create}`" :aria-expanded="isOpen" @click="expand">
			<span :class="$style.openInner"><span :class="$style.openPlus"><i class="ti ti-plus" aria-hidden="true"></i></span><span>{{ labels.create }}</span></span>
		</button>
	</div>

	<div :class="$style.collapse" :data-open="isOpen">
		<div :class="$style.collapseInner" :inert="!isOpen" :aria-hidden="!isOpen">
			<div :class="$style.body">
				<header :class="$style.head">
					<button type="button" :class="$style.emojiButton" :style="{ '--hec-color': draft.color }" :aria-label="`${labels.style}: ${draft.emoji}`" :aria-pressed="editor === 'style'" :aria-controls="editorId" @click="toggleEditor('style')"><HataskEmoji :emoji="draft.emoji"/></button>
					<label :class="$style.titleField">
						<span :class="$style.titleLabel">{{ headingLabel }}</span>
						<input ref="titleEl" :value="draft.title" type="text" :placeholder="labels.titlePlaceholder" :disabled="readOnly" maxlength="200" @input="emit('title', ($event.target as HTMLInputElement).value)" @keydown.enter.exact.prevent="submit" @keydown.esc.stop="dismiss">
					</label>
					<button v-if="showDismissButton" type="button" :class="$style.close" :aria-label="labels.dismiss" @click="dismiss"><i class="ti ti-x" aria-hidden="true"></i></button>
				</header>

				<div :class="$style.pills" role="group" :aria-label="labels.settings">
					<button
						v-for="pill in pills"
						:key="pill.id"
						type="button"
						:class="$style.pill"
						:aria-pressed="editor === pill.id"
						:aria-controls="editorId"
						:aria-label="`${pill.name}: ${pill.ariaValue}`"
						@click="toggleEditor(pill.id)"
					>
						<i :class="pill.icon" aria-hidden="true"></i><span>{{ pill.label }}</span>
					</button>
				</div>

				<div :id="editorId" :class="$style.editorCollapse" :data-open="editor !== null">
					<div :class="$style.editorInner">
						<div v-if="editor === 'time'" :class="$style.editor">
							<div :class="$style.fieldGrid">
								<label :class="$style.field"><span>{{ labels.startDate }}</span><input :value="draft.date" type="date" :disabled="readOnly" @change="emit('date', 'start', ($event.target as HTMLInputElement).value)"></label>
								<label :class="$style.field"><span>{{ labels.endDate }}</span><input :value="draft.dateEnd || draft.date" :min="draft.date" type="date" :disabled="readOnly" @change="emit('date', 'end', ($event.target as HTMLInputElement).value)"></label>
							</div>
							<button type="button" role="switch" :class="$style.switchRow" :aria-checked="draft.allDay" :disabled="readOnly" @click="emit('set', { allDay: !draft.allDay })">
								<i class="ti ti-sun" aria-hidden="true"></i><span>{{ labels.allDay }}</span><span :class="$style.switch" aria-hidden="true"></span>
							</button>
							<template v-if="!draft.allDay">
								<div :class="$style.fieldGrid">
									<label :class="$style.field"><span>{{ labels.startTime }}</span><input :value="draft.timeStart" type="time" :disabled="readOnly" @change="emit('time', 'start', ($event.target as HTMLInputElement).value)"></label>
									<label :class="$style.field"><span>{{ labels.endTime }}</span><input :value="draft.timeEnd" type="time" :disabled="readOnly" @change="emit('time', 'end', ($event.target as HTMLInputElement).value)"></label>
								</div>
								<div :class="$style.chipRow" role="group" :aria-label="labels.lengthHint">
									<span :class="$style.rowLabel">{{ labels.length }}</span>
									<button v-for="length in lengths" :key="length.minutes" type="button" :class="$style.chip" :aria-pressed="currentLength === length.minutes" :disabled="readOnly" @click="emit('length', length.minutes)">{{ length.label }}</button>
								</div>
							</template>
						</div>

						<div v-else-if="editor === 'visibility'" :class="$style.editor">
							<button
								v-for="option in visibilityOptions"
								:key="option.id"
								type="button"
								:class="$style.option"
								:aria-pressed="draft.visibility === option.id"
								:disabled="readOnly"
								@click="emit('visibility', option.id)"
							>
								<i :class="option.icon" aria-hidden="true"></i>
								<span :class="$style.optionText"><b>{{ option.label }}</b><span>{{ option.description }}</span></span>
								<i v-if="draft.visibility === option.id" class="ti ti-check" aria-hidden="true"></i>
							</button>
							<div v-if="draft.visibility === 'specified'" :class="$style.slotBox"><slot name="members"></slot></div>
							<button v-if="draft.visibility !== 'private'" type="button" role="switch" :class="$style.switchRow" :aria-checked="draft.rsvp" :disabled="readOnly" @click="emit('set', { rsvp: !draft.rsvp })">
								<i class="ti ti-hand-stop" aria-hidden="true"></i><span :class="$style.optionText"><b>{{ labels.rsvp }}</b><span>{{ labels.rsvpHint }}</span></span><span :class="$style.switch" aria-hidden="true"></span>
							</button>
						</div>

						<div v-else-if="editor === 'repeat'" :class="$style.editor">
							<p v-if="draft.visibility !== 'private'" :class="$style.notice">{{ labels.repeatPrivateOnly }}</p>
							<div :class="$style.chipRow" role="group" :aria-label="labels.repeat">
								<button
									v-for="frequency in frequencies"
									:key="frequency.id"
									type="button"
									:class="$style.chip"
									:aria-pressed="draft.recurrence.frequency === frequency.id"
									:disabled="readOnly || (draft.visibility !== 'private' && frequency.id !== 'none')"
									@click="emit('set', { recurrence: { frequency: frequency.id, interval: 1 } })"
								>
									{{ frequency.label }}
								</button>
							</div>
							<div v-if="draft.recurrence.frequency !== 'none'" :class="$style.stepper">
								<button type="button" :aria-label="labels.intervalDown" :disabled="readOnly || draft.recurrence.interval <= 1" @click="stepInterval(-1)"><i class="ti ti-minus" aria-hidden="true"></i></button>
								<span aria-live="polite">{{ intervalLabel }}</span>
								<button type="button" :aria-label="labels.intervalUp" :disabled="readOnly || draft.recurrence.interval >= MAX_INTERVAL" @click="stepInterval(1)"><i class="ti ti-plus" aria-hidden="true"></i></button>
							</div>
						</div>

						<div v-else-if="editor === 'notify'" :class="$style.editor">
							<button type="button" role="switch" :class="$style.switchRow" :aria-checked="draft.notify" :disabled="readOnly" @click="emit('set', { notify: !draft.notify })">
								<i class="ti ti-bell" aria-hidden="true"></i><span>{{ labels.notify }}</span><span :class="$style.switch" aria-hidden="true"></span>
							</button>
							<div v-if="draft.notify" :class="$style.chipRow" role="group" :aria-label="labels.notifyTiming">
								<button v-for="timing in timings" :key="timing" type="button" :class="$style.chip" :aria-pressed="draft.notifyTimings.includes(timing)" :disabled="readOnly" @click="emit('timing', timing)">{{ timingLabel(timing) }}</button>
							</div>
						</div>

						<div v-else-if="editor === 'style'" :class="$style.editor">
							<div :class="$style.colors" role="radiogroup" :aria-label="labels.color">
								<button v-for="color in colors" :key="color" type="button" role="radio" :class="$style.color" :style="{ background: color }" :aria-checked="draft.color === color" :aria-label="`${labels.color}: ${color}`" :disabled="readOnly" @click="emit('set', { color })"><i v-if="draft.color === color" class="ti ti-check" aria-hidden="true"></i></button>
							</div>
							<div :class="$style.emojis" role="radiogroup" :aria-label="labels.emoji">
								<button v-for="emoji in emojis" :key="emoji" type="button" role="radio" :class="$style.emoji" :aria-checked="draft.emoji === emoji" :aria-label="`${labels.emoji}: ${emoji}`" :disabled="readOnly" @click="emit('set', { emoji })"><HataskEmoji :emoji="emoji"/></button>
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
					<button type="button" :class="$style.tool" :aria-label="labels.style" :title="labels.style" :aria-pressed="editor === 'style'" :aria-controls="editorId" @click="toggleEditor('style')"><i class="ti ti-palette" aria-hidden="true"></i></button>
					<span :class="$style.status" role="status" aria-live="polite">{{ statusText }}</span>
					<button type="button" :class="$style.submit" :data-state="state" :aria-label="submitLabel" :title="submitLabel" :aria-disabled="!canSubmit" @click="submit">
						<i v-if="state === 'saving'" class="ti ti-loader-2" :class="$style.spin" aria-hidden="true"></i>
						<i v-else-if="state === 'success'" class="ti ti-check" aria-hidden="true"></i>
						<i v-else class="ti ti-arrow-up" aria-hidden="true"></i>
					</button>
				</footer>
			</div>
		</div>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import type { HataskEventComposerDraft, HataskEventComposerLabels, HataskEventComposerVisibility } from './hatask-event-composer.js';
import HataskEmoji from '@/components/HataskEmoji.vue';
import { focusEditable } from '@/utility/focus-editable.js';

const MAX_INTERVAL = 30;

const props = withDefaults(defineProps<{
	draft: HataskEventComposerDraft;
	labels: HataskEventComposerLabels;
	/** 見出しに出す、予定の日付（「11/20（金）」） */
	dateLabel: string;
	editing?: boolean;
	state?: 'idle' | 'saving' | 'success' | 'error';
	readOnly?: boolean;
	/** PC：閉じているあいだは「＋ 予定を作成」のピルだけ。false（スマホの作成の面）はいつも開いている */
	collapsible?: boolean;
	showDismissButton?: boolean;
	expanded?: boolean;
	colors: readonly string[];
	emojis: readonly string[];
	timings: readonly string[];
	timingLabel: (timing: string) => string;
	membersCount?: number;
	templatesDisabled?: boolean;
}>(), { editing: false, state: 'idle', readOnly: false, collapsible: false, showDismissButton: true, expanded: false, membersCount: 0, templatesDisabled: false });

const emit = defineEmits<{
	(ev: 'update:expanded', expanded: boolean): void;
	(ev: 'title', value: string): void;
	(ev: 'set', patch: Partial<HataskEventComposerDraft>): void;
	(ev: 'date', which: 'start' | 'end', value: string): void;
	(ev: 'time', which: 'start' | 'end', value: string): void;
	(ev: 'length', minutes: number): void;
	(ev: 'visibility', value: HataskEventComposerVisibility): void;
	(ev: 'timing', timing: string): void;
	(ev: 'saveTemplate'): void;
	(ev: 'submit'): void;
	(ev: 'dismiss'): void;
}>();

type EditorId = 'time' | 'visibility' | 'repeat' | 'notify' | 'style' | 'template';

const rootEl = ref<HTMLElement | null>(null);
const titleEl = ref<HTMLInputElement | null>(null);
const editor = ref<EditorId | null>(null);
const editorId = `hatask-event-composer-editor-${useId()}`;
const isOpen = computed(() => !props.collapsible || props.expanded);

const headingLabel = computed(() => `${props.editing ? props.labels.edit : props.labels.create}（${props.dateLabel}）`);
const canSubmit = computed(() => !props.readOnly && props.state !== 'saving' && props.draft.title.trim().length > 0);
const submitLabel = computed(() => props.state === 'success' ? props.labels.saved : props.editing ? props.labels.update : props.labels.submit);
const statusText = computed(() => props.state === 'saving' ? props.labels.saving : props.state === 'error' ? props.labels.failed : '');

function minutesOf(value: string): number {
	const match = /^(\d{2}):(\d{2})$/.exec(value);
	return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

const lengths = computed(() => [
	{ minutes: 30, label: props.labels.minutes(30) },
	{ minutes: 60, label: props.labels.hours(1) },
	{ minutes: 120, label: props.labels.hours(2) },
]);
const currentLength = computed(() => props.draft.date === (props.draft.dateEnd || props.draft.date) ? minutesOf(props.draft.timeEnd) - minutesOf(props.draft.timeStart) : NaN);

const visibilityOptions = computed(() => [
	{ id: 'private' as const, label: props.labels.private, description: props.labels.privateHint, icon: 'ti ti-lock' },
	{ id: 'public' as const, label: props.labels.public, description: props.labels.publicHint, icon: 'ti ti-world' },
	{ id: 'specified' as const, label: props.labels.members, description: props.labels.membersHint, icon: 'ti ti-users' },
]);
const frequencies = computed(() => [
	{ id: 'none', label: props.labels.repeatNone },
	{ id: 'daily', label: props.labels.daily },
	{ id: 'weekly', label: props.labels.weekly },
	{ id: 'monthly', label: props.labels.monthly },
	{ id: 'yearly', label: props.labels.yearly },
]);
const intervalLabel = computed(() => props.labels.interval(props.draft.recurrence.frequency, Math.max(1, props.draft.recurrence.interval || 1)));

const pills = computed(() => {
	const draft = props.draft;
	const multiDay = (draft.dateEnd || draft.date) !== draft.date;
	const timeText = draft.allDay ? props.labels.allDay : `${draft.timeStart}–${draft.timeEnd}`;
	// 日付は見出しにあるので、カプセルは時刻だけ（何日かにまたがるときだけ終わりの日）
	const timeLabel = multiDay ? `〜${shortDate(draft.dateEnd)} ${timeText}` : timeText;
	const visibilityLabel = draft.visibility === 'specified' ? `${props.labels.members} ${props.membersCount}` : draft.visibility === 'public' ? props.labels.public : props.labels.private;
	const rsvpSuffix = draft.rsvp && draft.visibility !== 'private' ? ` · ${props.labels.rsvp}` : '';
	const frequency = frequencies.value.find(item => item.id === draft.recurrence.frequency);
	const repeatLabel = draft.recurrence.frequency === 'none' ? props.labels.repeatNone : (draft.recurrence.interval > 1 ? intervalLabel.value : frequency?.label ?? props.labels.repeatNone);
	const notifyLabel = !draft.notify || draft.notifyTimings.length === 0 ? props.labels.notifyOff
		: draft.notifyTimings.length > 1 ? `${props.timingLabel(draft.notifyTimings[0])} ${props.labels.moreTimings(draft.notifyTimings.length - 1)}`
		: props.timingLabel(draft.notifyTimings[0]);
	return [
		{ id: 'time' as const, name: props.labels.time, icon: draft.allDay ? 'ti ti-sun' : 'ti ti-clock', label: timeLabel, ariaValue: `${props.dateLabel} ${timeLabel}` },
		{ id: 'visibility' as const, name: props.labels.visibility, icon: draft.visibility === 'specified' ? 'ti ti-users' : draft.visibility === 'public' ? 'ti ti-world' : 'ti ti-lock', label: visibilityLabel + rsvpSuffix, ariaValue: visibilityLabel + rsvpSuffix },
		{ id: 'repeat' as const, name: props.labels.repeat, icon: 'ti ti-repeat', label: repeatLabel, ariaValue: repeatLabel },
		{ id: 'notify' as const, name: props.labels.notify, icon: 'ti ti-bell', label: notifyLabel, ariaValue: notifyLabel },
	];
});

function shortDate(value: string): string {
	const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(value);
	return match ? `${Number(match[1])}/${Number(match[2])}` : value;
}

function toggleEditor(id: EditorId): void {
	editor.value = editor.value === id ? null : id;
}

function stepInterval(delta: number): void {
	const next = Math.min(MAX_INTERVAL, Math.max(1, (props.draft.recurrence.interval || 1) + delta));
	emit('set', { recurrence: { frequency: props.draft.recurrence.frequency, interval: next } });
}

function expand(): void {
	emit('update:expanded', true);
	void nextTick(() => focusEditable(titleEl.value));
}

function dismiss(): void {
	editor.value = null;
	if (props.collapsible) emit('update:expanded', false);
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
	if (state === 'success') editor.value = null;
});

defineExpose({
	focus: () => focusEditable(titleEl.value),
	openEditor: (id: EditorId) => { editor.value = id; },
});
</script>

<style lang="scss" module>
.root {
	--hec-panel: var(--hl-panel, var(--surface));
	--hec-panel2: var(--hl-panel2, var(--bg));
	--hec-line: var(--hl-line, var(--rule));
	--hec-line2: var(--hl-line2, var(--rule));
	--hec-text: var(--hl-text, var(--fg));
	--hec-sub: var(--hl-sub, var(--fg-2));
	--hec-accent: var(--hl-accent, var(--accent));
	--hec-on-accent: var(--hl-on-accent, var(--on-accent));
	--hec-soft: var(--hl-accent-soft, color-mix(in srgb, var(--hec-accent) 12%, transparent));
	box-sizing: border-box;
	min-width: 0;
	color: var(--hec-text);
	font-size: 14px;
	line-height: 1.55;
}

.root[data-collapsible='true'] {
	border-radius: 999px;
	border: 1px solid var(--hec-line);
	background: var(--hec-panel);
	overflow: hidden;
	transition: border-radius .45s cubic-bezier(.2, .8, .2, 1), box-shadow .45s, border-color .45s;
}

.root[data-collapsible='true'][data-open='true'] {
	border-radius: 24px;
	border-color: var(--hec-line2);
	box-shadow: 0 18px 40px -24px rgba(0, 0, 0, .45);
}

.closedRow {
	display: grid;
	grid-template-rows: 1fr;
	transition: grid-template-rows .45s cubic-bezier(.2, .8, .2, 1);
}

.root[data-open='true'] .closedRow { grid-template-rows: 0fr; }

/* 閉じたピル。0fr に畳めるよう、ボタン自体は高さを持たず、中（openInner）が 50px */
.openButton {
	min-height: 0;
	overflow: hidden;
	display: block;
	padding: 0;
	border: 0;
	background: transparent;
	color: inherit;
	font: inherit;
	font-weight: 700;
	cursor: pointer;

	&:disabled { cursor: default; opacity: .55; }
}

.openInner {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 10px;
	height: 50px;
}

.openPlus {
	display: grid;
	place-items: center;
	width: 36px;
	height: 36px;
	border-radius: 999px;
	background: var(--hec-accent);
	color: var(--hec-on-accent);
	font-size: 18px;
}

.collapse {
	display: grid;
	grid-template-rows: 0fr;
	transition: grid-template-rows .45s cubic-bezier(.2, .8, .2, 1);
}

.collapse[data-open='true'] { grid-template-rows: 1fr; }

.collapseInner { min-height: 0; overflow: hidden; }

/* PC（右の列）：中身が画面より高くなったら、ケースの中でスクロールする */
.root[data-collapsible='true'] .collapseInner { overflow-y: auto; max-height: min(680px, calc(100dvh - 300px)); overscroll-behavior: contain; }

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

.emojiButton {
	flex: none;
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	border: 0;
	border-radius: 16px;
	background: color-mix(in srgb, var(--hec-color) 20%, transparent);
	box-shadow: inset 0 0 0 2px var(--hec-color);
	font-size: 22px;
	cursor: pointer;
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
		color: var(--hec-text);
		font: inherit;
		font-size: 16px;
		font-weight: 700;

		&::placeholder { color: var(--hec-sub); font-weight: 500; }
	}
}

/* フォーカスは枠ではなく、タイトルの下線で見せる（カレンダーの枠の外の3pxの輪を上書き） */
.root[data-hatask-event-composer] .titleField input:focus-visible {
	outline: none;
	box-shadow: inset 0 -2px 0 var(--hec-accent);
}

.titleLabel {
	font-size: 11px;
	font-weight: 700;
	color: var(--hec-sub);
}

.close {
	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border: 0;
	border-radius: 999px;
	background: var(--hec-panel2);
	color: var(--hec-text);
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
	border: 1px solid var(--hec-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hec-text);
	font: inherit;
	font-size: 13px;
	white-space: nowrap;
	cursor: pointer;
	transition: background-color .2s, border-color .2s, color .2s;

	&[aria-pressed='true'] { border-color: var(--hec-accent); background: var(--hec-accent); color: var(--hec-on-accent); font-weight: 700; }
	&:disabled { opacity: .45; cursor: default; }
}

.pill {
	width: 100%;
	height: 38px;
	padding: 0 12px;
	font-weight: 500;

	i { flex: none; font-size: 15px; }
	span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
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
	gap: 10px;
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
	border: 1px solid var(--hec-line);
	border-radius: 14px;
	background: var(--hec-panel2);

	> span { font-size: 11px; font-weight: 700; color: var(--hec-sub); }

	input {
		min-width: 0;
		height: 26px;
		padding: 0;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--hec-text);
		color-scheme: inherit;
		font: inherit;
		font-size: 15px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
}

.switchRow {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 44px;
	padding: 0 4px;
	border: 0;
	background: transparent;
	color: var(--hec-text);
	font: inherit;
	font-weight: 700;
	text-align: left;
	cursor: pointer;

	> i { font-size: 18px; }
	> span:not(.switch) { flex: 1; }
	&:disabled { opacity: .45; cursor: default; }
}

.switch {
	position: relative;
	flex: none;
	width: 44px;
	height: 26px;
	border-radius: 999px;
	background: var(--hec-line2);
	transition: background-color .3s;

	&::after {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 20px;
		height: 20px;
		border-radius: 999px;
		background: var(--hec-panel);
		transition: transform .3s cubic-bezier(.2, .75, .2, 1), background-color .3s;
	}
}

.switchRow[aria-checked='true'] .switch {
	background: var(--hec-accent);

	&::after { background: var(--hec-on-accent); transform: translateX(18px); }
}

.chipRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.rowLabel {
	flex: none;
	font-size: 12px;
	font-weight: 700;
	color: var(--hec-sub);
}

.option {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 52px;
	padding: 6px 14px;
	border: 1px solid var(--hec-line);
	border-radius: 16px;
	background: var(--hec-panel2);
	color: var(--hec-text);
	font: inherit;
	text-align: left;
	cursor: pointer;

	> i { flex: none; font-size: 18px; }
	&[aria-pressed='true'] { border-color: var(--hec-accent); background: var(--hec-accent); color: var(--hec-on-accent); }
	&:disabled { opacity: .45; cursor: default; }
}

.optionText {
	flex: 1;
	display: flex;
	flex-direction: column;

	b { font-size: 14px; }
	span { font-size: 12px; font-weight: 400; color: var(--hec-sub); }
}

.option[aria-pressed='true'] .optionText span { color: inherit; }

.slotBox {
	min-width: 0;
	padding: 10px;
	border-radius: 16px;
	background: var(--hec-panel2);
}

.notice {
	margin: 0;
	padding: 10px 12px;
	border-radius: 14px;
	background: var(--hec-panel2);
	color: var(--hec-sub);
	font-size: 12.5px;
}

.stepper {
	display: flex;
	align-items: center;
	gap: 10px;

	button {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: 1px solid var(--hec-line2);
		border-radius: 999px;
		background: transparent;
		color: var(--hec-text);
		cursor: pointer;

		&:disabled { opacity: .45; cursor: default; }
	}

	span { min-width: 96px; text-align: center; font-weight: 700; }
}

.colors {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	// 旗鯖fork(2026-11-21 利用者の指摘): 選んだ色の輪（外側 4px）が、開閉の .editorInner の overflow: hidden で左端と上端を切られていた。輪の分の余白を取る
	padding: 4px;
}

.color {
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border: 0;
	border-radius: 999px;
	box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .12);
	color: #1A1A1A;
	cursor: pointer;

	&[aria-checked='true'] { box-shadow: 0 0 0 2px var(--hec-panel), 0 0 0 4px var(--hec-text); }
}

.emojis {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
	gap: 4px;
}

.emoji {
	height: 40px;
	border: 0;
	border-radius: 12px;
	background: transparent;
	font-size: 20px;
	cursor: pointer;

	&[aria-checked='true'] { background: var(--hec-soft); box-shadow: inset 0 0 0 1.5px var(--hec-accent); }
}

.dashed {
	height: 40px;
	border: 1px dashed var(--hec-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hec-text);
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
	display: grid;
	place-items: center;
	flex: none;
	width: 44px;
	height: 44px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hec-text);
	font-size: 20px;
	cursor: pointer;

	&[aria-pressed='true'] { background: var(--hec-soft); box-shadow: inset 0 0 0 1.5px var(--hec-accent); }
	&:disabled { opacity: .45; cursor: default; }
}

.status {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	color: var(--hec-sub);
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
	background: var(--hec-accent);
	color: var(--hec-on-accent);
	font-size: 22px;
	cursor: pointer;
	transition: background-color .3s, color .3s;

	&[aria-disabled='true'] { background: var(--hec-panel2); color: var(--hec-sub); cursor: default; }
}

.spin { animation: hecSpin 1s linear infinite; }

@keyframes hecSpin { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
	.root, .closedRow, .collapse, .editorCollapse, .switch, .switch::after { transition: none !important; }
	.spin { animation: none; }
}
</style>
