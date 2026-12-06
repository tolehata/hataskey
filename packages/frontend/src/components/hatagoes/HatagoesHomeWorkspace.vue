<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<section v-show="visible" :class="$style.workspace" :data-compact="compact" :aria-label="workspaceCopy.todosFocusTimer">
	<section :class="$style.todos" data-workspace-todos :aria-label="workspaceCopy.workTodos" :aria-busy="todoStatus === 'loading'">
		<header :class="$style.header"><h2><i class="ti ti-checkbox" aria-hidden="true"></i>ToDo<small v-if="todoStatus === 'ready' && !todoData.unavailable">{{ workspaceCopyX.remaining({ p: todoData.total ?? todoData.rows.length }) }}</small></h2><button type="button" :aria-label="workspaceCopy.openTodos" :title="workspaceCopy.openTodos" @click="emit('navigate', todoPath)"><i class="ti ti-arrow-up-right" aria-hidden="true"></i></button></header>
		<div v-if="todoStatus === 'loading'" :class="$style.empty" role="status">{{ workspaceCopy.loading }}</div>
		<div v-else-if="todoStatus === 'error'" :class="$style.empty" role="alert"><span>{{ workspaceCopy.couldNotLoad }}</span><button type="button" @click="emit('retryTodo')">{{ workspaceCopy.retry }}</button></div>
		<div v-else-if="todoData.unavailable" :class="$style.empty">{{ workspaceCopy.todosUnavailable }}</div>
		<ul v-else-if="todoData.rows.length" :class="$style.todoList">
			<li v-for="todo in todoData.rows.slice(0, 2)" :key="todo.id">
				<button type="button" :disabled="busyTodoIds.includes(todo.id)" :aria-label="workspaceCopyX.complete({ title: todo.title })" @click="emit('toggleTodo', todo.id)"><i :class="busyTodoIds.includes(todo.id) ? 'ti ti-hourglass' : 'ti ti-square'" aria-hidden="true"></i></button>
				<button type="button" :class="$style.todoCopy" :title="todo.title" @click="emit('navigate', todo.path)"><strong>{{ todo.title }}</strong><small v-if="todo.detail">{{ todo.detail }}</small></button>
				<span v-if="todo.priority && todo.priority !== 'none'" :class="$style.priority" :data-priority="todo.priority">{{ priorityLabel[todo.priority] }}</span>
			</li>
		</ul>
		<div v-else :class="$style.empty">{{ workspaceCopy.noOpenTodos }}</div>
	</section>
	<section :class="$style.timer" :aria-label="workspaceCopy.focusTimer">
		<form v-if="editingDurations" :class="$style.timerForm" @submit.prevent="applyDurations">
			<header :class="$style.header"><h2>{{ workspaceCopy.timeSettings }}<small v-if="timer.status === 'running' || timer.status === 'paused'">{{ workspaceCopy.fromNextTime }}</small></h2></header>
			<div :class="$style.durationFields">
				<label><span>{{ workspaceCopy.focusMin }}</span><input ref="focusInput" v-model="focusMinutes" type="number" inputmode="numeric" :min="HATAGOES_FOCUS_MIN_MINUTES" :max="HATAGOES_FOCUS_MAX_MINUTES" step="1" required :aria-invalid="!validMinutes(focusMinutes)" :title="workspaceCopy.minutesRange"/></label>
				<label><span>{{ workspaceCopy.breakMin }}</span><input v-model="breakMinutes" type="number" inputmode="numeric" :min="HATAGOES_FOCUS_MIN_MINUTES" :max="HATAGOES_FOCUS_MAX_MINUTES" step="1" required :aria-invalid="!validMinutes(breakMinutes)" :title="workspaceCopy.minutesRange"/></label>
			</div>
			<div :class="$style.timerActions"><button type="button" @click="closeSettings">{{ workspaceCopy.cancel }}</button><button type="submit" :class="$style.primary" :disabled="!validDurations">{{ workspaceCopy.apply }}</button></div>
		</form>
		<template v-else>
			<header :class="$style.header"><h2><i class="ti ti-hourglass" aria-hidden="true"></i>{{ workspaceCopy.timer }}</h2><div :class="$style.timerOptions"><div :class="$style.modes" role="group" :aria-label="workspaceCopy.timerType"><button type="button" :aria-pressed="timer.mode === 'focus'" :title="workspaceCopyX.focusMin2({ focus: timer.durationsMinutes.focus })" @click="chooseMode('focus')">{{ workspaceCopy.focus }}</button><button type="button" :aria-pressed="timer.mode === 'break'" :title="workspaceCopyX.breakMin2({ break: timer.durationsMinutes.break })" @click="chooseMode('break')">{{ workspaceCopy.break }}</button></div><button ref="settingsButton" type="button" :class="$style.settingsButton" :aria-label="workspaceCopy.setTimerLength" :title="workspaceCopy.setLength" @click="openSettings"><i class="ti ti-settings" aria-hidden="true"></i></button></div></header>
			<div :class="$style.clock"><output :class="$style.time" role="timer" aria-live="off" :aria-label="workspaceCopy.timeLeft">{{ timerText }}</output><p :class="$style.timerStatus" role="status">{{ timerStatus }}</p></div>
			<div :class="$style.timerActions"><button type="button" :class="$style.primary" @click="toggleTimer"><i :class="timer.status === 'running' ? 'ti ti-player-pause' : 'ti ti-player-play'" aria-hidden="true"></i>{{ timer.status === 'running' ? workspaceCopy.pause : timer.status === 'paused' ? workspaceCopy.resume : timer.status === 'finished' ? workspaceCopy.again : workspaceCopy.start }}</button><button type="button" :aria-label="workspaceCopy.resetTimer" :title="workspaceCopy.reset" @click="resetTimer"><i class="ti ti-refresh" aria-hidden="true"></i></button></div>
		</template>
	</section>
