/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// タイムラインのページのタブと選ぶ一覧（設計 6.5.3）。並び・名前・絵は本物の pages/timeline.vue の headerTabs と同じにし、
// リスト・アンテナ・チャンネルの一覧は本物の users/lists/list・antennas/list・channels/my-favorites から出す。
// 選んだリスト・アンテナ・チャンネルは、この端末に階とページの uid ごとに覚える（輪の tl は基本の 6 つとトレンドだけ）。
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';
import {
	CHOOSER_CREATE_PATHS,
	chooserOf,
	fetchChooserItems,
	isRingTimeline,
	loadTimelineChoice,
	openingTab,
	pruneTimelineChoices,
	saveTimelineChoice,
	timelineFilter,
	timelineSource,
	timelineTabs,
} from './timeline-tabs.js';
import type { VStorage } from '../world-types.js';
import { antennasCache, favoritedChannelsCache, userListsCache } from '@/cache.js';

type Policies = { ltlAvailable: boolean; gtlAvailable: boolean; btlAvailable: boolean };

const mocks = vi.hoisted(() => ({
	me: null as null | { id: string; policies: { ltlAvailable: boolean; gtlAvailable: boolean; btlAvailable: boolean } },
	instance: { policies: { ltlAvailable: true, gtlAvailable: true, btlAvailable: true } },
	prefer: {} as Record<string, unknown>,
	pinned: null as null | { value: Array<{ id: string; name: string }> },
	filter: { withReplies: false, withRenotes: true, withSensitive: true, onlyFiles: false, onlyCats: false },
	api: vi.fn(),
}));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/instance.js', () => ({ get instance() { return mocks.instance; } }));
vi.mock('@/preferences.js', () => ({ prefer: { get s() { return mocks.prefer; }, r: { get pinnedUserLists() { return mocks.pinned; } } } }));
vi.mock('@/store.js', () => ({ store: { r: { tl: { get value() { return { src: 'home', userList: null, filter: mocks.filter }; } } } } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));

const ALL: Policies = { ltlAvailable: true, gtlAvailable: true, btlAvailable: true };

function signIn(policies: Policies = ALL) {
	mocks.me = { id: 'me', policies };
}

/** 端末の保存の代わり（vStorage と同じ形） */
function memory(): VStorage & { map: Map<string, string> } {
	const map = new Map<string, string>();
	return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); } };
}

beforeEach(() => {
	signIn();
	mocks.instance = { policies: { ...ALL } };
	mocks.prefer = {
		enableHomeTimeline: true, enableLocalTimeline: true, enableSocialTimeline: true, enableGlobalTimeline: true,
		enableMediaTimeline: true, enableBubbleTimeline: true,
		enableListTimeline: true, enableAntennaTimeline: true, enableChannelTimeline: true,
	};
	mocks.pinned = ref([{ id: 'l1', name: '焚き火仲間' }]);
	mocks.filter = { withReplies: false, withRenotes: true, withSensitive: true, onlyFiles: false, onlyCats: false };
	mocks.api.mockReset();
	userListsCache.delete();
	antennasCache.delete();
	favoritedChannelsCache.delete();
});

describe('timelineTabs：並び・名前・絵（本物の pages/timeline.vue の headerTabs と同じ）', () => {
	test('ピン留めしたリスト → 基本の 6 つ → リスト・アンテナ・チャンネル → トレンド', () => {
		const tabs = timelineTabs();
		expect(tabs.map(t => t.key ?? `[${t.chooser}]`)).toEqual([
			'list:l1', 'home', 'local', 'social', 'global', 'media', 'bubble', '[lists]', '[antennas]', '[channel]', 'trending',
		]);
	});

	test('名前は本物の _timelines・lists・antennas・channel、絵は timeline-icons.ts と同じ', () => {
		const tabs = timelineTabs();
		expect(tabs.map(t => [t.label, t.icon])).toEqual([
			['焚き火仲間', 'ti ti-star'],
			['ホーム', 'ti ti-home'],
			['ローカル', 'ti ti-planet'],
			['ソーシャル', 'ti ti-universe'],
			['グローバル', 'ti ti-whirl'],
			['メディア', 'ti ti-photo'],
			['バブル', 'ti ti-droplet'],
			['リスト', 'ti ti-list'],
			['アンテナ', 'ti ti-antenna'],
			['チャンネル', 'ti ti-device-tv'],
			['トレンド', 'ti ti-flame'],
		]);
	});

	test('サーバーで使えない基本のタイムラインは出さない（本物の isAvailableBasicTimeline と同じ）', () => {
		signIn({ ltlAvailable: false, gtlAvailable: true, btlAvailable: false });
		expect(timelineTabs().filter(t => t.key && !t.key.includes(':')).map(t => t.key)).toEqual(['home', 'global', 'trending']);
	});

	test('設定で切った基本のタイムラインと、リスト・アンテナ・チャンネルは出さない', () => {
		mocks.prefer = { ...mocks.prefer, enableMediaTimeline: false, enableListTimeline: false, enableChannelTimeline: false };
		const tabs = timelineTabs();
		expect(tabs.some(t => t.key === 'media')).toBe(false);
		expect(tabs.map(t => t.chooser).filter(Boolean)).toEqual(['antennas']);
		// ピン留めしたリストは、リストのタブを切っていても出す（本物と同じ）
		expect(tabs[0].key).toBe('list:l1');
	});

	test('ログインしていないときは、ゲストに使える基本のタイムラインとトレンドだけ（本物の headerTabsWhenNotLogin）', () => {
		mocks.me = null;
		mocks.instance = { policies: { ltlAvailable: true, gtlAvailable: false, btlAvailable: false } };
		expect(timelineTabs().map(t => t.key)).toEqual(['local', 'media', 'trending']);
	});
});

