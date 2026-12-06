/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 集中タイマー（ポモドーロ）。Hatask の Today と HataGoes が使う packages/frontend/src/utility/hatagoes-focus-timer.ts を
// そのまま写したもの（three も DOM も使わない）。焚き火からも同じ記録（hatagoes:state:<id>:focus-timer）を読み書きするので、
// どこで始めても、どこで止めても同じタイマーになる。
// ・残り時間は「終わる時刻（endsAt）」から毎回出す。刻んだ回数は保存しない
// ・集中が終わっても、休憩は自動では始めない
// ・長さ（分）の変更は次の回から。動いている回・止めている回の時間は変えない

export const FOCUS_MIN_MINUTES = 1;
export const FOCUS_MAX_MINUTES = 1440;
const DEFAULT_MINUTES = Object.freeze({ focus: 25, break: 5 });
const MIN = 60_000;

const validMinutes = v => typeof v === 'number' && Number.isInteger(v) && v >= FOCUS_MIN_MINUTES && v <= FOCUS_MAX_MINUTES;

function normalizeDurations(value) {
	const input = value && typeof value === 'object' ? value : {};
	return { focus: validMinutes(input.focus) ? input.focus : DEFAULT_MINUTES.focus, break: validMinutes(input.break) ? input.break : DEFAULT_MINUTES.break };
}

export function createFocusTimer(mode = 'focus', durations = DEFAULT_MINUTES) {
	const selected = mode === 'break' ? 'break' : 'focus';
	const durationsMinutes = normalizeDurations(durations);
	const sessionDurationMs = durationsMinutes[selected] * MIN;
	return { mode: selected, status: 'idle', endsAt: null, remainingMs: sessionDurationMs, durationsMinutes, sessionDurationMs };
}

const finished = t => ({ ...t, status: 'finished', endsAt: null, remainingMs: 0 });

/** 時計に合わせた今の姿。動いている回は終わる時刻から残りを出す */
export function normalizeFocusTimer(value, now = Date.now()) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return createFocusTimer();
	const initial = createFocusTimer(value.mode === 'break' ? 'break' : 'focus', normalizeDurations(value.durationsMinutes));
	if ((value.mode !== 'focus' && value.mode !== 'break') || !Number.isFinite(now) || now < 0) return initial;
	const duration = value.sessionDurationMs === undefined ? initial.sessionDurationMs : value.sessionDurationMs;
	if (typeof duration !== 'number' || !validMinutes(duration / MIN)) return initial;
	const session = { ...initial, sessionDurationMs: duration };
	if (value.status === 'running') {
		// 正しい終わる時刻は、1回ぶんより先にはならない
		if (typeof value.endsAt !== 'number' || !Number.isFinite(value.endsAt) || value.endsAt <= 0 || value.endsAt > now + duration) return initial;
		const remainingMs = Math.max(0, value.endsAt - now);
		return remainingMs === 0 ? finished(session) : { ...session, status: 'running', endsAt: value.endsAt, remainingMs };
	}
	if (value.status === 'paused') {
		if (typeof value.remainingMs !== 'number' || !Number.isFinite(value.remainingMs) || value.remainingMs < 0 || value.remainingMs > duration) return initial;
		return value.remainingMs === 0 ? finished(session) : { ...session, status: 'paused', endsAt: null, remainingMs: value.remainingMs };
	}
	return value.status === 'finished' ? finished(session) : initial;
}

/** 始める・続ける。集中が終わっても休憩は自動で始めない */
export function startFocusTimer(state, now = Date.now()) {
	const t = normalizeFocusTimer(state, now);
	if (!Number.isFinite(now) || now < 0 || t.status === 'running') return t;
	const sessionDurationMs = t.status === 'paused' ? t.sessionDurationMs : t.durationsMinutes[t.mode] * MIN;
	const remainingMs = t.status === 'paused' ? t.remainingMs : sessionDurationMs;
	return { ...t, status: 'running', endsAt: now + remainingMs, remainingMs, sessionDurationMs };
}

export function pauseFocusTimer(state, now = Date.now()) {
	const t = normalizeFocusTimer(state, now);
	return t.status === 'running' ? { ...t, status: 'paused', endsAt: null } : t;
}

export function resetFocusTimer(state, mode = state.mode) {
	return createFocusTimer(mode, state.durationsMinutes);
}

/** 長さの変更は次の回から。動いている回・止めている回の時間はそのまま */
export function configureFocusTimer(state, durations, now = Date.now()) {
	const t = normalizeFocusTimer(state, now);
	if (!durations || !validMinutes(durations.focus) || !validMinutes(durations.break)) return t;
	const durationsMinutes = { focus: durations.focus, break: durations.break };
	return t.status === 'running' || t.status === 'paused' ? { ...t, durationsMinutes } : createFocusTimer(t.mode, durationsMinutes);
}

export const focusTimerKey = userId => (userId ? `hatagoes:state:${userId}:focus-timer` : undefined);

/** 読むだけ（読んだときに書き戻さない） */
export function readFocusTimer(storage, userId, now = Date.now()) {
	const key = focusTimerKey(userId);
	if (!key) return createFocusTimer();
	try {
		return normalizeFocusTimer(JSON.parse(storage.getItem(key) ?? 'null'), now);
	} catch {
		return createFocusTimer();
	}
}

/** 操作したときだけ書く */
export function writeFocusTimer(storage, userId, state, now = Date.now()) {
	const key = focusTimerKey(userId);
	if (!key) return;
	try {
		storage.setItem(key, JSON.stringify(normalizeFocusTimer(state, now)));
	} catch {
		// 保存できない環境（プライベートウィンドウなど）では、この画面の中だけで動く
	}
}

/** 残り時間の表示（分:秒）。秒は切り上げる（残り 0.1 秒は 00:01） */
export function formatRemaining(ms) {
	const total = Math.max(0, Math.ceil(ms / 1000));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** 進み具合（0〜1） */
export function focusProgress(t) {
	if (t.status === 'idle') return 0;
	if (t.status === 'finished') return 1;
	return t.sessionDurationMs > 0 ? 1 - t.remainingMs / t.sessionDurationMs : 0;
}
