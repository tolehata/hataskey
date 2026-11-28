/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, nextTick } from 'vue';
import type { PortalEmoji, PortalRemoteEmoji } from './hatafeed-emoji-portal.js';
import type { HataFeedEmojiPortalState } from './use-hatafeed-emoji-portal.js';

const me = vi.hoisted(() => ({ moderator: true }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', isAdmin: true }, get iAmModerator() { return me.moderator; } }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
const ui = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: ui.notify }));

import { useHataFeedEmojiPortal } from './use-hatafeed-emoji-portal.js';

const emoji = (id: string, extra: Partial<PortalEmoji> = {}): PortalEmoji => ({
	id, name: id, host: null, publicUrl: `https://example.invalid/${id}.png`, originalUrl: '', uri: null, type: 'image/png', aliases: ['たぐ'], category: 'きもち', license: '自作', localOnly: false, isSensitive: false, updatedAt: '2026-11-20T00:00:00.000Z', roleIdsThatCanBeUsedThisEmojiAsReaction: [], ...extra,
}) as PortalEmoji;
const remote = (id: string, extra: Partial<PortalRemoteEmoji> = {}): PortalRemoteEmoji => ({ id, name: id, host: 'social.example', url: `https://social.example/${id}.png`, category: 'きもち', aliases: ['r'], license: 'CC0', ...extra });

let local: PortalEmoji[];
let remotes: PortalRemoteEmoji[];
let failOn: Record<string, unknown>;
let state: HataFeedEmojiPortalState;
let changed: ReturnType<typeof vi.fn>;
let unmount: () => void;
let hold: Promise<void> | null;
/** 1ページの数（サーバーは新しい順に分けて返す） */
let pageSize: number;

const calls = (endpoint: string) => api.call.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params as Record<string, unknown>);

async function flush() { for (let i = 0; i < 20; i++) { await Promise.resolve(); await nextTick(); } }

beforeEach(async () => {
	vi.useRealTimers();
	me.moderator = true;
	local = [emoji('c3'), emoji('b2', { license: null }), emoji('a1')];
	remotes = [remote('yatta'), remote('nolic', { license: null }), remote('a1')];
	failOn = {};
	hold = null;
	pageSize = 100;
	ui.notify.mockReset();
	api.call.mockReset().mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		const wait = hold;
		if (endpoint in failOn) { const failure = failOn[endpoint]; if (typeof failure !== 'function' || (failure as (value: unknown) => boolean)(params)) throw Object.assign(new Error('x'), { code: 'SAME_NAME_EMOJI_EXISTS' }); }
		switch (endpoint) {
			case 'v2/admin/emoji/list': {
				const query = params.query as { hostType: string; name?: string };
				if (query.hostType === 'remote') return { emojis: [], count: 0, allCount: 4321, allPages: 1 };
				const list = query.name ? local.filter(item => item.name === query.name) : local;
				const page = Number(params.page ?? 1);
				// 止めるのは2ページ目から（途中まで読めた状態を作る）
				if (wait && page > 1) await wait;
				const part = list.slice((page - 1) * pageSize, page * pageSize);
				return { emojis: part.map(item => ({ ...item })), count: part.length, allCount: list.length, allPages: Math.ceil(list.length / pageSize) };
			}
			case 'admin/emoji/list-remote': return remotes.filter(item => (params.host == null || item.host === params.host) && (params.query == null || item.name.includes(String(params.query))));
			case 'hata/emoji-portal/remote-hosts': return [{ host: 'social.example', count: 3 }];
			case 'hata/emoji-portal/import': return (params.items as { key: string; name: string }[]).map(item => ({ key: item.key, ok: item.name !== 'boom', emojiId: 'n', error: item.name !== 'boom' ? null : 'DOWNLOAD_FAILED' }));
			case 'admin/show-moderation-logs': return params.type === 'addCustomEmoji' ? [{ id: 'l1', type: 'addCustomEmoji', info: { emoji: { name: 'c3' } }, user: { name: 'しのぶ', username: 's' }, createdAt: '2026-11-24T00:00:00.000Z' }] : [];
			default: return {};
		}
	});
	changed = vi.fn();
	const host = window.document.createElement('div');
	const app = createApp(defineComponent({ setup() { state = useHataFeedEmojiPortal({ onChanged: changed as never }); return () => null; } }));
	app.mount(host);
	unmount = () => app.unmount();
	await state.load();
});
afterEach(() => { unmount(); });

