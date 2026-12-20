<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのイシューの詳細（キャンバス HataFeedPC の右の列）。
番号・状態・カテゴリ → 題名・作成者・担当 → 進捗（受付→対応予定→対応中→解決）→ 本文 → いいね・参加者 → モデレーターの操作 → コメント。
下は1つの枠に 入力・絵文字・画像・プレビュー・送信。コメントは MFM・画像・返信・リアクション・重要と質問の印。
-->
<template>
<section class="hatafeed-look-scope" :class="$style.detail" :aria-label="detailCopy.issueDetails" :aria-busy="loading" :tabindex="backable ? -1 : undefined">
	<div v-if="backable && (issueId == null || loadError || !issue)" :class="$style.top"><button type="button" class="hfl-press" :class="[$style.ghost, $style.back]" :aria-label="detailCopy.backList" :title="detailCopy.backList" @click="emit('back')"><HataFeedIcon name="chevronLeft" :size="20" :stroke="2.2"/></button></div>
	<div v-if="issueId == null" :class="$style.center">{{ detailCopy.chooseHint }}</div>
	<div v-else-if="loadError" :class="$style.center"><span :class="$style.centerMark"><HataFeedIcon name="lock" :size="24" :stroke="1.8"/></span><b>{{ copy.unavailableTitle }}</b><span>{{ copy.unavailableDescription }}</span></div>
	<div v-else-if="!issue" :class="$style.center">{{ copy.loading }}</div>
	<template v-else>
		<div :class="$style.top">
			<button v-if="backable" type="button" class="hfl-press" :class="[$style.ghost, $style.back]" :aria-label="detailCopy.backList" :title="detailCopy.backList" @click="emit('back')"><HataFeedIcon name="chevronLeft" :size="20" :stroke="2.2"/></button>
			<span :class="$style.topNo">#{{ issue.number }}</span>
			<HataFeedStatusPill :status="issue.status" big/>
			<span :class="$style.chip">{{ categoryLabel[issue.category] }}</span>
			<span v-if="issue.pinned" :class="$style.chip"><HataFeedIcon name="pin" :size="12" :stroke="2"/>{{ detailCopy.pinned }}</span>
			<span :class="$style.spring"></span>
			<button type="button" class="hfl-press" :class="$style.ghost" aria-haspopup="menu" :aria-label="copy.copy" :title="copy.copy" @click="openCopyMenu"><HataFeedIcon name="copy" :size="18"/></button>
			<button v-if="!fullPage" type="button" class="hfl-press" :class="$style.ghost" :aria-label="detailCopy.showFullScreen" :title="detailCopy.showFullScreen" @click="emit('fullscreen', issue.id)"><HataFeedIcon name="expand" :size="18"/></button>
		</div>

		<div ref="scroller" class="hfl-scroll" :class="$style.body">
			<h3 class="_selectable" :class="$style.title">{{ issue.title }}</h3>
			<div :class="$style.byline">
				<HfAvatar :user="issue.createdBy" :size="24"/>
				<span><b v-if="issue.createdBy"><MkUserName :user="issue.createdBy"/></b> ・ <MkTime :time="issue.createdAt" mode="relative"/></span>
				<span :class="$style.spring"></span>
				<HataFeedIcon name="shield" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="detailCopy.assignee"/>
				<span v-if="moderators.length"><MkUserName :user="moderators[0]"/><template v-if="moderators.length > 1">{{ ' ' + detailCopyX.moreModerators({ p: moderators.length - 1 }) }}</template></span><span v-else>{{ copy.unassigned }}</span>
			</div>

			<HataFeedSteps :status="issue.status"/>

			<div v-if="issue.description" class="_selectable" :class="$style.text"><Mfm :text="linkifyRefs(issue.description)"/></div>
			<MkMediaList v-if="issue.files?.length" :mediaList="issue.files"/>
			<div v-if="issue.code" :class="$style.code">
				<div :class="$style.codeHead"><span><HataFeedIcon name="code" :size="15" :stroke="2"/>{{ copy.submittedCode }}</span><button type="button" class="hfl-press" :class="$style.codeCopy" @click="copyText(issue.code, copy.code)"><HataFeedIcon name="copy" :size="13" :stroke="2"/>{{ copy.copy }}</button></div>
				<pre class="_selectable"><code>{{ issue.code }}</code></pre>
			</div>

			<div :class="$style.likeRow">
				<button type="button" class="hfl-press" :class="$style.like" :aria-pressed="issue.isAgreed" :data-on="issue.isAgreed" @click="toggleAgree"><svg width="17" height="17" viewBox="0 0 24 24" :fill="issue.isAgreed ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="HATAFEED_ICONS.heart"/></svg>{{ detailCopy.like }}<span :class="$style.number">{{ issue.agreementsCount }}</span></button>
				<span v-if="participants.length" :class="$style.faces" role="img" :aria-label="detailCopyX.participants({ participantsCount: participants.length })"><span v-for="user in participants.slice(0, 6)" :key="user.id" :class="$style.face"><HfAvatar :user="user" :size="24"/></span><span v-if="participants.length > 6" :class="$style.faceMore">+{{ participants.length - 6 }}</span></span>
			</div>

			<div v-if="canManage || isStaff" :class="$style.staff">
				<HataFeedIcon name="shieldPlain" :size="15" :stroke="2" role="img" aria-hidden="false" :aria-label="detailCopy.moderatorActions"/>
				<label><span :class="$style.sr">{{ detailCopy.status }}</span><select :value="issue.status" :disabled="!canManage" @change="changeStatus(($event.target as HTMLSelectElement).value as never)"><option v-if="!editableStatusKeys.includes(issue.status)" :value="issue.status">{{ statusLabel[issue.status] }}</option><option v-for="status in editableStatusKeys" :key="status" :value="status">{{ statusLabel[status] }}</option></select></label>
				<label><span :class="$style.sr">{{ detailCopy.priority }}</span><select :value="issue.priority ?? 'normal'" :disabled="!canManage" @change="changePriority(($event.target as HTMLSelectElement).value as never)"><option v-for="(label, key) in priorityLabel" :key="key" :value="key">{{ detailCopyX.priorityLabel({ label }) }}</option></select></label>
				<span :class="$style.staffButtons">
					<button v-if="canAssign" type="button" class="hfl-press" :class="$style.staffButton" :aria-label="detailCopy.assignMe" :title="detailCopy.assignMe" :disabled="isModeratorUser(me?.id)" @click="grant(me?.id ?? null)"><HataFeedIcon name="shield" :size="15" :stroke="2"/></button>
					<button v-if="canManage" type="button" class="hfl-press" :class="$style.staffButton" :aria-label="issue.pinned ? detailCopy.unpin : detailCopy.pinned" :title="issue.pinned ? detailCopy.unpin : detailCopy.pinned" :aria-pressed="issue.pinned" @click="togglePin"><HataFeedIcon name="pin" :size="15" :stroke="2"/></button>
					<button v-if="canManage" type="button" class="hfl-press" :class="$style.staffButton" :aria-label="issue.closed ? detailCopy.reopen : detailCopy.closeIssue" :title="issue.closed ? detailCopy.reopen : detailCopy.closeIssue" :aria-pressed="issue.closed" @click="toggleClose"><HataFeedIcon name="lock" :size="15" :stroke="2"/></button>
					<button v-if="isStaff" type="button" class="hfl-press" :class="$style.staffButton" :aria-label="detailCopy.openAdminScreen" :title="detailCopy.openAdminScreen" @click="emit('admin', issue.id)"><HataFeedIcon name="adjust" :size="15" :stroke="2"/></button>
				</span>
			</div>

			<div :class="$style.comments">
				<h4>{{ detailCopy.comments }}<span :class="$style.count">{{ issue.commentsCount ?? comments.length }}</span></h4>
				<article v-for="comment in comments" :key="comment.id" :ref="el => setCommentRef(comment.id, el as HTMLElement | null)" :class="$style.comment" :data-important="comment.mark === 'important'" :data-flash="flashCommentId === comment.id">
					<HfAvatar :user="comment.user" :size="30"/>
					<div :class="$style.commentMain">
						<div :class="$style.commentHead">
							<b><MkUserName :user="comment.user"/></b>
							<span v-if="isModeratorUser(comment.user?.id)" :class="$style.roleStaff">{{ detailCopy.moderator }}</span>
							<span v-if="comment.mark === 'important'" :class="$style.roleMark"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path :d="HATAFEED_ICONS.warning"/></svg>{{ detailCopy.important }}</span>
							<span v-if="comment.mark === 'question'" :class="$style.roleMark"><HataFeedIcon name="question" :size="11" :stroke="2.4"/>{{ detailCopy.question }}</span>
							<MkTime :time="comment.createdAt" mode="relative"/>
							<span :class="$style.spring"></span>
							<button type="button" class="hfl-press" :class="$style.mini" :aria-label="detailCopy.commentActions" @click="openCommentMenu(comment, $event)"><HataFeedIcon name="dots" :size="16" :stroke="2.4"/></button>
						</div>
						<button v-if="comment.replyTo" type="button" class="hfl-press" :class="$style.reply" @click="goReply(comment.replyTo.id)"><HataFeedIcon name="replyArrow" :size="12" :stroke="2"/><b><MkUserName :user="comment.replyTo.user"/></b><span class="hfl-ell">{{ comment.replyTo.text }}</span></button>
						<div class="_selectable" :class="$style.commentText"><Mfm :text="linkifyRefs(comment.text)" :author="comment.user"/></div>
						<MkMediaList v-if="comment.files?.length" :mediaList="comment.files"/>
						<div :class="$style.reactions">
							<button v-for="(count, emoji) in comment.reactions" :key="emoji" type="button" class="hfl-press" :class="$style.reaction" :aria-pressed="comment.myReaction === String(emoji)" :data-on="comment.myReaction === String(emoji)" :aria-label="detailCopyX.reactionCount({ emoji, count })" @click="react(comment, String(emoji))"><MkReactionIcon :reaction="String(emoji)"/><span :class="$style.number">{{ count }}</span></button>
							<button type="button" class="hfl-press" :class="$style.reactionAdd" :aria-label="detailCopy.reaction" @click="openReactionPicker($event, comment)"><HataFeedIcon name="emoji" :size="15" :stroke="1.9"/></button>
							<button type="button" class="hfl-press" :class="$style.replyButton" @click="startReply(comment)"><HataFeedIcon name="replyArrow" :size="13" :stroke="2"/>{{ detailCopy.reply }}</button>
						</div>
					</div>
				</article>
			</div>
		</div>

		<div v-if="issue.closed" :class="$style.closed"><HataFeedIcon name="lock" :size="15" :stroke="2"/>{{ detailCopy.closed }}</div>
		<form v-else :class="$style.form" @submit.prevent="send">
			<div :class="$style.composer" :data-focus="focused">
				<div v-if="replyTarget" :class="$style.replyBar"><HataFeedIcon name="replyArrow" :size="13" :stroke="2"/><I18n :src="detailCopy.replyingTo" tag="span" :class="$style.replyTo"><template #user><b><MkUserName :user="replyTarget.user as never"/></b></template></I18n><button type="button" class="hfl-press" :class="$style.mini" :aria-label="detailCopy.cancelReply" @click="cancelReply"><HataFeedIcon name="x" :size="14" :stroke="2"/></button></div>
				<div v-if="files.length" :class="$style.files"><span v-for="(file, index) in files" :key="file.id" :class="$style.file"><img v-if="file.thumbnailUrl" :src="file.thumbnailUrl" alt=""><HataFeedIcon v-else name="image" :size="20" :stroke="1.6"/><button type="button" :aria-label="detailCopyX.removeImage({ p: index + 1 })" @click="removeFile(file.id)"><HataFeedIcon name="x" :size="12" :stroke="2.6"/></button></span></div>
				<div v-if="preview" class="_selectable" :class="$style.preview" aria-live="polite"><Mfm v-if="draft.trim()" :text="linkifyRefs(draft)"/><span v-else>{{ detailCopy.preview }}</span></div>
				<label :class="$style.inputWrap"><span :class="$style.sr">{{ detailCopy.writeComment }}</span><textarea ref="textarea" v-model="draft" rows="2" :placeholder="replyTarget ? detailCopyX.replyTo({ p: hfPlainName(replyTarget.user) }) : detailCopy.writeComment" @focus="focused = true" @blur="focused = false" @keydown="onKeydown"></textarea></label>
				<div :class="$style.tools">
					<button type="button" class="hfl-press" :class="$style.tool" :aria-label="detailCopy.insertEmoji" :title="detailCopy.insertEmoji" @click="insertEmoji($event, textarea)"><HataFeedIcon name="smile" :size="19" :stroke="1.9"/></button>
					<button type="button" class="hfl-press" :class="$style.tool" :aria-label="detailCopy.attachImage" :title="detailCopy.attachImage" @click="attachFiles"><HataFeedIcon name="photoPlus" :size="19" :stroke="1.9"/></button>
					<button type="button" class="hfl-press" :class="$style.tool" :aria-label="detailCopy.preview" :title="detailCopy.preview" :aria-pressed="preview" :data-on="preview" @click="preview = !preview"><HataFeedIcon name="eye" :size="19" :stroke="1.9"/></button>
					<span :class="$style.spring"></span>
					<button type="submit" class="hfl-press" :class="$style.send" :aria-label="detailCopy.send" :disabled="!draft.trim() || sending" :data-on="!!draft.trim()"><HataFeedIcon name="up" :size="18" :stroke="2.4"/></button>
				</div>
			</div>
		</form>
	</template>
