/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { createRooftop } from '../rooftop.js';

test('屋上は到着するまで表示せず、降りたら一度だけ解放する', async () => {
	const scene = { dispose: vi.fn() };
	const roof = createRooftop(async () => scene);
	await roof.prepare();
	expect(roof.ready).toBe(true);
	expect(roof.active).toBeNull();
	roof.enter();
	expect(roof.active).toBe(scene);
	roof.leave();
	roof.leave();
	expect(roof.active).toBeNull();
	expect(roof.ready).toBe(false);
	expect(scene.dispose).toHaveBeenCalledTimes(1);
});

test('読み込み中に閉じたときは、後から完成した街も解放する', async () => {
	const scene = { dispose: vi.fn() };
	const roof = createRooftop(async () => scene);
	const preparing = roof.prepare();
	roof.leave();
	await preparing;
	expect(roof.ready).toBe(false);
	expect(scene.dispose).toHaveBeenCalledOnce();
});

test('失敗した読み込みは再試行できる', async () => {
	let fail = true;
	const roof = createRooftop(async () => {
		if (fail) throw new Error('offline');
		return { dispose: vi.fn() };
	});
	await expect(roof.prepare()).rejects.toThrow('offline');
	expect(roof.ready).toBe(false);
	fail = false;
	await roof.prepare();
	expect(roof.ready).toBe(true);
});

test('降りたら屋上の時計を止め、予約したら期限をまたいでも到着まで表示しない', async () => {
	vi.useFakeTimers();
	try {
		const scene = { dispose: vi.fn(), pause: vi.fn(), resume: vi.fn() };
		const load = vi.fn(async () => scene);
		const roof = createRooftop(load);
		await roof.prepare();
		roof.enter();
		scene.resume.mockClear();
		roof.park(20000);
		expect(roof.active).toBeNull();
		expect(roof.ready).toBe(false);
		expect(scene.pause).toHaveBeenCalledOnce();
		vi.advanceTimersByTime(19990);
		await roof.prepare();
		vi.advanceTimersByTime(1000);
		roof.releaseIdle();
		expect(roof.active).toBeNull();
		expect(roof.ready).toBe(true);
		expect(scene.resume).not.toHaveBeenCalled();
		roof.enter();
		roof.enter();
		expect(roof.active).toBe(scene);
		expect(scene.resume).toHaveBeenCalledOnce();
		expect(load).toHaveBeenCalledOnce();
		expect(scene.dispose).not.toHaveBeenCalled();
		roof.park(20000);
		vi.advanceTimersByTime(20000);
		roof.leave();
		expect(scene.dispose).toHaveBeenCalledOnce();
		expect(roof.ready).toBe(false);
	} finally {
		vi.useRealTimers();
	}
});

test.each([0, 60000])('保持なし・非表示での解放後には必ず新しい屋上を使う（保持 %i ms）', async keepMs => {
	vi.useFakeTimers();
	try {
		const load = vi.fn(async () => ({ dispose: vi.fn() }));
		const roof = createRooftop(load);
		await roof.prepare();
		roof.enter();
		const first = roof.active;
		roof.park(keepMs);
		expect(first?.dispose).toHaveBeenCalledTimes(keepMs === 0 ? 1 : 0);
		roof.releaseIdle();
		expect(first?.dispose).toHaveBeenCalledOnce();
		await roof.prepare();
		roof.enter();
		vi.advanceTimersByTime(61000);
		expect(roof.active).not.toBe(first);
		expect(roof.active?.dispose).not.toHaveBeenCalled();
		expect(load).toHaveBeenCalledTimes(2);
		roof.leave();
	} finally {
		vi.useRealTimers();
	}
});

test('コンパイル途中で閉じたら、終了待ちの前に庭園を解放し、再度開いた庭園に触れない', async () => {
	const first = { dispose: vi.fn() };
	const next = { dispose: vi.fn() };
	const compiling = Promise.withResolvers<void>();
	const started = Promise.withResolvers<void>();
	const roof = createRooftop(vi.fn().mockResolvedValueOnce(first).mockResolvedValue(next), async (garden, signal) => {
		if (garden !== first) return;
		started.resolve();
		await compiling.promise;
		expect(signal.aborted).toBe(true);
	});
	const pending = roof.prepare();
	await started.promise;
	roof.enter();
	expect(roof.ready).toBe(false);
	expect(roof.active).toBeNull();
	roof.leave();
	expect(first.dispose).toHaveBeenCalledOnce();
	await roof.prepare();
	roof.enter();
	compiling.resolve();
	await pending;
	expect(roof.active).toBe(next);
	expect(first.dispose).toHaveBeenCalledOnce();
	expect(next.dispose).not.toHaveBeenCalled();
	roof.leave();
});

test('コンパイルに失敗した庭園を取り置かず、次の移動で組み直す', async () => {
	const dispose = vi.fn();
	const compile = vi.fn().mockRejectedValueOnce(new Error('compile')).mockResolvedValue(undefined);
	const roof = createRooftop(async () => ({ dispose }), compile);
	await expect(roof.prepare()).rejects.toThrow('compile');
	expect(dispose).toHaveBeenCalledOnce();
	expect(roof.ready).toBe(false);
	await roof.prepare();
	roof.enter();
	expect(roof.active?.dispose).toBe(dispose);
	expect(compile).toHaveBeenCalledTimes(2);
	roof.leave();
	expect(dispose).toHaveBeenCalledTimes(2);
});