describe('このサーバーの絵文字', () => {
	test('読み込み・件数・カテゴリ・状態のしぼり込み', () => {
		expect(state.ready).toBe(true);
		expect(state.total).toBe(3);
		expect(state.rows.map(item => item.id)).toEqual(['c3', 'b2', 'a1']);
		expect(state.categoryRows).toEqual([{ id: '*', label: 'すべて', count: 3 }, { id: 'きもち', label: 'きもち', count: 3 }, { id: '', label: 'カテゴリなし', count: 0 }]);
		expect(state.flagRows.find(item => item.id === 'nolic')!.count).toBe(1);
		state.setFilter({ flag: 'nolic' });
		expect(state.filtering).toBe(true);
		expect(state.rows.map(item => item.id)).toEqual(['b2']);
	});

	test('書きかけ：変えたところだけ覚え、元に戻すと消える。同じ名前は保存させない', async () => {
		state.patch('a1', { name: 'a9' });
		expect(state.dirtyIds).toEqual(['a1']);
		state.patch('a1', { name: 'a1' });
		expect(state.dirtyIds).toEqual([]);
		state.patch('a1', { name: 'c3' });
		expect(state.nameErrorOf(state.list.find(item => item.id === 'a1')!)).toBe('同じ名前の絵文字があります');
		// 相手のほうにも誤りが出る（2つとも同じ名前になるため）
		expect(state.nameErrorOf(state.list.find(item => item.id === 'c3')!)).toBe('同じ名前の絵文字があります');
		expect(await state.save(['a1'])).toBe(false);
		expect(calls('admin/emoji/update')).toEqual([]);
		// 相手の名前を変えると、使える
		state.patch('c3', { name: 'c4' });
		expect(state.badIds).toEqual([]);
		state.revert(['a1', 'c3']);
		expect(state.dirtyIds).toEqual([]);
	});

	test('保存：変わったところだけ送り、一覧に反映する', async () => {
		state.patch('a1', { license: '', tags: 'x y', isSensitive: true });
		expect(await state.save(['a1'])).toBe(true);
		expect(calls('admin/emoji/update')).toEqual([{ id: 'a1', license: null, aliases: ['x', 'y'], isSensitive: true }]);
		expect(state.list.find(item => item.id === 'a1')).toMatchObject({ license: null, aliases: ['x', 'y'], isSensitive: true });
		expect(state.dirtyIds).toEqual([]);
		expect(ui.notify).toHaveBeenLastCalledWith(':a1: を保存しました');
		expect(changed).toHaveBeenCalledTimes(1);
	});

	test('保存の失敗は、その1件だけに残す', async () => {
		state.patch('a1', { name: 'x1' });
		state.patch('c3', { name: 'x3' });
		failOn['admin/emoji/update'] = (params: { id: string }) => params.id === 'a1';
		expect(await state.save(['a1', 'c3'])).toBe(false);
		expect(state.dirtyIds).toEqual(['a1']);
		expect(state.failures.a1).toBe('同じ名前の絵文字があります');
		expect(state.list.find(item => item.id === 'c3')!.name).toBe('x3');
		expect(ui.notify.mock.calls.map(([text]) => text)).toEqual(['1件を保存しました', '1件を保存できませんでした']);
		// うまくいかなかった操作は、操作の記録に残る
		expect(state.allLogs[0]).toMatchObject({ ok: false, text: ':a1: を更新', note: '同じ名前の絵文字があります' });
		// 直し始めると、誤りの言葉は消える
		state.patch('a1', { name: 'x2' });
		expect('a1' in state.failures).toBe(false);
	});

	test('保存しているあいだに書き足した分は、書きかけのまま残る', async () => {
		state.patch('a1', { license: '1' });
		let release = () => {};
		const gate = new Promise<void>(resolve => { release = resolve; });
		const before = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => { if (endpoint === 'admin/emoji/update') await gate; return before(endpoint, params); });
		const saving = state.save(['a1']);
		state.patch('a1', { license: '12' });
		release();
		await saving;
		expect(state.list.find(item => item.id === 'a1')!.license).toBe('1');
		expect(state.valuesOf(state.list.find(item => item.id === 'a1')!).license).toBe('12');
		expect(state.dirtyIds).toEqual(['a1']);
	});

	test('読み直しのあいだも、今の一覧を出したまま。無くなったものは選択・書きかけ・開いているものから外す', async () => {
		state.patch('a1', { license: 'x' });
		state.togglePick('a1');
		state.currentId = 'a1';
		local = [emoji('d4'), emoji('c3'), emoji('b2')];
		pageSize = 2;
		let release = () => {};
		hold = new Promise<void>(resolve => { release = resolve; });
		const loading = state.load();
		await flush();
		expect(state.rows.map(item => item.id)).toEqual(['c3', 'b2', 'a1']);
		release();
		await loading;
		expect(state.rows.map(item => item.id)).toEqual(['d4', 'c3', 'b2']);
		expect(state.dirtyIds).toEqual([]);
		expect(state.picked).toEqual([]);
		expect(state.currentId).toBeNull();
	});

	test('まとめて編集：触った項目だけ送る', async () => {
		state.togglePick('a1');
		state.togglePick('c3');
		expect(state.bulkReady).toBe(false);
		state.setBulk({ tagMode: 'add' });
		expect(state.bulkReady).toBe(false);
		state.setBulk({ tags: 'x たぐ', category: 'あたらしい', license: ' CC0 ', sensitive: 'on' });
		expect(state.bulkReady).toBe(true);
		expect(await state.applyBulk()).toBe(true);
		const ids = ['a1', 'c3'];
		expect(calls('admin/emoji/set-category-bulk')).toEqual([{ ids, category: 'あたらしい' }]);
		expect(calls('admin/emoji/add-aliases-bulk')).toEqual([{ ids, aliases: ['x', 'たぐ'] }]);
		expect(calls('admin/emoji/set-license-bulk')).toEqual([{ ids, license: 'CC0' }]);
		expect(calls('admin/emoji/update')).toEqual(ids.map(id => ({ id, isSensitive: true })));
		expect(calls('admin/emoji/remove-aliases-bulk')).toEqual([]);
		expect(calls('admin/emoji/set-aliases-bulk')).toEqual([]);
		expect(state.list.find(item => item.id === 'a1')).toMatchObject({ category: 'あたらしい', aliases: ['たぐ', 'x'], license: 'CC0', isSensitive: true, localOnly: false });
		expect(state.list.find(item => item.id === 'b2')).toMatchObject({ category: 'きもち', license: null });
		expect(state.picking).toBe(false);
	});

	test('まとめて編集：タグを外す・置き換える・ロール', async () => {
		state.togglePick('a1');
		state.setBulk({ tagMode: 'remove', tags: 'たぐ', roleMode: 'pick', roles: [{ id: 'r1', name: 'ロール' }], local: 'on' });
		await state.applyBulk();
		expect(calls('admin/emoji/remove-aliases-bulk')).toEqual([{ ids: ['a1'], aliases: ['たぐ'] }]);
		expect(calls('admin/emoji/update')).toEqual([{ id: 'a1', localOnly: true, roleIdsThatCanBeUsedThisEmojiAsReaction: ['r1'] }]);
		expect(state.list.find(item => item.id === 'a1')!.aliases).toEqual([]);
		state.togglePick('a1');
		state.setBulk({ tagMode: 'set', tags: 'p q', roleMode: 'all' });
		await state.applyBulk();
		expect(calls('admin/emoji/set-aliases-bulk')).toEqual([{ ids: ['a1'], aliases: ['p', 'q'] }]);
		expect(state.list.find(item => item.id === 'a1')!.roleIdsThatCanBeUsedThisEmojiAsReaction).toEqual([]);
	});

	test('まとめて編集の失敗：選択は残し、サーバーから読み直す', async () => {
		state.togglePick('a1');
		state.setBulk({ category: 'x' });
		failOn['admin/emoji/set-category-bulk'] = true;
		const before = calls('v2/admin/emoji/list').length;
		expect(await state.applyBulk()).toBe(false);
		await flush();
		expect(state.picked).toEqual(['a1']);
		expect(state.busy).toBe(false);
		expect(calls('v2/admin/emoji/list').length).toBe(before + 1);
	});

	test('削除：一覧・開いているもの・選択から外す。失敗したら残す', async () => {
		state.currentId = 'a1';
		failOn['admin/emoji/delete-bulk'] = true;
		expect(await state.remove(['a1'])).toBe(false);
		expect(state.total).toBe(3);
		delete failOn['admin/emoji/delete-bulk'];
		expect(await state.remove(['a1'])).toBe(true);
		expect(calls('admin/emoji/delete-bulk').at(-1)).toEqual({ ids: ['a1'] });
		expect(state.rows.map(item => item.id)).toEqual(['c3', 'b2']);
		expect(state.currentId).toBeNull();
	});

	test('画像の差し替えは、その1件を読み直す', async () => {
		local = local.map(item => item.id === 'a1' ? { ...item, publicUrl: 'https://example.invalid/new.png' } : item);
		await state.swapImage('a1', { id: 'f1' } as never);
		expect(calls('admin/emoji/update')).toEqual([{ id: 'a1', fileId: 'f1' }]);
		expect(state.list.find(item => item.id === 'a1')!.publicUrl).toBe('https://example.invalid/new.png');
		expect(state.list.find(item => item.id === 'c3')!.publicUrl).toBe('https://example.invalid/c3.png');
	});

	test('すべて選ぶ：しぼり込んだものだけ。もう一度で外す', () => {
		state.setFilter({ flag: 'nolic' });
		state.pickAll();
		expect(state.picked).toEqual(['b2']);
		state.pickAll();
		expect(state.picked).toEqual([]);
	});
});