</section>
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
const detailCopy = i18n.ts._hata._hatafeed._issueDetail;
const detailCopyX = i18n.tsx._hata._hatafeed._issueDetail;

const props = withDefaults(defineProps<{
	issueId: string | null;
	isStaff: boolean;
	/** 1つの画面として開いているとき（全画面の詳細・デッキ UI の窓） */
	fullPage?: boolean;
	/** ← で一覧へ戻れるとき */
	backable?: boolean;
}>(), { fullPage: false, backable: false });

const emit = defineEmits<{
	changed: [];
	deleted: [];
	back: [];
	fullscreen: [id: string];
	admin: [id: string];
}>();

const me = $i;
const copy = i18n.ts._hata._hatafeed._issue;
const popupMenu = useHataGoesPopupMenu();
const scroller = useTemplateRef('scroller');
const textarea = useTemplateRef('textarea');
const focused = ref(false);
const preview = ref(false);

const {
	loading, loadError, issue, canManage, canAssign, moderators, participants, comments, draft, files, replyTarget, sending, flashCommentId,
	load, isModeratorUser, linkifyRefs, copyText, copyBody, copyTitleAndBody, toggleAgree, attachFiles, removeFile, insertEmoji, send: sendComment, startReply: beginReply, cancelReply,
	openCommentMenu, react, openReactionPicker, changeStatus, changePriority, togglePin, toggleClose, grant, flash,
} = useHataFeedIssue(toRef(props, 'issueId'), { onChanged: () => emit('changed'), onDeleted: () => emit('deleted') });