</section>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';
import type { HatagoesHomeData } from '@/utility/hatagoes-home.js';
import type { HatagoesFocusMode } from '@/utility/hatagoes-focus-timer.js';
import { configureHatagoesFocusTimer, createHatagoesFocusTimer, HATAGOES_FOCUS_MAX_MINUTES, HATAGOES_FOCUS_MIN_MINUTES, hatagoesFocusTimerKey, normalizeHatagoesFocusTimer, pauseHatagoesFocusTimer, readHatagoesFocusTimer, resetHatagoesFocusTimer, startHatagoesFocusTimer, writeHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';
import { i18n } from '@/i18n.js';
const workspaceCopy = i18n.ts._hata._hatask._goesWorkspace;
const workspaceCopyX = i18n.tsx._hata._hatask._goesWorkspace;

const props = withDefaults(defineProps<{ accountId?: string; active?: boolean; visible?: boolean; compact?: boolean; todoData: HatagoesHomeData; todoStatus: 'loading' | 'ready' | 'error'; busyTodoIds?: string[]; todoPath: string }>(), { accountId: undefined, active: true, visible: true, compact: false, busyTodoIds: () => [] });
const emit = defineEmits<{ toggleTodo: [id: string]; navigate: [path: string]; retryTodo: [] }>();
const priorityLabel = { high: workspaceCopy.high, medium: workspaceCopy.medium, low: workspaceCopy.low };
const cachedActive = ref(true);
const documentVisible = ref(!window.document.hidden);
const runningView = computed(() => props.active && props.visible && cachedActive.value && documentVisible.value);
const timer = ref(createHatagoesFocusTimer());
const editingDurations = ref(false);
const focusMinutes = ref<string | number>(25);
const breakMinutes = ref<string | number>(5);
const focusInput = ref<HTMLInputElement | null>(null);
const settingsButton = ref<HTMLButtonElement | null>(null);
const validMinutes = (value: string | number): boolean => value !== '' && Number.isInteger(Number(value)) && Number(value) >= HATAGOES_FOCUS_MIN_MINUTES && Number(value) <= HATAGOES_FOCUS_MAX_MINUTES;
const validDurations = computed(() => validMinutes(focusMinutes.value) && validMinutes(breakMinutes.value));
const timerText = computed(() => {
	const seconds = Math.ceil(timer.value.remainingMs / 1000);
	return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
});
const timerStatus = computed(() => timer.value.status === 'finished' ? timer.value.mode === 'focus' ? workspaceCopy.focusOver : workspaceCopy.breakOver : timer.value.status === 'paused' ? workspaceCopy.paused : timer.value.mode === 'focus' ? workspaceCopy.focusTime : workspaceCopy.breakTime);
let interval: number | undefined;

function refreshTimer(): void { timer.value = normalizeHatagoesFocusTimer(timer.value); }

function persistTimer(): void { writeHatagoesFocusTimer(props.accountId, timer.value); }

function toggleTimer(): void {
	timer.value = timer.value.status === 'running' ? pauseHatagoesFocusTimer(timer.value) : startHatagoesFocusTimer(timer.value);
	persistTimer();
}

function resetTimer(): void { timer.value = resetHatagoesFocusTimer(timer.value); persistTimer(); }

function chooseMode(mode: HatagoesFocusMode): void {
	if (timer.value.mode === mode) return;
	timer.value = resetHatagoesFocusTimer(timer.value, mode);
	persistTimer();
}

async function openSettings(): Promise<void> {
	focusMinutes.value = timer.value.durationsMinutes.focus;
	breakMinutes.value = timer.value.durationsMinutes.break;
	editingDurations.value = true;
	await nextTick();
	if (runningView.value) focusInput.value?.focus();
}

async function closeSettings(): Promise<void> {
	editingDurations.value = false;
	await nextTick();
	if (runningView.value) settingsButton.value?.focus();
}

function applyDurations(): void {
	if (!validDurations.value) return;
	timer.value = configureHatagoesFocusTimer(timer.value, { focus: Number(focusMinutes.value), break: Number(breakMinutes.value) });
	persistTimer();
	void closeSettings();
}

function syncInterval(): void {
	window.clearInterval(interval);
	interval = undefined;
	if (!runningView.value) return;
	refreshTimer();
	if (timer.value.status === 'running') interval = window.setInterval(refreshTimer, 1000);
}

function visibilityChanged(): void { documentVisible.value = !window.document.hidden; }

function storageChanged(event: StorageEvent): void {
	const key = hatagoesFocusTimerKey(props.accountId);
	if (key && event.key === key) timer.value = readHatagoesFocusTimer(props.accountId);
}

watch(() => props.accountId, () => { editingDurations.value = false; timer.value = readHatagoesFocusTimer(props.accountId); }, { immediate: true });
watch([runningView, () => timer.value.status], syncInterval, { immediate: true });
onMounted(() => { window.document.addEventListener('visibilitychange', visibilityChanged); window.addEventListener('storage', storageChanged); });
onActivated(() => { cachedActive.value = true; visibilityChanged(); });
onDeactivated(() => { cachedActive.value = false; });
onUnmounted(() => {
	window.clearInterval(interval);
	window.document.removeEventListener('visibilitychange', visibilityChanged);
	window.removeEventListener('storage', storageChanged);
});
</script>

<style lang="scss" module>
.workspace { display: grid; grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr); gap: 12px; block-size: 204px; min-inline-size: 0; color: var(--fg, var(--MI_THEME-fg)); font-size: 14px; line-height: 1.35; }
.workspace[data-compact='true'] { block-size: 192px; }
.todos, .timer { display: grid; box-sizing: border-box; gap: 6px; min-inline-size: 0; min-block-size: 0; padding: 12px; border: 1px solid var(--rule, var(--MI_THEME-divider)); border-radius: var(--card-radius, 20px); background: var(--surface, var(--MI_THEME-panel)); }
.workspace[data-compact='true'] .todos, .workspace[data-compact='true'] .timer { padding: 10px; }
.todos { grid-template-rows: 44px minmax(0, 1fr); }
.timer { grid-template-rows: 44px minmax(65px, 1fr) 44px; }
.timerForm { display: contents; }
.header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-inline-size: 0; }
.header h2 { display: flex; align-items: center; gap: 6px; margin: 0; font: 700 14px/1.35 var(--htk-font-head, sans-serif); white-space: nowrap; }
.header h2 i { color: var(--accent, var(--MI_THEME-accent)); font-size: 18px; }
.header h2 small { color: var(--fg-2, var(--MI_THEME-fg)); font: 400 12px/1.35 var(--htk-font-head, sans-serif); }
.workspace button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; min-inline-size: 44px; min-block-size: 44px; padding: 0 10px; border: 1px solid var(--rule, var(--MI_THEME-divider)); border-radius: min(var(--control-radius, 12px), 12px); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.workspace button:disabled { opacity: .5; cursor: default; }
.workspace button:hover:not(:disabled) { background: color-mix(in srgb, var(--accent, var(--MI_THEME-accent)) 10%, var(--surface, var(--MI_THEME-panel))); }
.workspace button:focus-visible, .durationFields input:focus-visible { outline: 2px solid var(--accent, var(--MI_THEME-accent)); outline-offset: 2px; }
.todoList { display: grid; align-content: start; gap: 6px; margin: 0; padding: 0; list-style: none; }
.todoList li { display: flex; align-items: center; gap: 6px; min-inline-size: 0; }
.todoList .todoCopy { display: flex; flex: 1; flex-direction: column; align-items: stretch; justify-content: center; gap: 0; min-inline-size: 0; border: 0; text-align: left; }
.todoCopy strong, .todoCopy small { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.todoCopy strong { font-size: 14px; line-height: 19px; }
.todoCopy small { color: var(--fg-2, var(--MI_THEME-fg)); font-size: 12px; line-height: 17px; }
.priority { color: var(--fg-2, var(--MI_THEME-fg)); font-size: 12px; }
.priority[data-priority='high'] { color: var(--accent, var(--MI_THEME-accent)); font-weight: 700; }
.empty { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; min-inline-size: 0; color: var(--fg-2, var(--MI_THEME-fg)); font-size: 13px; }
.timerStatus { margin: 0; color: var(--fg-2, var(--MI_THEME-fg)); font-size: 12px; line-height: 17px; }
.timerOptions, .modes { display: flex; gap: 4px; }
.modes button { padding-inline: 8px; font-size: 12px; }
.modes button[aria-pressed='true'] { border-color: var(--accent, var(--MI_THEME-accent)); color: var(--accent, var(--MI_THEME-accent)); }
.workspace .settingsButton { padding: 0; }
.clock { display: grid; align-content: center; justify-items: center; gap: 2px; }
.time { font: 700 40px/1 Archivo, sans-serif; font-variant-numeric: tabular-nums; }
.timerActions { display: flex; gap: 6px; }
.timerActions .primary { flex: 1; border-color: transparent; background: var(--accent, var(--MI_THEME-accent)); color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
.timerActions .primary:hover:not(:disabled) { background: color-mix(in srgb, var(--accent, var(--MI_THEME-accent)) 88%, var(--fg, var(--MI_THEME-fg))); }
.durationFields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: center; gap: 8px; }
.durationFields label { display: grid; gap: 4px; min-inline-size: 0; font-size: 12px; line-height: 17px; }
.durationFields input { box-sizing: border-box; inline-size: 100%; min-inline-size: 0; block-size: 44px; padding: 0 8px; border: 1px solid var(--rule, var(--MI_THEME-divider)); border-radius: 8px; background: var(--surface, var(--MI_THEME-panel)); color: inherit; font: inherit; font-size: 16px; }
.durationFields input[aria-invalid='true'] { border-color: var(--MI_THEME-error); }
@container (max-width: 639px) { .workspace { grid-template-columns: minmax(0, 1fr); block-size: auto; } .todos, .timer { min-block-size: 192px; } }
</style>
