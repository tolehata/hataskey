/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';
import { copy, createPreferFixture } from './test-fixtures.js';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { SettingAfter, SettingDef, SettingStore } from './types.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const suggestReload = vi.hoisted(() => vi.fn());

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('./test-fixtures.js')).storeModule());

const { createSettingChanger } = await import('./change.js');
const { settingDefs } = await import('./catalog.js');
const { globalEvents } = await import('@/events.js');
const { store } = await import('@/store.js');

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let c: ReturnType<typeof createSettingChanger>;

const reloadTimeline = vi.fn();
const reloadNotification = vi.fn();
globalEvents.on('reloadTimeline', reloadTimeline);
globalEvents.on('reloadNotification', reloadNotification);

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	await store.set('tl', store.def.tl.default);
	vi.useFakeTimers();
	c = createSettingChanger();
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

/** 定義した本物の項目 */
function def(key: string): SettingDef {
	return settingDefs.get(key)!;
}

/** わざと失敗させる試しで、記録される誤りを出さない */
function muteErrors() {
	vi.spyOn(console, 'error').mockImplementation(() => {});
}

/** 保存の結果を 1 回ずつ決められる項目。決めなければ成功する。戻すときの書き込みも 1 回に数える */
function fakeItem<T>(key: string, initial: T, after?: SettingAfter[]) {
	const value = ref(initial) as { value: T };
	const outcomes: Promise<void>[] = [];
	const writes: T[] = [];
	const itemStore: SettingStore<T> = {
		get: () => value.value,
		set: v => {
			value.value = v;
			writes.push(v);
			return outcomes.shift() ?? Promise.resolve();
		},
		reset: () => itemStore.set(initial),
		initial: () => initial,
		snapshot: () => {
			const before = value.value;
			return () => itemStore.set(before);
		},
		prefKeys: [],
	};
	const item: SettingDef<T> = { key, page: 'test/test', label: `${key}の名前`, kind: 'segment', store: itemStore, after };
	return {
		def: item,
		get: () => value.value,
		writes,
		/** 次の保存を、あとから成功・失敗させる */
		defer() {
			const deferred = Promise.withResolvers<void>();
			outcomes.push(deferred.promise);
			return {
				resolve: () => deferred.resolve(),
				reject: () => {
					muteErrors();
					deferred.reject(new Error('offline'));
				},
			};
		},
		failOnce() {
			muteErrors();
			const failed = Promise.reject(new Error('offline'));
			failed.catch(() => {});
			outcomes.push(failed);
		},
	};
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('変更', () => {
	test('押した時点で値が変わり、成功したら知らせる', async () => {
		const a = fakeItem('a', false);
		const saving = a.defer();
		const changing = c.change(a.def, true);
		expect(a.get()).toBe(true);
		expect([...c.saving.value]).toEqual(['a']);
		expect(c.notice.value).toBeNull();
		expect(c.revision.value).toBe(0);
		saving.resolve();
		await changing;
		expect([...c.saving.value]).toEqual([]);
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: 'aの名前' });
		expect(c.notice.value!.retry).toBeUndefined();
		expect(c.revision.value).toBe(1);
	});

	test('同じ値なら何もしない', async () => {
		const a = fakeItem('a', ['x'], ['reload']);
		await c.change(a.def, ['x']);
		expect(a.writes).toEqual([]);
		expect(c.notice.value).toBeNull();
		expect(c.revision.value).toBe(0);
		expect(suggestReload).not.toHaveBeenCalled();
	});

	test('保存先の無い項目（action）では何もしない', async () => {
		await c.change(def('pinnedList'), true);
		await c.reset(def('pinnedList'));
		expect(c.notice.value).toBeNull();
	});

	test('reset は初期値に変え、元に戻せる', async () => {
		const a = fakeItem('a', 'x');
		await c.change(a.def, 'y');
		await c.reset(a.def);
		expect(a.get()).toBe('x');
		await c.notice.value!.undo!();
		expect(a.get()).toBe('y');
	});

	test('保存した通知は 3.2 秒で消え、次の通知は自分の 3.2 秒を数え直す', async () => {
		const a = fakeItem('a', 0);
		await c.change(a.def, 1);
		const first = c.notice.value!.id;
		vi.advanceTimersByTime(3199);
		expect(c.notice.value).not.toBeNull();
		vi.advanceTimersByTime(1);
		expect(c.notice.value).toBeNull();

		await c.change(a.def, 2);
		vi.advanceTimersByTime(3000);
		await c.change(a.def, 3);
		expect(c.notice.value!.id).toBeGreaterThan(first);
		vi.advanceTimersByTime(3199);
		expect(c.notice.value).not.toBeNull();
		vi.advanceTimersByTime(1);
		expect(c.notice.value).toBeNull();
	});

	test('変更のあとにすることが投げても、保存中のまま残らず、元に戻せる', async () => {
		const a = fakeItem('a', 'x', ['reload']);
		suggestReload.mockImplementationOnce(() => { throw new Error('broken'); });
		await expect(c.change(a.def, 'y')).rejects.toThrow('broken');
		expect([...c.saving.value]).toEqual([]);
		expect(c.notice.value).toMatchObject({ kind: 'saved' });
		await c.notice.value!.undo!();
		expect(a.get()).toBe('x');
		expect([...c.saving.value]).toEqual([]);
	});

	test('dismiss で閉じる', async () => {
		const a = fakeItem('a', 0);
		a.failOnce();
		await c.change(a.def, 1);
		c.dismiss();
		expect(c.notice.value).toBeNull();
	});
});

