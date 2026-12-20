/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '../test-fixtures.js';
import type { DefaultValues, PreferencesManager } from '@/preferences/manager.js';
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
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const fixture = createPreferFixture();
let prefer: PreferencesManager;

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
});
afterEach(() => {
	window.localStorage.removeItem('ui');
	setActiveUi(undefined);
	mocks.instance.federation = 'all';
	mocks.select.mockReset();
	mocks.misskeyApi.mockReset();
});

const { settingCategories, settingDefs: allDefs, pageOf, currentUiId, isSettingShown } = await import('../catalog.js');
// このファイルは「タイムラインとノート」だけを見る
const settingDefs = new Map([...allDefs].filter(([, d]) => d.page.startsWith('timeline/')));
const { setActiveUi } = await import('@/utility/active-ui.js');
const { store } = await import('@/store.js');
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
			case 'links':
			case 'fields':
			case 'whom':
			case 'choices': return row.items.map(item => item.key);
			case 'reveal':
			case 'two': return keysInRows(row.rows);
			case 'caution':
			case 'note': return [];
			default: return [row.key];
		}
	});
}

function rowsDeep(rows: readonly SettingRow[]): SettingRow[] {
	return rows.flatMap(row => [row, ...('rows' in row ? rowsDeep(row.rows) : [])]);
}

