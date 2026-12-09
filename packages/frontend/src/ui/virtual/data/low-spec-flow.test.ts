/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告のつなぎ（モック main.js 128〜136 行の lowSpecAtBoot、1940〜1965 行の showLowSpec と調べる板のボタン）。
// 起動の前：前に警告を出した端末なら、景色を組む前に窓を出し、選ぶまで進まない。
// 使っている間：景色の lowSpec（景色と音は景色が自分で止めている）で窓を出し、端末に覚え、選んだら resumeAfterLowSpec。その回で 1 度だけ。
// 「ほかの UI に切り替える」は UI の選択画面を開く（open-ui-setup.ts）。
import { describe, expect, test, vi } from 'vitest';
import { createEmitter } from '../world-events.js';
import { loadLowSpec, saveLowSpec } from '../logic/low-spec.js';
import { useLowSpecFlow } from './low-spec-flow.js';
import type { VStorage, VWorldEvents } from '../world-types.js';

function memoryStorage(): VStorage {
	const m = new Map<string, string>();
	return {
		getItem: k => m.get(k) ?? null,
		setItem: (k, v) => { m.set(k, v); },
		removeItem: k => { m.delete(k); },
	};
}

/** 何度か待つ（Promise の続きを流す） */
async function flush() {
	for (let i = 0; i < 4; i++) await Promise.resolve();
}

function setup(o: { warned?: boolean } = {}) {
	const events = createEmitter<VWorldEvents>();
	const storage = memoryStorage();
	if (o.warned) saveLowSpec(storage);
	/** UI の選択画面を閉じる（切り替えなかった） */
	let closeSetup: () => void = () => {};
	const openUiSetup = vi.fn(() => new Promise<void>(resolve => { closeSetup = resolve; }));
	const world = { events, internals: null as Record<string, unknown> | null, resumeAfterLowSpec: vi.fn() };
	const flow = useLowSpecFlow({ world, storage, openUiSetup });
	return { events, storage, openUiSetup, world, flow, closeSetup: () => closeSetup() };
}

describe('起動の前（前に警告を出した端末。モック main.js の lowSpecAtBoot）', () => {
	test('前に警告を出していない端末では、窓を出さずに false（見直しはしない）', async () => {
		const { flow } = setup();
		await expect(flow.askAtBoot()).resolves.toBe(false);
		expect(flow.dialog.value).toBeNull();
	});

	test('前に警告を出した端末では、窓を出して選ぶまで待つ。「このまま使う」で true（その回は見直しだけする）', async () => {
		const { flow, openUiSetup } = setup({ warned: true });
		let answer: boolean | null = null;
		void flow.askAtBoot().then(v => { answer = v; });
		await flush();
		expect(flow.dialog.value).not.toBeNull();
		expect(answer).toBeNull();
		flow.choose('stay');
		await flush();
		expect(answer).toBe(true);
		expect(openUiSetup).not.toHaveBeenCalled();
		// 消える動きのあとで外す
		flow.done(flow.dialog.value!.serial);
		expect(flow.dialog.value).toBeNull();
	});

	test('「ほかの UI に切り替える」は UI の選択画面を開き、進まない。切り替えずに閉じたら、もう一度窓を出す', async () => {
		const { flow, openUiSetup, closeSetup } = setup({ warned: true });
		let answer: boolean | null = null;
		void flow.askAtBoot().then(v => { answer = v; });
		const first = flow.dialog.value!.serial;
		flow.choose('switch');
		expect(openUiSetup).toHaveBeenCalledTimes(1);
		flow.done(first);
		await flush();
		expect(flow.dialog.value).toBeNull();
		expect(answer).toBeNull();
		// 選択画面を閉じた（切り替えたなら読み込み直すので、ここへは来ない）
		closeSetup();
		await flush();
		expect(flow.dialog.value).not.toBeNull();
		expect(flow.dialog.value!.serial).not.toBe(first);
		expect(answer).toBeNull();
		flow.choose('stay');
		await flush();
		expect(answer).toBe(true);
	});
});

