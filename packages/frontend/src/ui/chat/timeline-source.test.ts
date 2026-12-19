/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, KeepAlive, nextTick, ref, shallowReactive, shallowRef } from 'vue';
import { accepts, pageSize, readNotes, shouldAppendPost, subscribe } from './timeline-source.js';
import { createActivityLog } from './activity.js';
import { chatSessionKey } from './keys.js';
import { useChatTimeline } from './use-chat-timeline.js';
import type { Note } from './timeline-source.js';
import type { ChatItem } from './layout-model.js';

const { api, channel, listeners, events, muted, account, allowed } = vi.hoisted(() => ({
	api: vi.fn(), channel: vi.fn(), listeners: new Map<string, (note: Note) => void>(),
	events: new Map<string, (...args: string[]) => void>(), muted: new Set<string>(),
	account: { id: 'me', hardMutedWords: [['secret']] }, allowed: [] as string[],
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/i.js', () => ({ $i: account }));
vi.mock('@/utility/muted-users.js', async () => ({ isMutedUser: (id: string) => muted.has(id), mutedUsersRevision: (await import('vue')).ref(0) }));
vi.mock('@/store.js', () => ({ store: { s: { tl: { filter: { withRenotes: true, onlyFiles: false } } } } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { 'simpleUi.hideBotsInTimeline': false, 'simpleUi.botAllowlist': allowed } } }));
vi.mock('@/stream.js', () => ({ useStream: () => ({ useChannel: channel }) }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _uiC: { loadingNotes: '読取中', readNotes: '取得完了', loadingNew: '受信中', loadFailed: '失敗' } } } } }));
vi.mock('@/events.js', () => ({ useGlobalEvent: (name: string, cb: (...args: string[]) => void) => events.set(name, cb) }));

const item = (id = 'home', changes: Partial<ChatItem> = {}): ChatItem => ({ id, pinned: false, visible: true, ...changes });
const note = (id: string, changes = {}): Note => ({
	id, userId: 'person', user: { id: 'person', host: null }, visibility: 'public', text: id, files: [], createdAt: '2026-12-01T10:00:00Z', ...changes,
} as unknown as Note);
const rn = (n: Note) => note('rn', { text: null, renoteId: n.id, renote: n });
const teardown: (() => void)[] = [];
const close = vi.fn();

beforeEach(() => {
	muted.clear();
	events.clear();
	listeners.clear();
	allowed.length = 0;
	close.mockReset();
	api.mockReset().mockResolvedValue([]);
	channel.mockReset().mockImplementation(() => ({ on: (name: string, cb: (n: Note) => void) => listeners.set(name, cb), dispose: close }));
});
afterEach(() => {
	while (teardown.length) teardown.pop()?.();
});