describe('元に戻す', () => {
	test('前の値に戻し、通知を消す', async () => {
		const a = fakeItem('a', false);
		await c.change(a.def, true);
		await c.notice.value!.undo!();
		expect(a.get()).toBe(false);
		expect(c.notice.value).toBeNull();
		expect(c.revision.value).toBe(2);
	});

	test.each([
		['reload', suggestReload], ['timeline', reloadTimeline], ['notification', reloadNotification],
	] as const)('変更のあとにすること（%s）を、変えたときと戻したときに行う', async (after, effect) => {
		const a = fakeItem('a', false, [after]);
		await c.change(a.def, true);
		expect(effect).toHaveBeenCalledTimes(1);
		await c.notice.value!.undo!();
		expect(effect).toHaveBeenCalledTimes(2);
		for (const other of [suggestReload, reloadTimeline, reloadNotification]) {
			if (other !== effect) expect(other).not.toHaveBeenCalled();
		}
	});

	test('同じ通知の「元に戻す」を 2 回押しても、1 回しか戻さない', async () => {
		const a = fakeItem('a', 'x');
		await c.change(a.def, 'y');
		const { undo } = c.notice.value!;
		await Promise.all([undo!(), undo!()]);
		expect(a.writes).toEqual(['y', 'x']);
	});

	test('失敗したら変えたあとの値のままにし、戻すことを再試行できる', async () => {
		const a = fakeItem('a', 'x', ['reload']);
		await c.change(a.def, 'y');
		a.failOnce();
		await c.notice.value!.undo!();
		expect(a.get()).toBe('y');
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
		expect(suggestReload).toHaveBeenCalledTimes(1);
		await c.notice.value!.retry!();
		expect(a.get()).toBe('x');
		expect(c.notice.value).toBeNull();
		expect(suggestReload).toHaveBeenCalledTimes(2);
	});

	test('一緒に変わった値も戻る', async () => {
		await store.set('tl', { ...store.s.tl, filter: { ...store.s.tl.filter, onlyFiles: true } });
		await c.change(def('fReply'), true);
		expect(store.s.tl.filter).toMatchObject({ withReplies: true, onlyFiles: false });
		await c.notice.value!.undo!();
		expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyFiles: true });
	});

	test('戻すことに失敗したら、一緒に変わった値も、変えたあとのままにする', async () => {
		await store.set('tl', { ...store.s.tl, filter: { ...store.s.tl.filter, onlyFiles: true } });
		await c.change(def('fReply'), true);
		const set = store.set;
		muteErrors();
		vi.spyOn(store, 'set').mockImplementationOnce(async (key, value) => {
			await set(key, value);
			throw new Error('offline');
		});
		await c.notice.value!.undo!();
		expect(store.s.tl.filter).toMatchObject({ withReplies: true, onlyFiles: false });
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
		await c.notice.value!.retry!();
		expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyFiles: true });
	});

	test('組の項目では、隠れた側の値も戻る', async () => {
		await prefer.commit('forceCollapseAllRenotes', true);
		await prefer.commit('collapseRenotes', true);
		await c.change(def('collapseRenote'), 'none');
		expect([prefer.s.forceCollapseAllRenotes, prefer.s.collapseRenotes]).toEqual([false, false]);
		await c.notice.value!.undo!();
		expect([prefer.s.forceCollapseAllRenotes, prefer.s.collapseRenotes]).toEqual([true, true]);
	});

	test('戻す間に変えた別の絞り込みは消えない', async () => {
		await c.change(def('fReply'), true);
		const { undo } = c.notice.value!;
		await c.change(def('fCats'), true);
		const notice = c.notice.value;
		await undo!();
		expect(store.s.tl.filter).toMatchObject({ withReplies: false, onlyCats: true });
		expect(c.notice.value).toBe(notice); // 別の項目の通知は残る
	});
});

