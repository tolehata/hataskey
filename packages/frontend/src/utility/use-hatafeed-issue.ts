/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed のイシューの詳細の中身（読み込み・コメント・リアクション・いいね・モデレーターの操作）。
// 前の HataFeedIssue.vue（2026-11-25 に撤去）の処理をそのまま移した（API も文言も同じ）。PC の詳細（HataFeedLookIssueDetail）とスマホの詳細（HataFeedMobileIssueDetail）が使う。
// 選ぶイシューが変わったら読み直し、先に頼んだ古い返事は捨てる。

import { ref, watch } from 'vue';
import { url } from '@@/js/config.js';
import type { Ref } from 'vue';
import type { HataFeedEditableStatus, HataFeedPriority } from '@/utility/hatafeed.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { useHataGoesDialogs } from '@/utility/hatagoes-dialogs.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';
import { useHataGoesEmojiPickers } from '@/utility/hatagoes-emoji-pickers.js';
import { useHataGoesPopupMenu } from '@/utility/hatagoes-popup.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
const issueDataCopy = i18n.ts._hata._hatafeed._issueData;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- HataFeed のイシュー・コメントは SDK の型が無い（今の画面と同じ扱い）
export type HataFeedIssueDetail = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 同上
export type HataFeedIssueComment = any;

