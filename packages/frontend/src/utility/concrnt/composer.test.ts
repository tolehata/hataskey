/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
const fixtures = vi.hoisted(() => ({ consent: true, run: vi.fn() }));
// composer.ts は runtime.js 経由で画面の部品まで読むので、純粋な関数だけ試すために切り離す。
vi.mock('./runtime.js', () => ({ concrntState: { settings: { profile: 'main' }, revision: 0 }, loadConcrntListSelection: vi.fn(), runConcrntAction: fixtures.run, saveConcrntListSelection: vi.fn() }));
const popups = vi.hoisted(() => ({ calls: [] as Array<{ closed: () => void }> }));
vi.mock('@/os.js', () => ({ popup: (_component: unknown, _props: unknown, handlers: { closed: () => void }) => { popups.calls.push(handlers); return { dispose: vi.fn() }; } }));
vi.mock('@/components/concrnt/ConcrntPostFormDialog.vue', () => ({ default: {} }));
vi.mock('./consent.js', () => ({ hasConcrntConsent: () => fixtures.consent }));

import { concrntDestinationProblem, concrntDestinations, concrntDraft, concrntListState, concrntPinState, concrntPostHome, concrntSelectedList, openConcrntPostForm, concrntVisiblePins, refreshConcrntPins, saveConcrntPins } from './composer.js';
import type { ConcrntList } from './types.js';

const pin = (uri: string) => ({ uri, defaultPostHome: false, defaultPostTimelines: [] as string[] });
const list = (uri: string) => ({ uri, name: uri, timelines: [], communities: [], pinned: true }) as unknown as ConcrntList;

describe('concrntVisiblePins', () => {
	test('リストが消えたピンは飛ばし、ピンの順を保つ', () => {
		const pins = [pin('c'), pin('gone'), pin('a')];
		expect(concrntVisiblePins(pins, [list('a'), list('b'), list('c')]).map(item => item.uri)).toEqual(['c', 'a']);
	});

	test('入力を書き換えない。ピンもリストも 0 件なら空', () => {
		const pins = [pin('a'), pin('x')];
		const lists = [list('a')];
		const snapshot = structuredClone({ pins, lists });
		concrntVisiblePins(pins, lists);
		expect({ pins, lists }).toEqual(snapshot);
		expect(concrntVisiblePins([], lists)).toEqual([]);
		expect(concrntVisiblePins(pins, [])).toEqual([]);
	});
});

describe('ピンの読み書きの入口', () => {
	test('同意が無い間は、ピンを読まず書かない（コンカレのサーバーに何も送らない）', async () => {
		fixtures.consent = false;
		fixtures.run.mockReset();
		await expect(refreshConcrntPins()).resolves.toBe(false);
		await expect(saveConcrntPins(current => [...current, { uri: 'x', defaultPostHome: true, defaultPostTimelines: [] }])).resolves.toBeNull();
		expect(fixtures.run).not.toHaveBeenCalled();
		expect(concrntPinState.items).toEqual([]);
	});

	test('同意があれば runConcrntAction を通して、いまのプロフィールのピンを読む', async () => {
		fixtures.consent = true;
		const pins = [{ uri: 'a', defaultPostHome: true, defaultPostTimelines: [] }];
		const client = { getPinnedLists: vi.fn(async () => pins) };
		fixtures.run.mockReset().mockImplementation(async (action: (c: typeof client) => Promise<unknown>) => action(client));
		await expect(refreshConcrntPins()).resolves.toBe(true);
		expect(client.getPinnedLists).toHaveBeenCalledWith('main');
		expect(concrntPinState.items).toEqual(pins);
		expect(concrntPinState.ready).toBe(true);
	});
});

describe('選んでいるリスト', () => {
	test('リストを選んでいない（ホーム）ときは、ピンがあってもどのリストも選ばない', () => {
		concrntListState.items = [list('a'), list('b')];
		concrntListState.uri = '';
		expect(concrntSelectedList.value).toBeUndefined();
		concrntListState.uri = 'b';
		expect(concrntSelectedList.value?.uri).toBe('b');
		concrntListState.uri = '';
		concrntListState.items = [];
	});
});

