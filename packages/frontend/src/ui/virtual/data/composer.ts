/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿欄のつなぎ（モック main.js 954〜983 行の postNote・openPost）。virtual.vue から使う。
// - openComposer：焚き火のページ（景色のコマの onFire が 0.5 より上）では、下の入力バー（chrome/VInputBar.vue）を
//   返信・引用の相手で広げる。ほかのページでは手前に浮かぶ投稿欄（chrome/VPostForm.vue）を開く（開いていれば閉じて開き直す）。
//   薄暗さ（dim）は見ない（モックの onFireNow は景色の onFire そのまま）。
// - 書きかけ：モックは浮かぶ投稿欄の書きかけを logic/post-draft.js（createDraftKeeper）で取っておくが、本物では本物の投稿欄の下書き
//   （miLocalStorage の drafts。相手ごとの鍵で、作ったときに戻し、送れたら消す）に任せ、post-draft.js は使わない（同じ物を 2 か所で持たない）。
//   入力バーと浮かぶ投稿欄は同じ下書きを使うので、浮かぶ投稿欄が外れたら（onFloatingClosed）入力バーに読み直させる。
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

/** 投稿欄を開く相手（返信・引用。どちらもなければふつうのノート） */
export type VComposerTarget = { reply: Note | null; renote: Note | null };

/** 入力バーの口のうち、ここで使う分（VInputBar の openNote・reloadDraft） */
export type VComposerBar = {
	openNote(o?: { reply?: Note | null; renote?: Note | null }): void;
	reloadDraft(t: { reply?: Note | null; renote?: Note | null }): void;
};

/** 浮かぶ投稿欄の口のうち、ここで使う分（VPostForm の open） */
export type VFloatingComposer = { open(o?: { reply?: Note | null; renote?: Note | null }): void };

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
	/** ほかのページの浮かぶ投稿欄（ログインしていない・まだ描いていないときは null） */
	floatingForm: () => VFloatingComposer | null;
}): { onPosted(p: VPosted): void; onFloatingClosed(t: VComposerTarget): void; dispose(): void } {
	let onFire = 1;
	const offFrame = o.world.events.on('frame', f => { onFire = f.onFire; });
	const unregister = registerActions(o.actions, {
		openComposer(target) {
			const t: VComposerTarget = { reply: target?.reply ?? null, renote: target?.renote ?? null };
			if (onFire > ON_FIRE) o.inputBar()?.openNote(t);
			else o.floatingForm()?.open(t);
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

	/** 浮かぶ投稿欄が外れた（送った・閉じた）。同じ相手の下書きを持つ入力バーに、本物の下書きを読み直させる */
	function onFloatingClosed(t: VComposerTarget) {
		o.inputBar()?.reloadDraft(t);
	}

	return {
		onPosted,
		onFloatingClosed,
		dispose() {
			offFrame();
			unregister();
		},
	};
}