export function useHataFeedIssue(issueId: Readonly<Ref<string | null>>, options: { onChanged: () => void; onDeleted: () => void }) {
	const popupMenu = useHataGoesPopupMenu();
	const dialogs = useHataGoesDialogs();
	const { selectUser, selectDriveFiles } = useHataGoesPickers();
	const { showReactionPicker, showEmojiPicker } = useHataGoesEmojiPickers();
	const copy = i18n.ts._hata._hatafeed._issue;
	const copyx = i18n.tsx._hata._hatafeed._issue;

	const loading = ref(false);
	const loadError = ref(false);
	const issue = ref<HataFeedIssueDetail>(null);
	const canManage = ref(false);
	const canAssign = ref(false);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 担当・参加者は packed user
	const moderators = ref<any[]>([]);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 同上
	const participants = ref<any[]>([]);
	const comments = ref<HataFeedIssueComment[]>([]);
	const draft = ref('');
	const files = ref<{ id: string; name: string; thumbnailUrl?: string | null; url: string }[]>([]);
	const replyTarget = ref<{ id: string; user: { name?: string | null; username: string }; text: string } | null>(null);
	const sending = ref(false);
	const flashCommentId = ref<string | null>(null);
	let generation = 0;

	async function load(): Promise<void> {
		const id = issueId.value;
		const request = ++generation;
		loadError.value = false;
		if (id == null) { issue.value = null; comments.value = []; loading.value = false; return; }
		loading.value = true;
		try {
			const [shown, list] = await Promise.all([
				misskeyApi('hata/feedback/issues/show', { issueId: id }),
				misskeyApi('hata/feedback/comments', { issueId: id, limit: 100 }),
			]);
			if (request !== generation) return;
			issue.value = shown.issue;
			canManage.value = shown.canManage;
			canAssign.value = (shown as { canAssign?: boolean }).canAssign === true;
			moderators.value = shown.moderators ?? [];
			participants.value = shown.participants ?? [];
			comments.value = list as HataFeedIssueComment[];
		} catch {
			// 閲覧権限が無い(セキュリティ対応など)・削除済み等。空白にせず案内を出す
			if (request === generation) { issue.value = null; comments.value = []; loadError.value = true; }
		} finally {
			if (request === generation) loading.value = false;
		}
	}

	function isModeratorUser(userId: string | undefined): boolean {
		return userId != null && moderators.value.some(user => user.id === userId);
	}

	/** 「#番号」を該当イシューへのリンク(MFM)にする。数字だけなので安全 */
	function linkifyRefs(text: string): string {
		return text.replace(/#(\d+)/gu, `[#$1](${url}/hatafeed/n/$1)`);
	}

	async function copyText(text: string | null | undefined, label: string): Promise<void> {
		if (!text) { dialogs.alert({ type: 'warning', text: copyx.emptyCannotCopy({ label }) }); return; }
		try {
			await navigator.clipboard.writeText(text);
			hataFeedNotify(copyx.copied({ label }));
		} catch (error) {
			console.error(error);
			hataFeedNotify(i18n.ts.somethingHappened);
		}
	}

	function copyBody(): Promise<void> {
		return copyText(issue.value?.description, copy.body);
	}

	function copyTitleAndBody(label: string): Promise<void> {
		const title = issue.value?.title ?? '';
		const body = issue.value?.description ?? '';
		return copyText(title && body ? `${title}\n\n${body}` : (title || body), label);
	}

	function copyComment(comment: HataFeedIssueComment): Promise<void> {
		return copyText(comment.text ?? '', copy.comment);
	}

	async function toggleAgree(): Promise<void> {
		if (!issue.value) return;
		const result = await misskeyApi('hata/feedback/agree', { issueId: issue.value.id });
		issue.value.isAgreed = result.isAgreed;
		issue.value.agreementsCount += result.isAgreed ? 1 : -1;
		options.onChanged();
	}

	async function attachFiles(): Promise<void> {
		const chosen = await selectDriveFiles({ multiple: true }).catch(() => []);
		for (const file of chosen) if (!files.value.some(item => item.id === file.id)) files.value.push(file);
	}

	function removeFile(id: string): void { files.value = files.value.filter(file => file.id !== id); }

	function insertEmoji(event: MouseEvent, textarea: HTMLTextAreaElement | null): void {
		const target = event.currentTarget as HTMLElement | null;
		if (!target) return;
		let start = textarea?.selectionStart ?? draft.value.length;
		let end = textarea?.selectionEnd ?? draft.value.length;
		showEmojiPicker(target, (emoji: string) => {
			draft.value = draft.value.substring(0, start) + emoji + draft.value.substring(end);
			start += emoji.length;
			end = start;
		}, () => {});
	}

	async function send(): Promise<void> {
		if (sending.value || !draft.value.trim() || !issue.value) return;
		sending.value = true;
		const target = issue.value;
		try {
			const comment = await misskeyApi('hata/feedback/comments/create', { issueId: target.id, text: draft.value.trim(), fileIds: files.value.map(file => file.id), replyToId: replyTarget.value?.id ?? null });
			if (issue.value?.id !== target.id) return;
			comments.value.push(comment);
			target.commentsCount = (target.commentsCount ?? comments.value.length - 1) + 1;
			draft.value = '';
			files.value = [];
			replyTarget.value = null;
			if ($i && !participants.value.some(user => user.id === $i!.id)) participants.value.push($i);
			options.onChanged();
		} finally {
			sending.value = false;
		}
	}

	function canManageComment(comment: HataFeedIssueComment): boolean {
		return canManage.value || ($i != null && comment.user?.id === $i.id);
	}

	function startReply(comment: HataFeedIssueComment): void { replyTarget.value = { id: comment.id, user: comment.user, text: comment.text }; }

	function cancelReply(): void { replyTarget.value = null; }

	async function setMark(comment: HataFeedIssueComment, mark: 'important' | 'question' | null): Promise<void> {
		const updated = await misskeyApi('hata/feedback/comments/mark', { commentId: comment.id, mark });
		comment.mark = updated.mark;
	}

	async function removeComment(comment: HataFeedIssueComment): Promise<void> {
		const { canceled } = await dialogs.confirm({ type: 'warning', text: copy.deleteCommentConfirm });
		if (canceled) return;
		await os.apiWithDialog('hata/feedback/comments/delete', { commentId: comment.id });
		comments.value = comments.value.filter(item => item.id !== comment.id);
		if (issue.value && typeof issue.value.commentsCount === 'number') issue.value.commentsCount = Math.max(0, issue.value.commentsCount - 1);
		options.onChanged();
	}

	function openCommentMenu(comment: HataFeedIssueComment, event: MouseEvent): void {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any -- メニューの項目はユニオンが大きい
		const items: any[] = [
			{ text: copy.reply, icon: 'ti ti-arrow-back-up', action: () => startReply(comment) },
			{ text: copy.copyContent, icon: 'ti ti-copy', action: () => { void copyComment(comment); } },
		];
		if (canManageComment(comment)) {
			items.push({ type: 'divider' });
			items.push(comment.mark === 'important'
				? { text: copy.removeImportantMark, icon: 'ti ti-alert-triangle', action: () => setMark(comment, null) }
				: { text: copy.markImportant, icon: 'ti ti-alert-triangle-filled', action: () => setMark(comment, 'important') });
			// 「質問」は起票者へモデレーターからの質問として届くので、付けられるのはイシューを管理できる人だけ。外すのは本人にもできる
			if (comment.mark === 'question') items.push({ text: copy.removeQuestionMark, icon: 'ti ti-help-circle', action: () => setMark(comment, null) });
			else if (canManage.value) items.push({ text: copy.markQuestion, icon: 'ti ti-help-circle-filled', action: () => setMark(comment, 'question') });
			items.push({ type: 'divider' });
			items.push({ text: copy.delete, icon: 'ti ti-trash', danger: true, action: () => removeComment(comment) });
		}
		popupMenu(items, event.currentTarget as HTMLElement);
	}

	async function react(comment: HataFeedIssueComment, emoji: string): Promise<void> {
		const result = await misskeyApi('hata/feedback/comments/react', { commentId: comment.id, reaction: emoji });
		if (!result.reacted) {
			comment.reactions[emoji] = (comment.reactions[emoji] ?? 1) - 1;
			if (comment.reactions[emoji] <= 0) delete comment.reactions[emoji];
			comment.myReaction = null;
		} else {
			if (comment.myReaction && comment.myReaction !== emoji) {
				comment.reactions[comment.myReaction] = (comment.reactions[comment.myReaction] ?? 1) - 1;
				if (comment.reactions[comment.myReaction] <= 0) delete comment.reactions[comment.myReaction];
			}
			comment.reactions[emoji] = (comment.reactions[emoji] ?? 0) + 1;
			comment.myReaction = emoji;
		}
	}

	function openReactionPicker(event: MouseEvent, comment: HataFeedIssueComment): void {
		showReactionPicker(event.currentTarget as HTMLElement, null, reaction => { void react(comment, reaction); });
	}

	async function update(patch: Record<string, unknown>): Promise<void> {
		if (!issue.value) return;
		await os.apiWithDialog('hata/feedback/issues/update', { issueId: issue.value.id, ...patch } as never);
		Object.assign(issue.value, patch);
		options.onChanged();
	}

	function changeStatus(status: HataFeedEditableStatus): Promise<void> { return update({ status }); }

	function changePriority(priority: HataFeedPriority): Promise<void> { return update({ priority }); }

	function togglePin(): Promise<void> { return issue.value ? update({ pinned: !issue.value.pinned }) : Promise.resolve(); }

	async function toggleClose(): Promise<void> {
		if (!issue.value) return;
		const next = !issue.value.closed;
		await os.apiWithDialog('hata/feedback/issues/close', { issueId: issue.value.id, close: next });
		issue.value.closed = next;
		options.onChanged();
	}

	/** 担当にする（権限の付与。管理者と、プロジェクトの設定で許されたモデレーター） */
	async function grant(userId: string | null): Promise<void> {
		if (!issue.value) return;
		const id = userId ?? (await selectUser({ includeSelf: true }).catch(() => null))?.id;
		if (!id) return;
		await misskeyApi('hata/feedback/moderators/grant', { issueId: issue.value.id, userId: id });
		hataFeedNotify(issueDataCopy.saved);
		await load();
		options.onChanged();
	}

	async function remove(): Promise<void> {
		if (!issue.value) return;
		const { canceled } = await dialogs.confirm({ type: 'warning', text: copy.deleteIssueConfirm });
		if (canceled) return;
		await misskeyApi('hata/feedback/issues/delete', { issueId: issue.value.id });
		hataFeedNotify(issueDataCopy.saved);
		options.onDeleted();
	}

	function flash(id: string): void {
		flashCommentId.value = id;
		window.setTimeout(() => { if (flashCommentId.value === id) flashCommentId.value = null; }, 1500);
	}

	watch(issueId, () => {
		draft.value = '';
		files.value = [];
		replyTarget.value = null;
		void load();
	}, { immediate: true });

	return {
		loading, loadError, issue, canManage, canAssign, moderators, participants, comments, draft, files, replyTarget, sending, flashCommentId,
		load, isModeratorUser, linkifyRefs, copyText, copyBody, copyTitleAndBody, toggleAgree, attachFiles, removeFile, insertEmoji, send, startReply, cancelReply,
		openCommentMenu, react, openReactionPicker, changeStatus, changePriority, togglePin, toggleClose, grant, remove, flash,
	};
}