describe('失敗したとき', () => {
	test('値を戻し、保存したとは言わない。通知は自動では消えない', async () => {
		const a = fakeItem('a', false, ['reload']);
		a.failOnce();
		await c.change(a.def, true);
		expect(a.get()).toBe(false);
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'aの名前' });
		expect(c.notice.value!.undo).toBeUndefined();
		expect(suggestReload).not.toHaveBeenCalled();
		expect(c.revision.value).toBe(0);
		vi.advanceTimersByTime(60_000);
		expect(c.notice.value).not.toBeNull();
	});

	test('再試行は、失敗したときの値を保存する', async () => {
		const a = fakeItem('a', 'x');
		a.failOnce();
		await c.change(a.def, 'y');
		await c.notice.value!.retry!();
		expect(a.get()).toBe('y');
		expect(c.notice.value).toMatchObject({ kind: 'saved' });
		await c.notice.value!.undo!();
		expect(a.get()).toBe('x');
	});

	test.each([
		['返信をオンにする間に、メニューで相手もオンにした', false, true, { withReplies: false, onlyFiles: true }],
		['両方ともオンのときに、返信をオフにした', true, false, { withReplies: true, onlyFiles: true }],
	])('排他の絞り込みでも、自分の値を戻し、相手は消さない（%s）', async (_, initial, value, expected) => {
		const set = store.set;
		const write = (values: Partial<typeof store.s.tl.filter>) => set.call(store, 'tl', { ...store.s.tl, filter: { ...store.s.tl.filter, ...values } });
		await write({ withReplies: initial, onlyFiles: initial });
		muteErrors();
		const saving = Promise.withResolvers<void>();
		vi.spyOn(store, 'set').mockImplementationOnce(async (key, next) => {
			await set(key, next);
			await saving.promise;
		});
		const changing = c.change(def('fReply'), value);
		await write({ onlyFiles: true });
		saving.reject(new Error('offline'));
		await changing;
		expect(store.s.tl.filter).toMatchObject(expected);
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
	});

	test('保存先がその場で投げても、失敗として扱う', async () => {
		const a = fakeItem('a', 'x');
		muteErrors();
		a.def.store!.set = () => { throw new Error('QuotaExceededError'); };
		await c.change(a.def, 'y');
		expect(a.get()).toBe('x');
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
		expect([...c.saving.value]).toEqual([]);
	});

	test('同期が続けて失敗しても（戻す書き込みも失敗）、端末の値は戻り、通知は 1 つ', async () => {
		await prefer.enableSync('imageNewTab');
		muteErrors();
		const cloudSet = vi.fn(async () => { throw new Error('offline'); });
		fixture.cloudSet = cloudSet;
		const changing = c.change(def('imgNewTab'), true);
		expect(prefer.s.imageNewTab).toBe(true);
		await changing;
		expect(cloudSet).toHaveBeenCalledTimes(2);
		expect(prefer.s.imageNewTab).toBe(false);
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
		expect([...c.saving.value]).toEqual([]);
		fixture.cloudSet = async () => undefined;
		await c.notice.value!.retry!();
		expect(prefer.s.imageNewTab).toBe(true);
	});

	test('戻す書き込みが終わるのを待たずに知らせ、終わるまでは保存中とする', async () => {
		const a = fakeItem('a', 'x');
		a.failOnce();
		const restoring = a.defer();
		const changing = c.change(a.def, 'y');
		await settle();
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
		expect([...c.saving.value]).toEqual(['a']);
		restoring.reject();
		await changing;
		expect(a.get()).toBe('x');
		expect([...c.saving.value]).toEqual([]);
	});
});