describe('選ぶ一覧（リスト・アンテナ・チャンネル）', () => {
	test('本物の users/lists/list・antennas/list・channels/my-favorites から、名前の一覧を作る', async () => {
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'users/lists/list') return [{ id: 'l1', name: '焚き火仲間' }, { id: 'l2', name: '海と船' }];
			if (endpoint === 'antennas/list') return [{ id: 'a1', name: '夜ふかし' }];
			if (endpoint === 'channels/my-favorites') return [{ id: 'c1', name: '夜の焚き火部' }];
			throw new Error(endpoint);
		});
		expect(await fetchChooserItems('lists')).toEqual([{ key: 'list:l1', label: '焚き火仲間' }, { key: 'list:l2', label: '海と船' }]);
		expect(await fetchChooserItems('antennas')).toEqual([{ key: 'antenna:a1', label: '夜ふかし' }]);
		expect(await fetchChooserItems('channel')).toEqual([{ key: 'channel:c1', label: '夜の焚き火部' }]);
		expect(mocks.api.mock.calls.map(c => c[0])).toEqual(['users/lists/list', 'antennas/list', 'channels/my-favorites']);
	});

	test('「新しく作る」は本物の画面（本物の選ぶ一覧の createNew と同じ行き先）', () => {
		expect(CHOOSER_CREATE_PATHS).toEqual({ lists: '/my/lists', antennas: '/my/antennas', channel: '/channels' });
	});

	test('灯るタブ：ピン留めしたリストは自分のタブ（null）、ほかのリスト・アンテナ・チャンネルはそれぞれの選ぶ一覧のタブ', () => {
		const tabs = timelineTabs();
		expect(chooserOf('list:l1', tabs)).toBeNull();
		expect(chooserOf('list:l2', tabs)).toBe('lists');
		expect(chooserOf('antenna:a1', tabs)).toBe('antennas');
		expect(chooserOf('channel:c1', tabs)).toBe('channel');
		expect(chooserOf('home', tabs)).toBeNull();
		expect(chooserOf('trending', tabs)).toBeNull();
	});
});

describe('タブ → 本物のタイムラインに渡す値', () => {
	test('基本のタイムラインは src、リスト・アンテナ・チャンネルは src と id、トレンドは MkTrendingTimeline', () => {
		expect(timelineSource('social')).toEqual({ kind: 'notes', src: 'social' });
		expect(timelineSource('list:l2')).toEqual({ kind: 'notes', src: 'list', list: 'l2' });
		expect(timelineSource('antenna:a1')).toEqual({ kind: 'notes', src: 'antenna', antenna: 'a1' });
		expect(timelineSource('channel:c1')).toEqual({ kind: 'notes', src: 'channel', channel: 'c1' });
		expect(timelineSource('trending')).toEqual({ kind: 'trending' });
	});

	test('輪の tl に書けるのは、基本の 6 つとトレンドだけ', () => {
		for (const k of ['home', 'local', 'social', 'global', 'media', 'bubble', 'trending']) expect(isRingTimeline(k)).toBe(true);
		for (const k of ['list:l1', 'antenna:a1', 'channel:c1', 'list:camp', '']) expect(isRingTimeline(k)).toBe(false);
	});

	test('表示の絞り込みは本物の端末の設定（store の tl.filter）から、pages/timeline.vue と同じ決め方で', () => {
		mocks.filter = { withReplies: true, withRenotes: false, withSensitive: false, onlyFiles: true, onlyCats: true };
		// ローカル・ソーシャルでは、返信を出すときファイル付きだけを止める
		expect(timelineFilter('local')).toEqual({ withRenotes: false, withReplies: true, withSensitive: false, onlyFiles: false, onlyCats: true });
		expect(timelineFilter('home')).toEqual({ withRenotes: false, withReplies: true, withSensitive: false, onlyFiles: true, onlyCats: true });
		// ログインしていなければ返信は出さない
		mocks.me = null;
		expect(timelineFilter('home').withReplies).toBe(false);
	});
});

