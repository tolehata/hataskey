/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PreferencesManager } from '@/preferences/manager.js';
import type { DefaultValues, PreferencesProfile, StorageProvider } from '@/preferences/manager.js';
import type { PrefKey, SettingDef } from '../types.js';
import type { SettingRow } from '../catalog.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	select: vi.fn(),
	misskeyApi: vi.fn(),
	instance: { federation: 'all' },
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: mocks.select }));
vi.mock('@/instance.js', () => ({ instance: mocks.instance }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.misskeyApi }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => {
	const { ref } = await import('vue');
	const tl = { filter: { withReplies: false, withRenotes: true, withSensitive: true, onlyFiles: false, onlyCats: false } };
	const s = { tl };
	const r = { tl: ref(tl) };
	return {
		store: {
			def: { tl: { default: JSON.parse(JSON.stringify(tl)) } },
			s,
			r,
			set: async (key: 'tl', value: typeof tl) => { r[key].value = s[key] = value; },
		},
	};
});

function copy<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }

let saved: PreferencesProfile | null = null;
const io = {
	load: () => saved && copy(saved),
	save: ({ profile }: { profile: PreferencesProfile }) => { saved = copy(profile); },
	cloudGetBulk: async () => ({}),
	cloudGet: async () => null,
	cloudSet: async () => undefined,
} as unknown as StorageProvider;

let prefer: PreferencesManager;

beforeEach(async () => {
	saved = null;
	prefer = new PreferencesManager(io, { id: 'a' });
	await prefer.cloudReady;
	holder.prefer = prefer;
});
afterEach(() => {
	window.localStorage.removeItem('ui');
	mocks.instance.federation = 'all';
	mocks.select.mockReset();
	mocks.misskeyApi.mockReset();
});

const { settingCategories, settingDefs, pageOf } = await import('../catalog.js');
const { glassUiBubbleLocal } = await import('@/utility/hatasaba-device-prefs.js');

function def(key: string): SettingDef {
	const d = settingDefs.get(key);
	if (d == null) throw new Error(`no setting: ${key}`);
	return d;
}

function keysInRows(rows: readonly SettingRow[]): string[] {
	return rows.flatMap(row => {
		switch (row.as) {
			case 'tiles':
			case 'links': return row.items.map(item => item.key);
			case 'pictures': return [row.key];
			case 'reveal':
			case 'two': return keysInRows(row.rows);
		}
	});
}

function rowsDeep(rows: readonly SettingRow[]): SettingRow[] {
	return rows.flatMap(row => [row, ...('rows' in row ? rowsDeep(row.rows) : [])]);
}

const pages = settingCategories.flatMap(c => c.pages);
const allRows = pages.flatMap(p => p.groups).flatMap(g => rowsDeep(g.rows));
const keysOnPages = () => pages.flatMap(p => p.groups).flatMap(g => keysInRows(g.rows));

describe('ページの並び', () => {
	test('ページごとの項目の数', () => {
		const path = (p: string) => [...settingDefs.values()].filter(d => d.page === p).map(d => d.key);
		// btnLike は、起動のたびに製品がオフへ戻すので定義しない（coverage.ts の除外を見る）。ボタンは 15 ではなく 14
		expect(['timeline', 'note', 'buttons', 'media', 'hata', 'cp'].map(p => path(`timeline/${p}`).length)).toEqual([9, 15, 14, 9, 4, 7]);
	});

	test('ページに置いた鍵と、定義した鍵が、過不足なく 1 回ずつ', () => {
		expect(keysOnPages().sort()).toEqual([...settingDefs.keys()].sort());
	});

	test('どの項目も、定義に書いたページに置いてある', () => {
		for (const page of pages) {
			for (const key of page.groups.flatMap(g => keysInRows(g.rows))) expect(def(key).page, key).toBe(page.path);
			expect(pageOf(page.path)).toBe(page);
		}
		expect(pageOf('timeline/none')).toBeUndefined();
	});

	test('空のまとまりは無い', () => {
		for (const group of pages.flatMap(p => p.groups)) expect(keysInRows(group.rows)).not.toEqual([]);
	});

	test('行の種類と項目の種類が合う', () => {
		for (const row of allRows) {
			if (row.as === 'tiles') for (const item of row.items) expect(def(item.key).kind, item.key).toBe('switch');
			if (row.as === 'links') for (const item of row.items) expect(def(item.key).kind, item.key).toBe('action');
			if (row.as === 'reveal') expect(def(row.when).kind, row.when).toBe('switch');
		}
	});

	test('絵から選ぶ項目は、選択肢の 1 つずつに図がある', () => {
		for (const row of allRows) {
			if (row.as !== 'pictures') continue;
			expect(Object.keys(row.art).sort(), row.key).toEqual(def(row.key).options!.map(o => String(o.value)).sort());
		}
	});

	test('名前と以前の名前が空でない', () => {
		for (const d of settingDefs.values()) {
			for (const text of [d.label, ...(d.aliases ?? []), ...(d.options ?? []).map(o => o.label)]) {
				expect(text, d.key).toEqual(expect.any(String));
				expect(text, d.key).not.toBe('');
			}
		}
	});
});