// 設定を開き直したときや、ウィンドウで開いた設定では、changer が別になる
describe('失敗が届く前に、ほかの所で変えていたとき', () => {
	test('別の画面で変えた値を残し、失敗だけを知らせる', async () => {
		const a = fakeItem('a', 'x');
		const first = a.defer();
		const changing = c.change(a.def, 'y');
		await createSettingChanger().change(a.def, 'z');
		first.reject();
		await changing;
		expect(a.get()).toBe('z');
		expect(a.writes).toEqual(['y', 'z']);
		expect(c.notice.value).toMatchObject({ kind: 'failed', key: 'a' });
		expect(c.notice.value!.retry).toBeUndefined();
		expect([...c.saving.value]).toEqual([]);
	});

	test('「元に戻す」の失敗でも、別の画面で変えた値を残す', async () => {
		const a = fakeItem('a', 'x');
		await c.change(a.def, 'y');
		const undo = a.defer();
		const undoing = c.notice.value!.undo!();
		await createSettingChanger().change(a.def, 'z');
		undo.reject();
		await undoing;
		expect(a.get()).toBe('z');
	});

	test('ほかのタブが別のプロファイルを取り込んでいたら、取り込んだ値を残す', async () => {
		expect(prefer.s.instanceTicker).toBe('remote');
		const imported = copy(fixture.saved!);
		imported.id = 'imported-in-another-tab';
		imported.preferences.instanceTicker = [[{}, 'always', {}]];
		fixture.saved = imported;
		muteErrors();
		await c.change(def('ticker'), 'none');
		expect(prefer.s.instanceTicker).toBe('always');
		expect(fixture.saved.preferences.instanceTicker[0][1]).toBe('always');
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
	});
});