describe('UI C のタイムライン取得と受信', () => {
	it.each([
		['home', 'notes/timeline', 'homeTimeline', {}],
		['local', 'notes/local-timeline', 'localTimeline', { withReplies: true }],
		['social', 'notes/hybrid-timeline', 'hybridTimeline', { withReplies: true }],
		['global', 'notes/global-timeline', 'globalTimeline', {}],
		['list:friends', 'notes/user-list-timeline', 'userList', { listId: 'friends' }],
		['antenna:words', 'antennas/notes', 'antenna', { antennaId: 'words' }],
		['channel:friends', 'channels/timeline', 'channel', { channelId: 'friends' }],
	] as const)('%s のページ取得とストリームで同じ対象を使う', async (source, endpoint, name, filter) => {
		const current = item(source, { withReplies: true });
		const abort = new AbortController();
		await readNotes(current, 12, 'cursor', 20, abort.signal);
		expect(api).toHaveBeenCalledWith(endpoint, expect.objectContaining({ ...filter, limit: pageSize, untilId: 'cursor' }), undefined, abort.signal);
		const dispose = subscribe(current, vi.fn());
		expect(channel).toHaveBeenCalledWith(name, expect.objectContaining(filter));
		dispose?.();
		expect(close).toHaveBeenCalledOnce();
	});
	it.each(['bubble', 'media', 'ohtl', 'oltl', 'ctl'])('%s は通常のノートを取得・購読しない', async id => {
		await expect(readNotes(item(id), 0)).rejects.toThrow('Unknown timeline');
		expect(subscribe(item(id), vi.fn())).toBeUndefined();
		expect(channel).not.toHaveBeenCalled();
		expect(api).not.toHaveBeenCalled();
	});
	it('取得件数のうち表示できるものが少なくても、生の件数と最後のIDで続きを読む', async () => {
		const current = item('local', { withRenotes: false });
		api.mockResolvedValueOnce([note('visible'), ...Array.from({ length: pageSize - 1 }, (_, i) => ({ ...rn(note('other')), id: String(i) }))]);
		expect(await readNotes(current, 1)).toMatchObject({ notes: [note('visible')], more: true, cursor: String(pageSize - 2), seen: pageSize });
	});
	it('トレンドでは同じ seed と offset を使い、ライブ購読しない', async () => {
		await readNotes(item('trending'), 27, 'old', 30);
		expect(api.mock.calls[0][1]).toEqual({ limit: pageSize, offset: 30, seed: 27 });
		expect(subscribe(item('trending'), vi.fn())).toBeUndefined();
		expect(channel).not.toHaveBeenCalled();
	});
	it('初回のみ親を読み、指定されたスレッドの返信からカーソルを得る', async () => {
		const origin = note('root', { replyId: 'parent' });
		api.mockResolvedValueOnce(origin).mockResolvedValueOnce([note('parent')]).mockResolvedValueOnce([note('reply'), note('last', { isHidden: true })]);
		const first = await readNotes(item('note:root'), 1);
		expect(first.notes.map(t => t.id)).toEqual(['parent', 'root', 'reply']);
		expect(first.cursor).toBe('last');
		api.mockResolvedValueOnce(origin).mockResolvedValueOnce([]);
		await readNotes(item('note:root'), 1, first.cursor);
		expect(api.mock.calls.map(c => c[0])).toEqual(['notes/show', 'notes/conversation', 'notes/replies', 'notes/show', 'notes/replies']);
		api.mockResolvedValueOnce(note('root', { isHidden: true }));
		await expect(readNotes(item('note:root'), 1)).rejects.toThrow();
	});
	it('返信とリノートの元、非表示の投稿、Bot許可リスト、ローカル限定を両方の取得経路で適用する', async () => {
		const current = item('home', { hideBots: true, localOnly: true });
		const remote = note('remote', { user: { host: 'remote.test' } });
		const bot = note('automated', { user: { id: 'robot', isBot: true, host: null } });
		const hidden = note('hidden', { isHidden: true });
		muted.add('quiet');
		const all = [note('safe'), rn(note('secret')), note('reply', { reply: note('muted', { userId: 'quiet' }) }),
			note('quote', { renote: remote }), remote, rn(remote), rn(bot), bot, hidden, rn(hidden)];
		const receive = vi.fn();
		subscribe(current, receive);
		for (const n of all) listeners.get('note')!(n);
		api.mockResolvedValueOnce(all);
		expect((await readNotes(current, 1)).notes).toEqual([note('safe')]);
		expect(receive.mock.calls).toEqual([[note('safe')]]);
		allowed.push('robot');
		expect(accepts(current, rn(bot))).toBe(true);
		expect(accepts(current, note('secret', { userId: 'me' }))).toBe(true);
	});
	it('自分の投稿は対象スレッド・チャンネルと公開範囲が一致するときだけ即時反映する', () => {
		const mine = note('mine', { userId: 'me', visibility: 'home' });
		expect(shouldAppendPost(item('home'), mine)).toBe(true);
		expect(shouldAppendPost(item('local'), mine)).toBe(false);
		expect(shouldAppendPost(item('home'), { ...mine, channelId: 'chan' })).toBe(false);
		expect(shouldAppendPost(item('channel:chan'), { ...mine, channelId: 'chan' })).toBe(true);
		expect(shouldAppendPost(item('note:n'), { ...mine, replyId: 'other' })).toBe(false);
		expect(shouldAppendPost(item('note:n'), { ...mine, replyId: 'n' })).toBe(true);
		expect(shouldAppendPost(item('home'), note('other'))).toBe(false);
	});
});

