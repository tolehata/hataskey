/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HataConcrntCopyError, HataConcrntCopyService } from '@/core/HataConcrntCopyService.js';
import type { MiHataConcrntCopy } from '@/models/HataConcrntCopy.js';
import type { MiNote } from '@/models/Note.js';

const CCID = 'con1' + 'a'.repeat(38);
const KEY1 = `cckv://${CCID}/concrnt.world/profiles/cc-profile/posts/0123456789abcdefghjkmnpqrs`;
const KEY2 = `cckv://${CCID}/concrnt.world/profiles/cc-profile/posts/0123456789abcdefghjkmnpqrt`;

function note(id: string, patch: Partial<MiNote> = {}): MiNote {
	return { id, userId: 'alice', visibility: 'public', localOnly: false, cw: null, channelId: null, ...patch } as MiNote;
}

// FindOperator（Not・IsNull）だけを読める、最小の where の判定
function matches(row: object, where: object): boolean {
	return Object.entries(where).every(([key, expected]) => {
		const actual = (row as Record<string, unknown>)[key];
		if (expected && typeof expected === 'object' && '_type' in expected) {
			const op = expected as { _type: string; _value: unknown };
			if (op._type === 'isNull') return actual === null;
			if (op._type === 'not') return !matches({ [key]: actual }, { [key]: op._value });
			if (op._type === 'in') return (op._value as unknown[]).includes(actual);
			if (op._type === 'moreThan') return String(actual) > String(op._value);
		}
		return actual === expected;
	});
}

function fixture() {
	const notes = new Map([note('n1'), note('n2', { visibility: 'home' }), note('n3', { localOnly: true }), note('n4', { cw: '注意' }), note('n5', { channelId: 'ch' }), note('n6', { userId: 'bob' }), note('n7', { deleteAt: new Date('2026-12-15T00:00:00Z') })].map(n => [n.id, n]));
	const rows = new Map<string, MiHataConcrntCopy>();
	const select = (where: object | object[]) => [...rows.values()].filter(row => Array.isArray(where) ? where.some(w => matches(row, w)) : matches(row, where));
	const copies = {
		findOneBy: vi.fn(async (where: object) => structuredClone(select(where)[0] ?? null)),
		find: vi.fn(async ({ where, take }: { where: object | object[]; take?: number }) => select(where).sort((a, b) => a.id.localeCompare(b.id)).slice(0, take ?? Infinity).map(r => structuredClone(r))),
		insert: vi.fn(async (row: MiHataConcrntCopy) => { rows.set(row.id, structuredClone(row)); }),
		update: vi.fn(async (where: object, patch: Partial<MiHataConcrntCopy>) => { const found = select(where); for (const row of found) rows.set(row.id, { ...row, ...patch }); return { affected: found.length }; }),
		delete: vi.fn(async (where: object) => { for (const row of select(where)) rows.delete(row.id); }),
	};
	const notesRepository = { findOneBy: vi.fn(async ({ id }: { id: string }) => notes.get(id) ?? null) };
	let serial = 0;
	const idService = { gen: vi.fn(() => `copy${++serial}`) };
	const service = new HataConcrntCopyService(copies as never, notesRepository as never, idService as never);
	return { service, rows, copies };
}

const input = (noteId: string, messageUri = KEY1) => ({ noteId, ccid: CCID, domain: 'example.test', profile: 'cc-profile', messageUri, mediaUris: [] as string[] });
const reasonOf = async (promise: Promise<unknown>) => { try { await promise; } catch (e) { return e instanceof HataConcrntCopyError ? e.reason : 'other'; } return null; };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-14T00:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });

test('create は自分のノートだけ受け付ける', async () => {
	const f = fixture();
	expect(await reasonOf(f.service.create('alice', input('n6')))).toBe('noSuchNote');
	expect(await reasonOf(f.service.create('alice', input('missing')))).toBe('noSuchNote');
	const row = await f.service.create('alice', { ...input('n1'), mediaUris: ['cc://a'] });
	expect(row).toMatchObject({ userId: 'alice', noteId: 'n1', state: 'sent', noteDeletedAt: null, mediaUris: ['cc://a'] });
});

test('create は公開・連合あり・CW なし・チャンネルなし・削除の予約なしのノートだけ', async () => {
	const f = fixture();
	for (const id of ['n2', 'n3', 'n4', 'n5', 'n7']) expect(await reasonOf(f.service.create('alice', input(id)))).toBe('notCrosspostable');
	expect(f.rows.size).toBe(0);
});

