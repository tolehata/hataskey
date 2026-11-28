/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-20): HataskEventComposer（新しいデザインのカレンダーの「予定を作成」の欄）の型。

export type HataskEventComposerDraft = {
	title: string;
	emoji: string;
	color: string;
	date: string;
	dateEnd: string;
	timeStart: string;
	timeEnd: string;
	allDay: boolean;
	visibility: string;
	rsvp: boolean;
	notify: boolean;
	notifyTimings: string[];
	recurrence: { frequency: string; interval: number };
};

export type HataskEventComposerVisibility = 'private' | 'public' | 'specified';

export type HataskEventComposerLabels = {
	create: string; edit: string; titlePlaceholder: string; dismiss: string; settings: string;
	time: string; allDay: string; startDate: string; endDate: string; startTime: string; endTime: string; length: string; lengthHint: string;
	visibility: string; private: string; public: string; members: string; privateHint: string; publicHint: string; membersHint: string; rsvp: string; rsvpHint: string;
	repeat: string; repeatNone: string; daily: string; weekly: string; monthly: string; yearly: string; repeatPrivateOnly: string; intervalDown: string; intervalUp: string;
	interval: (frequency: string, interval: number) => string;
	notify: string; notifyOff: string; notifyTiming: string; moreTimings: (count: number) => string;
	style: string; color: string; emoji: string; templates: string; saveTemplate: string;
	submit: string; update: string; saving: string; saved: string; failed: string; minutes: (count: number) => string; hours: (count: number) => string;
};