describe('同じ項目を続けて変えたとき', () => {
	test.each([['保存している間', false], ['保存したあと', true]])('遅れた失敗で、あとの変更を消さない（あとの変更を%sに届く）', async (_, saved) => {
		const a = fakeItem('a', 'v');
		const [first, second] = [a.defer(), a.defer()];
		const changing = [c.change(a.def, 'x'), c.change(a.def, 'y')];
		if (saved) {
			second.resolve();
			await settle();
		}
		first.reject();
		await settle();
		expect(a.get()).toBe('y');
		second.resolve();
		await Promise.all(changing);
		expect(a.get()).toBe('y');
		expect(a.writes).toEqual(['x', 'y']); // 途中で書き戻してもいない
		expect(c.notice.value).toMatchObject({ kind: 'saved' });
		// x は保存されていないので、元に戻すと最初の値になる
		await c.notice.value!.undo!();
		expect(a.get()).toBe('v');
	});

	test.each([['先の変更から', [0, 1]], ['あとの変更から', [1, 0]]])('両方が%s失敗したら、保存していない途中の値ではなく最初の値に戻る', async (_, order) => {
		const a = fakeItem('a', 'v', ['reload']);
		const saves = [a.defer(), a.defer()];
		const changing = [c.change(a.def, 'x'), c.change(a.def, 'y')];
		for (const i of order) {
			saves[i].reject();
			await settle();
		}
		await Promise.all(changing);
		expect(a.get()).toBe('v');
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
		expect(suggestReload).not.toHaveBeenCalled();
		await c.notice.value!.retry!();
		expect(a.get()).toBe('y');
	});

	test('先が成功してあとが失敗したら、先の値に戻り、変更のあとにすることを 1 回だけ行う', async () => {
		const a = fakeItem('a', 'v', ['reload']);
		const [first, second] = [a.defer(), a.defer()];
		const changing = [c.change(a.def, 'x'), c.change(a.def, 'y')];
		first.resolve();
		await settle();
		// 古い結果は、値にも通知にも触らない
		expect(a.get()).toBe('y');
		expect(c.notice.value).toBeNull();
		expect(suggestReload).not.toHaveBeenCalled();
		second.reject();
		await Promise.all(changing);
		expect(a.get()).toBe('x');
		expect(c.notice.value).toMatchObject({ kind: 'failed' });
		expect(suggestReload).toHaveBeenCalledTimes(1);
		expect(c.revision.value).toBe(1);
	});

	test('もっと新しい変更が保存されていれば、遅れた古い成功を、失敗したときに戻す先にしない', async () => {
		const a = fakeItem('a', 'v');
		const first = a.defer();
		const x = c.change(a.def, 'x');
		await c.change(a.def, 'y');
		const third = a.defer();
		const z = c.change(a.def, 'z');
		first.resolve();
		await settle();
		third.reject();
		await Promise.all([x, z]);
		expect(a.get()).toBe('y');
	});

	test('両方が成功したら、通知は 1 つで、元に戻すと 1 つ前の値になる', async () => {
		const a = fakeItem('a', 'v', ['reload']);
		await Promise.all([c.change(a.def, 'x'), c.change(a.def, 'y')]);
		expect(suggestReload).toHaveBeenCalledTimes(1);
		await c.notice.value!.undo!();
		expect(a.get()).toBe('x');
	});

	test('あとの変更が失敗して戻したあとに、先の成功が届いても、値も通知も変わらない', async () => {
		const a = fakeItem('a', 'v');
		const [first, second] = [a.defer(), a.defer()];
		const changing = [c.change(a.def, 'x'), c.change(a.def, 'y')];
		second.reject();
		await settle();
		const notice = c.notice.value;
		first.resolve();
		await Promise.all(changing);
		expect(a.get()).toBe('v');
		expect(c.notice.value).toBe(notice);
	});

	test('もう一度変えると前の通知は消え、持っていた「元に戻す」「再試行」は効かない', async () => {
		const a = fakeItem('a', 'v');
		await c.change(a.def, 'x');
		const { undo } = c.notice.value!;
		a.failOnce();
		await c.change(a.def, 'y');
		const { retry } = c.notice.value!;
		const saving = a.defer();
		const changing = c.change(a.def, 'z');
		expect(c.notice.value).toBeNull();
		await undo!();
		await retry!();
		expect(a.get()).toBe('z');
		saving.resolve();
		await changing;
		await undo!();
		await retry!();
		expect(a.get()).toBe('z');
		expect(c.notice.value).toMatchObject({ kind: 'saved' });
	});

	test('元に戻している間に変えて、その変更が失敗したら、戻したあとの値になる', async () => {
		const a = fakeItem('a', 'v');
		await c.change(a.def, 'x');
		const [undoing, changing] = [a.defer(), a.defer()];
		const both = [c.notice.value!.undo!(), c.change(a.def, 'y')];
		undoing.resolve();
		await settle();
		expect(a.get()).toBe('y');
		changing.reject();
		await Promise.all(both);
		expect(a.get()).toBe('v');
	});
});

