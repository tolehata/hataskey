/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'cherrypick-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import { useChatWelcome } from './activity.js';
import { createChatSession } from './session.js';
import { createHighlights } from './highlight.js';
import { globalEvents } from '@/events.js';
import { enqueuePageStatusToast, getNotificationPageContext } from '@/utility/hataskey-notification-toast.js';

const { stream, handlers } = vi.hoisted(() => {
	const callbacks = new Map<string, () => void>();
	return {
		handlers: callbacks,
		stream: { state: 'connected', on: (name: string, handler: () => void) => callbacks.set(name, handler), off: (name: string) => callbacks.delete(name) },
	};
});
vi.mock('@/stream.js', () => ({ useStream: () => stream }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { _hata: { _uiC: { reconnecting: '再接続中', reconnected: '再接続しました' }, _navbarNotice: { emojiPrefix: '絵文字', emojiRest: 'が追加されました' } } },
	tsx: { _hata: { _navbarNotice: { timeSignal: ({ time }: { time: string }) => time + ' です' } } },
} }));
vi.mock('./workspace.js', () => ({ workspace: { value: { showProgress: true } } }));
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true }, r: { realtimeMode: { value: true } } } }));
vi.mock('@/preferences.js', () => ({ prefer: { r: { emojiAdditionNotice: { value: false }, hourlyTimeNotice: { value: false } }, s: { serverDisconnectedBehavior: 'quiet', 'external.enabled': false } } }));
vi.mock('@/utility/concrnt/events.js', () => ({ CONCRNT_NOTIFICATION_EVENT: 'concrnt-test' }));
vi.mock('@/utility/connection-status.js', () => ({ connectionHosts: { register: () => vi.fn() } }));

const scope = ref('home');
const onHome = ref(true);
const chat = ref('');
const ready = ref(false);
const notification = (id: string) => ({ type: 'reaction', id } as entities.Notification);
let session: ReturnType<typeof createChatSession>;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
	vi.useFakeTimers();
	stream.state = 'connected';
	ready.value = false;
	chat.value = '';
	onHome.value = true;
	scope.value = 'home';
	app = createApp({ setup() {
		session = createChatSession(scope, ref(window.document.createElement('div')), onHome, chat);
		useChatWelcome(session.log, () => ready.value ? chat.value || scope.value : undefined);
		return () => null;
	} });
	app.mount(window.document.createElement('div'));
});
afterEach(() => {
	app.unmount();
	expect(handlers.size).toBe(0);
	expect(getNotificationPageContext()).toBeUndefined();
	vi.useRealTimers();
});

