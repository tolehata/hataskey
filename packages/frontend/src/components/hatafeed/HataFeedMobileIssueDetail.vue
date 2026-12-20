<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホのイシューの詳細（キャンバス HataFeedMobile の「イシューの中身」）。
横から滑り込む面の中身。状態とカテゴリ → 題名 → 作成者・担当 → 進捗 → 本文 → いいね → コメント → 下に入力欄（絵文字・画像・プレビュー・送信）。
モデレーターの操作は右上の「…」から。
-->
<template>
<div v-if="loadError" :class="$style.center"><span :class="$style.centerMark"><HataFeedIcon name="lock" :size="24" :stroke="1.8"/></span><b>{{ copy.unavailableTitle }}</b><span>{{ copy.unavailableDescription }}</span></div>
<div v-else-if="!issue" :class="$style.center" role="status">{{ copy.loading }}</div>
<template v-else>
	<div ref="scroller" :class="$style.body" :aria-busy="loading">
		<span :class="$style.chips"><HataFeedStatusPill :status="issue.status" big/><span :class="$style.chip">{{ categoryLabel[issue.category] }}</span><span v-if="issue.pinned" :class="$style.chip"><HataFeedIcon name="pin" :size="12" :stroke="2"/>{{ mDetailCopy.pinned }}</span></span>
		<h3 class="_selectable" :class="$style.title">{{ issue.title }}</h3>
		<span :class="$style.byline">
			<HfAvatar :user="issue.createdBy" :size="24"/>
			<span><b v-if="issue.createdBy"><MkUserName :user="issue.createdBy"/></b> ・ <MkTime :time="issue.createdAt" mode="relative"/></span>
			<span :class="$style.grow"></span>
			<HataFeedIcon name="shield" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="mDetailCopy.assignee"/>
			<span v-if="moderators.length" class="hfl-ell"><MkUserName :user="moderators[0]"/><template v-if="moderators.length > 1">{{ ' ' + mDetailCopyX.moreModerators({ p: moderators.length - 1 }) }}</template></span><span v-else>{{ copy.unassigned }}</span>
		</span>
		<HataFeedSteps :status="issue.status" :class="$style.steps"/>
		<div v-if="issue.description" class="_selectable" :class="$style.text"><Mfm :text="linkifyRefs(issue.description)"/></div>
		<MkMediaList v-if="issue.files?.length" :mediaList="issue.files"/>
		<div v-if="issue.code" :class="$style.code"><div :class="$style.codeHead"><span><HataFeedIcon name="code" :size="15" :stroke="2"/>{{ copy.submittedCode }}</span><button type="button" class="hfl-press" :class="$style.codeCopy" @click="copyText(issue.code, copy.code)"><HataFeedIcon name="copy" :size="13" :stroke="2"/>{{ copy.copy }}</button></div><pre class="_selectable"><code>{{ issue.code }}</code></pre></div>
		<button type="button" class="hfl-press" :class="$style.like" :aria-pressed="issue.isAgreed" :data-on="issue.isAgreed" @click="toggleAgree"><svg width="18" height="18" viewBox="0 0 24 24" :fill="issue.isAgreed ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="HATAFEED_ICONS.heart"/></svg>{{ mDetailCopy.like }}<span :class="$style.number">{{ issue.agreementsCount }}</span></button>

		<div :class="$style.comments">
			<h4>{{ mDetailCopy.comments }}<span :class="$style.count">{{ issue.commentsCount ?? comments.length }}</span></h4>
			<article v-for="comment in comments" :key="comment.id" :ref="el => setCommentRef(comment.id, el as HTMLElement | null)" :class="$style.comment" :data-flash="flashCommentId === comment.id">
				<HfAvatar :user="comment.user" :size="30"/>
				<div :class="$style.commentMain">
					<div :class="$style.commentHead">
						<b><MkUserName :user="comment.user"/></b>
						<span v-if="isModeratorUser(comment.user?.id)" :class="$style.roleStaff">{{ mDetailCopy.moderator }}</span>
						<span v-if="comment.mark === 'important'" :class="$style.roleMark"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path :d="HATAFEED_ICONS.warning"/></svg>{{ mDetailCopy.important }}</span>
						<span v-if="comment.mark === 'question'" :class="$style.roleMark"><HataFeedIcon name="question" :size="11" :stroke="2.4"/>{{ mDetailCopy.question }}</span>
						<MkTime :time="comment.createdAt" mode="relative"/>
						<span :class="$style.grow"></span>
						<button type="button" class="hfl-press" :class="$style.mini" :aria-label="mDetailCopy.commentActions" @click="openCommentMenu(comment, $event)"><HataFeedIcon name="dots" :size="16" :stroke="2.4"/></button>
					</div>
					<button v-if="comment.replyTo" type="button" class="hfl-press" :class="$style.reply" @click="goReply(comment.replyTo.id)"><HataFeedIcon name="replyArrow" :size="12" :stroke="2"/><b><MkUserName :user="comment.replyTo.user"/></b><span class="hfl-ell">{{ comment.replyTo.text }}</span></button>
					<div class="_selectable" :class="$style.commentText"><Mfm :text="linkifyRefs(comment.text)" :author="comment.user"/></div>
					<MkMediaList v-if="comment.files?.length" :mediaList="comment.files"/>
					<div :class="$style.reactions">
						<button v-for="(count, emoji) in comment.reactions" :key="emoji" type="button" class="hfl-press" :class="$style.reaction" :aria-pressed="comment.myReaction === String(emoji)" :data-on="comment.myReaction === String(emoji)" :aria-label="mDetailCopyX.reactionCount({ emoji, count })" @click="react(comment, String(emoji))"><MkReactionIcon :reaction="String(emoji)"/><span :class="$style.number">{{ count }}</span></button>
						<button type="button" class="hfl-press" :class="$style.reactionAdd" :aria-label="mDetailCopy.reaction" @click="openReactionPicker($event, comment)"><HataFeedIcon name="emoji" :size="16" :stroke="1.9"/></button>
						<button type="button" class="hfl-press" :class="$style.replyButton" :aria-label="mDetailCopy.reply" @click="startReply(comment)"><HataFeedIcon name="replyArrow" :size="16" :stroke="2"/></button>
					</div>
				</div>
			</article>
		</div>
	</div>

	<div v-if="issue.closed" :class="$style.closed"><HataFeedIcon name="lock" :size="15" :stroke="2"/>{{ mDetailCopy.closed }}</div>
	<form v-else :class="$style.form" @submit.prevent="send">
		<div :class="$style.composer" :data-focus="focused">
			<div v-if="replyTarget" :class="$style.replyBar"><HataFeedIcon name="replyArrow" :size="13" :stroke="2"/><I18n :src="mDetailCopy.replyingTo" tag="span" :class="$style.grow"><template #user><b><MkUserName :user="replyTarget.user as never"/></b></template></I18n><button type="button" class="hfl-press" :class="$style.mini" :aria-label="mDetailCopy.cancelReply" @click="cancelReply"><HataFeedIcon name="x" :size="14" :stroke="2"/></button></div>
			<div v-if="files.length" :class="$style.files"><span v-for="(file, index) in files" :key="file.id" :class="$style.file"><img v-if="file.thumbnailUrl" :src="file.thumbnailUrl" alt=""><HataFeedIcon v-else name="image" :size="20" :stroke="1.6"/><button type="button" :aria-label="mDetailCopyX.removeImage({ p: index + 1 })" @click="removeFile(file.id)"><HataFeedIcon name="x" :size="12" :stroke="2.6"/></button></span></div>
			<div v-if="preview" class="_selectable" :class="$style.preview" aria-live="polite"><Mfm v-if="draft.trim()" :text="linkifyRefs(draft)"/><span v-else>{{ mDetailCopy.preview }}</span></div>
			<label :class="$style.inputWrap"><span :class="$style.sr">{{ mDetailCopy.writeComment }}</span><textarea ref="textarea" v-model="draft" rows="2" :placeholder="replyTarget ? mDetailCopyX.replyTo({ p: hfPlainName(replyTarget.user) }) : mDetailCopy.writeComment" @focus="focused = true" @blur="focused = false"></textarea></label>
			<div :class="$style.tools">
				<button type="button" class="hfl-press" :class="$style.tool" :aria-label="mDetailCopy.insertEmoji" @click="insertEmoji($event, textarea)"><HataFeedIcon name="smile" :size="21" :stroke="1.9"/></button>
				<button type="button" class="hfl-press" :class="$style.tool" :aria-label="mDetailCopy.attachImage" @click="attachFiles"><HataFeedIcon name="photoPlus" :size="21" :stroke="1.9"/></button>
				<button type="button" class="hfl-press" :class="$style.tool" :aria-label="mDetailCopy.preview" :title="mDetailCopy.preview" :aria-pressed="preview" :data-on="preview" @click="preview = !preview"><HataFeedIcon name="eye" :size="20" :stroke="1.9"/></button>
				<span :class="$style.grow"></span>
				<button type="submit" class="hfl-press" :class="$style.send" :aria-label="mDetailCopy.send" :disabled="!draft.trim() || sending" :data-on="!!draft.trim()"><HataFeedIcon name="up" :size="20" :stroke="2.4"/></button>
			</div>
		</div>
	</form>
