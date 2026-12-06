<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホの絵文字タブ（キャンバス HataFeedMobile の isEmoji）。
やれること（1列ずつ：絵文字を申請（カスタム絵文字の管理の権限がある人は 絵文字を追加・カスタム絵文字ポータル）・申請した絵文字を見る（利用者だけ）・絵文字の審査と審査履歴（モデレーターだけ））→ やったこと（自分の申請。状態で絞り込み・<> で行き来・「…」で操作）。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.tab">
	<section class="hfl-rise" :class="$style.section" :aria-labelledby="ids.can">
		<h2 :id="ids.can" :class="$style.title"><HataFeedIcon :class="$style.titleIcon" name="sparkles" :size="18" :stroke="2"/>{{ mEmojiCopy.whatCanDo }}</h2>
		<div :class="$style.canList">
			<button type="button" class="hfl-press" :class="$style.can" @click="emit('request')">
				<span :class="$style.canBg" aria-hidden="true"><HataFeedIcon name="emoji" :size="96" :stroke="1.2"/></span>
				<span lang="en" :class="$style.canEn">{{ canManage ? 'ADD EMOJI' : 'EMOJI REQUEST' }}</span>
				<span :class="$style.canLabel">{{ canManage ? mEmojiCopy.addEmoji : mEmojiCopy.requestEmoji }}</span>
				<span v-if="quota && !isStaff && !canManage" :class="$style.quota">
					<span role="img" :aria-label="mEmojiCopyX.quotaUsedOf({ limit: quota.limit, p: quota.limit - quota.remaining })" :class="$style.quotaBar" :style="{ gridTemplateColumns: `repeat(${Math.max(1, quota.limit)}, minmax(0, 1fr))` }"><span v-for="index in quota.limit" :key="index" :data-used="index <= quota.limit - quota.remaining"></span></span>
					<span>{{ mEmojiCopyX.remaining({ remaining: quota.remaining }) }}</span>
					<span v-if="quotaReset" :class="$style.quotaReset">{{ mEmojiCopyX.quotaBack({ quotaReset }) }}</span>
				</span>
			</button>
			<button v-if="canManage" type="button" class="hfl-press" :class="$style.can" @click="emit('portal')">
				<span :class="$style.canBg" aria-hidden="true"><HataFeedIcon name="grid" :size="96" :stroke="1.2"/></span>
				<span lang="en" :class="$style.canEn">CUSTOM EMOJI</span>
				<span :class="$style.canLabel">{{ mEmojiCopy.customEmojiPortal }}</span>
			</button>
			<button v-if="!isStaff && !canManage" type="button" class="hfl-press" :class="$style.can" @click="showOwn">
				<span :class="$style.canBg" aria-hidden="true"><HataFeedIcon name="emojiCheck" :size="96" :stroke="1.2"/></span>
				<span lang="en" :class="$style.canEn">MY EMOJI</span>
				<span :class="$style.canLabel">{{ mEmojiCopy.seeEmojiRequested }}</span>
			</button>
			<template v-if="isStaff">
				<button type="button" class="hfl-press" :class="$style.can" @click="emit('review')">
					<span :class="$style.canBg" aria-hidden="true"><HataFeedIcon name="shield" :size="96" :stroke="1.2"/></span>
					<span lang="en" :class="$style.canEn">REVIEW</span>
					<span :class="[$style.canLabel, $style.canRow]">{{ mEmojiCopy.emojiReview }}<span v-if="pendingCount" :class="$style.countFill">{{ pendingCount }}</span></span>
					<span v-if="pending.length" :class="$style.faces"><img v-for="request in pending.slice(0, 4)" :key="request.id" :src="request.imageUrl ?? ''" :alt="`:${request.name}:`"></span>
				</button>
				<button type="button" class="hfl-press" :class="$style.can" @click="emit('reviewLog')">
					<span :class="$style.canBg" aria-hidden="true"><HataFeedIcon name="reviewLog" :size="96" :stroke="1.2"/></span>
					<span lang="en" :class="$style.canEn">REVIEW LOG</span>
					<span :class="$style.canLabel">{{ mEmojiCopy.emojiReviewHistory }}</span>
					<span v-if="weekReviews" :class="$style.canNote">{{ mEmojiCopyX.weekReviews({ approved: weekReviews.approved, held: weekReviews.held, rejected: weekReviews.rejected }) }}</span>
				</button>
			</template>
		</div>
	</section>

	<section ref="ownSection" class="hfl-rise" :class="$style.section" :style="{ animationDelay: '.05s' }" :aria-labelledby="ids.did">
		<h2 :id="ids.did" :class="$style.title"><HataFeedIcon :class="$style.titleIcon" name="user" :size="18" :stroke="2"/>{{ mEmojiCopy.whatYouveDone }}</h2>
		<div v-if="own.length" role="tablist" :aria-label="mEmojiCopy.status" :class="$style.tabs"><button v-for="item in OWN_EMOJI_FILTERS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.status" :aria-selected="filter === item.id" :aria-label="mEmojiCopyX.tabCount({ label: item.label, p: countOf(item.id) })" @click="filter = item.id"><HataFeedIcon :name="item.icon" :size="18" :stroke="2.1"/><HataTabLabel :on="filter === item.id" :gap="6"><span :class="$style.statusLabel">{{ item.label }} <span :class="$style.statusCount">{{ countOf(item.id) }}</span></span></HataTabLabel></button></div>
		<HataFeedNothingYet v-if="!shown.length" :label="ready ? 'Nothing here yet' : '…'"/>
		<div v-else :class="$style.box">
			<div v-for="request in shown" :key="request.id" :class="$style.row">
				<span :class="$style.tile"><img v-if="imageOf(request)" :src="imageOf(request)!" alt="" :data-off="request.status === 'rejected'"></span>
				<span :class="$style.rowText"><span class="hfl-ell" :class="$style.name">:{{ nameOf(request) }}:</span><span :class="$style.rowMeta"><span :class="$style.pill" :data-tone="ownEmojiState(request).tone"><HataFeedIcon :name="ownEmojiState(request).icon" :size="12" :stroke="2.3"/>{{ ownEmojiState(request).label }}</span><span :class="$style.when"><template v-if="request.status === 'approved' && request.resolvedAt">{{ mEmojiCopyX.addedOn({ p: shortDate(request.resolvedAt) }) }}</template><MkTime v-else :time="request.createdAt" mode="relative"/></span></span></span>
				<button type="button" class="hfl-press" :class="$style.more" :aria-label="mEmojiCopyX.actionsFor({ p: nameOf(request) })" aria-haspopup="dialog" @click="openSheet(request.id)"><HataFeedIcon name="dots" :size="20" :stroke="2.6"/></button>
			</div>
		</div>
		<HataFeedMobilePager v-if="shownAll.length > HATAFEED_MOBILE_PAGE_SIZES[0]" :label="mEmojiCopy.pagerLabel" :page="currentPage" :pages="pages" :size="size" @page="page = $event" @size="setSize"/>
	</section>

	<HataFeedBottomSheet :open="selectedId != null" :label="mEmojiCopy.emojiActions" :to="overlay" @close="selectedId = null">
		<template v-if="sheetRequest">
			<div :class="$style.sheetHead">
				<span :class="$style.pair"><span :class="$style.light"><img v-if="imageOf(sheetRequest)" :src="imageOf(sheetRequest)!" alt=""></span><span :class="$style.dark"><img v-if="imageOf(sheetRequest)" :src="imageOf(sheetRequest)!" alt=""></span></span>
				<span :class="$style.sheetText"><b class="hfl-ell">:{{ nameOf(sheetRequest) }}:</b><span :class="$style.pill" :data-tone="ownEmojiState(sheetRequest).tone"><HataFeedIcon :name="ownEmojiState(sheetRequest).icon" :size="12" :stroke="2.3"/>{{ ownEmojiState(sheetRequest).label }}</span></span>
			</div>
			<div v-if="sheetRequest.resolvedComment" :class="$style.comment"><HataFeedIcon name="shield" :size="18" :stroke="2"/><span>{{ sheetRequest.resolvedComment }}</span></div>
			<div :class="$style.actions">
				<button v-for="action in ownEmojiActions(sheetRequest)" :key="action.id" type="button" class="hfl-press" :class="$style.action" :data-danger="action.danger" @click="runAction(action.id)"><HataFeedIcon :name="action.icon" :size="19" :stroke="1.9"/><span>{{ action.id === 'resubmit' ? mEmojiCopyX.noQuotaUse({ label: action.label }) : action.label }}</span><HataFeedIcon :class="$style.actionGo" name="chevronRight" :size="16" :stroke="2"/></button>
				<span v-if="!ownEmojiActions(sheetRequest).length" :class="$style.noActions">{{ mEmojiCopy.noActionsAvailable }}</span>
			</div>
			<HataFeedEmojiChangeHistory v-if="historyOpen && sheetRequest.latestChange" :key="`${sheetRequest.id}-${sheetRequest.latestChange.updatedAt}`" class="hfl-drop" :requestId="sheetRequest.id"/>
		</template>
	</HataFeedBottomSheet>