describe('別の項目を続けて変えたとき', () => {
	test('先に変えた項目の遅れた成功は、あとの項目の保存の通知を消さない', async () => {
		const a = fakeItem('a', 0);
		const b = fakeItem('b', 0);
		const late = a.defer();
		const changing = c.change(a.def, 1);
		await c.change(b.def, 1);
		const notice = c.notice.value!;
		late.resolve();
		await changing;
		expect(c.notice.value).toBe(notice);
		await notice.undo!();
		expect([a.get(), b.get()]).toEqual([1, 0]);
		expect(c.notice.value).toBeNull();
	});

	test('先に変えた項目の遅れた失敗は、保存の通知が消えてから出る', async () => {
		const a = fakeItem('a', 0);
		const b = fakeItem('b', 0);
		const late = a.defer();
		const changing = c.change(a.def, 1);
		await c.change(b.def, 1);
		const notice = c.notice.value!;
		vi.advanceTimersByTime(1000);
		late.reject();
		await changing;
		expect(a.get()).toBe(0);
		expect(c.notice.value).toBe(notice);
		vi.advanceTimersByTime(2199);
		expect(c.notice.value).toBe(notice);
		vi.advanceTimersByTime(1);
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'aの名前' });
	});

	test('待っている失敗があっても、保存の「元に戻す」が効き、そのあとに失敗が出る', async () => {
		const a = fakeItem('a', 0);
		const b = fakeItem('b', 0);
		await c.change(b.def, 1);
		const notice = c.notice.value!;
		a.failOnce();
		await c.change(a.def, 1);
		expect(c.notice.value).toBe(notice); // あとから変えた項目の失敗でも奪わない
		await notice.undo!();
		expect(b.get()).toBe(0);
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'aの名前' });
		await c.notice.value!.retry!();
		expect(a.get()).toBe(1);
	});

	test('2 つの項目が失敗したら新しい方を出し、閉じるともう 1 つを出す', async () => {
		const a = fakeItem('a', 0);
		const b = fakeItem('b', 0);
		const late = a.defer();
		const changing = c.change(a.def, 1);
		b.failOnce();
		await c.change(b.def, 1);
		late.reject(); // 先に変えた方の失敗があとに届いても、新しいのは b
		await changing;
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'bの名前' });
		c.dismiss();
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'aの名前' });
		c.dismiss();
		expect(c.notice.value).toBeNull();
	});

	test('保存の通知を閉じると、待っている失敗が出る', async () => {
		const a = fakeItem('a', 0);
		const b = fakeItem('b', 0);
		a.failOnce();
		await c.change(a.def, 1);
		await c.change(b.def, 1);
		c.dismiss();
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'aの名前' });
		vi.advanceTimersByTime(60_000);
		expect(c.notice.value).not.toBeNull();
	});

	test('待っている失敗の項目をもう一度変えると、その失敗は出ない', async () => {
		const a = fakeItem('a', 0);
		const b = fakeItem('b', 0);
		a.failOnce();
		await c.change(a.def, 1);
		await c.change(b.def, 1);
		const saving = a.defer();
		const changing = c.change(a.def, 2);
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: 'bの名前' });
		vi.advanceTimersByTime(3200);
		expect(c.notice.value).toBeNull();
		saving.resolve();
		await changing;
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: 'aの名前' });
		vi.advanceTimersByTime(3200);
		expect(c.notice.value).toBeNull();
	});

	test('別の項目を変えても、失敗の通知は次の結果が出るまで残る', async () => {
		const a = fakeItem('a', 0);
		const b = fakeItem('b', 0);
		a.failOnce();
		await c.change(a.def, 1);
		const { retry } = c.notice.value!;
		const saving = b.defer();
		const changing = c.change(b.def, 1);
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'aの名前' });
		saving.resolve();
		await changing;
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: 'bの名前' });
		// a はそのあと変えていないので、持っていた再試行はまだ効く
		await retry!();
		expect([a.get(), b.get()]).toEqual([1, 1]);
	});
});

