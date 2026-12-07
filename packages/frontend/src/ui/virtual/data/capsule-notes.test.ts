/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼるカプセルの本物の投稿の控え（data/capsule-notes.ts）。
// 景色のカプセル（VCapsuleView）は id・字・mine しか持たないので、広げたカードの顔・名前・本文・リアクションはここから引く。
// 入れるのは createCapsuleFeed の onCapsule と data/composer.ts の onPosted（それぞれのつなぎは virtual.test.ts・composer.test.ts）。
import { describe, expect, test } from 'vitest';
import { computed } from 'vue';
import { CAPSULE_NOTES_MAX, createCapsuleNotes } from './capsule-notes.js';
import type * as Misskey from 'cherrypick-js';

type Note = Misskey.entities.Note;
const note = (id: string, o: Partial<Note> = {}) => ({ id, text: `text of ${id}`, ...o }) as unknown as Note;

describe('控え（id → Note）', () => {
	test('入れた投稿を id で引ける。ないものは null', () => {
		const notes = createCapsuleNotes();
		const a = note('a');
		notes.put(a);
		expect(notes.get('a')).toBe(a);
		expect(notes.get('b')).toBeNull();
		expect(notes.size).toBe(1);
	});

	test('同じ id を入れ直すと差し替える（数は増えない）', () => {
		const notes = createCapsuleNotes();
		notes.put(note('a'));
		const a2 = note('a', { text: 'changed' });
		notes.put(a2);
		expect(notes.get('a')).toBe(a2);
		expect(notes.size).toBe(1);
	});

	test('上限は 200 件。あふれたら古いものから捨てる', () => {
		expect(CAPSULE_NOTES_MAX).toBe(200);
		const notes = createCapsuleNotes();
		for (let i = 0; i < 205; i++) notes.put(note(`n${i}`));
		expect(notes.size).toBe(200);
		for (let i = 0; i < 5; i++) expect(notes.get(`n${i}`)).toBeNull();
		expect(notes.get('n5')).not.toBeNull();
		expect(notes.get('n204')).not.toBeNull();
	});

	test('入れ直して差し替えたものは古い順の並びを変えない（あふれたら、やはり先に捨てる）', () => {
		const notes = createCapsuleNotes(3);
		notes.put(note('a'));
		notes.put(note('b'));
		notes.put(note('c'));
		notes.put(note('a', { text: 'again' }));
		notes.put(note('d'));
		expect(notes.get('a')).toBeNull();
		expect(['b', 'c', 'd'].map(id => notes.get(id)?.id)).toEqual(['b', 'c', 'd']);
	});

	test('あふれても、いま出ているカプセルの投稿は捨てない（次に古いものを捨てる）', () => {
		const notes = createCapsuleNotes(3);
		notes.put(note('a'));
		notes.put(note('b'));
		notes.put(note('c'));
		notes.sync(['a']);
		notes.put(note('d'));
		expect(notes.get('a')).not.toBeNull();
		expect(notes.get('b')).toBeNull();
		expect(notes.size).toBe(3);
	});
});

describe('capsulesChanged との突き合わせ（sync）', () => {
	test('出ていた id が一覧から消えたら、控えからも消す', () => {
		const notes = createCapsuleNotes();
		for (const id of ['a', 'b', 'c']) notes.put(note(id));
		notes.sync(['a', 'b']);
		notes.sync(['b']);
		expect(notes.get('a')).toBeNull();
		expect(notes.get('b')).not.toBeNull();
	});

	test('まだ出ていない（景色の待ちの列にいる）投稿は消さない', () => {
		const notes = createCapsuleNotes();
		for (const id of ['a', 'b', 'c']) notes.put(note(id));
		notes.sync(['a']);
		notes.sync([]);
		expect(notes.get('a')).toBeNull();
		expect(notes.get('b')).not.toBeNull();
		expect(notes.get('c')).not.toBeNull();
	});

	test('引く値は反応する（あとから入れた・消したら、読み直される）', () => {
		const notes = createCapsuleNotes();
		const text = computed(() => notes.get('a')?.text ?? null);
		expect(text.value).toBeNull();
		notes.put(note('a'));
		expect(text.value).toBe('text of a');
		notes.sync(['a']);
		notes.sync([]);
		expect(text.value).toBeNull();
	});
});
