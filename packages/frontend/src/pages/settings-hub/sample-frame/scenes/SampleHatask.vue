<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- テーマの見本：Hatask のホーム（HataskNewHome）。見本の予定・ToDo・気分・食事を渡し、読むだけ（readOnly）で描く -->
<template>
<div :class="$style.root" :data-device="device" :data-hatask-sample="copy.todo1">
	<HataskNewHome
		:theme="look"
		:layout="device === 'phone' ? 'mobile' : 'desktop'"
		:now="now"
		:actions="actions"
		:readOnly="true"
		:events="events"
		:todos="todos"
		:folders="folders"
		:moods="moods"
		:meals="meals"
		:flower="flower"
		:counts="{ calendar: events.length, todo: todos.length, meal: meals.length, feedback: 0 }"
		:countsKnown="true"
	/>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { SampleDevice } from './index.js';
import HataskNewHome from '@/components/hatask/HataskNewHome.vue';
import { i18n } from '@/i18n.js';
import type { HataTheme } from '@/theme/hata-theme.js';
import { hataLookFromTheme } from '@/utility/hata-look.js';
import type { HataskNewHomeActions, HataskNewHomeFlower, HtnEvent, HtnFolder, HtnMeal, HtnMood, HtnTodo } from '@/utility/hatask-new-home.js';

const props = defineProps<{ device: SampleDevice; theme: HataTheme }>();

const copy = i18n.ts._hata._settingsHub._theme._make._sample;
const look = computed(() => hataLookFromTheme(props.theme));

const now = new Date();
const day = (offset: number) => {
	const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const today = day(0);
const nothing = () => undefined;
const nothingAsync = async () => undefined;
const actions: HataskNewHomeActions = {
	navigate: nothing, openDate: nothing, openEvent: nothing, createEvent: nothing,
	completeTodo: nothingAsync, undo: nothingAsync, addTodo: nothingAsync, answerRsvp: nothingAsync,
	recordMood: nothingAsync, recordMeal: nothing, water: nothingAsync, openApp: nothing, openEarthquake: nothing, openRecipe: nothing,
};
const events: HtnEvent[] = [
	{ id: 'e1', title: copy.event1, date: today, timeStart: '09:00', timeEnd: '09:45' },
	{ id: 'e2', title: copy.event2, date: today, timeStart: '15:30', timeEnd: '16:30' },
];
const todos: HtnTodo[] = [
	{ id: 't1', text: copy.todo1, done: false, due: today, folder: 'life', priority: 'high' },
	{ id: 't2', text: copy.todo2, done: false, due: day(3), folder: 'work', subtasks: [{ done: true }, { done: false }] },
	{ id: 't3', text: copy.todo3, done: true, due: today, folder: 'life' },
];
const folders: HtnFolder[] = [{ id: 'life', name: copy.folderLife, position: 0 }, { id: 'work', name: copy.folderWork, position: 1 }];
const moods: HtnMood[] = [{ date: today, time: '09:00', level: 4 }];
const meals: HtnMeal[] = [{ date: today, slot: 'breakfast', note: copy.meal }];
const flower: HataskNewHomeFlower = { name: copy.flower, progress: 60, drops: 8, collected: 12, canWater: false };
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	min-height: 100vh;
	background: var(--hl-bg);
	color: var(--hl-text);
}
</style>