describe('投稿の既定の送り先（開いた所のリスト）', () => {
	const withDefaults = (uri: string, timelines: string[], home: boolean) => ({ ...list(uri), defaultPostTimelines: timelines, defaultPostHome: home }) as ConcrntList;
	const close = () => { popups.calls.splice(0).forEach(handlers => handlers.closed()); };

	function setup() {
		close();
		concrntDraft.profile = null; concrntDraft.postHome = null; concrntDraft.destinations = null;
		concrntListState.items = [withDefaults('x', ['community-x'], false), withDefaults('y', ['community-y'], true)];
		concrntListState.uri = 'x'; // ナビバーはリスト X
	}

	test('列がホームなら、ナビバーの X ではなくホームだけ（postHome=true・ほかの送り先 0）', async () => {
		setup();
		await openConcrntPostForm({ list: '' });
		expect(concrntPostHome.value).toBe(true);
		expect(concrntDestinations.value).toEqual([]);
		close();
	});

	test('列がリスト Y なら Y の既定。消えたリストはホームだけ', async () => {
		setup();
		await openConcrntPostForm({ list: 'y' });
		expect(concrntDestinations.value).toEqual(['community-y']);
		close();
		await openConcrntPostForm({ list: 'gone' });
		expect(concrntPostHome.value).toBe(true);
		expect(concrntDestinations.value).toEqual([]);
		close();
	});

	test('窓の中で直した送り先は、同じ所から開き直すとそのまま（渡したリストで上書きしない）', async () => {
		setup();
		await openConcrntPostForm({ list: 'y' });
		concrntDraft.destinations = ['mine'];
		concrntDraft.postHome = false;
		close();
		await openConcrntPostForm({ list: 'y' });
		expect(concrntDestinations.value).toEqual(['mine']);
		expect(concrntPostHome.value).toBe(false);
		close();
		concrntDraft.destinations = null; concrntDraft.postHome = null;
	});

	test('列 Y で送り先を変えて閉じ、列 Z から開くと Z の既定に戻す。本文と画像は残す（裁定 30）', async () => {
		setup();
		concrntListState.items = [...concrntListState.items, withDefaults('z', ['community-z'], false)];
		await openConcrntPostForm({ list: 'y' });
		concrntDraft.body = '書きかけ';
		concrntDraft.attachments = [{ url: 'https://cdn.example/a.png', type: 'image/png' }];
		concrntDraft.destinations = ['mine'];
		concrntDraft.profile = 'work';
		close();
		await openConcrntPostForm({ list: 'z' });
		expect(concrntDestinations.value).toEqual(['community-z']);
		expect(concrntPostHome.value).toBe(false);
		expect(concrntDraft.profile).toBeNull();
		expect(concrntDraft.body).toBe('書きかけ');
		expect(concrntDraft.attachments).toHaveLength(1);
		close();
		concrntDraft.body = ''; concrntDraft.attachments = [];
	});

	test('コミュニティやナビバーで変えた送り先も、開いた所が違えば既定に戻す', async () => {
		setup();
		await openConcrntPostForm({ community: 'cckv://c/communities/a' });
		concrntDraft.destinations = ['cckv://c/communities/a', 'mine'];
		close();
		await openConcrntPostForm({ community: 'cckv://c/communities/b' });
		expect(concrntDestinations.value).toEqual(['cckv://c/communities/b']);
		close();
		// ナビバー（共有の選び X）で変えて、列 Y から開く。
		concrntDraft.destinations = ['mine'];
		await openConcrntPostForm({ list: 'y' });
		expect(concrntDestinations.value).toEqual(['community-y']);
		close();
		// ナビバーで変えて、ナビバーから開き直せばそのまま。
		concrntDraft.destinations = ['mine'];
		await openConcrntPostForm();
		expect(concrntDestinations.value).toEqual(['mine']);
		close();
		concrntDraft.destinations = null;
	});

	test('ナビバーで選んでいたリストが消えていても、ホームとして投稿できる（止めない）', async () => {
		setup();
		concrntListState.selectionReady = true; concrntListState.ready = true;
		concrntListState.uri = 'gone';
		expect(concrntDestinationProblem.value).toBe('');
		expect(concrntPostHome.value).toBe(true);
		expect(concrntDestinations.value).toEqual([]);
		concrntListState.uri = 'x';
		concrntListState.selectionReady = false; concrntListState.ready = false;
	});

	test('窓を閉じたあとのナビバーからの投稿は、またナビバーの選び（渡したリストは居座らない）', async () => {
		setup();
		await openConcrntPostForm({ list: '' });
		close();
		await openConcrntPostForm();
		expect(concrntDestinations.value).toEqual(['community-x']);
		expect(concrntPostHome.value).toBe(false);
		close();
	});

	test('コミュニティの TL から開くと、送り先はそのコミュニティ（とホーム）。ナビバーの隠れた選びには送らない', async () => {
		setup();
		concrntListState.selectionReady = true; concrntListState.ready = true;
		concrntListState.uri = 'gone'; // ナビバーの選びが消えていても、コミュニティから開いた窓は困らない
		await openConcrntPostForm({ community: 'cckv://c/communities/stars' });
		expect(concrntDestinations.value).toEqual(['cckv://c/communities/stars']);
		expect(concrntPostHome.value).toBe(true);
		expect(concrntDestinationProblem.value).toBe('');
		close();
		concrntListState.uri = 'x';
		// 閉じたら居座らない。
		await openConcrntPostForm();
		expect(concrntDestinations.value).toEqual(['community-x']);
		close();
		concrntListState.selectionReady = false; concrntListState.ready = false;
	});

	test('窓が開いている間は、別の所から開いても送り先を替えない', async () => {
		setup();
		await openConcrntPostForm({ list: 'y' });
		await openConcrntPostForm({ list: '' });
		expect(concrntDestinations.value).toEqual(['community-y']);
		close();
	});
});