describe('2 つの値でできている項目', () => {
	test.each([
		[false, false, 'none'], [false, true, 'smart'], [true, false, 'all'], [true, true, 'all'],
	])('リノート force=%s collapse=%s', async (force, collapse, expected) => {
		await prefer.commit('forceCollapseAllRenotes', force);
		await prefer.commit('collapseRenotes', collapse);
		expect(def('collapseRenote').store!.get()).toBe(expected);
	});

	test.each([
		[false, 'click', 'off'], [false, 'doubleClick', 'off'], [true, 'click', 'click'], [true, 'doubleClick', 'double'],
	] as const)('ノートを開く操作 %s %s', async (enabled, behavior, expected) => {
		await prefer.commit('expandOnNoteClick', enabled);
		await prefer.commit('expandOnNoteClickBehavior', behavior);
		expect(def('noteClick').store!.get()).toBe(expected);
	});

	test.each([
		[false, false, 'rel'], [true, false, 'abs'], [false, true, 'date'], [true, true, 'abs'],
	])('日時 absolute=%s mark=%s', async (absolute, mark, expected) => {
		await prefer.commit('enableAbsoluteTime', absolute);
		await prefer.commit('enableMarkByDate', mark);
		expect(def('absTimeMode').store!.get()).toBe(expected);
	});

	test('「すべて」と「時刻」は、もう片方の値を変えない', async () => {
		await prefer.commit('collapseRenotes', false);
		await def('collapseRenote').store!.set('all');
		expect(prefer.s).toMatchObject({ forceCollapseAllRenotes: true, collapseRenotes: false });
		await prefer.commit('enableMarkByDate', true);
		await def('absTimeMode').store!.set('abs');
		expect(prefer.s).toMatchObject({ enableAbsoluteTime: true, enableMarkByDate: true });
	});

	test('ノートを開く操作を「なし」にしても、操作の種類は残る', async () => {
		await def('noteClick').store!.set('double');
		await def('noteClick').store!.set('off');
		expect(prefer.s).toMatchObject({ expandOnNoteClick: false, expandOnNoteClickBehavior: 'doubleClick' });
		// 以前の画面でスイッチだけをオンに戻すと、前の操作の種類に戻る
		await prefer.commit('expandOnNoteClick', true);
		expect(def('noteClick').store!.get()).toBe('double');
	});
});

describe('選択肢', () => {
	// 型の側（def.ts）から書けない値があれば、ここで型の検査が落ちる
	const allowed: { [K in PrefKey]?: readonly DefaultValues[K][] } = {
		newNoteReceivedNotificationBehavior: ['default', 'count', 'none'],
		'simpleUi.noteSpacing': ['moderate', 'wide'],
		instanceTicker: ['none', 'remote', 'always'],
		nsfw: ['respect', 'force', 'ignore'],
		nsfwOpenBehavior: ['click', 'doubleClick'],
		mediaListWithOneImageAppearance: ['expand', '16_9', '1_1', '2_3'],
		timelineAnimationDirection: ['top', 'left', 'right', 'random'],
	};
	const withOptions = [...settingDefs.values()].filter(d => d.options != null);

	test('選択肢は、保存する値の型にある物だけ', () => {
		const single = withOptions.filter(d => d.store!.prefKeys.length === 1);
		expect(single.map(d => d.store!.prefKeys[0]).sort()).toEqual(Object.keys(allowed).sort());
		for (const d of single) {
			expect(d.options!.map(o => o.value), d.key).toEqual(allowed[d.store!.prefKeys[0]]);
		}
	});

	test.each(withOptions.map(d => d.key))('%s は、選んだ値がそのまま読める', async key => {
		const d = def(key);
		expect(d.options!.map(o => o.value)).toContain(d.store!.initial());
		for (const { value } of [...d.options!, ...d.options!.toReversed()]) {
			await d.store!.set(value);
			expect(d.store!.get()).toBe(value);
		}
	});
});

test.each([...settingDefs.values()].filter(d => d.kind === 'switch').map(d => d.key))('スイッチ %s は、オンとオフを読み書きできる', async key => {
	const { store } = def(key);
	for (const value of [!store!.initial(), store!.initial()]) {
		await store!.set(value);
		expect(store!.get()).toBe(value);
	}
});