</template>
</template>

<script setup lang="ts">
import { nextTick, ref, toRef, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedStatusPill from '@/components/hatafeed/HataFeedStatusPill.vue';
import HataFeedSteps from '@/components/hatafeed/HataFeedSteps.vue';
import HfAvatar from '@/components/HfAvatar.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import { HATAFEED_ICONS } from '@/utility/hatafeed-icons.js';
import { categoryLabel, editableStatusKeys, hfPlainName, priorityLabel, statusLabel } from '@/utility/hatafeed.js';
import { useHataGoesPopupMenu } from '@/utility/hatagoes-popup.js';
import { useGrowingTextarea } from '@/utility/use-growing-textarea.js';
import { useHataFeedIssue } from '@/utility/use-hatafeed-issue.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import I18n from '@/components/global/I18n.vue';
const mDetailCopy = i18n.ts._hata._hatafeed._issueDetailMobile;
const mDetailCopyX = i18n.tsx._hata._hatafeed._issueDetailMobile;

const props = defineProps<{ issueId: string | null; isStaff: boolean }>();
const emit = defineEmits<{ changed: []; deleted: []; admin: [id: string]; number: [number: number | null] }>();

const copy = i18n.ts._hata._hatafeed._issue;
const popupMenu = useHataGoesPopupMenu();
const scroller = useTemplateRef('scroller');
const textarea = useTemplateRef('textarea');
const focused = ref(false);
const preview = ref(false);

const {
	loading, loadError, issue, canManage, canAssign, moderators, comments, draft, files, replyTarget, sending, flashCommentId,
	load, isModeratorUser, linkifyRefs, copyText, copyBody, toggleAgree, attachFiles, removeFile, insertEmoji, send: sendComment, startReply: beginReply, cancelReply,
	openCommentMenu, react, openReactionPicker, changeStatus, changePriority, togglePin, toggleClose, grant, flash,
} = useHataFeedIssue(toRef(props, 'issueId'), { onChanged: () => emit('changed'), onDeleted: () => emit('deleted') });

// コメントの入力欄は、書いた行数に合わせて伸び縮みする（上限は200pxか、この面と見えている画面の高さの4割）
useGrowingTextarea(textarea, draft, {
	scroller,
	limit: () => Math.min(200, (scroller.value?.parentElement?.clientHeight || window.innerHeight) * 0.4, (window.visualViewport?.height ?? window.innerHeight) * 0.4),
});

const commentRefs = new Map<string, HTMLElement>();

function setCommentRef(id: string, el: HTMLElement | null): void { if (el) commentRefs.set(id, el); else commentRefs.delete(id); }

function goReply(id: string): void {
	commentRefs.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
	flash(id);
}

async function startReply(comment: Parameters<typeof beginReply>[0]): Promise<void> {
	beginReply(comment);
	await nextTick();
	textarea.value?.focus();
}

async function send(): Promise<void> {
	await sendComment();
	if (draft.value !== '') return;
	preview.value = false;
	await nextTick();
	scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: 'smooth' });
}

