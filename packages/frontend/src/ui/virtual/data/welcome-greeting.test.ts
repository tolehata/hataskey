/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 起動の歓迎（おかえりなさい）を、扉が開いて景色が見えてから出す
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { GREETING_DELAY_MS, useWelcomeGreeting } from './welcome-greeting.js';

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('起動の歓迎を出す時機', () => {
	test('起動の間に届いた歓迎は、景色が見えてから少し置いて 1 度だけ出す', async () => {
		const ready = ref(false);
		const show = vi.fn();
		const g = useWelcomeGreeting({ ready, show });
		g.receive('おかえりなさい、旗茶さん');
		vi.advanceTimersByTime(10_000);
		expect(show).not.toHaveBeenCalled();
		ready.value = true;
		await nextTick();
		vi.advanceTimersByTime(GREETING_DELAY_MS - 1);
		expect(show).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(show).toHaveBeenCalledTimes(1);
		expect(show).toHaveBeenCalledWith('おかえりなさい、旗茶さん');
		ready.value = false;
		await nextTick();
		ready.value = true;
		await nextTick();
		vi.advanceTimersByTime(GREETING_DELAY_MS * 2);
		expect(show).toHaveBeenCalledTimes(1);
		g.dispose();
	});

	test('景色がもう見えていれば、届いてから少し置いて出す', () => {
		const show = vi.fn();
		const g = useWelcomeGreeting({ ready: ref(true), show });
		g.receive('気分はどうでしょう、旗茶さん');
		vi.advanceTimersByTime(GREETING_DELAY_MS);
		expect(show).toHaveBeenCalledWith('気分はどうでしょう、旗茶さん');
		g.dispose();
	});

	test('待つ間に景色が隠れたら（起動に失敗した・警告が出た）、また見えるまで待つ', async () => {
		const ready = ref(true);
		const show = vi.fn();
		const g = useWelcomeGreeting({ ready, show });
		g.receive('またお会いしましたね、旗茶さん');
		vi.advanceTimersByTime(GREETING_DELAY_MS / 2);
		ready.value = false;
		await nextTick();
		vi.advanceTimersByTime(GREETING_DELAY_MS * 4);
		expect(show).not.toHaveBeenCalled();
		ready.value = true;
		await nextTick();
		vi.advanceTimersByTime(GREETING_DELAY_MS);
		expect(show).toHaveBeenCalledTimes(1);
		g.dispose();
	});

	test('片付けたあとは出さない', async () => {
		const ready = ref(false);
		const show = vi.fn();
		const g = useWelcomeGreeting({ ready, show });
		g.receive('おかえりなさい、旗茶さん');
		g.dispose();
		ready.value = true;
		await nextTick();
		vi.advanceTimersByTime(GREETING_DELAY_MS * 2);
		expect(show).not.toHaveBeenCalled();
	});
});
