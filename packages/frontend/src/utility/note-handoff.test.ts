/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { entities } from 'cherrypick-js';
import { handOffNote, needsRebuild, takeHandedOffNote } from './note-handoff.js';
import { globalEvents } from '@/events.js';
import { mutedUsersRevision } from '@/utility/muted-users.js';

vi.mock('@/utility/muted-users.js', async () => ({ mutedUsersRevision: (await import('vue')).ref(0) }));

const note = (id: string, extra: Partial<entities.Note> = {}) => ({
	id, userId: 'u', user: { id: 'u' }, text: 'body', visibility: 'public', reactions: { '👍': 1 }, reactionCount: 1, ...extra,
}) as unknown as entities.Note;

describe('投稿の控え', () => {
	beforeEach(() => { vi.useFakeTimers(); });
	afterEach(() => { takeHandedOffNote('a'); takeHandedOffNote('b'); vi.useRealTimers(); });

	test('画面上で進んだ値を重ねた写しを、1 回だけ渡す', () => {
		const source = note('a');
		handOffNote(source, { reactions: { '👍': 2 }, reactionCount: 2 });
		source.text = '後で変わった';
		const taken = takeHandedOffNote('a');
		expect(taken).toMatchObject({ id: 'a', text: 'body', reactions: { '👍': 2 }, reactionCount: 2 });
		expect(taken).not.toBe(source);
		expect(source.reactionCount).toBe(1);
		expect(takeHandedOffNote('a')).toBeNull();
	});

	test('持つのは直前の 1 件だけで、別の投稿には渡さない', () => {
		handOffNote(note('a'));
		handOffNote(note('b'));
		expect(takeHandedOffNote('a')).toBeNull();
		expect(takeHandedOffNote('b')?.id).toBe('b');
	});

	test('使われずに時間が経った控えは渡さない', () => {
		handOffNote(note('a'));
		vi.advanceTimersByTime(31_000);
		expect(takeHandedOffNote('a')).toBeNull();
	});

	test.each([
		['その投稿の削除', () => globalEvents.emit('noteDeleted', 'a')],
		['リノート元の削除', () => globalEvents.emit('noteDeleted', 'renoted')],
		['返信先の削除', () => globalEvents.emit('noteDeleted', 'replied')],
		['ブロックの変更', () => globalEvents.emit('userBlockingChanged', { userId: 'x' })],
		['ミュートの変更', () => { mutedUsersRevision.value++; }],
	])('%s があったら捨てる', (_name, happen) => {
		handOffNote(note('a', { renoteId: 'renoted', replyId: 'replied' }));
		happen();
		expect(takeHandedOffNote('a')).toBeNull();
	});

	test('ほかの投稿の削除では捨てない', () => {
		handOffNote(note('a'));
		globalEvents.emit('noteDeleted', 'other');
		expect(takeHandedOffNote('a')?.id).toBe('a');
	});
});

describe('作り直しが要る差', () => {
	test('その場で合わせられる差と、省略・null・false の違いでは作り直さない', () => {
		expect(needsRebuild(
			note('a', { replyId: null, localOnly: undefined, isHidden: undefined }),
			note('a', { replyId: undefined, localOnly: false, text: '編集した', reactions: { '👍': 5 }, reactionCount: 5 }),
		)).toBe(false);
	});

	test.each([
		['公開範囲', {}, { visibility: 'followers' }],
		['連合しない設定', {}, { localOnly: true }],
		['見えなくなった', {}, { isHidden: true }],
		['宛先', { visibleUserIds: ['x'] }, { visibleUserIds: ['x', 'y'] }],
		['リアクションの受け付け', {}, { reactionAcceptance: 'likeOnly' }],
		['返信先が消えた', { replyId: 'r', reply: note('r') }, { replyId: 'r', reply: null }],
		['返信先が編集された', { replyId: 'r', reply: note('r') }, { replyId: 'r', reply: note('r', { updatedAt: '2026-12-25T00:00:00.000Z' }) }],
		['リノート元が見えなくなった', { renoteId: 'r', renote: note('r') }, { renoteId: 'r', renote: note('r', { isHidden: true }) }],
	] as [string, Partial<entities.Note>, Partial<entities.Note>][])('%s が違えば作り直す', (_name, held, fresh) => {
		expect(needsRebuild(note('a', held), note('a', fresh))).toBe(true);
		expect(needsRebuild(note('a', fresh), note('a', fresh))).toBe(false);
	});
});