describe('まとめて初期値に戻す', () => {
	/** 初期値から変えてある項目 */
	function changed(key: string) {
		const item = fakeItem(key, 'initial');
		item.def.store!.set('changed');
		item.writes.length = 0;
		return item;
	}

	test('知らせは 1 つで、「元に戻す」で全部が前の値に戻る。初期値のままの物は書かない', async () => {
		const [a, b, same] = [changed('a'), changed('b'), fakeItem('same', 'initial')];
		await c.resetAll([a.def, same.def, b.def]);
		expect([a.get(), b.get(), same.writes]).toEqual(['initial', 'initial', []]);
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: '2件の変更' });
		await c.notice.value!.undo!();
		expect([a.get(), b.get(), same.writes]).toEqual(['changed', 'changed', []]);
		expect(c.notice.value).toBeNull();
		expect([...c.saving.value]).toEqual([]);
	});

	test('1 つが失敗したら、それだけを戻して 1 つの知らせにする。再試行と、残りを元に戻すことができる', async () => {
		const [a, b, d] = [changed('a'), changed('b'), changed('d')];
		b.failOnce();
		await c.resetAll([a.def, b.def, d.def]);
		expect([a.get(), b.get(), d.get()]).toEqual(['initial', 'changed', 'initial']);
		const failed = c.notice.value!;
		expect(failed).toMatchObject({ kind: 'failed', label: 'bの名前' });
		c.dismiss();
		expect(c.notice.value).toBeNull();
		await failed.retry!();
		expect(b.get()).toBe('initial');
		await failed.undo!();
		expect([a.get(), d.get()]).toEqual(['changed', 'changed']);
	});

	test('失敗した項目を個別に変えたら、知らせからその項目だけを外す。全部変えたら閉じる', async () => {
		const [a, b, d] = [changed('a'), changed('b'), changed('d')];
		a.failOnce();
		b.failOnce();
		await c.resetAll([a.def, b.def, d.def]);
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'aの名前 / bの名前' });
		await c.change(a.def, 'newer');
		c.dismiss();
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'bの名前' });
		await c.notice.value!.retry!();
		expect([a.get(), b.get()]).toEqual(['newer', 'initial']);
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: 'bの名前' });

		await c.change(b.def, 'changed');
		b.failOnce();
		await c.resetAll([b.def]);
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'bの名前' });
		await c.change(b.def, 'newer');
		c.dismiss();
		expect(c.notice.value).toBeNull();
	});

	test('ほかの項目を待っている間に、失敗した項目を個別に変えたら、失敗として知らせない', async () => {
		const [a, b] = [changed('a'), changed('b')];
		a.failOnce();
		const waiting = b.defer();
		const all = c.resetAll([a.def, b.def]);
		await vi.advanceTimersByTimeAsync(0);
		await c.change(a.def, 'newer');
		waiting.resolve();
		await all;
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: 'aの名前' });
		c.dismiss();
		expect(c.notice.value).toBeNull();
	});

	test('保存のあとの処理が投げても、結果を知らせる', async () => {
		const [a, b] = [changed('a'), changed('b')];
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		a.def.applied = () => { throw new Error('applied'); };
		await c.resetAll([a.def, b.def]);
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: '2件の変更' });
		expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: 'applied' }));
		expect([...c.saving.value]).toEqual([]);
	});

	test('あとから変えた項目は、「元に戻す」で上書きしない', async () => {
		const [a, b] = [changed('a'), changed('b')];
		await c.resetAll([a.def, b.def]);
		const undo = c.notice.value!.undo!;
		await c.change(a.def, 'newer');
		await undo();
		expect([a.get(), b.get()]).toEqual(['newer', 'changed']);
	});

	test('同じ保存値を持つ 2 つの項目も、元に戻すと初めの値になる', async () => {
		const both = ref({ x: 1, y: 1 });
		const part = (key: 'x' | 'y'): SettingDef<number> => {
			const partStore: SettingStore<number> = {
				get: () => both.value[key],
				set: async v => { both.value = { ...both.value, [key]: v }; },
				reset: () => partStore.set(0),
				initial: () => 0,
				snapshot: () => {
					const before = both.value;
					return async () => { both.value = before; };
				},
				prefKeys: [],
			};
			return { key, page: 'test/test', label: key, kind: 'range', store: partStore };
		};
		await c.resetAll([part('x'), part('y')]);
		expect(both.value).toEqual({ x: 0, y: 0 });
		await c.notice.value!.undo!();
		expect(both.value).toEqual({ x: 1, y: 1 });
	});

	test('初期値に戻せない項目と、ほかのサーバーに送信される項目は変えない。1 つも無ければ知らせない', async () => {
		const [a, b, d] = [changed('a'), changed('b'), changed('d')];
		await c.resetAll([{ ...a.def, resettable: false }, { ...b.def, federated: { patch: () => ({}) } }, { ...d.def, confirm: async () => false }]);
		expect([a.writes, b.writes, d.writes]).toEqual([[], [], []]);
		expect(c.notice.value).toBeNull();
	});
});