// コメントの入力欄は、書いた行数に合わせて伸び縮みする（上限は240pxか、この面と見えている画面の高さの4割）
useGrowingTextarea(textarea, draft, {
	scroller,
	limit: () => Math.min(240, (scroller.value?.parentElement?.clientHeight || window.innerHeight) * 0.4, (window.visualViewport?.height ?? window.innerHeight) * 0.4),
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

function onKeydown(event: KeyboardEvent): void {
	if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
	event.preventDefault();
	void send();
}

/** 右上のコピーボタンのメニュー。題名・本文のそれぞれ、または両方をコピーする */
function openCopyMenu(event: MouseEvent): void {
	if (!issue.value) return;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- メニューの項目はユニオンが大きい
	const items: any[] = [{ text: detailCopy.copyTitle, icon: 'ti ti-copy', action: () => { void copyText(issue.value?.title, copy.title); } }];
	if (issue.value.description) {
		items.push(
			{ text: copy.copyBody, icon: 'ti ti-copy', action: () => { void copyBody(); } },
			{ text: detailCopy.copyTitleAndBody, icon: 'ti ti-copy', action: () => { void copyTitleAndBody(detailCopy.titleAndBody); } },
		);
	}
	popupMenu(items, event.currentTarget as HTMLElement);
}

watch(() => props.issueId, () => {
	preview.value = false;
	scroller.value?.scrollTo({ top: 0 });
});

defineExpose({ reload: load });
</script>

<style module>
.detail {
	position: relative;
	box-sizing: border-box;
	min-height: 0;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	border: 1px solid var(--hl-line);
	border-radius: 22px;
	background: var(--hl-panel);
	color: var(--hl-text);
}

.center {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 24px;
	text-align: center;
	color: var(--hl-muted);
	font-size: 13px;
}

.centerMark {
	width: 44px;
	height: 44px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
}

.top {
	flex: none;
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 12px 12px 10px 18px;
	border-bottom: 1px solid var(--hl-line);
}

.topNo { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 16px; color: var(--hl-muted); }

.chip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 2px 9px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	font-size: 12px;
	color: var(--hl-sub);
}

.spring { flex: 1; }

.back { margin-left: -8px; }

.ghost {
	flex: none;
	width: 36px;
	height: 36px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	cursor: pointer;
}

.body {
	flex: 1;
	min-height: 0;
	padding: 14px 18px 12px;
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.body > * { flex: none; }

.title { margin: 0; font-size: 19px; font-weight: 700; line-height: 1.45; user-select: text; -webkit-user-select: text; }

.byline {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 12px;
	color: var(--hl-muted);
}

.byline b { color: var(--hl-text); }

.text { font-size: 14px; line-height: 1.8; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.code {
	overflow: hidden;
	border: 1px solid var(--hl-line);
	border-radius: 14px;
	background: var(--hl-panel2);
}

.codeHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 6px 8px 6px 12px;
	font-size: 12px;
	color: var(--hl-muted);
}

.codeHead > span { display: flex; align-items: center; gap: 6px; }

.codeCopy {
	display: flex;
	align-items: center;
	gap: 4px;
	height: 28px;
	padding: 0 10px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 12px;
	cursor: pointer;
}

.code > pre { margin: 0; padding: 10px 12px 12px; overflow: auto; font-size: 12px; line-height: 1.6; user-select: text; -webkit-user-select: text; }

.likeRow { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

.like {
	height: 40px;
	padding: 0 16px 0 13px;
	display: flex;
	align-items: center;
	gap: 7px;
	border: 1px solid var(--hl-accent);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-accent);
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;
	transition: background-color 0.3s, color 0.3s, transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.25s;
}

.like[data-on='true'] { background: var(--hl-accent); color: var(--hl-on-accent); }

.number { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.faces { display: flex; }

.face { display: flex; border-radius: 999px; box-shadow: 0 0 0 2px var(--hl-panel); }

.face + .face, .faceMore { margin-left: -6px; }

.faceMore {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 24px;
	height: 24px;
	padding: 0 5px;
	border-radius: 999px;
	background: var(--hl-panel2);
	box-shadow: 0 0 0 2px var(--hl-panel);
	color: var(--hl-sub);
	font-size: 11px;
}

.staff {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
	padding: 8px 10px;
	border: 1px dashed var(--hl-line2);
	border-radius: 14px;
	color: var(--hl-muted);
}

.staff > label { flex: 1 1 auto; min-width: 0; max-width: 150px; }

.staffButtons { margin-left: auto; display: flex; gap: 6px; }

.staff select {
	width: 100%;
	height: 32px;
	padding: 0 6px;
	border: 1px solid var(--hl-line2);
	border-radius: 10px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	font-size: 12px;
}

.staffButton {
	width: 32px;
	height: 32px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line2);
	border-radius: 10px;
	background: transparent;
	color: var(--hl-text);
	cursor: pointer;
}

.staffButton[aria-pressed='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }

.staffButton:disabled { opacity: 0.45; cursor: default; }

.comments { display: flex; flex-direction: column; }

.comments > h4 { margin: 0 0 4px; display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; }

.count {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 22px;
	height: 22px;
	padding: 0 5px;
	border: 1.5px solid var(--hl-accent);
	border-radius: 999px;
	color: var(--hl-text);
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 12px;
	line-height: 1;
}

.comment {
	display: flex;
	gap: 10px;
	padding: 12px 0;
	border-top: 1px solid var(--hl-line);
	transition: background-color 0.4s;
}

.comment[data-flash='true'] { background: var(--hl-accent-soft); }

.commentMain { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }

.commentHead { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; color: var(--hl-muted); }

.commentHead > b { color: var(--hl-text); }

.roleStaff { padding: 0 6px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 10px; font-weight: 700; }

.roleMark { display: inline-flex; align-items: center; gap: 3px; padding: 0 7px; border: 1px solid var(--hl-accent); border-radius: 999px; color: var(--hl-accent); font-size: 10px; font-weight: 700; }

.mini {
	flex: none;
	width: 28px;
	height: 28px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	cursor: pointer;
}

.reply {
	align-self: flex-start;
	max-width: 100%;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 3px 10px;
	border: 0;
	border-radius: 999px;
	background: var(--hl-panel2);
	color: var(--hl-muted);
	font: inherit;
	font-size: 11px;
	cursor: pointer;
}

.reply > b { color: var(--hl-sub); }

.commentText { font-size: 13px; line-height: 1.8; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.reactions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.reaction {
	height: 28px;
	padding: 0 9px 0 6px;
	display: flex;
	align-items: center;
	gap: 4px;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	font: inherit;
	font-size: 12px;
	cursor: pointer;
}

.reaction[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }

.reactionAdd {
	width: 30px;
	height: 28px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px dashed var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	cursor: pointer;
}

.replyButton {
	height: 28px;
	padding: 0 8px;
	display: flex;
	align-items: center;
	gap: 4px;
	border: 0;
	background: transparent;
	color: var(--hl-muted);
	font: inherit;
	font-size: 12px;
	cursor: pointer;
}

.closed {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	padding: 14px;
	border-top: 1px solid var(--hl-line);
	font-size: 13px;
	color: var(--hl-muted);
}

.form { position: relative; flex: none; padding: 10px 14px 14px; border-top: 1px solid var(--hl-line); }

.composer {
	display: flex;
	flex-direction: column;
	border: 1px solid var(--hl-line2);
	border-radius: 20px;
	background: var(--hl-panel2);
	transition: border-color 0.25s, box-shadow 0.25s;
}

.composer[data-focus='true'] { border-color: var(--hl-accent); box-shadow: 0 0 0 3px var(--hl-accent-soft); }

.replyBar { display: flex; align-items: center; gap: 6px; padding: 8px 8px 0 14px; font-size: 12px; color: var(--hl-muted); }

.replyTo { flex: 1; min-width: 0; }

.replyTo > b { color: var(--hl-sub); }

.replyBar .mini { width: 26px; height: 26px; }

.files { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px 0; }

.file {
	position: relative;
	box-sizing: border-box;
	width: 52px;
	height: 52px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line);
	border-radius: 12px;
	background: var(--hl-panel);
	color: var(--hl-muted);
}

.file > img { width: 100%; height: 100%; border-radius: 11px; object-fit: cover; }

.file > button {
	position: absolute;
	top: -6px;
	right: -6px;
	width: 22px;
	height: 22px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: var(--hl-text);
	color: var(--hl-bg);
	cursor: pointer;
}

.preview { max-height: min(180px, 24vh); overflow-y: auto; scrollbar-width: thin; margin: 10px 12px 0; padding: 8px 12px; border-radius: 12px; background: var(--hl-panel); font-size: 13px; line-height: 1.8; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.preview > span { color: var(--hl-muted); }

.inputWrap { display: flex; }

.inputWrap > textarea {
	flex: 1;
	min-width: 0;
	box-sizing: border-box;
	resize: none;
	overflow-y: hidden;
	scrollbar-width: thin;
	scrollbar-color: var(--hl-line2) transparent;
	transition: height 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
	/* 中でスクロールするとき、文字が上の枠の線に当たって切れないように、上の余白は外に置く */
	margin-top: 8px;
	padding: 4px 14px;
	border: 0;
	outline: none;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
	line-height: 1.6;
}

.tools { display: flex; align-items: center; gap: 2px; padding: 0 6px 6px; }

.tool {
	height: 34px;
	min-width: 34px;
	padding: 0 8px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	cursor: pointer;
}

.tool[data-on='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.send {
	width: 36px;
	height: 36px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: var(--hl-line);
	color: var(--hl-muted);
	cursor: pointer;
	transition: background-color 0.25s, color 0.25s, transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.25s;
}

.send[data-on='true'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.send:disabled { cursor: default; }

.sr {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip: rect(0 0 0 0);
}

:is(.ghost, .like, .staffButton, .staff select, .mini, .reply, .reaction, .reactionAdd, .replyButton, .tool, .send, .codeCopy):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.like, .composer, .send, .comment, .inputWrap > textarea) { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.like, .composer, .send, .comment, .inputWrap > textarea { transition: none; }
}
</style>
