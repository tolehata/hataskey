/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 以前の表示の言い方（ja/display-options.js）を、新しい設定画面の項目に読み替える。
// 変えるのも答えるのも resolveSetting（setting-defs.ts）に任せるので、確認・取り消し・反映の仕方は設定画面と同じになる

import { displayOptions } from './ja/display-options.js';
import { copy, result } from './core.js';
import type { Intent, Resolution, ResolveContext } from './types.js';

/** key は新しい項目。invert は言い方と項目の向きが逆、choices は項目がオン・オフでなく選択肢のときの、オンとオフに当たる値 */
type Target = { key: string; invert?: true; choices?: readonly [on: unknown, off: unknown] };

const targets: Record<keyof typeof displayOptions, Target> = {
	showCopyVisibilityButtonInNoteFooter: { key: 'btnCopyVis' },
	'postFormVisibilityBorder.enabled': { key: 'borderEnabled' },
	showAvatarDecorations: { key: 'avatarDeco' },
	showReactionsCount: { key: 'reactCount' },
	showReplyButtonInNoteFooter: { key: 'btnReply' },
	showRenoteButtonInNoteFooter: { key: 'btnRenote' },
	showClipButtonInNoteFooter: { key: 'btnClip' },
	showDoReactionButtonInNoteFooter: { key: 'btnReact' },
	showSubNoteFooterButton: { key: 'btnSub' },
	enableInfiniteScroll: { key: 'infinite' },
	showReplyInNotification: { key: 'replyParent' },
	showGapBodyOfTheNote: { key: 'bodyGap' },
	collapseLongNoteContent: { key: 'collapseLong' },
	// 以前はスマートな省略の真偽だけを切り替えた。オフは「すべて」も外す
	collapseRenotes: { key: 'collapseRenote', choices: ['smart', 'none'] },
	collapseReplies: { key: 'collapseReply' },
	enableSeasonalScreenEffect: { key: 'seasonal' },
	enablePullToRefresh: { key: 'pull' },
	showUnreadNotificationsCount: { key: 'unreadCount' },
	// 言い方は「アニメーションを減らす」、項目は動きを見せるかどうか
	animation: { key: 'animation', invert: true },
};

export async function displayOption(d: Intent, ctx: ResolveContext): Promise<Resolution> {
	if (d.key == null || !Object.hasOwn(targets, d.key)) return result(copy.unsupported);
	const target = targets[d.key as keyof typeof targets];
	const { resolveSetting } = await import('./setting-defs.js');
	const on = d.on == null ? undefined : target.invert ? !d.on : d.on;
	const intent: Intent = { kind: 'setting', key: target.key, list: d.list };
	if (on == null || target.choices == null) return resolveSetting({ ...intent, on }, ctx);
	// 選択肢の項目は、値の名前で渡す（resolveSetting は選択肢の名前で受ける）
	const { settingDefs } = await import('@/settings/catalog.js');
	const value = on ? target.choices[0] : target.choices[1];
	const label = settingDefs.get(target.key)?.options?.find(option => option.value === value)?.label;
	return resolveSetting(label == null ? intent : { ...intent, value: label }, ctx);
}