describe('開くときのタブ', () => {
	test('覚えたリストなどがあればそれ、なければ輪の tl', () => {
		const tabs = timelineTabs();
		expect(openingTab({ key: 'list:l2', label: '海と船' }, 'home', tabs)).toBe('list:l2');
		expect(openingTab(null, 'home', tabs)).toBe('home');
		expect(openingTab(null, 'trending', tabs)).toBe('trending');
	});

	test('輪の tl がこのサーバーで使えないときは、使える基本のタイムラインの最初（本物の switchTlIfNeeded と同じ）', () => {
		signIn({ ltlAvailable: false, gtlAvailable: true, btlAvailable: true });
		const tabs = timelineTabs();
		expect(openingTab(null, 'local', tabs)).toBe('home');
		expect(openingTab(null, undefined, tabs)).toBe('home');
		// 基本のタイムラインが 1 つもなければトレンド
		mocks.prefer = { ...mocks.prefer, enableHomeTimeline: false, enableGlobalTimeline: false, enableBubbleTimeline: false };
		expect(openingTab(null, 'local', timelineTabs())).toBe('trending');
	});
});

describe('選んだリスト・アンテナ・チャンネルの覚え（vStorage。階とページの uid ごと）', () => {
	test('覚えて読み、null で忘れる', () => {
		const storage = memory();
		expect(loadTimelineChoice(storage, 1, 'timeline')).toBeNull();
		saveTimelineChoice(storage, 1, 'timeline', { key: 'antenna:a1', label: '夜ふかし' });
		expect(loadTimelineChoice(storage, 1, 'timeline')).toEqual({ key: 'antenna:a1', label: '夜ふかし' });
		// 同じ uid でも、ほかの階のページとは別
		expect(loadTimelineChoice(storage, 2, 'timeline')).toBeNull();
		expect(loadTimelineChoice(storage, 1, 'timeline-2')).toBeNull();
		saveTimelineChoice(storage, 1, 'timeline', null);
		expect(loadTimelineChoice(storage, 1, 'timeline')).toBeNull();
		// 何も覚えていなければ、鍵ごと消す
		expect(storage.map.size).toBe(0);
	});

	test('輪から外れたページの覚えは捨てる（その階の輪だけを見る）', () => {
		const storage = memory();
		saveTimelineChoice(storage, 1, 'timeline', { key: 'list:l2', label: '海と船' });
		saveTimelineChoice(storage, 1, 'timeline-2', { key: 'channel:c1', label: '夜の焚き火部' });
		saveTimelineChoice(storage, 2, 'timeline', { key: 'antenna:a1', label: '夜ふかし' });
		pruneTimelineChoices(storage, 1, [{ uid: 'fire', kind: 'fire' }, { uid: 'timeline', kind: 'timeline', tl: 'local' }]);
		expect(loadTimelineChoice(storage, 1, 'timeline')).toEqual({ key: 'list:l2', label: '海と船' });
		expect(loadTimelineChoice(storage, 1, 'timeline-2')).toBeNull();
		expect(loadTimelineChoice(storage, 2, 'timeline')).toEqual({ key: 'antenna:a1', label: '夜ふかし' });
	});

	test('壊れた保存・形の違う値は読まない', () => {
		const storage = memory();
		storage.setItem('timeline-choices', '{not json');
		expect(loadTimelineChoice(storage, 1, 'timeline')).toBeNull();
		storage.setItem('timeline-choices', JSON.stringify({ '1:timeline': { key: 'home', label: 'ホーム' }, '1:timeline-2': { key: 'list:x' } }));
		expect(loadTimelineChoice(storage, 1, 'timeline')).toBeNull();
		expect(loadTimelineChoice(storage, 1, 'timeline-2')).toBeNull();
		// 壊れていても、覚え直せる
		saveTimelineChoice(storage, 1, 'timeline', { key: 'list:l2', label: '海と船' });
		expect(loadTimelineChoice(storage, 1, 'timeline')).toEqual({ key: 'list:l2', label: '海と船' });
	});
});