describe('反転して見せる項目', () => {
	test.each([
		['showAvatar', 'hideAvatarsInNote'], ['nyaize', 'disableNyaize'],
	] as const)('%s', async (key, prefKey) => {
		await def(key).store!.set(true);
		expect(prefer.s[prefKey]).toBe(false);
		await def(key).store!.set(false);
		expect(prefer.s[prefKey]).toBe(true);
	});
});

describe('吹き出しデザイン', () => {
	const inDeck = 'simpleUi.disableBubbleInHatasabaDeck';
	const hasClass = () => window.document.documentElement.classList.contains('hataGlassUiBubble');

	test.each([true, false])('端末の設定を %s に変え、デッキの簡易表示は変えない', async value => {
		const { store } = def('bubble');
		const before = prefer.s[inDeck];
		await store!.set(!value);
		await store!.set(value);
		expect(store!.get()).toBe(value);
		expect(glassUiBubbleLocal.value).toBe(value);
		expect(window.localStorage.getItem('hataGlassUiBubble')).toBe(String(value));
		expect(hasClass()).toBe(value);
		expect(prefer.s[inDeck]).toBe(before);
	});

	test('初期値はオフで、戻すとオフになる', async () => {
		const { store } = def('bubble');
		await store!.set(true);
		await store!.reset();
		expect(store!.initial()).toBe(false);
		expect(store!.get()).toBe(false);
	});

	test('端末に保存できなければ reject する', async () => {
		const real = window.localStorage;
		vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
		try {
			await expect(def('bubble').store!.set(true)).rejects.toThrow('QuotaExceededError');
		} finally {
			vi.stubGlobal('localStorage', real);
		}
		await def('bubble').store!.reset();
	});
});

describe('UI で変わる項目', () => {
	test('廃止した「狭い」は「標準」として見せ、読むだけでは書き換えない', async () => {
		await prefer.commit('simpleUi.noteSpacing', 'compact');
		expect(def('noteSpacing').store!.get()).toBe('moderate');
		expect(prefer.s['simpleUi.noteSpacing']).toBe('compact');
	});

	test.each([
		['deck', false, false], ['simple', true, false], ['simple', false, true], ['hataskey3', true, true],
	])('ノートの間隔 ui=%s deckMode=%s → 押せる %s', async (ui, deckMode, expected) => {
		window.localStorage.setItem('ui', ui);
		await prefer.commit('simpleUi.deckMode', deckMode);
		expect(def('noteSpacing').enabled!()).toBe(expected);
	});

	test.each([
		['simple', false], ['default', false], ['deck', true], ['hataskey3', true],
	])('従来の間隔 ui=%s → 出す %s', (ui, expected) => {
		window.localStorage.setItem('ui', ui);
		expect(def('classicSpacing').when!()).toBe(expected);
	});

	test('連合していないサーバーでは、サーバー情報を出さない', () => {
		expect(def('ticker').when!()).toBe(true);
		mocks.instance.federation = 'none';
		expect(def('ticker').when!()).toBe(false);
	});
});

describe('ピン留めするリスト', () => {
	const lists = [{ id: 'l1', name: '友だち' }, { id: 'l2', name: '趣味' }];
	const run = () => def('pinnedList').run!();

	beforeEach(() => {
		mocks.misskeyApi.mockResolvedValue(lists);
	});

	test('「なし」と自分のリストから、今の物が選ばれた形で開く', async () => {
		await prefer.commit('pinnedUserLists', [lists[1]] as DefaultValues['pinnedUserLists']);
		mocks.select.mockResolvedValue({ canceled: true, result: undefined });
		await run();
		expect(mocks.misskeyApi).toHaveBeenCalledWith('users/lists/list');
		expect(mocks.select).toHaveBeenCalledWith(expect.objectContaining({
			items: [{ value: null, label: 'なし' }, { value: 'l1', label: '友だち' }, { value: 'l2', label: '趣味' }],
			default: 'l2',
		}));
		// キャンセルしたので変わらない
		expect(prefer.s.pinnedUserLists).toEqual([lists[1]]);
	});

	test('リストを選ぶとピン留めし、「なし」を選ぶと外す', async () => {
		mocks.select.mockResolvedValue({ canceled: false, result: 'l1' });
		await run();
		expect(prefer.s.pinnedUserLists).toEqual([lists[0]]);
		mocks.select.mockResolvedValue({ canceled: false, result: null });
		await run();
		expect(prefer.s.pinnedUserLists).toEqual([]);
	});

	test('ピン留めしたリストがもう無いときは「なし」から始める', async () => {
		await prefer.commit('pinnedUserLists', [{ id: 'gone', name: '消えた' }] as DefaultValues['pinnedUserLists']);
		mocks.select.mockResolvedValue({ canceled: true, result: undefined });
		await run();
		expect(mocks.select).toHaveBeenCalledWith(expect.objectContaining({ default: null }));
	});
});