describe('まとめて変える', () => {
	test('5 つを変えると知らせは 1 つで、「元に戻す」で 5 つとも前の値に戻る。同じ値の物は書かない', async () => {
		const items = ['a', 'b', 'd', 'e', 'f'].map(key => fakeItem(key, false));
		const same = fakeItem('same', true);
		await c.changeAll([...items.map(item => [item.def, true] as const), [same.def, true]]);
		expect(items.map(item => item.get())).toEqual([true, true, true, true, true]);
		expect(same.writes).toEqual([]);
		expect(c.notice.value).toMatchObject({ kind: 'saved', label: '5件の変更' });
		await c.notice.value!.undo!();
		expect(items.map(item => item.get())).toEqual([false, false, false, false, false]);
	});

	test('1 つが失敗したら、それだけを前の値に戻して知らせる', async () => {
		const [a, b] = [fakeItem('a', false), fakeItem('b', false)];
		b.failOnce();
		await c.changeAll([[a.def, true], [b.def, true]]);
		expect([a.get(), b.get()]).toEqual([true, false]);
		expect(c.notice.value).toMatchObject({ kind: 'failed', label: 'bの名前' });
	});
});

describe('最近使用した設定の記録', () => {
	const recordRecent = vi.fn();
	beforeEach(() => {
		c = createSettingChanger({ onUsed: recordRecent });
	});

	test('records a setting only after it saved', async () => {
		const a = fakeItem('a', 0);
		a.failOnce();
		await c.change(a.def, 1);
		expect(recordRecent).not.toHaveBeenCalled();
		// 続けて変えて、最後の 1 回だけが成功したときは 1 回
		const first = a.defer();
		const changing1 = c.change(a.def, 2);
		const changing2 = c.change(a.def, 3);
		first.resolve();
		await Promise.all([changing1, changing2]);
		expect(recordRecent.mock.calls).toEqual([['a']]);
	});

	test('staged federated changes count as used', async () => {
		const a = fakeItem('a', false);
		const federated = { ...a.def, federated: { patch: () => ({}) } };
		await c.change(federated, true);
		await c.changeAll([[{ ...fakeItem('b', false).def, federated: { patch: () => ({}) } }, true]]);
		expect(recordRecent.mock.calls).toEqual([['a'], ['b']]);
		expect(a.writes).toEqual([]);
	});

	test('undo from the toast does not record again', async () => {
		const a = fakeItem('a', false);
		await c.change(a.def, true);
		expect(recordRecent).toHaveBeenCalledTimes(1);
		await c.notice.value!.undo!();
		expect(a.get()).toBe(false);
		expect(recordRecent).toHaveBeenCalledTimes(1);
	});
});
