<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed のイシューの管理の本文（キャンバス HataFeedIssueAdminPC / Mobile の真ん中の列）。
状態・カテゴリ・固定 → 番号と題名 → 作成者・いいね・コメント数 → 本文 → 最近のコメント（右に 重要・質問 の印）。
-->
<template>
<div v-if="admin.detailError" :class="$style.center"><span :class="$style.centerMark"><HataFeedIcon name="lock" :size="24" :stroke="1.8"/></span><b>{{ copy.unavailableTitle }}</b><span>{{ copy.unavailableDescription }}</span></div>
<div v-else-if="!admin.issue" :class="$style.center">{{ admin.detailLoading ? copy.loading : bodyCopy.chooseIssueSeeIts }}</div>
<article v-else :class="$style.body" :data-phone="phone || undefined">
	<div :class="$style.head">
		<div :class="$style.chips">
			<HataFeedStatusPill :status="shownStatus"/>
			<span :class="$style.category"><HataFeedIcon :name="HATAFEED_CATEGORY_ICON[admin.issue.category as HataFeedCategory]" :size="13" :stroke="2"/>{{ categoryLabel[admin.issue.category] }}</span>
			<span v-if="admin.issue.pinned && !phone" :class="$style.pinned"><HataFeedIcon name="pin" :size="13" :stroke="2"/>{{ bodyCopy.pinned }}</span>
			<template v-if="!phone">
				<span :class="$style.spring"></span>
				<button type="button" class="hfl-press" :class="$style.open" :aria-label="bodyCopyX.openNumber({ number: admin.issue.number })" :title="bodyCopy.openIssueScreen" @click="emit('openIssue', admin.issue.id)"><HataFeedIcon name="external" :size="16" :stroke="2"/></button>
			</template>
		</div>
		<h2 class="_selectable" :class="$style.title"><template v-if="!phone"><span :class="$style.no">#{{ admin.issue.number }}</span>{{ ' ' }}</template>{{ admin.issue.title }}</h2>
		<div :class="$style.byline"><HfAvatar :user="admin.issue.createdBy" :size="22"/><b v-if="admin.issue.createdBy"><MkUserName :user="admin.issue.createdBy"/></b><MkTime :time="admin.issue.createdAt" mode="relative"/><template v-if="!phone"><span aria-hidden="true">・</span><span>{{ bodyCopyX.likes({ agreementsCount: admin.issue.agreementsCount }) }}</span></template><span aria-hidden="true">・</span><span>{{ bodyCopyX.comments({ commentsCount: admin.issue.commentsCount }) }}</span></div>
	</div>
	<div :class="[$style.scroll, phone ? undefined : 'hfl-scroll']">
		<div v-if="admin.issue.description" class="_selectable" :class="$style.text"><Mfm :text="linkifyRefs(admin.issue.description)"/></div>
		<MkMediaList v-if="admin.issue.files?.length" :mediaList="admin.issue.files"/>
		<pre v-if="admin.issue.code" class="_selectable" :class="$style.code" tabindex="0">{{ admin.issue.code }}</pre>
		<h3 v-if="!phone" :class="$style.sectionTitle">{{ bodyCopy.recentComments }}</h3>
		<div v-if="!admin.recentComments.length && !phone" :class="$style.noComments">{{ bodyCopy.noCommentsYet }}</div>
		<div v-if="admin.recentComments.length" :class="$style.comments">
			<div v-for="comment in admin.recentComments" :key="comment.id" :class="$style.comment">
				<HfAvatar :user="comment.user" :size="30"/>
				<div :class="$style.commentMain">
					<div :class="$style.commentHead">
						<b v-if="comment.user"><MkUserName :user="comment.user"/></b>
						<span v-if="isAssignee(comment.user?.id)" :class="$style.role">{{ bodyCopy.moderator }}</span>
						<template v-if="!phone"><span v-if="comment.mark === 'important'" :class="[$style.mark, $style.markStrong]">{{ bodyCopy.important }}</span><span v-else-if="comment.mark === 'question'" :class="$style.mark">{{ bodyCopy.question }}</span></template>
						<MkTime :time="comment.createdAt" mode="relative"/>
					</div>
					<div class="_selectable" :class="$style.commentText"><Mfm :text="linkifyRefs(comment.text)"/></div>
					<MkMediaList v-if="comment.files?.length" :mediaList="comment.files"/>
				</div>
				<div role="group" :aria-label="bodyCopy.marks" :class="$style.marks">
					<button type="button" class="hfl-press" :class="$style.markButton" :aria-pressed="comment.mark === 'important'" :aria-label="bodyCopyX.importantMark({ p: nameOf(comment.user) })" :title="bodyCopy.important" :disabled="!admin.canManage" @click="admin.toggleMark(comment, 'important')"><HataFeedIcon name="star" :size="16" :stroke="2"/></button>
					<button type="button" class="hfl-press" :class="$style.markButton" :aria-pressed="comment.mark === 'question'" :aria-label="bodyCopyX.questionMark({ p: nameOf(comment.user) })" :title="bodyCopy.question" :disabled="!admin.canManage" @click="admin.toggleMark(comment, 'question')"><HataFeedIcon name="question" :size="16" :stroke="2"/></button>
				</div>
			</div>
		</div>
	</div>
