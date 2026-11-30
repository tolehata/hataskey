/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import HataskTodoComposer from './HataskTodoComposer.vue';
import type { HataskTodoComposerDraft, HataskTodoComposerFolder, HataskTodoComposerLabels } from './hatask-todo-composer.js';
import type { App } from 'vue';

const labels: HataskTodoComposerLabels = {
	create: 'ToDoを作成', edit: 'タスクを編集', titlePlaceholder: '新しいタスクを追加...', dismiss: '閉じる', settings: 'ToDoの設定',
	due: '期日', dueNone: '期日なし', dueDate: '期日', dueTime: '時刻', clearDue: '期日をなくす', clearTime: '時刻をなくす', dueTimeNeedsDate: '時刻は、期日を決めると入れられます。',
	folder: 'フォルダ', folderNone: 'フォルダなし', folderEmpty: 'フォルダはまだありません。',
	newFolder: '新しいフォルダ', folderName: 'フォルダの名前', folderNamePlaceholder: '例：買い物', folderColor: '色', folderColorNone: '色なし', addFolder: 'フォルダを追加', cancelFolder: 'キャンセル',
	priority: '優先度', priorityNone: '優先度なし', priorityLow: '低', priorityMedium: '中', priorityHigh: '高',
	priorityNoneHint: '旗を付けない', priorityLowHint: '急がない', priorityMediumHint: 'なるべく早く', priorityHighHint: 'いちばん先に',
	repeat: '繰り返し', repeatNone: '繰り返さない', daily: '毎日', weekly: '毎週', monthly: '毎月', yearly: '毎年', repeatHint: '完了にすると、次の期日の ToDo をもう1つ作ります。',
	details: 'メモとサブタスク', comment: 'メモ', commentPlaceholder: 'メモを入力', subtasks: 'サブタスク', subtaskPlaceholder: 'サブタスクを追加', addSubtask: 'サブタスクを追加',
	removeSubtask: text => `${text}を消す`, subtaskDone: text => `${text}を完了`,
	templates: 'テンプレート', saveTemplate: 'テンプレートにする',
	submit: '追加', update: '更新', saving: '保存中', saved: '保存しました', failed: '保存できませんでした',
};

const folders: HataskTodoComposerFolder[] = [{ id: 'f1', name: '仕事', emoji: '💼', color: '#64b5f6' }, { id: 'f2', name: '家', emoji: null, color: null }];

function must<T>(value: T | null | undefined, name: string): T {
	if (value == null) throw new Error(`missing: ${name}`);
	return value;
}

function draftOf(overrides: Partial<HataskTodoComposerDraft> = {}): HataskTodoComposerDraft {
	return { title: '', due: '', time: '', folder: '', priority: 'none', recurrence: 'none', comment: '', subtasks: [], ...overrides };
}

const apps: { app: App<Element>; container: HTMLElement }[] = [];
afterEach(() => { for (const { app, container } of apps.splice(0)) { app.unmount(); container.remove(); } });

function mount(props: Record<string, unknown> = {}) {
	const handlers = { title: vi.fn(), set: vi.fn(), subtask: vi.fn(), addSubtask: vi.fn(), removeSubtask: vi.fn(), createFolder: vi.fn(), saveTemplate: vi.fn(), submit: vi.fn(), dismiss: vi.fn() };
	const state = reactive<{ draft: HataskTodoComposerDraft; folders: HataskTodoComposerFolder[]; editing?: boolean }>({ draft: draftOf(), folders, ...props });
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(defineComponent({
		setup() {
			return () => h(HataskTodoComposer, {
				labels, dueLabel: (date: string, time?: string) => `${date.slice(5).replace('-', '/')}${time ? ` ${time}` : ''}`, folderColors: [{ value: '#e57373', label: '赤' }, { value: '#64b5f6', label: '青' }],
				...state,
				onTitle: handlers.title, onSet: handlers.set, onSubtask: handlers.subtask, onAddSubtask: handlers.addSubtask, onRemoveSubtask: handlers.removeSubtask, onCreateFolder: handlers.createFolder,
				onSaveTemplate: handlers.saveTemplate, onSubmit: handlers.submit, onDismiss: handlers.dismiss,
			}, { templates: () => h('div', { 'data-templates-slot': '' }, 'templates') });
		},
	}));
	app.mount(container);
	apps.push({ app, container });
	return { container, state, handlers };
}

const pills = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="ToDoの設定"] > button')];
const pill = (root: HTMLElement, name: string) => must(pills(root).find(item => item.getAttribute('aria-label')?.startsWith(`${name}:`)), `pill ${name}`);
const byText = (root: HTMLElement, text: string) => must([...root.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === text), `button ${text}`);