/** 右上の「…」。題名・本文のコピーと、モデレーターの操作（キャンバスのスマホには操作の枠が無いのでここにまとめる） */
function openMenu(event: MouseEvent): void {
	if (!issue.value) return;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- メニューの項目はユニオンが大きい
	const items: any[] = [{ text: copy.copyTitle, icon: 'ti ti-copy', action: () => { void copyText(issue.value?.title, copy.title); } }];
	if (issue.value.description) {
		items.push({ text: copy.copyBody, icon: 'ti ti-copy', action: () => { void copyBody(); } });
	}
	if (canManage.value) {
		items.push(
			{ type: 'divider' },
			{ type: 'parent', text: mDetailCopy.status, icon: 'ti ti-progress', children: editableStatusKeys.map(status => ({ text: statusLabel[status], active: issue.value?.status === status, action: () => { void changeStatus(status); } })) },
			{ type: 'parent', text: mDetailCopy.priority, icon: 'ti ti-flag', children: (['low', 'normal', 'high'] as const).map(key => ({ text: priorityLabel[key], active: (issue.value?.priority ?? 'normal') === key, action: () => { void changePriority(key); } })) },
			{ text: issue.value.pinned ? mDetailCopy.unpin : mDetailCopy.pinned, icon: 'ti ti-pin', action: () => { void togglePin(); } },
			{ text: issue.value.closed ? mDetailCopy.reopen : mDetailCopy.closeIssue, icon: 'ti ti-lock', action: () => { void toggleClose(); } },
		);
	}
	if (canAssign.value && !isModeratorUser($i?.id)) items.push({ text: mDetailCopy.assignMe, icon: 'ti ti-shield-check', action: () => { void grant($i?.id ?? null); } });
	if (props.isStaff) items.push({ type: 'divider' }, { text: mDetailCopy.openAdminScreen, icon: 'ti ti-adjustments', action: () => { if (issue.value) emit('admin', issue.value.id); } });
	popupMenu(items, event.currentTarget as HTMLElement);
}