test('create は同じ messageUri なら今の行を返し、違えば conflict', async () => {
	const f = fixture();
	const first = await f.service.create('alice', input('n1'));
	const second = await f.service.create('alice', input('n1'));
	expect(second.id).toBe(first.id);
	expect(f.rows.size).toBe(1);
	expect(await reasonOf(f.service.create('alice', input('n1', KEY2)))).toBe('conflict');
});

test('create は、その ccid とプロフィールの投稿の鍵だけを受け付ける（偽の行で、つないだ端末にほかの記録を消させない）', async () => {
	const f = fixture();
	const other = 'con1' + 'b'.repeat(38);
	for (const messageUri of [
		`cckv://${CCID}/concrnt.world/profiles/cc-profile`,
		`cckv://${CCID}/concrnt.world/profiles/cc-profile/lists/x`,
		`cckv://${CCID}/concrnt.world/profiles/main/posts/0123456789abcdefghjkmnpqrs`,
		`cckv://${other}/concrnt.world/profiles/cc-profile/posts/0123456789abcdefghjkmnpqrs`,
		`cckv://${CCID}/concrnt.world/emojipacks/x`,
		`${KEY1}/x`,
		'cckv://con1/cc/message/1',
	]) expect(await reasonOf(f.service.create('alice', input('n1', messageUri))), messageUri).toBe('invalidMessageUri');
	expect(f.rows.size).toBe(0);
	await expect(f.service.create('alice', input('n1'))).resolves.toMatchObject({ messageUri: KEY1 });
});

test('show は自分の行だけ返す', async () => {
	const f = fixture();
	await f.service.create('alice', input('n1'));
	expect(await f.service.show('alice', 'n1')).toMatchObject({ noteId: 'n1' });
	expect(await f.service.show('bob', 'n1')).toBeNull();
	expect(await f.service.show('alice', 'n9')).toBeNull();
});

test('setState は状態と updatedAt を変え、行が無ければ noSuchCopy', async () => {
	const f = fixture();
	const first = await f.service.create('alice', input('n1'));
	vi.setSystemTime(new Date('2026-12-14T01:00:00Z'));
	const requested = await f.service.setState('alice', 'n1', 'delete-requested');
	expect(requested.state).toBe('delete-requested');
	expect(requested.updatedAt.getTime()).toBeGreaterThan(first.updatedAt.getTime());
	expect((await f.service.setState('alice', 'n1', 'kept')).state).toBe('kept');
	expect(await reasonOf(f.service.setState('alice', 'n9', 'kept'))).toBe('noSuchCopy');
	expect(await reasonOf(f.service.setState('bob', 'n1', 'kept'))).toBe('noSuchCopy');
});

test('pending は条件ごとに自分の行だけ返す', async () => {
	const f = fixture();
	const add = (id: string, userId: string, state: MiHataConcrntCopy['state'], noteDeletedAt: Date | null) => f.rows.set(id, { id, userId, noteId: id, ccid: CCID, domain: 'd', profile: 'p', messageUri: 'cc://x', mediaUris: [], state, noteDeletedAt, createdAt: new Date(0), updatedAt: new Date(0) } as MiHataConcrntCopy);
	add('a1', 'alice', 'delete-requested', null);
	add('a2', 'alice', 'sent', new Date(1));
	add('a3', 'alice', 'sent', null);
	add('a4', 'alice', 'kept', new Date(1));
	add('b1', 'bob', 'delete-requested', null);
	add('b2', 'bob', 'sent', new Date(1));
	const ids = async (include: ('delete-requested' | 'note-deleted' | 'kept')[], limit = 10) => (await f.service.pending('alice', include, limit)).map(r => r.id);
	expect(await ids(['delete-requested'])).toEqual(['a1']);
	expect(await ids(['note-deleted'])).toEqual(['a2']);
	expect(await ids(['kept'])).toEqual(['a4']);
	expect(await ids(['delete-requested', 'note-deleted'])).toEqual(['a1', 'a2']);
	expect(await ids(['delete-requested', 'note-deleted'], 1)).toEqual(['a1', 'a2']);
	expect(await ids([])).toEqual([]);
});

