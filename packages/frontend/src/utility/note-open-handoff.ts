/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 一覧の投稿（MkNote）からその投稿の詳細を開くとき、画面に出ている中身を詳細へ渡す。

import type * as Misskey from 'cherrypick-js';
import type { ReactiveNoteData } from '@/composables/use-note-capture.js';
import { notePage } from '@@/js/note.js';
import { handOffNote } from '@/utility/note-handoff.js';
import { pickUtage } from '@/utility/utage.js';

export type OpenedNote = {
	/** 一覧の投稿。純粋なリノートならその外側 */
	note: Misskey.entities.Note;
	/** 本文を出している投稿 */
	appearNote: Misskey.entities.Note;
	/** 画面の上で進んだリアクション・投票など */
	current: ReactiveNoteData;
};

/** path がその投稿の詳細なら渡す。ほかの行き先なら何もしない */
export function handOffOpenedNote(path: string | null, { note, appearNote, current }: OpenedNote): void {
	const live: Partial<Misskey.entities.Note> = {
		reactions: current.reactions,
		reactionCount: current.reactionCount,
		reactionEmojis: current.reactionEmojis,
		myReaction: current.myReaction,
		...(appearNote.poll ? { poll: { ...appearNote.poll, choices: current.pollChoices } } : {}),
		...pickUtage(current),
	};
	if (path === notePage(appearNote)) handOffNote(appearNote, live);
	// リノートした時刻のリンクは、リノートそのものの詳細へ行く。進んだ値は中の投稿の物
	else if (path === notePage(note) && note.renote?.id === appearNote.id) handOffNote(note, { renote: { ...note.renote, ...live } });
}

/** 投稿の中のリンクが押されたときの行き先。新しいタブや窓で開く押し方なら null */
export function openedLinkPath(ev: MouseEvent): string | null {
	if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey || !(ev.target instanceof Element)) return null;
	return ev.target.closest('a[href]')?.getAttribute('href') ?? null;
}