describe('リモート', () => {
	beforeEach(async () => { state.source = 'remote'; await flush(); });

	test('開いたときに、絵文字・サーバー・全部の数を読む', () => {
		expect(state.remoteRows.map(item => item.id)).toEqual(['yatta', 'nolic', 'a1']);
		expect(state.hosts).toEqual([{ host: 'social.example', count: 3 }]);
		expect(state.remoteTotal).toBe(4321);
	});

	test('出典が空・同じ名前のものは追加できない。候補の名前にすると追加できる', async () => {
		const [yatta, nolic, same] = state.remoteRows;
		expect(state.canAddRemote(yatta)).toBe(true);
		expect(state.canAddRemote(nolic)).toBe(false);
		state.patchRemote(nolic, { license: '作者に確認' });
		expect(state.canAddRemote(nolic)).toBe(true);
		expect(state.remoteNameError(same)).toBe('同じ名前の絵文字があります');
		expect(state.canAddRemote(same)).toBe(false);
		expect(state.remoteNameFix(same)).toBe('a1_social');
		state.patchRemote(same, { name: state.remoteNameFix(same) });
		expect(await state.addRemote(same)).toBe(true);
		expect(calls('hata/emoji-portal/import')).toEqual([{ token: null, items: [{ key: 'a1', remoteEmojiId: 'a1', name: 'a1_social', category: 'きもち', aliases: ['r'], license: 'CC0（social.example より）', isSensitive: false, localOnly: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [], overwrite: false }] }]);
		expect(state.added).toEqual({ a1: 'a1_social' });
		expect(state.canAddRemote(same)).toBe(false);
	});

	test('追加の失敗は、追加済みにしない', async () => {
		state.patchRemote(state.remoteRows[0], { name: 'boom' });
		expect(await state.addRemote(state.remoteRows[0])).toBe(false);
		expect(state.added).toEqual({});
		expect(ui.notify).toHaveBeenLastCalledWith('画像を取得できませんでした');
	});

	test('しぼり込み：まだ追加していない・出典あり', () => {
		state.onlyNew = true;
		expect(state.remoteRows.map(item => item.id)).toEqual(['yatta', 'nolic']);
		state.onlyLicensed = true;
		expect(state.remoteRows.map(item => item.id)).toEqual(['yatta']);
	});

	test('選択：追加済みは選べない。タブを切り替えると選択をやめる', async () => {
		state.added = { yatta: 'yatta' };
		state.toggleRemotePick('yatta');
		expect(state.remotePicked).toEqual([]);
		state.pickAllRemote();
		expect(state.remotePicked).toEqual(['nolic', 'a1']);
		state.source = 'local';
		await flush();
		expect(state.remotePicked).toEqual([]);
		expect(state.picking).toBe(false);
	});

	test('サーバー・言葉を変えると、探し直す', async () => {
		vi.useFakeTimers();
		state.remoteHost = 'social.example';
		await nextTick();
		await vi.advanceTimersByTimeAsync(1);
		expect(calls('admin/emoji/list-remote').at(-1)).toMatchObject({ host: 'social.example', query: null });
		const before = calls('admin/emoji/list-remote').length;
		state.remoteQuery = 'ya';
		await nextTick();
		await vi.advanceTimersByTimeAsync(200);
		expect(calls('admin/emoji/list-remote').length).toBe(before);
		await vi.advanceTimersByTimeAsync(200);
		expect(calls('admin/emoji/list-remote').at(-1)).toMatchObject({ query: 'ya' });
		vi.useRealTimers();
	});

	test('表で追加したあと：追加済みの印を付け、全部読み直す（上書きしたものも新しくする）', async () => {
		local = [emoji('n1', { name: 'yatta' }), ...local.map(item => item.id === 'a1' ? { ...item, license: '上書き' } : item)];
		// a1 は最後のページにある
		pageSize = 1;
		await state.onImported({ yatta: 'yatta' });
		expect(state.added).toEqual({ yatta: 'yatta' });
		expect(state.list.find(item => item.id === 'a1')!.license).toBe('上書き');
		expect(state.total).toBe(4);
		expect(changed).toHaveBeenCalled();
		state.setFilter({ flag: 'sens', query: 'zzz' });
		state.showLocal('yatta');
		await flush();
		expect(state.source).toBe('local');
		expect(state.currentId).toBe('n1');
		expect(state.filter).toMatchObject({ category: '*', flag: '', query: '' });
	});
});

describe('操作の記録', () => {
	test('モデレーターは、モデレーションの記録も見る', async () => {
		await state.loadLogs();
		expect(calls('admin/show-moderation-logs').map(params => params.type)).toEqual(['addCustomEmoji', 'updateCustomEmoji', 'deleteCustomEmoji']);
		expect(state.allLogs).toEqual([{ key: 'l1', text: ':c3: を追加', who: 'しのぶ', at: '2026-11-24T00:00:00.000Z', ok: true, note: '' }]);
	});

	test('モデレーターでない人は、この画面の記録だけ（権限の無い API を呼ばない）', async () => {
		me.moderator = false;
		await state.loadLogs();
		expect(calls('admin/show-moderation-logs')).toEqual([]);
	});
});