test('pending は種類ごとに取るので、ノートが消えた行がいくらあっても削除待ちが埋もれない。sinceId で続きを読める', async () => {
	const f = fixture();
	const add = (id: string, state: MiHataConcrntCopy['state'], noteDeletedAt: Date | null) => f.rows.set(id, { id, userId: 'alice', noteId: id, ccid: CCID, domain: 'd', profile: 'p', messageUri: 'cc://x', mediaUris: [], state, noteDeletedAt, createdAt: new Date(0), updatedAt: new Date(0) } as MiHataConcrntCopy);
	// 古い「ノートが消えた」行が 150 件たまり、そのあとに削除待ちが 3 件
	for (let i = 0; i < 150; i++) add(`a${String(i).padStart(3, '0')}`, 'sent', new Date(1));
	for (const id of ['b001', 'b002', 'b003']) add(id, 'delete-requested', null);
	add('c001', 'kept', null);
	const rows = await f.service.pending('alice', ['note-deleted', 'delete-requested', 'kept'], 100);
	// 削除待ち・ノートが消えた・保持の順に、種類ごとに 100 件まで
	expect(rows.filter(r => r.state === 'delete-requested').map(r => r.id)).toEqual(['b001', 'b002', 'b003']);
	expect(rows.slice(0, 3).map(r => r.id)).toEqual(['b001', 'b002', 'b003']);
	expect(rows.filter(r => r.state === 'sent')).toHaveLength(100);
	expect(rows.at(-1)!.id).toBe('c001');
	// 1 つの種類を sinceId で続けて読む
	expect((await f.service.pending('alice', ['delete-requested'], 2)).map(r => r.id)).toEqual(['b001', 'b002']);
	expect((await f.service.pending('alice', ['delete-requested'], 2, 'b002')).map(r => r.id)).toEqual(['b003']);
	expect((await f.service.pending('alice', ['note-deleted'], 100, 'a099')).map(r => r.id)).toHaveLength(50);
});

test('remove は自分の行だけ消す', async () => {
	const f = fixture();
	const row = await f.service.create('alice', input('n1'));
	await f.service.remove('bob', row.id);
	expect(f.rows.size).toBe(1);
	await f.service.remove('alice', row.id);
	expect(f.rows.size).toBe(0);
});

test('markNoteDeleted は sent の行にだけ印を付ける', async () => {
	const f = fixture();
	await f.service.create('alice', input('n1'));
	f.rows.set('x', { ...[...f.rows.values()][0], id: 'x', noteId: 'nx', state: 'delete-requested' });
	await f.service.markNoteDeleted('nx', 'alice');
	expect(f.rows.get('x')!.noteDeletedAt).toBeNull();
	await f.service.markNoteDeleted('n1', 'bob');
	expect([...f.rows.values()].find(r => r.noteId === 'n1')!.noteDeletedAt).toBeNull();
	await f.service.markNoteDeleted('n1', 'alice');
	expect([...f.rows.values()].find(r => r.noteId === 'n1')!.noteDeletedAt).toEqual(new Date('2026-12-14T00:00:00Z'));
	await expect(f.service.markNoteDeleted('none', 'alice')).resolves.toBeUndefined();
});

test('markNotesDeleted は、まとめて消したノートの sent の行にだけ印を付ける', async () => {
	const f = fixture();
	const base = { userId: 'alice', ccid: CCID, domain: 'd', profile: 'p', messageUri: 'cc://x', mediaUris: [], noteDeletedAt: null, createdAt: new Date(0), updatedAt: new Date(0) };
	f.rows.set('c1', { ...base, id: 'c1', noteId: 'm1', state: 'sent' } as MiHataConcrntCopy);
	f.rows.set('c2', { ...base, id: 'c2', noteId: 'm2', state: 'delete-requested' } as MiHataConcrntCopy);
	f.rows.set('c3', { ...base, id: 'c3', noteId: 'm3', state: 'sent' } as MiHataConcrntCopy);
	f.rows.set('c4', { ...base, id: 'c4', noteId: 'm1', userId: 'bob', state: 'sent' } as MiHataConcrntCopy);
	await f.service.markNotesDeleted(['m1', 'm2'], 'alice');
	const now = new Date('2026-12-14T00:00:00Z');
	expect(f.rows.get('c1')).toMatchObject({ noteDeletedAt: now, updatedAt: now });
	expect(f.rows.get('c2')!.noteDeletedAt).toBeNull();
	expect(f.rows.get('c3')!.noteDeletedAt).toBeNull();
	expect(f.rows.get('c4')!.noteDeletedAt).toBeNull();
	f.copies.update.mockClear();
	await f.service.markNotesDeleted([], 'alice');
	expect(f.copies.update).not.toHaveBeenCalled();
});
