/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeAll, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createPreferFixture } from './test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
// 日本語以外の表示でも、かなの読み替えは要る
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'en-US' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('./test-fixtures.js')).storeModule());

const { settingDefs, settingPlaces } = await import('./catalog.js');
const { prepareSettingSearch, searchSettings } = await import('./search.js');
const { setActiveUi } = await import('@/utility/active-ui.js');

const fixture = createPreferFixture();
const keys = (q: string, limit?: number) => searchSettings(q, limit).map(hit => hit.def.key);

beforeAll(async () => {
	holder.prefer = await fixture.boot();
	setActiveUi('default');
	// 読み込む前に 1 度探しても、あとの結果に残らない
	expect(keys('りのーと')).toEqual([]);
	await prepareSettingSearch();
});
beforeEach(() => setActiveUi('default'));

describe('searchSettings', () => {
	test('名前が同じ 2 つは、ページの並び順', () => {
		expect(keys('リノート').slice(0, 2)).toEqual(['collapseRenote', 'btnRenote']);
	});

	test('ひらがな・半角カナ・ローマ字でも見つかる', () => {
		for (const q of ['りのーと', 'ﾘﾉｰﾄ', 'rino-to']) expect(keys(q), q).toContain('btnRenote');
	});

	test('以前の名前と、画面に出る短い名前でも見つかる', () => {
		expect(keys('タイムラインのノートを離して表示')[0]).toBe('gap');
		expect(keys('ネコ語')).toEqual(['nyaize']);
		expect(keys('元の画質')).toContain('rawThumb');
	});

	test('空白で区切ると、すべてを含むものだけ', () => {
		expect(keys('リノート 確認')).toEqual(['renoteConfirm']);
		expect(keys('リノート　確認')).toEqual(['renoteConfirm']);
		expect(keys('リノート ありえない語')).toEqual([]);
	});

	test('空なら何も出さない', () => {
		expect(keys('')).toEqual([]);
		expect(keys('  ')).toEqual([]);
		expect(keys('おすすめ')).not.toContain('featured');
	});

	test('順番は、完全一致・前方一致・部分一致・別名・ページ名', () => {
		// 「返信」：同じ名前 → 「返信の一覧…」「返信先の…」 → 「ほかのユーザーへの返信…」 → 別名
		const found = keys('返信');
		const at = (key: string) => found.indexOf(key);
		expect(found.slice(0, 2)).toEqual(['collapseReply', 'btnReply']);
		expect(at('btnSub')).toBeLessThan(at('fReply'));
		const media = keys('画像と動画');
		expect(media).toContain('nsfw');
		expect(keys('画像').indexOf('oneImage')).toBeLessThan(keys('画像').indexOf('nsfwConfirm'));
	});

	test('ページ名と組み合わせて絞れる。結果にはページとカテゴリーが付く', () => {
		expect(keys('確認 画像と動画')).toEqual(['nsfwConfirm']);
		expect(searchSettings('確認 画像と動画')[0]).toMatchObject({ page: { path: 'timeline/media' }, category: { id: 'timeline' } });
	});

	test('Hataskeyアプリの項目も見つかる', () => {
		expect(keys('週の始まり')).toContain('week');
		expect(keys('マスコット').length).toBeGreaterThan(0);
		expect(keys('mascot').length).toBeGreaterThan(0);
	});

	test('上限を渡すと、その数まで', () => {
		expect(keys('表示', 5)).toEqual(keys('表示').slice(0, 5));
		expect(keys('表示', 5)).toHaveLength(5);
	});

	test('今の画面で出ない項目は出さない', () => {
		expect(keys('キャット付きのみ')).toEqual(['fCats']);
		setActiveUi('simple');
		expect(keys('キャット付きのみ')).toEqual([]);
	});

	test('2 回目からは、名前を読み直さない', () => {
		const def = settingDefs.get('gap')!;
		const label = def.label;
		const read = vi.fn(() => label);
		Object.defineProperty(def, 'label', { get: read, configurable: true, enumerable: true });
		onTestFinished(() => { Object.defineProperty(def, 'label', { value: label, writable: true, configurable: true, enumerable: true }); });
		keys('ノート');
		read.mockClear();
		keys('ノートを離');
		expect(read).not.toHaveBeenCalled();
	});
});

/** 保存せず、書き出し・読み込みの確認の中で聞くスイッチ。ページに行が無いので、場所も無い */
const ASKED_IN_DIALOG = ['impReplies', 'expNoMute', 'expNoIdle'];

test('どの項目にも、ページの中の場所がある（確認の中で聞く 3 つを除く）', () => {
	expect([...settingPlaces.keys()].sort()).toEqual([...settingDefs.keys()].filter(key => !ASKED_IN_DIALOG.includes(key)).sort());
	for (const [key, { page, category }] of settingPlaces) {
		expect(page.path, key).toBe(settingDefs.get(key)!.page);
		expect(category.pages).toContain(page);
	}
	expect(settingPlaces.get('renoteConfirm')!.parent).toBe('separateQuote');
	expect(settingPlaces.get('separateQuote')!.parent).toBeUndefined();
});