describe('HataskTodoComposer', () => {
	test('shows four pills in the calendar composer order and summarises what is set', async () => {
		const { container, state } = mount();
		expect(pills(container).map(item => item.textContent?.trim())).toEqual(['期日なし', 'フォルダなし', '優先度なし', '繰り返さない']);
		state.draft = draftOf({ due: '2026-11-22', time: '09:30', folder: 'f1', priority: 'high', recurrence: 'weekly' });
		await nextTick();
		expect(pills(container).map(item => item.textContent?.trim())).toEqual(['11/22 09:30', '仕事', '優先度 高', '毎週']);
		// フォルダの色をカプセルの印に使う
		expect(pill(container, 'フォルダ').querySelector('i')?.getAttribute('style')).toMatch(/#64b5f6|rgb(100, 181, 246)/u);
		expect(container.querySelector('[data-hatask-todo-composer] header')?.textContent).toContain('ToDoを作成');
	});

	test('the due editor needs a date before a time, and clearing the date clears the time', async () => {
		const { container, state, handlers } = mount();
		pill(container, '期日').click();
		await nextTick();
		const [dateInput, timeInput] = [...container.querySelectorAll<HTMLInputElement>('input[type="date"], input[type="time"]')];
		expect(timeInput.disabled).toBe(true);
		expect(container.textContent).toContain('時刻は、期日を決めると入れられます。');
		dateInput.value = '2026-11-22';
		dateInput.dispatchEvent(new Event('change'));
		expect(handlers.set).toHaveBeenLastCalledWith({ due: '2026-11-22' });
		state.draft = draftOf({ due: '2026-11-22', time: '10:00' });
		await nextTick();
		expect(container.querySelector<HTMLInputElement>('input[type="time"]')?.disabled).toBe(false);
		byText(container, '時刻をなくす').click();
		expect(handlers.set).toHaveBeenLastCalledWith({ time: '' });
		byText(container, '期日をなくす').click();
		expect(handlers.set).toHaveBeenLastCalledWith({ due: '', time: '' });
		const date = must(container.querySelector<HTMLInputElement>('input[type="date"]'), 'date');
		date.value = '';
		date.dispatchEvent(new Event('change'));
		expect(handlers.set).toHaveBeenLastCalledWith({ due: '', time: '' });
	});

	test('the folder editor lists "no folder" and every folder, and says how to make one when there is none', async () => {
		const { container, state, handlers } = mount({ draft: draftOf({ folder: 'f1' }) });
		pill(container, 'フォルダ').click();
		await nextTick();
		const radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="フォルダ"] [role="radio"]')];
		expect(radios.map(item => item.textContent?.trim())).toEqual(['フォルダなし', '💼仕事', '家']);
		expect(radios.map(item => item.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
		radios[2].click();
		expect(handlers.set).toHaveBeenLastCalledWith({ folder: 'f2' });
		radios[0].click();
		expect(handlers.set).toHaveBeenLastCalledWith({ folder: '' });
		state.folders = [];
		await nextTick();
		expect(container.textContent).toContain('フォルダはまだありません。');
	});

	test('the priority editor offers none, low, medium and high with their flag colours', async () => {
		const { container, handlers } = mount();
		pill(container, '優先度').click();
		await nextTick();
		const radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="優先度"] [role="radio"]')];
		expect(radios.map(item => item.querySelector('b')?.textContent)).toEqual(['優先度なし', '低', '中', '高']);
		expect(radios[3].querySelector('i')?.getAttribute('style')).toContain('#d9485f');
		expect(radios[2].querySelector('i')?.getAttribute('style')).toMatch(/#d28a22|rgb(210, 138, 34)/u);
		radios[3].click();
		expect(handlers.set).toHaveBeenLastCalledWith({ priority: 'high' });
	});

	test('repeat chips set the frequency and explain what completing does', async () => {
		const { container, state, handlers } = mount();
		pill(container, '繰り返し').click();
		await nextTick();
		byText(container, '毎日').click();
		expect(handlers.set).toHaveBeenLastCalledWith({ recurrence: 'daily' });
		expect(container.textContent).not.toContain('次の期日の ToDo');
		state.draft = draftOf({ recurrence: 'daily' });
		await nextTick();
		expect(container.textContent).toContain('完了にすると、次の期日の ToDo をもう1つ作ります。');
	});

	test('memo and subtasks live under the details tool, which shows a dot when something is there', async () => {
		const { container, state, handlers } = mount();
		const details = must(container.querySelector<HTMLButtonElement>('button[aria-label="メモとサブタスク"]'), 'details');
		expect(details.hasAttribute('data-set')).toBe(false);
		details.click();
		await nextTick();
		const memo = must(container.querySelector<HTMLTextAreaElement>('textarea'), 'memo');
		memo.value = '牛乳も';
		memo.dispatchEvent(new Event('input'));
		expect(handlers.set).toHaveBeenLastCalledWith({ comment: '牛乳も' });
		const add = must(container.querySelector<HTMLInputElement>('input[placeholder="サブタスクを追加"]'), 'add input');
		add.value = '卵';
		add.dispatchEvent(new Event('input'));
		await nextTick();
		add.closest('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
		expect(handlers.addSubtask).toHaveBeenLastCalledWith('卵');
		state.draft = draftOf({ subtasks: [{ id: 's1', text: '卵', done: false }] });
		await nextTick();
		expect(details.hasAttribute('data-set')).toBe(true);
		must(container.querySelector<HTMLButtonElement>('button[aria-label="卵を消す"]'), 'remove').click();
		expect(handlers.removeSubtask).toHaveBeenLastCalledWith('s1');
		const check = must(container.querySelector<HTMLInputElement>('input[type="checkbox"][aria-label="卵を完了"]'), 'check');
		check.checked = true;
		check.dispatchEvent(new Event('change'));
		expect(handlers.subtask).toHaveBeenLastCalledWith('s1', { done: true });
	});

	test('send needs a title (an edit may keep the old one), Enter sends, Esc dismisses, and the template tool shows the library', async () => {
		const { container, state, handlers } = mount();
		const submit = must(container.querySelector<HTMLButtonElement>('button[aria-label="追加"]'), 'submit');
		expect(submit.getAttribute('aria-disabled')).toBe('true');
		submit.click();
		expect(handlers.submit).not.toHaveBeenCalled();
		state.draft = draftOf({ title: '牛乳を買う' });
		await nextTick();
		expect(submit.getAttribute('aria-disabled')).toBe('false');
		const title = must(container.querySelector<HTMLInputElement>('input[type="text"]'), 'title');
		title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
		expect(handlers.submit).toHaveBeenCalledTimes(1);
		state.draft = draftOf({ title: '' });
		state.editing = true;
		await nextTick();
		expect(container.querySelector('header')?.textContent).toContain('タスクを編集');
		expect(must(container.querySelector<HTMLButtonElement>('button[aria-label="更新"]'), 'update').getAttribute('aria-disabled')).toBe('false');
		must(container.querySelector<HTMLButtonElement>('button[aria-label="テンプレート"]'), 'templates').click();
		await nextTick();
		expect(container.querySelector('[data-templates-slot]')).not.toBeNull();
		// 2026-11-30 利用者の指示: 右上の ✕ は無い（閉じるのはケースの下の ✕）。Esc では閉じる
		expect(container.querySelector('button[aria-label="閉じる"]')).toBeNull();
		expect(container.querySelector('header button')).toBeNull();
		title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(handlers.dismiss).toHaveBeenCalledTimes(1);
	});
	// 2026-11-21 利用者の指示: ToDo の作成欄の中でフォルダも作れる
	test('makes a new folder from the folder editor with a name and an optional colour', async () => {
		const { container, handlers } = mount();
		pill(container, 'フォルダ').click();
		await nextTick();
		must(container.querySelector<HTMLButtonElement>('[data-new-folder]'), 'new folder').click();
		await nextTick();
		const form = must(container.querySelector<HTMLFormElement>('form[aria-label="新しいフォルダ"]'), 'folder form');
		const add = byText(form, 'フォルダを追加');
		expect(add.disabled).toBe(true);
		const name = must(form.querySelector<HTMLInputElement>('input[type="text"]'), 'name');
		expect(window.document.activeElement).toBe(name);
		name.value = '  買い物  ';
		name.dispatchEvent(new Event('input'));
		await nextTick();
		expect(add.disabled).toBe(false);
		const colors = [...form.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="色"] [role="radio"]')];
		expect(colors.map(item => item.getAttribute('aria-label'))).toEqual(['色なし', '赤', '青']);
		colors[2].click();
		await nextTick();
		expect(colors[2].getAttribute('aria-checked')).toBe('true');
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await nextTick();
		expect(handlers.createFolder).toHaveBeenCalledWith({ name: '買い物', color: '#64b5f6' });
		expect(handlers.submit).not.toHaveBeenCalled();
		expect(container.querySelector('form[aria-label="新しいフォルダ"]')).toBeNull();
		must(container.querySelector<HTMLButtonElement>('[data-new-folder]'), 'new folder again').click();
		await nextTick();
		byText(must(container.querySelector<HTMLElement>('form[aria-label="新しいフォルダ"]'), 'form again'), 'キャンセル').click();
		await nextTick();
		expect(container.querySelector('form[aria-label="新しいフォルダ"]')).toBeNull();
		expect(handlers.createFolder).toHaveBeenCalledTimes(1);
	});
});
