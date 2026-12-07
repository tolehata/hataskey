/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿のカード・プロフィールのカード・人の小さなカードが話す本物の API と本物の画面（設計 6.6 の「投稿のカード」「プロフィールのカード」の行）。
// モックの作り物（toast だけの「（モック）」）の代わりに、本物の API・本物のリアクションの選び板・本物のリノートの選び・本物の通報のダイアログを使う。
// リアクションの選び板は、板の中の本物の画面と同じく、暗い既定のテーマの値とガラスの層をかけて出す（設計 6.5.5 の色の土台・6.6）。
// 選び板は本物と同じく静的に読み込む（iOS の PWA で、押したあとに読み込むと開かないことがある。utility/reaction-picker.ts の注）。

import * as Misskey from 'cherrypick-js';
import { url } from '@@/js/config.js';
import { defineComponent, h, shallowRef } from 'vue';
import { darkBaseVars, glassSkinClass } from '../glass/index.js';
import type { Component } from 'vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { reactionPicker } from '@/utility/reaction-picker.js';
import { updateMutedUserState } from '@/utility/muted-users.js';
import { prefer } from '@/preferences.js';

type Note = Misskey.entities.Note;
type UserLite = Misskey.entities.UserLite;
type UserDetailed = Misskey.entities.UserDetailed;

/** 本物の投稿の道筋（臨時のページで開く） */
export function notePath(noteId: string): string {
	return `/notes/${noteId}`;
}

/** 本物のプロフィールの道筋（/@ユーザー名。ほかのサーバーの人は @ホスト付き） */
export function userPath(user: Pick<UserLite, 'username' | 'host'>): string {
	return `/@${Misskey.acct.toString(user)}`;
}

/** 投稿を読む */
export async function fetchNote(noteId: string): Promise<Note> {
	return await misskeyApi('notes/show', { noteId });
}

/** 人を読む（フォローの間柄・フォローリクエストも付いてくる） */
export async function fetchUser(userId: string): Promise<UserDetailed> {
	return await misskeyApi('users/show', { userId }) as UserDetailed;
}

/**
 * 自分のリアクションを付け替える（本物の MkNote の toggleReaction と同じ順）。from があれば外し（notes/reactions/delete）、
 * to があれば付ける（notes/reactions/create）。付けたリアクション（サーバーが整えた字）を返し、to が null なら null
 */
export async function setReaction(noteId: string, from: string | null, to: string | null): Promise<string | null> {
	if (from != null) await misskeyApi('notes/reactions/delete', { noteId });
	if (to == null) return null;
	const created = await misskeyApi('notes/reactions/create', { noteId, reaction: to });
	return created.reaction;
}

/**
 * ガラスの層をかけて出す popup（os.popup と同じ形）。中身を、暗い既定のテーマの値（--MI_THEME-*）とガラスの層（v-glass-skin）を持つ
 * display: contents の入れ物で包む（HataGoes の useHataGoesPopup と同じ包み方。props・events はそのまま中身へ渡す）
 */
export const glassPopup: typeof os.popup = (component, props, events = {}) => {
	const inner = component as Component;
	const wrapped = defineComponent({
		name: 'VGlassPopup',
		inheritAttrs: false,
		setup(_, { attrs }) {
			const vars = darkBaseVars();
			return () => h('div', { class: glassSkinClass, style: { display: 'contents', ...vars } }, h(inner, attrs));
		},
	});
	return os.popup(wrapped, props as never, events as never);
};

/** 本物のリアクションの選び板を、そのボタンの所にガラスの層をかけて開く */
export function showReactionPicker(anchor: HTMLElement, note: Note, onChosen: (reaction: string) => void, onClosed?: () => void): void {
	reactionPicker.show(anchor, note, onChosen, onClosed, glassPopup);
}

/** 本物のリノートの選び（MkNote の renote と同じく getRenoteMenu を、そのボタンから popupMenu で出す） */
export async function openRenoteMenu(note: Note, anchor: HTMLElement): Promise<void> {
	const { getRenoteMenu } = await import('@/utility/get-note-menu.js');
	const { menu } = await getRenoteMenu({ note, renoteButton: shallowRef(anchor) });
	await os.popupMenu(menu, anchor);
}

/** 本物の通報のダイアログを開く */
async function openAbuseReport(user: UserLite, initialComment?: string): Promise<void> {
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkAbuseReportWindow.vue').then(x => x.default), {
		user,
		...(initialComment != null ? { initialComment } : {}),
	}, {
		closed: () => dispose(),
	});
}

/** 投稿を通報する（本物の get-note-menu.ts の getAbuseNoteMenu と同じ書き出しを添える） */
export async function reportNote(note: Note): Promise<void> {
	const localUrl = `${url}/notes/${note.id}`;
	const username = '@' + note.user.username;
	const host = note.user.host ? '@' + note.user.host : '';
	let noteInfo = '';
	if (note.url ?? note.uri != null) noteInfo = `Note: ${note.url ?? note.uri}\n`;
	noteInfo += `Local Note: ${localUrl}\n`;
	await openAbuseReport(note.user, `${noteInfo}User: ${username + host}\n-----\n`);
}

/** 人を通報する（人のカードは id と名前しか持たないので、users/show で読んでから開く） */
export async function reportUser(userId: string): Promise<void> {
	await openAbuseReport(await fetchUser(userId));
}

/** フォローする（返信も見るかは、本物の MkFollowButton と同じく既定の設定） */
export async function followUser(userId: string): Promise<void> {
	await misskeyApi('following/create', { userId, withReplies: prefer.s.defaultFollowWithReplies });
}

export async function acceptFollowRequest(userId: string): Promise<void> {
	await misskeyApi('following/requests/accept', { userId });
}

export async function rejectFollowRequest(userId: string): Promise<void> {
	await misskeyApi('following/requests/reject', { userId });
}

/**
 * ミュートする・解く（mute/create は期限なし。モックの人のカードは期間を選ばない）。済んだら共有のミュートの控え（utility/muted-users.ts）を直す。
 * 控えは反応する値なので、景色の椅子（usePresence の others）・火のカプセルもそれに合わせて作り直る
 */
export async function setMuted(userId: string, on: boolean): Promise<void> {
	try {
		if (on) await misskeyApi('mute/create', { userId, expiresAt: null });
		else await misskeyApi('mute/delete', { userId });
	} catch (err) {
		// 本物の get-user-menu.ts と同じく、サーバー管理者は本物の文で知らせる
		const e = err as { id?: string; code?: string } | null;
		if (e?.code === 'CANNOT_MUTE_ADMINISTRATOR' || e?.id === '9c1f6b3e-a4d2-4f3e-b1c8-2a2b3c4d5e6f') throw new Error(i18n.ts.cannotBlockOrMuteAdministrator);
		throw err;
	}
	updateMutedUserState(userId, on);
}

/** 本物の投稿の住所をクリップボードに書く（知らせは呼んだ側が UI V の知らせで出す） */
export async function copyNoteLink(noteId: string): Promise<void> {
	await window.navigator.clipboard.writeText(`${url}/notes/${noteId}`);
}

/** 断られた・失敗したことを、本物の画面と同じく本物のダイアログで出す */
export function showError(err: unknown): void {
	const message = (err as { message?: string } | null)?.message;
	void os.alert({ type: 'error', text: message ?? String(err) });
}
