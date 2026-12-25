/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { entities } from 'cherrypick-js';
import { handOffOpenedNote, openedLinkPath } from './note-open-handoff.js';
import type { ReactiveNoteData } from '@/composables/use-note-capture.js';
import noteSource from '@/components/MkNote.vue?raw';

const mocks = vi.hoisted(() => ({ handOff: vi.fn() }));
vi.mock('@/utility/note-handoff.js', () => ({ handOffNote: mocks.handOff }));

const note = (id: string, extra: Partial<entities.Note> = {}) => ({
	id, text: id, reactions: {}, reactionCount: 0, reactionEmojis: {}, myReaction: null, ...extra,
}) as unknown as entities.Note;
const current = (extra: Partial<ReactiveNoteData> = {}) => ({
	reactions: { '👍': 2 }, reactionCount: 2, reactionEmojis: {}, myReaction: '👍', pollChoices: [], ...extra,
}) as ReactiveNoteData;

beforeEach(() => { mocks.handOff.mockReset(); });

describe('一覧から詳細へ渡す投稿', () => {
	test('本文の投稿を開くときは、画面の上で進んだ値を重ねて渡す', () => {
		const opened = note('a');
		handOffOpenedNote('/notes/a', { note: opened, appearNote: opened, current: current() });
		expect(mocks.handOff).toHaveBeenCalledExactlyOnceWith(opened, expect.objectContaining({ reactions: { '👍': 2 }, reactionCount: 2, myReaction: '👍' }));
		expect(mocks.handOff.mock.calls[0][1]).not.toHaveProperty('poll');
	});

	test('投票は、締め切りなどを残して票だけを新しくする', () => {
		const expiresAt = '2026-12-26T00:00:00.000Z';
		const opened = note('a', { poll: { multiple: false, expiresAt, choices: [{ text: 'x', votes: 0, isVoted: false }] } });
		const pollChoices = [{ text: 'x', votes: 1, isVoted: true }];
		handOffOpenedNote('/notes/a', { note: opened, appearNote: opened, current: current({ pollChoices }) });
		expect(mocks.handOff.mock.calls[0][1].poll).toEqual({ multiple: false, expiresAt, choices: pollChoices });
	});

	test('リノートした時刻から開くと、リノートを渡し、進んだ値は中の投稿に重ねる', () => {
		const inner = note('inner');
		const renote = note('renote', { renoteId: 'inner', renote: inner });
		handOffOpenedNote('/notes/renote', { note: renote, appearNote: inner, current: current() });
		const [handed, live] = mocks.handOff.mock.calls[0];
		expect(handed).toBe(renote);
		expect(Object.keys(live)).toEqual(['renote']);
		expect(live.renote).toMatchObject({ id: 'inner', text: 'inner', reactionCount: 2, myReaction: '👍' });
	});

	test.each([null, '/notes/other', '/@user', '/notes/a/reactions'])('ほかの行き先では渡さない（%s）', path => {
		const opened = note('a');
		handOffOpenedNote(path, { note: opened, appearNote: opened, current: current() });
		expect(mocks.handOff).not.toHaveBeenCalled();
	});
});

describe('押されたリンクの行き先', () => {
	let root: HTMLElement;
	beforeEach(() => {
		root = window.document.createElement('div');
		root.innerHTML = '<a href="/notes/a"><time>now</time></a><button>like</button>';
		window.document.body.append(root);
	});
	afterEach(() => root.remove());

	function click(selector: string, init: MouseEventInit = {}): string | null {
		let path: string | null = 'not clicked';
		root.addEventListener('click', event => {
			path = openedLinkPath(event as MouseEvent);
			event.preventDefault();
		}, { capture: true, once: true });
		root.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
		return path;
	}

	test('リンクの中のどこを押しても行き先を返し、リンクでなければ null', () => {
		expect(click('time')).toBe('/notes/a');
		expect(click('button')).toBeNull();
	});

	test.each([{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true }, { button: 1 }])('新しいタブや窓で開く押し方では渡さない（%o）', init => {
		expect(click('time', init)).toBeNull();
	});
});

describe('MkNote とのつなぎ', () => {
	test('リンクは遷移より先に見て、本文を押して開くときも渡してから進む', () => {
		expect(noteSource).toContain('@click.capture="handOffLink"');
		expect(noteSource.match(/router\.pushByPath\(notePage\(appearNote\)\)/g)).toBeNull();
		expect(noteSource.match(/else openNote\(\);/g)).toHaveLength(2);
		expect(noteSource).toMatch(/function openNote\(\) \{[^}]*handOff\(path\);\s*router\.pushByPath\(path\);/);
	});

	test('見本の投稿と、プラグインが書き換えた投稿は渡さない', () => {
		expect(noteSource).toMatch(/if \(path == null \|\| props\.mock \|\| noteViewInterruptors\.length > 0\) return;/);
	});

	test('描画の省略は、任せてよいと伝えたタイムラインだけで効き、宴とチャームは外す', () => {
		expect(noteSource).toContain("prefer.s.skipNoteRender && utageState === 'none' && (noteSkipRenderSafe || !noteGlassActive) && !noteCharm");
		expect(noteSource).toMatch(/contain-intrinsic-size: auto 0 auto 150px;/);
	});
});