describe('使っている間（景色の lowSpec。モック main.js の showLowSpec({ remember: true })）', () => {
	test('窓を出し、端末に覚える。選ぶまで景色を動かさず、「このまま使う」で resumeAfterLowSpec', () => {
		const { events, storage, world, flow, openUiSetup } = setup();
		events.emit('lowSpec', {});
		expect(flow.dialog.value).not.toBeNull();
		expect(loadLowSpec(storage)).toBe(true);
		// 景色と音は景色が止めている（lowSpec を出す前に）。窓が出ている間は動かし直さない
		expect(world.resumeAfterLowSpec).not.toHaveBeenCalled();
		flow.choose('stay');
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
		expect(openUiSetup).not.toHaveBeenCalled();
		// 同じ窓で 2 度選んでも、2 度は動かさない
		flow.choose('stay');
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
	});

	test('「ほかの UI に切り替える」は、景色を動かし直してから UI の選択画面を開く', () => {
		const { events, world, flow, openUiSetup } = setup();
		events.emit('lowSpec', {});
		flow.choose('switch');
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
		expect(openUiSetup).toHaveBeenCalledTimes(1);
		expect(world.resumeAfterLowSpec.mock.invocationCallOrder[0]).toBeLessThan(openUiSetup.mock.invocationCallOrder[0]);
	});

	test('その回で 1 度だけ：2 度目の lowSpec では出さず、止まった景色をすぐ動かし直す', () => {
		const { events, world, flow } = setup();
		events.emit('lowSpec', {});
		const serial = flow.dialog.value!.serial;
		flow.choose('stay');
		flow.done(serial);
		events.emit('lowSpec', {});
		expect(flow.dialog.value).toBeNull();
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(2);
	});

	test('起動の前に出した回も、景色の lowSpec では出さない', async () => {
		const { events, world, flow } = setup({ warned: true });
		const boot = flow.askAtBoot();
		flow.choose('stay');
		await boot;
		flow.done(flow.dialog.value!.serial);
		events.emit('lowSpec', {});
		expect(flow.dialog.value).toBeNull();
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
	});

	test('done は、その窓のときだけ外す（あとから出した窓は残す）', () => {
		const { events, flow } = setup();
		events.emit('lowSpec', {});
		const serial = flow.dialog.value!.serial;
		flow.done(serial - 1);
		expect(flow.dialog.value?.serial).toBe(serial);
	});
});

describe('調べる板の「低スペックの警告」（debugShow。覚えない・何度でも）', () => {
	test('景色の showLowSpec({ remember: false }) を呼び、出た lowSpec では覚えずに窓を出す。済んだあとも、また出せる', () => {
		const { events, storage, world, flow } = setup();
		// 景色の showLowSpec と同じく、景色を止めて lowSpec をその場で出す
		const showLowSpec = vi.fn((_o: { remember: boolean }) => events.emit('lowSpec', {}));
		world.internals = { showLowSpec };
		flow.debugShow();
		expect(showLowSpec).toHaveBeenCalledExactlyOnceWith({ remember: false });
		expect(flow.dialog.value).not.toBeNull();
		expect(loadLowSpec(storage)).toBe(false);
		flow.choose('stay');
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
		flow.done(flow.dialog.value!.serial);
		// 本物の警告のあとでも、調べる板からは何度でも出せる
		events.emit('lowSpec', {});
		flow.choose('stay');
		flow.done(flow.dialog.value!.serial);
		flow.debugShow();
		expect(flow.dialog.value).not.toBeNull();
		// そのあとに景色が出した lowSpec は、調べる板のものとは数えない
		flow.choose('stay');
		flow.done(flow.dialog.value!.serial);
		events.emit('lowSpec', {});
		expect(flow.dialog.value).toBeNull();
	});

	test('景色を始める前（internals がない）は何もしない', () => {
		const { flow } = setup();
		expect(() => flow.debugShow()).not.toThrow();
		expect(flow.dialog.value).toBeNull();
	});
});

describe('片付け', () => {
	test('dispose のあとは、景色の lowSpec を聞かない', () => {
		const { events, world, flow } = setup();
		flow.dispose();
		events.emit('lowSpec', {});
		expect(flow.dialog.value).toBeNull();
		expect(world.resumeAfterLowSpec).not.toHaveBeenCalled();
	});
});
