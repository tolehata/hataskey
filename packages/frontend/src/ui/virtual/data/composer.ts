/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿欄のつなぎ（モック main.js 954〜970 行の postNote・openPost）。virtual.vue から使う。
// - openComposer：焚き火のページ（景色のコマの onFire が 0.5 より上）では、下の入力バー（chrome/VInputBar.vue）を
//   返信・引用の相手で広げる。ほかのページで手前に浮かべる投稿欄は Task 23b（それまでは何もしない）。
//   薄暗さ（dim）は見ない（モックの onFireNow は景色の onFire そのまま）。
// - onPosted：本物の投稿欄が送ったあと（posted に載った投稿）。返信でなく 1F で、自分（$i）の投稿なら mine のカプセルにして火から上げ
//   （ほかの人のカプセルと同じく、見せる字は CW があれば CW だけ。挨拶も見る）、「ノートしました」「{name} さんに返信しました」と知らせる。
//   別のアカウントで送った投稿はカプセルにしない（ほかの人の投稿としてタイムラインから上がる）。知らせはどれも UI V のここだけで出す
//   （入力バーは本物の投稿欄の標準の知らせを止めている）。投稿がない送り（下書きの保存・予約・外のアカウント）は、本物の投稿欄が自分で知らせるので何もしない。

import { detectGreeting } from '../logic/capsules.js';
import { registerActions } from '../inject.js';
import { capsuleTextOf } from './capsule-feed.js';
import type * as Misskey from 'cherrypick-js';
import type { Ref } from 'vue';
import type { VActions } from '../inject.js';
import type { VFloor, VWorld } from '../world-types.js';
import { i18n } from '@/i18n.js';

type Note = Misskey.entities.Note;

/** 入力バーの口のうち、ここで使う分（VInputBar の openNote） */
export type VComposerBar = { openNote(o?: { reply?: Note | null; renote?: Note | null }): void };

/** 送ったあとの知らせ（VInputBar の posted）。note は送った投稿（なければ null）、reply は返信の相手 */
export type VPosted = { note: Note | null; reply: Note | null };

/** 焚き火のページとみなす、いる度合いの下限（これより上。モック main.js の openPost） */
const ON_FIRE = 0.5;

export function useComposer(o: {
	world: Pick<VWorld, 'events' | 'emitCapsule'>;
	actions: VActions;
	floor: Ref<VFloor>;
	/** 自分（$i）の id。これと同じ人の投稿だけを自分のカプセルにする */
	meId: string | null;
	/** 下の入力バー（ログインしていない・まだ描いていないときは null） */
	inputBar: () => VComposerBar | null;
}): { onPosted(p: VPosted): void; dispose(): void } {
	let onFire = 1;
	const offFrame = o.world.events.on('frame', f => { onFire = f.onFire; });
	const unregister = registerActions(o.actions, {
		openComposer(target) {
			if (onFire > ON_FIRE) o.inputBar()?.openNote({ reply: target?.reply ?? null, renote: target?.renote ?? null });
		},
	});

	function onPosted({ note, reply }: VPosted) {
		if (!note) return;
		if (!reply && o.floor.value === 1 && note.userId === o.meId) {
			const text = capsuleTextOf(note);
			if (text) o.world.emitCapsule({ id: note.id, text, mine: true, greeting: detectGreeting(text) });
		}
		o.actions.toast(reply
			? i18n.tsx._hata._uiV.postForm.replied({ name: reply.user.name ?? reply.user.username })
			: i18n.ts._hata._uiV.postForm.posted);
	}

	return {
		onPosted,
		dispose() {
			offFrame();
			unregister();
		},
	};
}