</article>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { url } from '@@/js/config.js';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedCategory, HataFeedStatus } from '@/utility/hatafeed.js';
import type { HataFeedIssueAdmin } from '@/utility/hatafeed-issue-admin.js';
import HfAvatar from '@/components/HfAvatar.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedStatusPill from '@/components/hatafeed/HataFeedStatusPill.vue';
import { HATAFEED_CATEGORY_ICON } from '@/utility/hatafeed-look.js';
import { categoryLabel } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const bodyCopy = i18n.ts._hata._hatafeed._adminBody;
const bodyCopyX = i18n.tsx._hata._hatafeed._adminBody;

const props = withDefaults(defineProps<{ admin: HataFeedIssueAdmin; phone?: boolean }>(), { phone: false });
const emit = defineEmits<{ openIssue: [id: string] }>();

const copy = i18n.ts._hata._hatafeed._issue;
const shownStatus = computed<HataFeedStatus>(() => props.admin.issue?.closed ? 'closed' : props.admin.issue?.status ?? 'open');

function isAssignee(id: string | undefined): boolean { return id != null && props.admin.assignees.some(user => user.id === id); }

function nameOf(user: { name?: string | null; username: string } | null | undefined): string { return user ? user.name || user.username : bodyCopy.deletedUser; }

/** 「#番号」を該当イシューへのリンク(MFM)にする。数字だけなので安全 */
function linkifyRefs(text: string): string { return text.replace(/#(\d+)/gu, `[#$1](${url}/hatafeed/n/$1)`); }
</script>

<style module>
.center { flex: 1; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; color: var(--hl-muted); font-size: 13px; }

.centerMark { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.body { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }

.body[data-phone='true'] { flex: none; padding: 16px; gap: 10px; border: 1px solid var(--hl-line); border-radius: 20px; background: var(--hl-panel); }

.head { flex: none; padding: 18px 22px 14px; display: flex; flex-direction: column; gap: 10px; border-bottom: 1px solid var(--hl-line); }

.body[data-phone='true'] > .head { padding: 0; border: 0; }

.chips { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.body[data-phone='true'] .chips { gap: 6px; }

.category, .pinned { display: inline-flex; align-items: center; padding: 3px 10px 3px 8px; border-radius: 999px; color: var(--hl-sub); font-size: 12px; }

.category { gap: 5px; background: var(--hl-panel2); }

.pinned { gap: 4px; border: 1px solid var(--hl-line2); }

.spring { flex: 1; }

.open { flex: none; width: 36px; height: 36px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

.title { margin: 0; font-size: 20px; line-height: 1.45; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.body[data-phone='true'] .title { font-size: 18px; }

.no { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; color: var(--hl-muted); }

.byline { min-width: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--hl-muted); }

.body[data-phone='true'] .byline { gap: 6px; }

.byline b { color: var(--hl-text); }

.scroll { flex: 1; min-height: 0; padding: 16px 22px 18px; display: flex; flex-direction: column; gap: 12px; }

.scroll > * { flex: none; }

.body[data-phone='true'] > .scroll { flex: none; padding: 0; gap: 10px; }

.text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14px; line-height: 1.9; color: var(--hl-sub); user-select: text; -webkit-user-select: text; }

.body[data-phone='true'] .text { line-height: 1.85; }

.code { max-height: 240px; margin: 0; padding: 12px 14px; overflow: auto; border-radius: 12px; background: var(--hl-panel2); color: var(--hl-sub); font-family: Menlo, Consolas, monospace; font-size: 12px; line-height: 1.6; user-select: text; -webkit-user-select: text; }

.sectionTitle { margin: 6px 0 0; font-size: 13px; color: var(--hl-muted); }

.noComments { padding: 16px; border: 1px dashed var(--hl-line2); border-radius: 14px; color: var(--hl-muted); font-size: 13px; text-align: center; }

.comments { display: flex; flex-direction: column; gap: 12px; }

.body[data-phone='true'] .comments { gap: 6px; padding-top: 4px; border-top: 1px solid var(--hl-line); }

.comment { display: flex; gap: 10px; padding: 10px 8px 10px 12px; border-radius: 14px; background: var(--hl-panel2); }

.body[data-phone='true'] .comment { gap: 8px; padding: 8px 0 0; border-radius: 0; background: transparent; }

.commentMain { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }

.commentHead { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; color: var(--hl-muted); }

.commentHead b { color: var(--hl-text); }

.commentText { font-size: 13px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

.role, .mark { padding: 0 6px; border-radius: 999px; font-size: 10px; font-weight: 700; }

.role { background: var(--hl-accent-soft); color: var(--hl-accent); }

.mark { border: 1px solid var(--hl-line2); color: var(--hl-sub); }

.markStrong { border-color: var(--hl-accent); color: var(--hl-accent); }

.marks { flex: none; align-self: flex-start; display: flex; gap: 2px; }

.body[data-phone='true'] .marks { gap: 0; }

.markButton { flex: none; width: 32px; height: 32px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.body[data-phone='true'] .markButton { width: 40px; height: 40px; }

.markButton[aria-pressed='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.markButton:disabled { cursor: default; opacity: 0.6; }

:is(.open, .markButton, .code):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
