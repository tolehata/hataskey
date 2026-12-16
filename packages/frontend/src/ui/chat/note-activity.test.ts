/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { advance, createActivityLog } from './activity.js';
import { createNoteActivity } from './note-activity.js';

vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { _hata: { _uiC: {
		reacting: 'リアクション中', reacted: '更新済み', writeFailed: '失敗',
		uploading: '準備中', uploaded: '準備完了', waiting: '送信待機中', writing: '書き込み中',
	} } },
	tsx: { _hata: { _uiC: {
		reactionsUpdated: ({ count }: { count: string }) => count + '件更新',
		attachmentCount: ({ count }: { count: string }) => '添付' + count,
	} } },
} }));

afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('ノートに付随する処理', () => {
	it('下書きの入力時間と外したファイルは投稿の合計に含めず、取り消しまでを残す', () => {
		vi.useFakeTimers();
		const log = createActivityLog();
		const handlers = createNoteActivity(log, 'home', () => log.entries.at(-1));
		const upload = handlers.attachment();
		vi.advanceTimersByTime(120);
		upload(['file1', 'file2']);
		handlers.attachment()([]);
		vi.advanceTimersByTime(900000);
		const post = handlers.beginPost(true, ['file2']);
		vi.advanceTimersByTime(700);
		log.complete(post, '送信を取り消しました', 'cancelled');
		expect(log.entries).toHaveLength(1);
		expect(post.elapsed).toBe(820);
		expect(post.steps.map(step => step.text)).toEqual(['添付1', '送信待機中']);
		const retry = handlers.beginPost(false, ['file2']);
		log.complete(retry, '投稿しました');
		expect(retry.steps.map(step => step.text)).toEqual(['書き込み中']);
	});
	it('投稿に使わなかった添付と失敗した投稿は独立する', () => {
		const log = createActivityLog();
		const handlers = createNoteActivity(log, 'local', () => log.entries.at(-1));
		handlers.attachment()(['file']);
		const row = handlers.beginPost(true, []);
		advance(row, 'write', '書き込み中');
		log.complete(row, '送信失敗', 'failed');
		expect(log.entries.map(item => item.phase)).toEqual(['準備完了', '送信失敗']);
		expect(row.steps.map(s => s.text)).toEqual(['送信待機中', '書き込み中']);
	});
	it('連続したリアクションだけをまとめ、新しいノートや失敗をまたがない', () => {
		const log = createActivityLog();
		let interrupted = false;
		const handlers = createNoteActivity(log, 'home', () => interrupted ? undefined : log.entries.at(-1));
		handlers.reaction(null, ':first@.:')(true);
		handlers.reaction(':first@.:', ':second@.:')(true);
		expect(log.entries.map(row => row.phase)).toEqual(['2件更新']);
		expect(log.entries[0].steps.map(step => step.text)).toEqual(['リアクション中 · + :first:', 'リアクション中 · :first: → :second:']);
		interrupted = true;
		handlers.reaction(null, ':third:')(true);
		interrupted = false;
		handlers.reaction(null, ':fourth:')(false);
		handlers.reaction(':third:', ':third:')(true);
		expect(log.entries.map(row => row.phase)).toEqual(['2件更新', '更新済み', '失敗', '更新済み']);
	});
});