watch(() => props.issueId, () => {
	preview.value = false;
	scroller.value?.scrollTo({ top: 0 });
});
watch(() => issue.value?.number ?? null, value => emit('number', value), { immediate: true });

defineExpose({ reload: load, openMenu });
</script>

<style module>
.center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; color: var(--hl-muted); font-size: 14px; }

.centerMark { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; padding: 4px 20px 16px; display: flex; flex-direction: column; gap: 14px; }

.body::-webkit-scrollbar { display: none; }

.body > * { flex: none; }

.chips { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border: 1px solid var(--hl-line2); border-radius: 999px; font-size: 12px; color: var(--hl-sub); }

.title { margin: 0; font-size: 20px; font-weight: 700; line-height: 1.45; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.byline { min-width: 0; display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--hl-muted); }

.byline b { color: var(--hl-text); }

.grow { flex: 1; min-width: 0; }

.steps { padding: 12px 4px 10px; border: 1px solid var(--hl-line); background: var(--hl-panel); }

.text { font-size: 15px; line-height: 1.85; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.code { overflow: hidden; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel); }

.codeHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px 6px 12px; font-size: 12px; color: var(--hl-muted); }

.codeHead > span { display: flex; align-items: center; gap: 6px; }

.codeCopy { height: 32px; padding: 0 12px; display: flex; align-items: center; gap: 4px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 12px; cursor: pointer; }

.code > pre { margin: 0; padding: 10px 12px 12px; overflow: auto; font-size: 12px; line-height: 1.6; user-select: text; -webkit-user-select: text; }

.like {
	align-self: flex-start;
	height: 44px;
	padding: 0 18px;
	display: flex;
	align-items: center;
	gap: 7px;
	border: 1px solid var(--hl-accent);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-accent);
	font: inherit;
	font-size: 14px;
	font-weight: 700;
	cursor: pointer;
}

.like[data-on='true'] { background: var(--hl-accent); color: var(--hl-on-accent); }

