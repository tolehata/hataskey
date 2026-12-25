/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 一覧で押した投稿を、投稿の詳細（pages/note.vue）へ渡す。詳細はこれを先に出し、裏で notes/show を取り直して合わせる。
// 置くのはメモリの中の直前の 1 件だけで、使ったら捨てる。

import type * as Misskey from 'cherrypick-js';
import { globalEvents } from '@/events.js';
import { deepClone } from '@/utility/clone.js';
import { mutedUsersRevision } from '@/utility/muted-users.js';

/** 新しいタブで開いたときなど、使われずに残った控えを後で出さないための期限 */
const MAX_AGE_MS = 30 * 1000;

let handedOff: { note: Misskey.entities.Note; at: number; mutedRevision: number } | null = null;
let watching = false;

function discard(): void {
	handedOff = null;
}

function onNoteDeleted(noteId: string): void {
	const note = handedOff?.note;
	if (note != null && [note.id, note.renoteId, note.replyId].includes(noteId)) discard();
}

/** 詳細を開く直前に呼ぶ。live には、画面上で進んだ値（リアクション・投票など）を渡す */
export function handOffNote(note: Misskey.entities.Note, live?: Partial<Misskey.entities.Note>): void {
	if (!watching) {
		watching = true;
		globalEvents.on('noteDeleted', onNoteDeleted);
		globalEvents.on('userBlockingChanged', discard);
	}
	handedOff = { note: deepClone({ ...note, ...live }), at: Date.now(), mutedRevision: mutedUsersRevision.value };
}

/** その投稿の控えがあれば渡す。渡すのは 1 回だけ */
export function takeHandedOffNote(noteId: string): Misskey.entities.Note | null {
	const held = handedOff;
	if (held == null) return null;
	// 期限切れと、渡したあとでミュートが変わった物は使わない
	if (Date.now() - held.at > MAX_AGE_MS || held.mutedRevision !== mutedUsersRevision.value) {
		discard();
		return null;
	}
	if (held.note.id !== noteId) return null;
	discard();
	return held.note;
}

/** emitRefreshedNotes（use-note-capture.ts）では合わせられない項目。差があれば、詳細を作り直す */
const FIXED_KEYS = ['userId', 'visibility', 'localOnly', 'isHidden', 'replyId', 'renoteId', 'channelId', 'reactionAcceptance', 'deletedAt', 'deleteAt'] as const;

function differs(held: Misskey.entities.Note | null | undefined, fresh: Misskey.entities.Note | null | undefined): boolean {
	if (held == null || fresh == null) return (held == null) !== (fresh == null);
	// 省略・null・false は同じ意味
	return held.id !== fresh.id || FIXED_KEYS.some(key => (held[key] || null) !== (fresh[key] || null));
}

/** 控えを出したまま合わせられるか、作り直しが要るか */
export function needsRebuild(held: Misskey.entities.Note, fresh: Misskey.entities.Note): boolean {
	return differs(held, fresh) || differs(held.reply, fresh.reply) || differs(held.renote, fresh.renote)
		// 返信先の編集も、emitRefreshedNotes では届かない
		|| (held.reply?.updatedAt ?? null) !== (fresh.reply?.updatedAt ?? null)
		|| [...held.visibleUserIds ?? []].sort().join() !== [...fresh.visibleUserIds ?? []].sort().join();
}
