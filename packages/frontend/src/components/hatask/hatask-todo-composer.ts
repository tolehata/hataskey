/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-21): HataskTodoComposer（新しいデザインのスマホの＋のケースで開く「ToDo を作成」の欄）の型。

export type HataskTodoComposerPriority = 'none' | 'low' | 'medium' | 'high';
export type HataskTodoComposerFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export type HataskTodoComposerSubtask = { id: string; text: string; done: boolean };

export type HataskTodoComposerDraft = {
	title: string;
	/** 期限の日（YYYY-MM-DD。空ならなし） */
	due: string;
	/** 期限の時刻（HH:MM。空ならなし。日が無いときは使わない） */
	time: string;
	/** フォルダの id（空ならなし） */
	folder: string;
	priority: HataskTodoComposerPriority;
	recurrence: HataskTodoComposerFrequency;
	comment: string;
	subtasks: HataskTodoComposerSubtask[];
};

export type HataskTodoComposerFolder = { id: string; name: string; emoji?: string | null; color?: string | null };

/** 新しいフォルダの色の候補（pages/hatask.vue の folderColors） */
export type HataskTodoComposerFolderColor = { value: string; label: string };

export type HataskTodoComposerLabels = {
	create: string; edit: string; titlePlaceholder: string; dismiss: string; settings: string;
	due: string; dueNone: string; dueDate: string; dueTime: string; clearDue: string; clearTime: string; dueTimeNeedsDate: string;
	folder: string; folderNone: string; folderEmpty: string;
	newFolder: string; folderName: string; folderNamePlaceholder: string; folderColor: string; folderColorNone: string; addFolder: string; cancelFolder: string;
	priority: string; priorityNone: string; priorityLow: string; priorityMedium: string; priorityHigh: string;
	priorityNoneHint: string; priorityLowHint: string; priorityMediumHint: string; priorityHighHint: string;
	repeat: string; repeatNone: string; daily: string; weekly: string; monthly: string; yearly: string; repeatHint: string;
	details: string; comment: string; commentPlaceholder: string; subtasks: string; subtaskPlaceholder: string; addSubtask: string; removeSubtask: (text: string) => string; subtaskDone: (text: string) => string;
	templates: string; saveTemplate: string;
	submit: string; update: string; saving: string; saved: string; failed: string;
};
