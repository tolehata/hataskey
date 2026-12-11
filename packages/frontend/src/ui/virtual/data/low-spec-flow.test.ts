/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告のつなぎ（モック main.js 128〜136 行の lowSpecAtBoot、1940〜1965 行の showLowSpec と調べる板のボタン）。
// 起動の前：窓は出さない。前に警告を出した端末なら、景色が猶予のあとで見直す回にする（true）。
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

describe('起動の前（窓は出さない）', () => {
	test('前に警告を出していない端末では false（見直しはしない）', () => {
		const { flow } = setup();
		expect(flow.recheckAtBoot()).toBe(false);
		expect(flow.dialog.value).toBeNull();
	});

	test('前に警告を出した端末でも窓は出さず、true（景色が猶予のあとで見直す）。UI の選択画面も開かない', () => {
		const { flow, openUiSetup } = setup({ warned: true });
		expect(flow.recheckAtBoot()).toBe(true);
		expect(flow.dialog.value).toBeNull();
		expect(openUiSetup).not.toHaveBeenCalled();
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

	test('前に警告を出した端末でも、見直して遅かった回（景色の lowSpec）には窓を出す', () => {
		const { events, flow } = setup({ warned: true });
		expect(flow.recheckAtBoot()).toBe(true);
		events.emit('lowSpec', {});
		expect(flow.dialog.value).not.toBeNull();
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