</div>
</template>

<script setup lang="ts">
import { computed, ref, useId, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { OwnEmojiAction, OwnEmojiFilter } from '@/utility/hatafeed-own-emoji.js';
import HataFeedEmojiChangeHistory from '@/components/hatafeed/HataFeedEmojiChangeHistory.vue';
import HataFeedBottomSheet from '@/components/hatafeed/HataFeedBottomSheet.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedMobilePager from '@/components/hatafeed/HataFeedMobilePager.vue';
import HataFeedNothingYet from '@/components/hatafeed/HataFeedNothingYet.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { HATAFEED_MOBILE_PAGE_SIZES } from '@/utility/hatafeed-issue-list.js';
import { OWN_EMOJI_FILTERS, matchesOwnEmoji, ownEmojiActions, ownEmojiState } from '@/utility/hatafeed-own-emoji.js';
import { i18n } from '@/i18n.js';
const mEmojiCopy = i18n.ts._hata._hatafeed._mobileEmoji;
const mEmojiCopyX = i18n.tsx._hata._hatafeed._mobileEmoji;

const props = withDefaults(defineProps<{
	isStaff: boolean;
	/** 絵文字を直接追加できる（カスタム絵文字の管理の権限） */
	canManage?: boolean;
	ready: boolean;
	own: HataFeedEmojiRequest[];
	pending: HataFeedEmojiRequest[];
	pendingCount: number;
	/** 今週の審査の件数（モデレーターだけ。読めないあいだは出さない） */
	weekReviews?: { approved: number; held: number; rejected: number } | null;
	quota: { limit: number; remaining: number; resetAt?: string | null } | null;
	/** 開いておく申請（「アクションが必要です」の確認から） */
	focusId: string | null;
	overlay: HTMLElement | null;
}>(), { canManage: false, weekReviews: null });

const emit = defineEmits<{
	request: [];
	portal: [];
	review: [];
	reviewLog: [];
	change: [request: HataFeedEmojiRequest, kind: 'updateImage' | 'withdraw' | 'cancel'];
	resubmit: [request: HataFeedEmojiRequest];
	focused: [];
}>();

const uid = useId();
const ids = { can: `${uid}-can`, did: `${uid}-did` };
const filter = ref<OwnEmojiFilter>('all');
const page = ref(0);
const size = ref<number>(HATAFEED_MOBILE_PAGE_SIZES[0]);
const selectedId = ref<string | null>(null);
const ownSection = useTemplateRef('ownSection');
// 閉じる動きのあいだ、シートの中身を残す
const lastId = ref<string | null>(null);
/** シートの中の変更の履歴 */
const historyOpen = ref(false);

const shownAll = computed(() => props.own.filter(request => matchesOwnEmoji(request, filter.value)));
const pages = computed(() => Math.max(1, Math.ceil(shownAll.value.length / size.value)));
// 取り消しなどで減っても、空のページに残らない
const currentPage = computed(() => Math.min(page.value, pages.value - 1));
const shown = computed(() => shownAll.value.slice(currentPage.value * size.value, (currentPage.value + 1) * size.value));
const sheetRequest = computed(() => props.own.find(request => request.id === lastId.value) ?? null);
const quotaReset = computed(() => props.quota?.resetAt ? shortDate(props.quota.resetAt) : '');

function countOf(id: OwnEmojiFilter): number { return props.own.filter(request => matchesOwnEmoji(request, id)).length; }

function nameOf(request: HataFeedEmojiRequest): string { return request.currentEmoji?.name ?? request.name; }

function imageOf(request: HataFeedEmojiRequest): string | null { return request.currentEmoji?.imageUrl || request.imageUrl || null; }

function shortDate(value: string): string { const date = new Date(value); return `${date.getMonth() + 1}/${date.getDate()}`; }

function setSize(value: number): void {
	size.value = value;
	page.value = 0;
}

function showOwn(): void { ownSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

function openSheet(id: string): void {
	lastId.value = id;
	selectedId.value = id;
	historyOpen.value = false;
}

function runAction(id: OwnEmojiAction['id']): void {
	const request = sheetRequest.value;
	if (id === 'history') { historyOpen.value = !historyOpen.value; return; }
	selectedId.value = null;
	if (!request) return;
	if (id === 'resubmit') emit('resubmit', request);
	else emit('change', request, id);
}

watch(filter, () => { page.value = 0; });
watch([() => props.focusId, () => props.own], ([id]) => {
	if (id == null || !props.own.some(request => request.id === id)) return;
	filter.value = 'all';
	openSheet(id);
	emit('focused');
}, { immediate: true });
</script>

<style module>
.tab { padding: 16px 16px 24px; display: flex; flex-direction: column; gap: 22px; }

.section { display: flex; flex-direction: column; gap: 10px; scroll-margin-top: 8px; }

.title { margin: 0 4px; display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 700; }

.titleIcon { flex: none; color: var(--hl-accent); }

.canList { display: flex; flex-direction: column; gap: 8px; }

.can {
	position: relative;
	isolation: isolate;
	overflow: hidden;
	box-sizing: border-box;
	min-height: 84px;
	padding: 14px 16px 12px;
	display: flex;
	flex-direction: column;
	justify-content: flex-end;
	gap: 3px;
	border: 1px solid var(--hl-line);
	border-radius: 18px;
	background: var(--hl-panel);
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.canBg { position: absolute; right: -16px; bottom: -18px; z-index: -1; color: var(--hl-accent); opacity: 0.15; transform: rotate(-10deg); transition: transform 0.9s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.6s; }

.canBg > svg { display: block; }

.can:active > .canBg { opacity: 0.26; transform: rotate(0deg) scale(1.12); }

.canEn { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 10px; letter-spacing: 0.08em; color: var(--hl-muted); }

.canLabel { font-size: 14.5px; font-weight: 700; line-height: 1.35; }

.canNote { font-size: 12px; color: var(--hl-muted); }

.canRow { display: flex; align-items: center; gap: 8px; }

.countFill {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 22px;
	height: 22px;
	padding: 0 6px;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 12px;
	line-height: 1;
}

.quota { margin-top: 2px; display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--hl-sub); }

.quotaBar { flex: none; width: 64px; display: grid; gap: 3px; }

.quotaBar > span { height: 5px; border-radius: 999px; background: var(--hl-line2); }

.quotaBar > span[data-used='true'] { background: var(--hl-accent); }

.quotaReset { margin-left: auto; color: var(--hl-muted); }

.faces { display: flex; gap: 2px; }

.faces > img { width: 24px; height: 24px; object-fit: contain; }

.tabs { align-self: flex-start; max-width: 100%; display: flex; gap: 2px; padding: 4px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }

.status {
	flex: none;
	box-sizing: border-box;
	height: 36px;
	min-width: 34px;
	padding: 0 8px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	cursor: pointer;
	transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.status[aria-selected='true'] { padding: 0 13px 0 10px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.statusLabel { font-size: 13px; font-weight: 700; }

.statusCount { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 12px; opacity: 0.8; }

.box { display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel); }

.row { padding: 10px 6px 10px 12px; display: flex; align-items: center; gap: 12px; }

.row + .row { border-top: 1px solid var(--hl-line); }

.tile { flex: none; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border-radius: 14px; background: var(--hl-panel2); }

.tile > img { width: 34px; height: 34px; object-fit: contain; }

.tile > img[data-off='true'] { opacity: 0.5; }

.rowText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }

.name { font-size: 15px; font-weight: 700; }

.rowMeta { display: flex; align-items: center; gap: 6px; }

.pill { flex: none; display: inline-flex; align-items: center; gap: 4px; width: max-content; box-sizing: border-box; padding: 1px 8px 1px 6px; border-radius: 999px; font-size: 11px; font-weight: 700; }

.pill[data-tone='active'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.pill[data-tone='held'] { border: 1px solid var(--hl-accent); color: var(--hl-accent); }

.pill[data-tone='done'] { border: 1px solid var(--hl-line2); background: var(--hl-panel2); color: var(--hl-sub); }

.pill[data-tone='off'] { border: 1px dashed var(--hl-line2); color: var(--hl-muted); }

.when { font-size: 11px; color: var(--hl-muted); }

.more { flex: none; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.sheetHead { display: flex; align-items: center; gap: 12px; }

.pair { flex: none; display: flex; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 14px; }

.pair > span { width: 52px; height: 52px; display: flex; align-items: center; justify-content: center; }

.pair img { width: 34px; height: 34px; object-fit: contain; }

.light { background: #fff; }

.dark { background: #14161c; }

.sheetText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }

.sheetText > b { font-size: 16px; }

.comment { display: flex; align-items: flex-start; gap: 8px; color: var(--hl-accent); }

.comment > svg { flex: none; margin-top: 8px; }

.comment > span { flex: 1; padding: 8px 12px; border-radius: 4px 16px 16px; background: var(--hl-panel2); color: var(--hl-sub); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }

.actions { display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 16px; }

.action { height: 54px; padding: 0 14px; display: flex; align-items: center; gap: 12px; border: 0; background: transparent; color: var(--hl-text); font: inherit; font-size: 15px; text-align: left; cursor: pointer; }

.action + .action { border-top: 1px solid var(--hl-line); }

.action > span { flex: 1; }

.action[data-danger='true'] { color: var(--hl-accent); }

.actionGo { opacity: 0.6; }

.noActions { padding: 14px; font-size: 13px; color: var(--hl-muted); }

:is(.can, .status, .more, .action):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.canBg, .status) { transition: none; }

@media (prefers-reduced-motion: reduce) { .canBg, .status { transition: none; } }
</style>
