/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { reactive, shallowRef, watch } from 'vue';
import type { entities } from 'cherrypick-js';
import { NOTIFICATION_TOAST_DURATION } from '@/utility/hataskey-notification-toast.js';

export type ActivityIcon = 'read' | 'write' | 'wait' | 'upload' | 'connect' | 'notice' | 'search';
export type ActivityState = 'running' | 'done' | 'failed' | 'cancelled';
export type Activity = {
	id: number;
	scope: string;
	createdAt: number;
	start: number;
	lastStep: number;
	icon: ActivityIcon;
	phase: string;
	steps: { text: string; ms: number; icon: ActivityIcon }[];
	state: ActivityState;
	elapsed?: number;
	automatic: boolean;
	welcomeUser?: entities.UserLite;
	emoji?: { name: string; url: string };
};
let next = 0;

export function startActivity(scope: string, icon: ActivityIcon, phase: string, automatic = false): Activity {
	const start = performance.now();
	return reactive({
		id: ++next, scope, createdAt: Date.now(), start, lastStep: start, phase, icon, automatic, steps: [], state: 'running',
	});
}

export function advance(row: Activity, icon: ActivityIcon, phase: string) {
	if (row.state !== 'running') return;
	const now = performance.now();
	if (row.phase === phase && row.icon === icon) return;
	if (row.phase !== phase) row.steps.push({ text: row.phase, ms: Math.max(0, now - row.lastStep), icon: row.icon });
	row.phase = phase;
	row.icon = icon;
	row.lastStep = now;
}

export function finish(row: Activity, text: string, state: Exclude<ActivityState, 'running'> = 'done') {
	if (row.state !== 'running') return;
	advance(row, row.icon, text);
	row.elapsed = Math.max(0, performance.now() - row.start);
	row.state = state;
}

export function seconds(ms: number) {
	return (Math.max(0, ms) / 1000).toFixed(1).replace(/\.0$/, '');
}

export function createActivityLog() {
	const entries = reactive<Activity[]>([]);
	// 起動時には表示先のスレッドや同意の状態がまだ決まっていないことがある。
	const welcome = shallowRef<{ user: entities.UserLite; message: string }>();
	const timers = new Set<number>();
	let stopped = false;

	function begin(scope: string, icon: ActivityIcon, text: string, automatic = false) {
		const row = startActivity(scope, icon, text, automatic);
		if (!stopped) entries.push(row);
		return row;
	}

	function remove(row: Activity) {
		const index = entries.indexOf(row);
		if (index >= 0) entries.splice(index, 1);
	}

	function complete(row: Activity, text: string, state: Exclude<ActivityState, 'running'> = 'done') {
		finish(row, text, state);
		if (stopped || !row.automatic) return;
		const timer = window.setTimeout(() => {
			timers.delete(timer);
			remove(row);
		}, state === 'failed' ? 4000 : row.icon === 'notice' ? NOTIFICATION_TOAST_DURATION : row.icon === 'connect' ? 1700 : 740);
		timers.add(timer);
	}

	function dispose() {
		stopped = true;
		for (const timer of timers) window.clearTimeout(timer);
		timers.clear();
		entries.splice(0);
	}

	return { entries, welcome, begin, complete, remove, dispose };
}

export type ActivityLog = ReturnType<typeof createActivityLog>;

/** 開いている画面で表示できるようになってから、一度だけあいさつを出す。 */
export function useChatWelcome(log: ActivityLog, destination: () => string | undefined) {
	watch([log.welcome, destination], ([welcome, scope]) => {
		if (!welcome || !scope) return;
		log.welcome.value = undefined;
		const row = log.begin(scope, 'notice', welcome.message, true);
		row.welcomeUser = welcome.user;
		log.complete(row, welcome.message);
	}, { immediate: true, flush: 'post' });
}
