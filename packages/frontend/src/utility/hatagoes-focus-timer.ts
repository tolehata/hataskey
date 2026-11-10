/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readHatagoesDeviceCache, writeHatagoesDeviceCache } from './hatasaba-device-prefs.js';
import type { HatagoesDeviceKey } from './hatasaba-device-prefs.js';

export type HatagoesFocusMode = 'focus' | 'break';
export type HatagoesFocusDurations = { focus: number; break: number };
export type HatagoesFocusTimerState = {
	mode: HatagoesFocusMode;
	status: 'idle' | 'running' | 'paused' | 'finished';
	endsAt: number | null;
	remainingMs: number;
	durationsMinutes: HatagoesFocusDurations;
	/** Snapshot of the current session: editing preferences must not change its deadline. */
	sessionDurationMs: number;
};

export const HATAGOES_FOCUS_MIN_MINUTES = 1;
export const HATAGOES_FOCUS_MAX_MINUTES = 1440;
const DEFAULT_MINUTES: Readonly<HatagoesFocusDurations> = Object.freeze({ focus: 25, break: 5 });
export const HATAGOES_FOCUS_DURATION_MS = Object.freeze({ focus: 25 * 60_000, break: 5 * 60_000 });

function validMinutes(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= HATAGOES_FOCUS_MIN_MINUTES && value <= HATAGOES_FOCUS_MAX_MINUTES;
}

function normalizeDurations(value: unknown): HatagoesFocusDurations {
	const input = value && typeof value === 'object' ? value as Partial<HatagoesFocusDurations> : {};
	return { focus: validMinutes(input.focus) ? input.focus : DEFAULT_MINUTES.focus, break: validMinutes(input.break) ? input.break : DEFAULT_MINUTES.break };
}

export function createHatagoesFocusTimer(mode: HatagoesFocusMode = 'focus', durations: HatagoesFocusDurations = DEFAULT_MINUTES): HatagoesFocusTimerState {
	const selected = mode === 'break' ? 'break' : 'focus';
	const durationsMinutes = normalizeDurations(durations);
	const sessionDurationMs = durationsMinutes[selected] * 60_000;
	return { mode: selected, status: 'idle', endsAt: null, remainingMs: sessionDurationMs, durationsMinutes, sessionDurationMs };
}

function finishedTimer(timer: HatagoesFocusTimerState): HatagoesFocusTimerState {
	return { ...timer, status: 'finished', endsAt: null, remainingMs: 0 };
}

/** Pure clock projection: running timers use their deadline, never a stored tick count. */
export function normalizeHatagoesFocusTimer(value: unknown, now = Date.now()): HatagoesFocusTimerState {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return createHatagoesFocusTimer();
	const timer = value as Record<string, unknown>;
	const initial = createHatagoesFocusTimer(timer.mode === 'break' ? 'break' : 'focus', normalizeDurations(timer.durationsMinutes));
	if (timer.mode !== 'focus' && timer.mode !== 'break' || !Number.isFinite(now) || now < 0) return initial;
	// Old saved states have neither preferences nor a session snapshot.
	const duration = timer.sessionDurationMs === undefined ? initial.sessionDurationMs : timer.sessionDurationMs;
	if (typeof duration !== 'number' || !validMinutes(duration / 60_000)) return initial;
	const session = { ...initial, sessionDurationMs: duration };
	if (timer.status === 'running') {
		// A valid deadline can never be farther away than one full session.
		if (typeof timer.endsAt !== 'number' || !Number.isFinite(timer.endsAt) || timer.endsAt <= 0 || timer.endsAt > now + duration) return initial;
		const remainingMs = Math.max(0, timer.endsAt - now);
		return remainingMs === 0 ? finishedTimer(session) : { ...session, status: 'running', endsAt: timer.endsAt, remainingMs };
	}
	if (timer.status === 'paused') {
		if (typeof timer.remainingMs !== 'number' || !Number.isFinite(timer.remainingMs) || timer.remainingMs < 0 || timer.remainingMs > duration) return initial;
		return timer.remainingMs === 0 ? finishedTimer(session) : { ...session, status: 'paused', endsAt: null, remainingMs: timer.remainingMs };
	}
	return timer.status === 'finished' ? finishedTimer(session) : initial;
}

/** Starts or resumes this mode; finishing a focus session never starts a break automatically. */
export function startHatagoesFocusTimer(state: HatagoesFocusTimerState, now = Date.now()): HatagoesFocusTimerState {
	const timer = normalizeHatagoesFocusTimer(state, now);
	if (!Number.isFinite(now) || now < 0 || timer.status === 'running') return timer;
	const sessionDurationMs = timer.status === 'paused' ? timer.sessionDurationMs : timer.durationsMinutes[timer.mode] * 60_000;
	const remainingMs = timer.status === 'paused' ? timer.remainingMs : sessionDurationMs;
	return { ...timer, status: 'running', endsAt: now + remainingMs, remainingMs, sessionDurationMs };
}

export function pauseHatagoesFocusTimer(state: HatagoesFocusTimerState, now = Date.now()): HatagoesFocusTimerState {
	const timer = normalizeHatagoesFocusTimer(state, now);
	return timer.status === 'running' ? { ...timer, status: 'paused', endsAt: null } : timer;
}

export function resetHatagoesFocusTimer(state: HatagoesFocusTimerState, mode: HatagoesFocusMode = state.mode): HatagoesFocusTimerState {
	return createHatagoesFocusTimer(mode, state.durationsMinutes);
}

/** Preference edits affect the next session, while a running or paused session keeps its time. */
export function configureHatagoesFocusTimer(state: HatagoesFocusTimerState, durations: HatagoesFocusDurations, now = Date.now()): HatagoesFocusTimerState {
	const timer = normalizeHatagoesFocusTimer(state, now);
	if (!durations || !validMinutes(durations.focus) || !validMinutes(durations.break)) return timer;
	const durationsMinutes = { focus: durations.focus, break: durations.break };
	return timer.status === 'running' || timer.status === 'paused' ? { ...timer, durationsMinutes } : createHatagoesFocusTimer(timer.mode, durationsMinutes);
}

export function hatagoesFocusTimerKey(userId: string | undefined): HatagoesDeviceKey | undefined {
	return userId ? `hatagoes:state:${userId}:focus-timer` : undefined;
}

export function readHatagoesFocusTimer(userId: string | undefined, now = Date.now()): HatagoesFocusTimerState {
	const key = hatagoesFocusTimerKey(userId);
	if (!key) return createHatagoesFocusTimer();
	try { return normalizeHatagoesFocusTimer(JSON.parse(readHatagoesDeviceCache(key) ?? 'null'), now); } catch { return createHatagoesFocusTimer(); }
}

/** Call on explicit operations only. Clock projection and reads never write to storage. */
export function writeHatagoesFocusTimer(userId: string | undefined, state: HatagoesFocusTimerState, now = Date.now()): void {
	const key = hatagoesFocusTimerKey(userId);
	if (key) writeHatagoesDeviceCache(key, normalizeHatagoesFocusTimer(state, now));
}