.number { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.comments { display: flex; flex-direction: column; }

.comments > h4 { margin: 0 0 4px; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; }

.count { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 22px; height: 22px; padding: 0 5px; border: 1.5px solid var(--hl-accent); border-radius: 999px; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 12px; line-height: 1; }

.comment { display: flex; gap: 10px; padding: 12px 0; border-top: 1px solid var(--hl-line); transition: background-color 0.4s; }

.comment[data-flash='true'] { background: var(--hl-accent-soft); }

.commentMain { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }

.commentHead { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; color: var(--hl-muted); }

.commentHead > b { color: var(--hl-text); }

.roleStaff { padding: 0 6px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 10px; font-weight: 700; }

.roleMark { display: inline-flex; align-items: center; gap: 3px; padding: 0 7px; border: 1px solid var(--hl-accent); border-radius: 999px; color: var(--hl-accent); font-size: 10px; font-weight: 700; }

.mini { flex: none; width: 36px; height: 32px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.reply { align-self: flex-start; max-width: 100%; display: flex; align-items: center; gap: 6px; padding: 3px 10px; border: 0; border-radius: 999px; background: var(--hl-panel2); color: var(--hl-muted); font: inherit; font-size: 11px; cursor: pointer; }

.reply > b { color: var(--hl-sub); }

.commentText { font-size: 14px; line-height: 1.8; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.reactions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.reaction { height: 32px; padding: 0 10px 0 7px; display: flex; align-items: center; gap: 4px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-sub); font: inherit; font-size: 13px; cursor: pointer; }

.reaction[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }

.reactionAdd, .replyButton { width: 36px; height: 32px; padding: 0; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.reactionAdd { border: 1px dashed var(--hl-line2); }

.replyButton { border: 0; }

.closed { flex: none; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 16px 14px max(16px, env(safe-area-inset-bottom)); border-top: 1px solid var(--hl-line); font-size: 13px; color: var(--hl-muted); }

.form { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 10px 12px max(16px, env(safe-area-inset-bottom)); border-top: 1px solid var(--hl-line); }

.composer { display: flex; flex-direction: column; border: 1px solid var(--hl-line2); border-radius: 22px; background: var(--hl-panel); transition: border-color 0.25s, box-shadow 0.25s; }

.composer[data-focus='true'] { border-color: var(--hl-accent); box-shadow: 0 0 0 3px var(--hl-accent-soft); }

.replyBar { display: flex; align-items: center; gap: 6px; padding: 6px 6px 0 14px; font-size: 12px; color: var(--hl-muted); }

.replyBar b { color: var(--hl-sub); }

.files { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px 0; }

.file { position: relative; box-sizing: border-box; width: 52px; height: 52px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 12px; background: var(--hl-panel2); color: var(--hl-muted); }

.file > img { width: 100%; height: 100%; border-radius: 11px; object-fit: cover; }

.file > button { position: absolute; top: -6px; right: -6px; width: 24px; height: 24px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: var(--hl-text); color: var(--hl-bg); cursor: pointer; }

.preview { max-height: min(140px, 20vh); overflow-y: auto; scrollbar-width: thin; margin: 10px 12px 0; padding: 8px 12px; border-radius: 12px; background: var(--hl-panel2); font-size: 14px; line-height: 1.7; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.preview > span { color: var(--hl-muted); }

.inputWrap { display: flex; }

.inputWrap > textarea { flex: 1; min-width: 0; box-sizing: border-box; resize: none; overflow-y: hidden; scrollbar-width: thin; scrollbar-color: var(--hl-line2) transparent; transition: height 0.18s cubic-bezier(0.2, 0.75, 0.2, 1); margin-top: 8px; padding: 4px 14px 2px; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 15px; line-height: 1.5; }

.tools { display: flex; align-items: center; padding: 0 6px 6px 4px; }

.tool { height: 44px; min-width: 44px; padding: 0 8px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

.tool[data-on='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.send { width: 40px; height: 40px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: var(--hl-line); color: var(--hl-muted); cursor: pointer; }

.send[data-on='true'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

:is(.like, .mini, .reply, .reaction, .reactionAdd, .replyButton, .tool, .send, .codeCopy):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.composer, .comment, .inputWrap > textarea) { transition: none; }

@media (prefers-reduced-motion: reduce) { .composer, .comment, .inputWrap > textarea { transition: none; } }
</style>