const pages = settingCategories.find(c => c.id === 'timeline')!.pages;
const allRows = pages.flatMap(p => p.groups).flatMap(g => rowsDeep(g.rows));
/** 「外観」の項目で、「ノートの表示」にも添えた物 */
const guests = ['squareAvatars'];
const keysOnPages = () => pages.flatMap(p => p.groups).flatMap(g => keysInRows(g.rows)).filter(key => !guests.includes(key));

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
			for (const key of page.groups.flatMap(g => keysInRows(g.rows))) if (!guests.includes(key)) expect(def(key).page, key).toBe(page.path);
			expect(pageOf(page.path)).toBe(page);
		}
		expect(pageOf('timeline/none')).toBeUndefined();
	});

	test('空のまとまりは無い', () => {
		for (const group of pages.flatMap(p => p.groups)) expect(keysInRows(group.rows)).not.toEqual([]);
	});

	test('行の種類と項目の種類が合う', () => {
		for (const row of allRows) {
			if (row.as === 'tiles') for (const item of row.items) expect(allDefs.get(item.key)!.kind, item.key).toBe('switch');
			if (row.as === 'links') for (const item of row.items) expect(def(item.key).kind, item.key).toBe('action');
			if (row.as === 'reveal') expect(def(row.when).kind, row.when).toBe('switch');
		}
	});

	// 図を付けず、字だけの選択肢にする項目の鍵。ここに無ければ、図の書き忘れとして落とす
	const textOnly: string[] = [];

	test('絵から選ぶ項目は、選択肢の 1 つずつに図がある', () => {
		for (const row of allRows) {
			if (row.as !== 'pictures') continue;
			if (textOnly.includes(row.key)) {
				expect(row.art, row.key).toBeUndefined();
				continue;
			}
			expect(Object.keys(row.art ?? {}).sort(), row.key).toEqual(def(row.key).options!.map(o => String(o.value)).sort());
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

describe('項目と保存先の対応', () => {
	// 項目 → prefer の鍵。'!' は反転して見せる
	const single: Record<string, PrefKey | `!${PrefKey}`> = {
		infinite: 'enableInfiniteScroll',
		newNoteNotice: 'newNoteReceivedNotificationBehavior',
		collapseLong: 'collapseLongNoteContent',
		collapseMedia: 'allMediaNoteCollapse',
		collapseMfm: 'collapseDefault',
		collapseReply: 'collapseReplies',
		gap: 'showGapBetweenNotesInTimeline',
		noteSpacing: 'simpleUi.noteSpacing',
		ticker: 'instanceTicker',
		showAvatar: '!hideAvatarsInNote',
		nickname: 'nicknameEnabled',
		alwaysCw: 'alwaysShowCw',
		advancedMfm: 'advancedMfm',
		urlExpand: 'expandUrlPreviewAutomatically',
		urlAutoplay: 'autoplayEmbededPlayerOfUrlPreview',
		btnReply: 'showReplyButtonInNoteFooter',
		btnRenote: 'showRenoteButtonInNoteFooter',
		btnQuote: 'showQuoteButtonInNoteFooter',
		btnReact: 'showDoReactionButtonInNoteFooter',
		btnClip: 'showClipButtonInNoteFooter',
		btnCopyVis: 'showCopyVisibilityButtonInNoteFooter',
		btnMore: 'showMoreButtonInNoteFooter',
		btnDetail: 'infoButtonForNoteActionsEnabled',
		btnSub: 'showSubNoteFooterButton',
		hoverOnly: 'showNoteActionsOnlyHover',
		separateQuote: 'renoteQuoteButtonSeparation',
		renoteConfirm: 'showRenoteConfirmPopup',
		renoteVisOpt: 'renoteVisibilitySelection',
		nsfw: 'nsfw',
		nsfwOpen: 'nsfwOpenBehavior',
		nsfwConfirm: 'confirmWhenRevealingSensitiveMedia',
		nsfwMark: 'highlightSensitiveMedia',
		oneImage: 'mediaListWithOneImageAppearance',
		rawThumb: 'loadRawImages',
		imgNewTab: 'imageNewTab',
		mediaGrid: 'filesGridLayoutInUserPage',
		nativePlayer: 'useNativeUiForVideoAudioPlayer',
		latestText: 'simpleUi.deckLatestNoteText',
		newNoteAnim: 'timelineAnimationDirection',
		classicSpacing: 'simpleUi.classicNoteSpacing',
		dateMobile: 'simpleUi.showTimelineDateOnMobile',
		bodyGap: 'showGapBodyOfTheNote',
		replyTarget: 'showReplyTargetNote',
		replyHalf: 'showReplyTargetNoteInSemiTransparent',
		nyaize: '!disableNyaize',
		autoReplies: 'autoLoadMoreReplies',
		autoConv: 'autoLoadMoreConversation',
		altNotice: 'showNoAltTextWarning',
	};
	// 項目 → [選ぶ値, 書かれる値] の並び
	const pairs: Record<string, [unknown, Partial<DefaultValues>][]> = {
		collapseRenote: [
			['all', { forceCollapseAllRenotes: true }],
			['smart', { forceCollapseAllRenotes: false, collapseRenotes: true }],
			['none', { forceCollapseAllRenotes: false, collapseRenotes: false }],
		],
		absTimeMode: [
			['abs', { enableAbsoluteTime: true }],
			['date', { enableAbsoluteTime: false, enableMarkByDate: true }],
			['rel', { enableAbsoluteTime: false, enableMarkByDate: false }],
		],
		noteClick: [
			['double', { expandOnNoteClick: true, expandOnNoteClickBehavior: 'doubleClick' }],
			['click', { expandOnNoteClick: true, expandOnNoteClickBehavior: 'click' }],
			['off', { expandOnNoteClick: false }],
		],
	};
	const filters = { fRenote: 'withRenotes', fReply: 'withReplies', fNsfw: 'withSensitive', fFiles: 'onlyFiles', fCats: 'onlyCats' } as const;

	test('表に、保存先のある項目が全部ある（bubble は下の「吹き出しデザイン」で見る）', () => {
		const listed = [...Object.keys(single), ...Object.keys(pairs), ...Object.keys(filters), 'bubble'];
		expect(listed.sort()).toEqual([...settingDefs.values()].filter(d => d.store != null).map(d => d.key).sort());
	});

	test.each(Object.entries(single))('%s → %s', async (key, target) => {
		const inverted = target.startsWith('!');
		const prefKey = (inverted ? target.slice(1) : target) as PrefKey;
		const d = def(key);
		expect(d.store!.prefKeys).toEqual([prefKey]);
		for (const value of d.kind === 'switch' ? [true, false, true] : d.options!.map(o => o.value)) {
			await d.store!.set(value);
			expect(prefer.s[prefKey]).toBe(inverted ? !value : value);
		}
	});

	test.each(Object.entries(pairs))('%s → 2 つの値', async (key, writes) => {
		const { store: target } = def(key);
		expect([...target!.prefKeys].sort()).toEqual([...new Set(writes.flatMap(([, w]) => Object.keys(w)))].sort());
		for (const [value, written] of writes) {
			await target!.set(value);
			expect(prefer.s).toMatchObject(written);
		}
	});

	test.each(Object.entries(filters))('%s → 絞り込みの %s', async (key, name) => {
		for (const value of [true, false, true]) {
			await def(key).store!.set(value);
			expect(store.s.tl.filter[name]).toBe(value);
		}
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

	test('snapshot は端末の値と表示を戻す', async () => {
		const { store } = def('bubble');
		const restore = store!.snapshot();
		await store!.set(true);
		await restore();
		expect(store!.get()).toBe(false);
		expect(window.localStorage.getItem('hataGlassUiBubble')).toBe('false');
		expect(hasClass()).toBe(false);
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

describe('今の UI', () => {
	test.each([
		['simple', 'simple'], ['hataskey3', 's'], ['code', 'c'], ['virtual', 'v'], ['default', 'misskey'], ['deck', 'misskey'],
		// 枠だけの UI。タイムラインは Misskey UI と同じページ（pages/timeline.vue）
		['zen', 'misskey'],
		// 廃止した UI と知らない値は、main-boot と同じく Hataskey UI
		['friendly', 'simple'], ['unknown', 'simple'],
	])('%s → %s', (ui, expected) => {
		setActiveUi(ui);
		expect(currentUiId()).toBe(expected);
	});

	test('保存した UI より、実際に表示している UI（?ui= の指定など）を見る', () => {
		window.localStorage.setItem('ui', 'simple');
		setActiveUi('virtual');
		expect(currentUiId()).toBe('v');
	});

	test('起動が決める前は保存した UI、それも無ければ Hataskey UI', () => {
		expect(currentUiId()).toBe('simple');
		window.localStorage.setItem('ui', 'hataskey3');
		expect(currentUiId()).toBe('s');
	});
});

describe('効かない UI では出さない', () => {
	const uis = ['simple', 'hataskey3', 'code', 'virtual', 'default', 'deck'];
	const shownIn = (key: string) => uis.filter(ui => { setActiveUi(ui); return isSettingShown(def(key)); });

	test.each([
		['pinnedList', ['virtual', 'default', 'deck']],
		['fReply', ['virtual', 'default', 'deck']],
		['fCats', ['virtual', 'default', 'deck']],
		['bubble', uis],
		['latestText', ['simple']],
		['fFiles', uis],
		['collapseRenote', uis],
	])('%s', (key, expected) => {
		expect(shownIn(key)).toEqual(expected);
	});

	test('when と uis の両方を満たすときだけ出す', () => {
		const item = { ...def('fReply'), uis: ['v'] as const };
		setActiveUi('virtual');
		expect(isSettingShown({ ...item, when: () => true })).toBe(true);
		expect(isSettingShown({ ...item, when: () => false })).toBe(false);
		setActiveUi('simple');
		expect(isSettingShown({ ...item, when: () => true })).toBe(false);
		expect(isSettingShown({ ...item, uis: undefined, when: () => false })).toBe(false);
	});
});

describe('ほかの項目がオンのときだけ効く項目', () => {
	test('引用のボタンは、引用を別のボタンにしている間だけ押せる', async () => {
		await def('separateQuote').store!.set(false);
		expect(def('btnQuote').enabled!()).toBe(false);
		await def('separateQuote').store!.set(true);
		expect(def('btnQuote').enabled!()).toBe(true);
	});

	test.each([['btnDetail', 'hoverOnly'], ['renoteConfirm', 'separateQuote'], ['replyHalf', 'replyTarget']])('%s は、%s がオンの間だけ出す所に置く', (key, when) => {
		const row = allRows.find(r => r.as === 'reveal' && keysInRows(r.rows).includes(key));
		expect(row).toMatchObject({ when });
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
