/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '../test-fixtures.js';
import type { SettingRow } from '../catalog.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目と保存先は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(() => () => {}), alert: vi.fn(), select: vi.fn(), confirm: vi.fn() },
	push: vi.fn(),
	suggestReload: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: { chatAvailability: 'available' } } as Record<string, any>) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => ({})) }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: mocks.push } }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { canChangeSetting, hasRowOf, isSettingShown, pageOf, settingCategories, settingDefs, settingPlaces } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { excludedPrefKeys, pendingPrefKeys } = await import('../coverage.js');
const { prepareSettingSearch, searchSettings } = await import('../search.js');
const { postSendDelaySeconds } = await import('@/utility/post-send-delay.js');
const { emojiWordSuggestTouchEnabled } = await import('@/utility/hatasaba-device-prefs.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { i18n } = await import('@/i18n.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

// 付表の「投稿」の 26 の鍵と、その持ち主のページ。rememberNoteVisibility は、既定の公開範囲の選択肢の 1 つ
const KEYS: Record<string, string[]> = {
	'post/visibility': ['defaultNoteVisibility', 'rememberNoteVisibility', 'localOnly', 'renoteVis'],
	'post/form': ['profilePop', 'formCh', 'showHashtag', 'advMfm', 'bodyPreview', 'sendKey', 'chatEnter', 'postDelay', 'emojiSuggest', 'emojiSuggestMobile', 'emojiSuggestNg', 'keepCw', 'formPos'],
	'post/hata': ['legacyCh', 'postLabel', 'borderEnabled', 'borderWidth', 'borderColors', 'autoRenote'],
	'post/cp': ['formReply', 'nya', 'visHotkey'],
};
/** ほかのページが持ち主で、このページにも添えた物 */
const GUESTS: Record<string, string[]> = { 'post/form': ['sFormPos'] };

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	$i.policies = { chatAvailability: 'available' };
	changer = createSettingChanger();
	for (const mock of [...Object.values(mocks.os), mocks.push, mocks.suggestReload]) mock.mockClear();
	window.localStorage.setItem('ui', 'simple');
});
afterEach(() => {
	setActiveUi(undefined);
	window.localStorage.clear();
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

const change = (key: string, value: unknown) => changer.change(def(key), value);
const valueOf = (key: string) => changer.valueOf(def(key));
const undo = () => changer.notice.value!.undo!();

function keysInRows(rows: readonly SettingRow[]): string[] {
	return rows.flatMap(row => row.as === 'note' ? [] : 'rows' in row ? keysInRows(row.rows) : 'items' in row && Array.isArray(row.items) ? row.items.map(item => item.key) : 'key' in row ? [row.key] : []);
}

describe('項目の並び', () => {
	const category = settingCategories.find(c => c.id === 'post')!;

	test('付表の投稿の 26 の鍵と sFormPos が、定義とページの両方にある', () => {
		expect(category.pages.map(page => page.path)).toEqual(Object.keys(KEYS));
		expect(Object.values(KEYS).flat()).toHaveLength(26);
		for (const [path, keys] of Object.entries(KEYS)) {
			const defined = keys.filter(key => key !== 'rememberNoteVisibility');
			expect([...settingDefs.values()].filter(d => d.page === path).map(d => d.key).sort(), path).toEqual([...defined].sort());
			expect(pageOf(path)!.groups.flatMap(group => keysInRows(group.rows)).sort(), path).toEqual([...defined, ...GUESTS[path] ?? []].sort());
			for (const key of defined) expect(hasRowOf(category, pageOf(path)!, key), key).toBe(true);
		}
		expect(def('defaultNoteVisibility').store!.prefKeys).toEqual(['defaultNoteVisibility', 'rememberNoteVisibility']);
		// sFormPos の持ち主は「UI ごとの設定」の UI S の組
		expect(def('sFormPos').page).toBe('ui/each');
		expect(settingPlaces.get('sFormPos')).toMatchObject({ ui: 's', page: pageOf('ui/each') });
	});

	test('行の種類と項目の種類が合い、開く先か、すること、保存先のどれかがある', () => {
		const kinds: Partial<Record<SettingRow['as'], string[]>> = { tiles: ['switch'], links: ['action'], pictures: ['segment'], words: ['custom'], colors: ['color'], range: ['range'] };
		const check = (rows: readonly SettingRow[]) => {
			for (const row of rows) {
				if ('rows' in row) check(row.rows);
				else for (const key of keysInRows([row])) expect(kinds[row.as], key).toContain(def(key).kind);
			}
		};
		for (const page of category.pages) check(page.groups.flatMap(group => group.rows));
		for (const key of [...Object.values(KEYS).flat(), 'sFormPos'].filter(k => k !== 'rememberNoteVisibility')) {
			const d = def(key);
			expect(d.kind === 'action' ? d.run : d.store, key).toBeTruthy();
		}
	});

	test('移した鍵は、移す予定と除外から外れている', () => {
		const keys = [...settingDefs.values()].filter(d => d.page.startsWith('post/') || d.key === 'sFormPos').flatMap(d => d.store?.prefKeys ?? []);
		expect(keys).toContain('renameTheButtonInPostFormToNyaManualSet');
		for (const key of keys) {
			expect(pendingPrefKeys, key).not.toHaveProperty([key]);
			expect(excludedPrefKeys, key).not.toHaveProperty([key]);
		}
	});

	test('既定の公開範囲は「プライバシー」の「公開範囲」に、Enter で送信は「ダイレクトメッセージ」にも添える', () => {
		expect(keysInRows(pageOf('privacy/visibility')!.groups.flatMap(group => group.rows))).toContain('defaultNoteVisibility');
		expect(keysInRows(pageOf('privacy/dm')!.groups.flatMap(group => group.rows))).toContain('chatEnter');
		expect(keysInRows(pageOf('ui/each')!.groups.filter(group => group.ui === 's').flatMap(group => group.rows))).toContain('sFormPos');
	});
});

describe('出す条件', () => {
	test('UI S の投稿フォームの位置は、投稿フォームのページでは UI S のときだけ出て、検索はどの UI からも見つかる', async () => {
		await prepareSettingSearch();
		const page = pageOf('post/form')!;
		const shownOnPage = () => isSettingShown(def('sFormPos'), false);
		for (const [ui, shown] of [['simple', false], ['hataskey3', true], ['virtual', false], ['default', false]] as const) {
			setActiveUi(ui);
			expect(shownOnPage(), ui).toBe(shown);
			// 持ち主のページ（UI ごとの設定）の場所で決まるので、検索には出る
			expect(isSettingShown(def('sFormPos')), ui).toBe(true);
			expect(searchSettings(i18n.ts._hata._customSettings._general.ui3ComposerPosition).map(hit => hit.def.key), ui).toContain('sFormPos');
		}
		expect(page.groups.some(group => group.ui != null)).toBe(false);
	});

	test('タイムラインの投稿フォームは Hataskey UI と Misskey UI、従来のチャンネル投稿ボタンは Hataskey UI と UI S だけ', () => {
		for (const [ui, formPos, legacyCh] of [['simple', true, true], ['hataskey3', false, true], ['code', false, false], ['virtual', false, false], ['default', true, false]] as const) {
			setActiveUi(ui);
			expect(isSettingShown(def('formPos')), ui).toBe(formPos);
			expect(isSettingShown(def('legacyCh')), ui).toBe(legacyCh);
			// 投稿フォームの項目は、標準のフォームが開く場面があるので、どの UI でも出す
			for (const key of ['sendKey', 'keepCw', 'bodyPreview', 'showHashtag', 'advMfm', 'postLabel', 'visHotkey', 'borderEnabled']) expect(isSettingShown(def(key)), `${ui} ${key}`).toBe(true);
		}
	});

	test('ダイレクトメッセージを使えない人には、Enter で送信を出さない', () => {
		expect(isSettingShown(def('chatEnter'))).toBe(true);
		$i.policies = { chatAvailability: 'unavailable' };
		expect(isSettingShown(def('chatEnter'))).toBe(false);
	});

	test('「前回と同じ」の間は連合なしを、リノートのたびに選ぶ間はリノートの公開範囲を、押せない', async () => {
		expect(canChangeSetting(def('localOnly'))).toBe(true);
		await change('defaultNoteVisibility', 'last');
		expect(canChangeSetting(def('localOnly'))).toBe(false);
		await change('defaultNoteVisibility', 'followers');
		expect(canChangeSetting(def('localOnly'))).toBe(true);

		// リノートのたびに選ぶのが初期値
		expect(canChangeSetting(def('renoteVis'))).toBe(false);
		await change('renoteVisOpt', false);
		expect(canChangeSetting(def('renoteVis'))).toBe(true);
	});

	test('「前回と同じ」は、以前の名前でも見つかる', async () => {
		await prepareSettingSearch();
		for (const word of [i18n.ts.rememberNoteVisibility, i18n.ts.defaultNoteVisibility]) {
			expect(searchSettings(word).map(hit => hit.def.key), word).toContain('defaultNoteVisibility');
		}
	});
});

describe('公開範囲', () => {
	test('「前回と同じ」を選ぶと rememberNoteVisibility だけを書き、既定の公開範囲は残る', async () => {
		await prefer.commit('defaultNoteVisibility', 'home');
		const commit = vi.spyOn(prefer, 'commit');
		await change('defaultNoteVisibility', 'last');
		expect(commit.mock.calls.map(([key]) => key)).toEqual(['rememberNoteVisibility']);
		expect(prefer.s.rememberNoteVisibility).toBe(true);
		expect(prefer.s.defaultNoteVisibility).toBe('home');
		expect(valueOf('defaultNoteVisibility')).toBe('last');
	});

	test('「ホーム」を選ぶと 2 つとも書き、元に戻すと 2 つとも戻る', async () => {
		await prefer.commit('rememberNoteVisibility', true);
		await prefer.commit('defaultNoteVisibility', 'followers');
		expect(valueOf('defaultNoteVisibility')).toBe('last');
		await change('defaultNoteVisibility', 'home');
		expect([prefer.s.defaultNoteVisibility, prefer.s.rememberNoteVisibility]).toEqual(['home', false]);
		await undo();
		expect([prefer.s.defaultNoteVisibility, prefer.s.rememberNoteVisibility]).toEqual(['followers', true]);
		expect(valueOf('defaultNoteVisibility')).toBe('last');
	});

	test('初期値に戻すと、パブリックで「前回と同じ」はオフ', async () => {
		await prefer.commit('rememberNoteVisibility', true);
		await prefer.commit('defaultNoteVisibility', 'specified');
		await def('defaultNoteVisibility').store!.reset();
		expect([prefer.s.defaultNoteVisibility, prefer.s.rememberNoteVisibility]).toEqual(['public', false]);
	});
});

describe('投稿フォーム', () => {
	test('カウントダウンを「なし」にしても、端末の秒数は残り、元に戻すと前の秒数で数える', async () => {
		await change('postDelay', 10);
		expect([window.localStorage.getItem('hataPostDelayEnabled'), window.localStorage.getItem('hataPostDelaySeconds')]).toEqual(['true', '10']);
		await change('postDelay', 0);
		expect(window.localStorage.getItem('hataPostDelayEnabled')).toBe('false');
		expect(window.localStorage.getItem('hataPostDelaySeconds')).toBe('10');
		expect(postSendDelaySeconds.value).toBe(10);
		expect(valueOf('postDelay')).toBe(0);
		await undo();
		expect(valueOf('postDelay')).toBe(10);
		expect(window.localStorage.getItem('hataPostDelayEnabled')).toBe('true');
	});

	test('スマートフォンでも提案は、この端末の値に書く', async () => {
		await change('emojiSuggestMobile', false);
		expect(emojiWordSuggestTouchEnabled.value).toBe(false);
		expect(window.localStorage.getItem('hataEmojiWordSuggestTouch')).toBe('false');
		await undo();
		expect(emojiWordSuggestTouchEnabled.value).toBe(true);
	});

	test('UI S の投稿フォームの位置と、タイムラインの投稿フォームは、別の鍵に書く', async () => {
		await change('sFormPos', 'top');
		await change('formPos', true);
		expect([prefer.s.hataskeyUi3ComposerPosition, prefer.s.showFixedPostForm]).toEqual(['top', true]);
	});
});

describe('Hataskey', () => {
	test('枠の色は 4 つの鍵に書き、元に戻すと 4 つとも戻る', async () => {
		const before = valueOf('borderColors') as string[];
		expect(before).toEqual(['#3b9eff', '#41b883', '#e6a23c', '#f56c6c']);
		await change('borderColors', ['#111111', '#41b883', '#e6a23c', '#222222']);
		expect([prefer.s['postFormVisibilityBorder.color.public'], prefer.s['postFormVisibilityBorder.color.specified']]).toEqual(['#111111', '#222222']);
		await undo();
		expect(valueOf('borderColors')).toEqual(before);
	});

	test('枠の太さは 1〜12', () => {
		expect(def('borderWidth').range).toMatchObject({ min: 1, max: 12, step: 1 });
		expect(def('borderWidth').range!.format!(3)).toBe('3px');
	});

	test('自動リノートの管理は、そのページへ移る', async () => {
		const router = { pushByPath: vi.fn() };
		await def('autoRenote').run!({ router: router as any });
		expect(router.pushByPath).toHaveBeenCalledWith('/my/auto-renote');
		await def('autoRenote').run!();
		expect(mocks.push).toHaveBeenCalledWith('/my/auto-renote');
	});
});

describe('CherryPick', () => {
	test('「にゃ！」を変えると手で決めた印も付き、元に戻すと 2 つとも戻る', async () => {
		expect([prefer.s.renameTheButtonInPostFormToNya, prefer.s.renameTheButtonInPostFormToNyaManualSet]).toEqual([false, false]);
		await change('nya', true);
		expect([prefer.s.renameTheButtonInPostFormToNya, prefer.s.renameTheButtonInPostFormToNyaManualSet]).toEqual([true, true]);
		expect(mocks.suggestReload).toHaveBeenCalled();
		await undo();
		expect([prefer.s.renameTheButtonInPostFormToNya, prefer.s.renameTheButtonInPostFormToNyaManualSet]).toEqual([false, false]);
	});

	test('「ネコ」で書き換わった値も、そのまま見せる', async () => {
		await prefer.commit('renameTheButtonInPostFormToNya', true);
		expect(valueOf('nya')).toBe(true);
		await change('nya', false);
		expect([prefer.s.renameTheButtonInPostFormToNya, prefer.s.renameTheButtonInPostFormToNyaManualSet]).toEqual([false, true]);
	});
});