function mount(sourceId = 'home') {
	const state = shallowRef(item(sourceId));
	const showing = ref(true);
	const key = ref('home');
	const session = {
		log: createActivityLog(), positions: new Map<string, number>(), progress: ref(true), live: ref(true),
		unread: shallowReactive(new Map<string, Map<string, Note['user']>>()), offline: ref(false), notices: ref([]),
	};
	const scroller = shallowRef(window.document.createElement('section'));
	let timeline!: ReturnType<typeof useChatTimeline>;
	const pane = defineComponent({ setup() {
		const source = key.value;
		timeline = useChatTimeline(() => source === 'home' ? state.value : item(source), scroller, ref(null));
		return () => null;
	} });
	const app = createApp({ render: () => h(KeepAlive, { max: 6 }, { default: () => showing.value ? h(pane, { key: key.value }) : undefined }) });
	app.provide(chatSessionKey, session as never);
	app.mount(window.document.createElement('div'));
	teardown.push(() => {
		app.unmount();
		session.log.dispose();
	});
	return { session, state, get timeline() { return timeline; }, scroller, showing, key };
}

describe('UI C の表示中の切り替え', () => {
	it.each(['refresh', 'sync', 'older'] as const)('%s に失敗したら、続きの有無にかかわらず同じ操作を再試行する', async mode => {
		const first = Array.from({ length: pageSize }, (_, index) => note(String(index)));
		api.mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([note('retry')]);
		const { timeline, session } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		expect(timeline.more.value).toBe(true);
		await timeline.load(mode);
		expect(timeline.error.value).toBeTruthy();
		await timeline.retry();
		expect(api.mock.calls.map(call => call[1].untilId)).toEqual([undefined, ...Array(2).fill(mode === 'older' ? String(pageSize - 1) : undefined)]);
		expect(timeline.notes.value).toEqual(mode === 'refresh' ? [note('retry')] : [...first, note('retry')]);
		expect(timeline.more.value).toBe(mode === 'sync');
		expect(session.log.entries.at(-1)).toMatchObject({ automatic: false, state: 'done' });
		expect(timeline.error.value).toBeFalsy();
	});

	it.each([1, pageSize])('切断前の表示が%i件のとき、復帰時に31件増えても間に抜けがない', async old => {
		const all = Array.from({ length: old + 31 }, (_, i) => note(String(i + 1).padStart(4, '0'), {
			createdAt: new Date(1797120000000 + i * 1000).toISOString(),
		})).reverse();
		let remote = all.slice(31);
		api.mockImplementation(async (_, params) => remote.filter(n => !params.untilId || n.id < params.untilId).slice(0, params.limit));
		const { timeline, session } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		session.offline.value = true;
		await nextTick();
		remote = all;
		session.offline.value = false;
		await nextTick();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		if (timeline.more.value) await timeline.load('older');
		expect(timeline.notes.value.map(n => n.id).sort()).toEqual(all.map(n => n.id).sort());
		expect(timeline.more.value).toBe(false);
	});

	it('復帰直後に受信したライブ配信を切断前の境界として扱わない', async () => {
		const all = Array.from({ length: 63 }, (_, i) => note(String(100 - i)));
		let remote = all.slice(-1);
		api.mockImplementation(async (_, params) => remote.slice(params.untilId ? remote.findIndex(n => n.id === params.untilId) + 1 : 0).slice(0, params.limit));
		const { timeline, session } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		session.offline.value = true;
		await nextTick();
		listeners.get('note')!(all[0]);
		remote = all;
		session.offline.value = false;
		await nextTick();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		expect(timeline.notes.value).toHaveLength(63);
		expect(api).toHaveBeenCalledTimes(4);
	});

	it('大量の新着は150件まで連続して取得し、直後のノートから過去に戻れる', async () => {
		const all = Array.from({ length: 241 }, (_, i) => note(String(500 - i), {
			createdAt: new Date(1797120000000 - i * 1000).toISOString(),
		}));
		let remote = all.slice(-1);
		api.mockImplementation(async (_, params) => remote.filter(n => !params.untilId || n.id < params.untilId).slice(0, params.limit));
		const { timeline } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		remote = all;
		await timeline.load('sync');
		expect(api.mock.calls.length).toBeLessThanOrEqual(6);
		expect(timeline.notes.value.map(n => n.id)).toEqual(all.slice(0, 150).map(n => n.id));
		expect(timeline.more.value).toBe(true);
		await timeline.load('older');
		expect(api.mock.calls.at(-1)?.[1].untilId).toBe(all[149].id);
		expect(timeline.notes.value.map(n => n.id)).toEqual(all.slice(30, 180).map(n => n.id));
	});

	it('同期の2ページ目で失敗しても古い範囲を維持し、再試行で途切れずにつなぐ', async () => {
		const old = note('old');
		const first = Array.from({ length: pageSize }, (_, i) => note('n' + i));
		api.mockResolvedValueOnce([old]).mockResolvedValueOnce(first).mockRejectedValueOnce(new TypeError('offline'));
		const { timeline } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		await timeline.load('sync');
		expect(timeline.error.value).toBe('sync');
		expect(timeline.notes.value).toEqual([old]);
		api.mockResolvedValueOnce(first).mockResolvedValueOnce([note('between'), old]);
		await timeline.retry();
		expect(timeline.notes.value).toHaveLength(32);
		expect(timeline.notes.value).toContainEqual(note('between'));
	});

	it('親ノートは返信一覧の重なりに数えず、再取得時は編集日時の新しい内容を残す', async () => {
		const root = note('root', { text: '編集前' });
		const edited = note('root', { updatedAt: '2026-12-01T12:00:00Z', text: '更新', cw: '注意' });
		const replies = Array.from({ length: pageSize }, (_, i) => note('r' + i, { replyId: root.id }));
		const old = note('old', { replyId: root.id });
		api.mockResolvedValueOnce(root).mockResolvedValueOnce([old]);
		const { timeline } = mount('note:root');
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		api.mockResolvedValueOnce(edited).mockResolvedValueOnce(replies).mockResolvedValueOnce(root).mockResolvedValueOnce([note('between'), old]);
		await timeline.load('sync');
		expect(timeline.notes.value.find(n => n.id === 'root')).toMatchObject(edited);
		expect(timeline.notes.value).toContainEqual(note('between'));
		expect(timeline.notes.value).toHaveLength(33);
		api.mockResolvedValueOnce({ ...root, updatedAt: '2026-12-01T11:00:00Z' }).mockResolvedValueOnce([]);
		await timeline.load('sync');
		expect(timeline.notes.value.find(n => n.id === 'root')).toMatchObject(edited);
	});

	it('同期と重複配信の間に届いた編集を古い応答で巻き戻さない', async () => {
		const row = note('id');
		const newest = note('id', { updatedAt: '2026-12-01T13:00:00Z', text: '新しい本文' });
		const pending = Promise.withResolvers<Note[]>();
		api.mockResolvedValueOnce([row]).mockReturnValueOnce(pending.promise);
		const { timeline, session } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		const sync = timeline.load('sync');
		listeners.get('note')!(newest);
		pending.resolve([note('id', { updatedAt: '2026-12-01T12:00:00Z', text: '一つ前' })]);
		await sync;
		expect(timeline.notes.value).toEqual([newest]);
		expect(session.unread.size).toBe(0);
		api.mockResolvedValueOnce([row]);
		await timeline.load('refresh');
		expect(timeline.notes.value).toEqual([newest]);
	});

	it.each(['削除', '非表示', 'ハードミュート', '通信失敗', '通常の編集', '同期中に投稿'] as const)('再接続で返信を終端まで照合する（%s）', async state => {
		const root = note('0001');
		const a = note('0002', { replyId: root.id, text: '変更前' });
		const b = note('0003', { replyId: root.id, text: '保持' });
		const edited = { ...a, updatedAt: '2026-12-01T12:00:00Z', text: '変更後' };
		api.mockResolvedValueOnce(root).mockResolvedValueOnce([b, a]);
		const { timeline, session } = mount('note:' + root.id);
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		expect(timeline.notes.value).toEqual([root, b, a]);
		session.offline.value = true;
		api.mockResolvedValueOnce(root);
		if (state === '通信失敗') api.mockRejectedValueOnce(new TypeError('offline'));
		else if (state === '削除') api.mockResolvedValueOnce([b]);
		else if (state === '非表示') api.mockResolvedValueOnce([b, { ...edited, isHidden: true, text: null }]);
		else if (state === 'ハードミュート') api.mockResolvedValueOnce([b, { ...edited, text: 'secret' }]);
		else api.mockResolvedValueOnce([b, edited]);
		session.offline.value = false;
		const sent = note('0004', { replyId: root.id, userId: 'me' });
		if (state === '同期中に投稿') timeline.post(sent);
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		const expected = [root, b];
		if (state === '通信失敗') expected.push(a);
		if (state === '通常の編集' || state === '同期中に投稿') expected.push(edited);
		if (state === '同期中に投稿') expected.push(sent);
		expect(timeline.notes.value).toEqual(expected);
	});

	it('再取得した返信の範囲だけを照合し、親の親と古いページ、続きの位置は残す', async () => {
		const ancestor = note('0000');
		const root = note('0001', { replyId: ancestor.id });
		const replies = Array.from({ length: 61 }, (_, i) => note(String(100 - i).padStart(4, '0'), { replyId: root.id }));
		api.mockResolvedValueOnce(root).mockResolvedValueOnce([ancestor]).mockResolvedValueOnce(replies.slice(0, 30));
		const { timeline } = mount('note:' + root.id);
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		api.mockResolvedValueOnce(root).mockResolvedValueOnce(replies.slice(30, 60));
		await timeline.load('older');
		const [removed, hidden, ...kept] = replies;
		api.mockResolvedValueOnce(root).mockResolvedValueOnce([ancestor]).mockResolvedValueOnce([
			{ ...hidden, isHidden: true, text: null }, ...kept.slice(0, 29),
		]);
		await timeline.load('sync');
		expect(timeline.notes.value).not.toContain(removed);
		expect(timeline.notes.value).toEqual([ancestor, root, ...kept.slice(0, 58)]);
		expect(timeline.more.value).toBe(true);
		api.mockResolvedValueOnce(root).mockResolvedValueOnce(replies.slice(60));
		await timeline.load('older');
		expect(api.mock.calls.at(-1)?.[1].untilId).toBe(replies[59].id);
		expect(timeline.notes.value).toEqual([ancestor, root, ...kept]);
	});

	it('2ページ目で失敗したら削除を確定せず、再試行で終端に着いてから消す', async () => {
		const root = note('0001');
		const replies = Array.from({ length: 60 }, (_, i) => note(String(100 - i).padStart(4, '0'), { replyId: root.id }));
		const old = replies.slice(30);
		api.mockResolvedValueOnce(root).mockResolvedValueOnce(old);
		const { timeline } = mount('note:' + root.id);
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		api.mockResolvedValueOnce(root).mockResolvedValueOnce(replies.slice(0, 30))
			.mockResolvedValueOnce(root).mockRejectedValueOnce(new TypeError('offline'));
		await timeline.load('sync');
		expect(timeline.notes.value).toEqual([root, ...old]);
		expect(timeline.more.value).toBe(true);
		api.mockResolvedValueOnce(root).mockResolvedValueOnce(replies.slice(0, 30))
			.mockResolvedValueOnce(root).mockResolvedValueOnce([old[0]]);
		await timeline.retry();
		expect(timeline.notes.value.map(n => n.id).sort()).toEqual([root, ...replies.slice(0, 31)].map(n => n.id).sort());
		expect(timeline.more.value).toBe(false);
	});

	it('会話の一時的な同期失敗では返信先を残し、閲覧不可と判明したら隠す', async () => {
		const root = note('origin');
		api.mockResolvedValueOnce(root).mockResolvedValueOnce([note('reply')]);
		const { timeline } = mount('note:origin');
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		api.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		await timeline.load('sync');
		expect(timeline.notes.value).toEqual([root, note('reply')]);
		api.mockResolvedValueOnce(root).mockRejectedValueOnce({ code: 'INTERNAL_ERROR' });
		await timeline.retry();
		expect(timeline.notes.value).toHaveLength(2);
		api.mockResolvedValueOnce(note('origin', { isHidden: true }));
		await timeline.retry();
		expect(timeline.notes.value).toEqual([]);
		api.mockResolvedValueOnce(root).mockResolvedValueOnce([]);
		await timeline.retry();
		expect(timeline.notes.value).toEqual([root]);
		api.mockRejectedValueOnce({ code: 'NO_SUCH_NOTE' });
		await timeline.load('refresh');
		expect(timeline.notes.value).toEqual([]);
	});

	it('新着を長時間受けても表示件数を制限し、外れた過去の投稿をカーソルから再取得できる', async () => {
		const { timeline } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		const series = Array.from({ length: 360 }, (_, index) => note(String(index), { createdAt: new Date(1000000 + index * 1000).toISOString() }));
		for (const n of series) listeners.get('note')!(n);
		await nextTick();
		expect(timeline.notes.value.length).toBeLessThan(series.length);
		expect(timeline.notes.value).toContain(series.at(-1));
		expect(timeline.more.value).toBe(true);
		const oldest = Math.min(...timeline.notes.value.map(n => Number(n.id)));
		const page = series.slice(oldest - pageSize, oldest).reverse();
		api.mockResolvedValueOnce(page);
		const before = timeline.notes.value.length;
		await timeline.load('older');
		expect(api.mock.calls.at(-1)?.[1].untilId).toBe(String(oldest));
		expect(timeline.notes.value).toContain(page.at(-1));
		expect(timeline.notes.value.length).toBeLessThanOrEqual(before);
		expect(timeline.bottom.value).toBe(false);
		listeners.get('note')!(note('another'));
		await nextTick();
		expect(timeline.notes.value).toContain(page.at(-1));
		expect(timeline.notes.value.length).toBeLessThanOrEqual(before);
		const pending = Promise.withResolvers<Note[]>();
		api.mockReturnValueOnce(pending.promise);
		const latest = timeline.jumpToEnd();
		listeners.get('note')!(note('during-refresh'));
		pending.resolve([note('another')]);
		await latest;
		expect(timeline.notes.value).toEqual([note('another'), note('during-refresh')]);
		expect(timeline.bottom.value).toBe(true);
	});

	it('初回の再試行を連打しても重複取得せず、進捗非表示でも手動操作を残す', async () => {
		const pending = Promise.withResolvers<Note[]>();
		api.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(pending.promise);
		const { session, timeline } = mount();
		session.progress.value = false;
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		const done = timeline.retry();
		void timeline.retry();
		pending.resolve([note('ok')]);
		await done;
		expect(api).toHaveBeenCalledTimes(2);
		expect(session.log.entries.at(-1)).toMatchObject({ automatic: false, state: 'done' });
	});

	it('切り替えでDOMが切り離されても、直前に記録したスクロール位置をゼロで上書きしない', async () => {
		const { scroller, showing, timeline } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		Object.defineProperties(scroller.value, { scrollHeight: { value: 1600 }, clientHeight: { value: 350 } });
		scroller.value.scrollTop = 311;
		timeline.scroll();
		scroller.value.scrollTop = 0;
		showing.value = false;
		await nextTick();
		showing.value = true;
		await nextTick();
		await nextTick();
		expect(scroller.value.scrollTop).toBe(311);
	});

	it('親と返信が多くても元のノートと以前の返信を残し、親が削除されたら会話を閉じる', async () => {
		const origin = note('root');
		const replies = Array.from({ length: pageSize * 6 }, (_, i) => note('r' + i, { replyId: origin.id, createdAt: new Date(1700000000000 - i * 1000).toISOString() }));
		for (let start = 0; start < replies.length; start += pageSize) {
			api.mockResolvedValueOnce(origin).mockResolvedValueOnce(replies.slice(start, start + pageSize));
		}
		const { timeline } = mount('note:root');
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		for (let i = 1; i < 6; i++) await timeline.load('older');
		expect(timeline.notes.value).toHaveLength(pageSize * 5);
		expect(timeline.notes.value).toContain(origin);
		expect(timeline.notes.value).toContain(replies.at(-1));
		events.get('noteDeleted')!(origin.id);
		expect(timeline.notes.value).toEqual([]);
		expect(timeline.more.value).toBe(false);
	});

	it('読んでいるページを新着で押し出さず、未読の保持数とアイコンの件数を揃える', async () => {
		const { session, timeline } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		session.live.value = false;
		for (let i = 0; i < 500; i++) listeners.get('note')!(note(String(i), { user: { id: 'u' + i, host: null } }));
		expect(timeline.notes.value).toHaveLength(pageSize * 5);
		expect(timeline.notes.value[0].id).toBe('0');
		expect(session.unread.get('home')?.size).toBe(100);
		expect(timeline.newAvatars.value.map(a => a.id)).toEqual(['u499', 'u498', 'u497']);
		expect(timeline.bottom.value).toBe(false);
	});

	it('6画面を超えて破棄された後も、未読の件数・投稿者・位置を一緒に復元する', async () => {
		const view = mount();
		Object.defineProperties(view.scroller.value, { scrollHeight: { value: 1900 }, clientHeight: { value: 500 } });
		await vi.waitFor(() => expect(view.timeline.loading.value).toBe(false));
		const first = view.timeline;
		view.scroller.value.scrollTop = 135;
		first.scroll();
		const fresh = ['alice', 'bob', 'alice'].map((id, idx) => note('new' + idx, { user: { id, host: null }, userId: id }));
		for (const n of fresh) listeners.get('note')!(n);
		for (const id of ['local', 'social', 'global', 'antenna:c', 'list:a', 'channel:b']) {
			view.key.value = id;
			await nextTick();
		}
		expect(close).toHaveBeenCalled();
		expect(view.session.unread.get('home')?.size ?? 0).toBe(3);
		api.mockResolvedValueOnce(fresh);
		view.key.value = 'home';
		await nextTick();
		await vi.waitFor(() => expect(view.timeline.loading.value).toBe(false));
		expect(view.timeline).not.toBe(first);
		expect(view.scroller.value.scrollTop).toBe(135);
		expect(view.timeline.newAvatars.value.map(a => a.id)).toEqual(['alice', 'bob']);
		expect(view.session.unread.get('home')?.size ?? 0).toBe(3);
		events.get('noteDeleted')!('new2');
		await nextTick();
		expect(view.session.unread.get('home')?.size ?? 0).toBe(2);
		expect(view.timeline.newAvatars.value.map(a => a.id)).toEqual(['bob', 'alice']);
		view.timeline.end();
		expect(view.session.unread.get('home')?.size ?? 0).toBe(0);
		expect(view.timeline.newAvatars.value).toEqual([]);
	});

	it('未読の実際の投稿者だけを重ね、重複・削除・既読を反映する', async () => {
		api.mockResolvedValueOnce([note('old')]);
		const { session, timeline } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		session.live.value = false;
		for (const [idx, id] of ['a', 'b', 'c', 'a', 'd'].entries()) {
			listeners.get('note')!(note('n' + idx, { userId: id, user: { id, host: null } as Note['user'] }));
		}
		await nextTick();
		expect(timeline.newAvatars.value.map(a => a.id)).toEqual(['d', 'a', 'c']);
		expect(session.unread.get('home')?.size ?? 0).toBe(5);
		events.get('noteDeleted')!('n4');
		await nextTick();
		expect(timeline.newAvatars.value.map(a => a.id)).toEqual(['a', 'c', 'b']);
		expect(session.unread.get('home')?.size ?? 0).toBe(4);
		timeline.end();
		expect(timeline.newAvatars.value).toEqual([]);
		expect(session.unread.get('home')?.size ?? 0).toBe(0);
	});

	it('読み込み途中の新着を失わず、二重受信せず、削除後の遅延配信を無視する', async () => {
		const pending = Promise.withResolvers<Note[]>();
		api.mockReturnValueOnce(pending.promise);
		const { timeline } = mount();
		const receive = listeners.get('note')!;
		receive(note('new'));
		pending.resolve([note('old')]);
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		receive(note('new'));
		expect(timeline.notes.value.map(t => t.id)).toEqual(['old', 'new']);
		events.get('noteDeleted')!('new');
		receive(note('new'));
		expect(timeline.notes.value.map(t => t.id)).toEqual(['old']);
	});
	it('フィルターを変えると古い取得を打ち切り、遅れた応答を反映しない', async () => {
		const pending = Promise.withResolvers<Note[]>();
		api.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([note('filtered')]);
		const { state, timeline } = mount();
		const signal = api.mock.calls[0][3] as AbortSignal;
		state.value = item('home', { hideBots: true });
		await nextTick();
		expect(signal.aborted).toBe(true);
		pending.resolve([note('stale')]);
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		expect(timeline.notes.value.map(t => t.id)).toEqual(['filtered']);
		expect(close).toHaveBeenCalledOnce();
	});
	it('独立ページ表示中の位置と未読を保ち、オフラインから戻ったときだけ同期する', async () => {
		api.mockResolvedValueOnce([note('old')]).mockResolvedValueOnce([note('missed')]);
		const { showing, scroller, session, timeline } = mount();
		await vi.waitFor(() => expect(timeline.loading.value).toBe(false));
		scroller.value.scrollTop = 150;
		showing.value = false;
		await nextTick();
		expect(timeline.active.value).toBe(false);
		session.offline.value = true;
		await nextTick();
		listeners.get('note')!(note('stream'));
		session.offline.value = false;
		await nextTick();
		expect(session.unread.get('home')?.size ?? 0).toBe(1);
		expect(api).toHaveBeenCalledTimes(1);
		showing.value = true;
		await vi.waitFor(() => expect(timeline.notes.value.length).toBe(3));
		expect(scroller.value.scrollTop).toBe(150);
		expect(session.log.entries.every(t => t.automatic)).toBe(true);
		await timeline.load('refresh');
		expect(session.log.entries.some(t => !t.automatic)).toBe(true);
	});
});