describe('UI Cの通知と一時表示', () => {
	it('表示が破棄されている間の削除やアンテナからの除外も未読表示に反映する', () => {
		const user = { id: 'u' } as entities.UserLite;
		for (const key of ['home', 'antenna:one', 'antenna:two']) session.unread.set(key, new Map([['n1', user], ['n2', user]]));
		globalEvents.emit('noteDeleted', 'n1');
		globalEvents.emit('noteRemovedFromAntenna', 'one', 'n2');
		expect(session.unread.get('home')?.size).toBe(1);
		expect(session.unread.get('antenna:one')?.size ?? 0).toBe(0);
		expect(session.unread.get('antenna:two')?.size).toBe(1);
	});

	it('起動時の挨拶は最初に開いたスレッドの描画後に一度だけ表示する', async () => {
		const queue = getNotificationPageContext()!;
		queue.enqueueStatus('おかえりなさい', 0, { id: 'alice' } as entities.UserLite);
		await vi.advanceTimersByTimeAsync(8000);
		expect(session.log.entries).toHaveLength(0);
		scope.value = 'local';
		ready.value = true;
		await nextTick();
		expect(queue.items.value).toHaveLength(0);
		expect(session.log.entries).toMatchObject([{ phase: 'おかえりなさい', scope: 'local', welcomeUser: { id: 'alice' } }]);
		vi.advanceTimersByTime(4999);
		expect(session.log.entries).toHaveLength(1);
		scope.value = 'home';
		await nextTick();
		vi.advanceTimersByTime(1);
		expect(session.log.entries).toHaveLength(0);
	});
	it.each(['hatabo', 'dm:bob', 'room:abc'])('チャット %s では案内だけを会話に移し、受信通知を失わない', async id => {
		onHome.value = false;
		chat.value = id;
		ready.value = true;
		const queue = getNotificationPageContext()!;
		queue.enqueue(notification('note'), 'local');
		queue.enqueueStatus('おかえりなさい', 0, { id: 'me' } as entities.UserLite);
		await nextTick();
		expect(queue.items.value).toMatchObject([{ source: 'local' }]);
		expect(enqueuePageStatusToast('送信を取り消しました')).toBe(true);
		queue.enqueueNavbarNotice({ kind: 'hourlyTime', time: '17:00' });
		queue.enqueueNavbarNotice({ kind: 'emojiAdded', emoji: { id: '1', name: 'sakura', url: '/sakura' } });
		expect(session.log.entries.map(row => row.phase)).toEqual(['おかえりなさい', '送信を取り消しました', '17:00 です', '絵文字 :sakura: が追加されました']);
		expect(session.log.entries.every(row => row.scope === id)).toBe(true);
		expect(queue.items.value).toHaveLength(0);
		vi.advanceTimersByTime(5000);
		expect(session.log.entries).toHaveLength(0);
		expect(session.notices.value).toHaveLength(1);
	});
	it('同一フレームの通知も残し、同じ通知の再配信は重複させない', () => {
		const queue = getNotificationPageContext()!;
		queue.enqueue(notification('a'), 'local');
		queue.enqueue(notification('b'), 'local');
		queue.enqueue(notification('a'), 'local');
		expect(queue.items.value).toHaveLength(0);
		scope.value = 'local';
		queue.enqueue(notification('c'), 'local');
		vi.advanceTimersByTime(120000);
		expect(session.notices.value.map(t => t.scope)).toEqual(['home', 'home', 'local']);
	});
	it('独立ページではトーストも出し、戻った時や表示期限が来ても履歴を残す', () => {
		const queue = getNotificationPageContext()!;
		onHome.value = false;
		expect(getNotificationPageContext()).toBeUndefined();
		queue.enqueue(notification('a'), 'local');
		queue.enqueue(notification('b'), 'local');
		expect(queue.items.value).toHaveLength(2);
		queue.dismiss(queue.items.value[0].id);
		expect(session.notices.value).toHaveLength(2);
		onHome.value = true;
		expect(queue.items.value).toHaveLength(0);
		expect(session.notices.value.map(t => t.scope)).toEqual(['home', 'home']);
	});
	it('送信取り消しやノート操作はタイムラインの該当位置に載せる', () => {
		expect(enqueuePageStatusToast('送信を取り消しました')).toBe(true);
		expect(enqueuePageStatusToast('ノートを編集しました', 'edited')).toBe(true);
		expect(session.log.entries.map(t => t.phase)).toEqual(['送信を取り消しました', 'ノートを編集しました']);
		vi.advanceTimersByTime(5000);
		expect(session.log.entries.map(t => t.phase)).toEqual(['ノートを編集しました']);
	});
	it('手動のコピーとリノートが一時表示の時間を過ぎても消えない', () => {
		enqueuePageStatusToast('本文をコピーしました', 'copied');
		enqueuePageStatusToast('リノートしました', 'renote');
		enqueuePageStatusToast('お知らせ');
		vi.advanceTimersByTime(10000);
		expect(session.log.entries.map(t => t.phase)).toEqual(['本文をコピーしました', 'リノートしました']);
	});
	it('ブラウザーのネットワーク復帰だけで再接続完了を報告しない', () => {
		stream.state = 'reconnecting';
		handlers.get('_disconnected_')!();
		window.dispatchEvent(new Event('offline'));
		window.dispatchEvent(new Event('online'));
		expect(session.offline.value).toBe(true);
		expect(session.log.entries).toHaveLength(1);
		expect(session.log.entries[0].phase).toBe('再接続中');
		stream.state = 'connected';
		handlers.get('_connected_')!();
		expect(session.offline.value).toBe(false);
		expect(session.log.entries[0].phase).toBe('再接続しました');
		vi.advanceTimersByTime(2000);
		expect(session.log.entries).toHaveLength(0);
	});
	it('一時的な案内の文面と表示期間は独立し、閉じた案内だけを再表示しない', () => {
		const features = createHighlights();
		const visible = ref(false);
		const demo = { id: 'a', title: 'Recap', text: '今年の振り返り', open: vi.fn() };
		features.add(demo);
		const remove = features.add({ id: 'b', title: 'Hatask', text: '春のイベント', active: () => visible.value, open: vi.fn() });
		expect(features.current.value?.text).toBe('今年の振り返り');
		visible.value = true;
		expect(features.current.value?.text).toBe('春のイベント');
		features.dismiss();
		expect(features.current.value?.id).toBe('a');
		remove();
		features.dismiss();
		features.add(demo);
		expect(features.current.value).toBeUndefined();
	});
});
