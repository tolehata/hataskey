<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホ（キャンバス HataFeedMobile）。
見出しの下の入れ物に 2タブ（イシュー｜絵文字）と「アクションが必要です」、本文にタブの中身、全体に重ねる面に イシューの詳細・ロードマップ・ベータ・絵文字の審査。
見出し・入れ物・重ねる面はシェルの持ち物なので、シェルが渡した要素に差し込む（Teleport）。見えていないときは差し込まない。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.mobile">
	<Teleport v-if="headerHost" :to="headerHost">
		<!-- 旗鯖fork(2026-11-25 利用者の指示): 通知のベルと紛らわしいので「!」にする -->
		<button v-if="actions.length && !actionOpen" type="button" :class="$style.alert" :aria-label="mobileCopy.actionNeeded" :title="mobileCopy.actionNeeded" @click="actionOpen = true"><HataFeedIcon name="alertCircle" :size="22" :stroke="2.2"/></button>
	</Teleport>
	<Teleport v-if="caseHost" :to="caseHost">
		<div class="hatafeed-look-scope" :data-feed-action="actions.length && actionOpen ? 'open' : undefined">
			<div role="tablist" :aria-label="mobileCopy.hatafeedView" :class="$style.tabs">
				<span :class="$style.pill" :data-tab="tab" aria-hidden="true"></span>
				<button v-for="item in TABS" :key="item.id" type="button" role="tab" :class="$style.tab" :aria-selected="tab === item.id" @click="selectTab(item.id)">
					<!-- 選んだタブはアイコンが弾んで名前が入る（キャンバスの hf-tab-icon / hg-word-in） -->
					<template v-if="tab === item.id"><span :class="$style.tabIcon"><HataFeedIcon :name="item.icon" :size="19" :stroke="2.1"/></span><span :class="$style.tabWord">{{ item.label }}</span></template>
					<template v-else><HataFeedIcon :name="item.icon" :size="19" :stroke="2"/><span>{{ item.label }}</span><span v-if="item.id === 'emoji' && isStaff && pendingCount > 0" role="img" :aria-label="mobileCopy.awaitingReview" :class="$style.tabDot"></span></template>
				</button>
			</div>
			<div v-if="actions.length" :class="$style.fold" :data-open="actionOpen">
				<div :class="$style.foldInner">
					<div role="region" :aria-label="mobileCopy.actionNeeded" :aria-hidden="!actionOpen" :inert="!actionOpen" :class="$style.region">
						<div :class="$style.regionHead"><HataFeedIcon name="alertTriangle" :size="18" :stroke="2.2"/><b>{{ mobileCopy.actionNeeded }}</b><button type="button" class="hfl-press" :aria-label="mobileCopy.collapse" @click="actionOpen = false"><HataFeedIcon name="chevronUp" :size="18" :stroke="2.2"/></button></div>
						<div :class="$style.regionList">
							<div v-for="item in actions" :key="item.key" :class="$style.action">
								<span :class="$style.actionMark"><img v-if="item.imageUrl" :src="item.imageUrl" alt=""><HataFeedIcon v-else :name="item.icon" :size="18" :stroke="2"/></span>
								<span class="hfl-ell" :class="$style.actionText">{{ item.short }}</span>
								<button type="button" class="hfl-press" :class="$style.actionGo" @click="runTodo(item)"><HataFeedIcon :name="item.actionIcon" :size="14" :stroke="2.2"/>{{ item.action }}</button>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</Teleport>

	<div ref="scroller" :class="$style.scroll">
		<HataFeedMobileIssues
			v-if="tab === 'issues'" ref="issuesView" :projectId="projectId" :isStaff="isStaff" :active="active" :ready="ready" :mine="mine" :news="news" :trail="trail" :unassigned="unassignedOnly" :overlay="overlay"
			@issue="emit('issue', $event)" @create="emit('create', 'issue')" @panel="emit('panel', $event)" @clearUnassigned="unassignedOnly = false"
		/>
		<HataFeedMobileEmoji
			v-else :isStaff="isStaff" :canManage="canManage" :ready="ready" :own="ownEmoji" :pending="emojiRequests" :pendingCount="pendingCount" :weekReviews="weekReviews" :quota="emojiQuota" :focusId="focusEmoji" :overlay="overlay"
			@request="emit('create', 'emoji')" @portal="emit('panel', 'portal')" @review="emit('review')" @reviewLog="emit('panel', 'review')" @resubmit="emit('resubmit', $event)" @change="(request, kind) => emit('change', request, kind)" @focused="onEmojiFocused"
		/>
	</div>

	<HataFeedSlidePanel :open="panel === 'roadmap'" :label="mobileCopy.roadmap" :title="mobileCopy.roadmap" :to="overlay" @close="emit('panel', null)">
		<template v-if="canAddRoadmap" #actions><button type="button" class="hfl-press" :class="$style.headButton" :aria-label="mobileCopy.addPlan" @click="emit('addRoadmap')"><HataFeedIcon name="plus" :size="20" :stroke="2.2"/></button></template>
		<HataFeedLookRoadmap ref="roadmapView" plain :projectId="projectId" :active="active" :canAdd="false" @issue="emit('issue', $event)"/>
	</HataFeedSlidePanel>
	<HataFeedSlidePanel :open="panel === 'beta'" :label="mobileCopy.betaFeatures" :title="mobileCopy.betaFeatures" :to="overlay" @close="emit('panel', null)">
		<HataFeedLookBeta plain @open="emit('openBeta', $event)" @feedback="emit('create', 'issue')"/>
	</HataFeedSlidePanel>
	<!-- 絵文字の審査（キャンバス HataFeedEmojiAdminMobile）。モデレーターだけ -->
	<HataFeedSlidePanel :open="panel === 'review'" :label="mobileCopy.emojiReview" :title="mobileCopy.emojiReview" bare :to="overlay" @close="emit('panel', null)">
		<HataFeedEmojiReviewPanel :kind="reviewKind" :focus="reviewFocus" :overlay="overlay" @close="emit('panel', null)" @kind="emit('reviewKind', $event)" @changed="emit('emojiChanged')"/>
	</HataFeedSlidePanel>
	<!-- カスタム絵文字ポータル（キャンバス HataFeedEmojiManageMobile）。カスタム絵文字の管理の権限がある人だけ -->
	<HataFeedSlidePanel :open="panel === 'portal'" :label="mobileCopy.customEmojiPortal" :title="mobileCopy.customEmojiPortal" bare :to="overlay" @close="emit('panel', null)">
		<HataFeedEmojiPortalPanel ref="portalView" :overlay="overlay" @close="emit('panel', null)" @add="emit('create', 'emoji')" @importRemote="emit('importRemote', $event)" @changed="emit('changed')"/>
	</HataFeedSlidePanel>
	<HataFeedSlidePanel :open="issueId != null" :label="mobileCopy.issueContents" :title="detailNumber != null ? `#${detailNumber}` : ''" latin :to="overlay" @close="emit('closeIssue')" @closed="onDetailClosed">
		<template #actions><button type="button" class="hfl-press" :class="$style.headButton" :aria-label="mobileCopy.moreActions" @click="detailView?.openMenu($event)"><HataFeedIcon name="dots" :size="20" :stroke="2.4"/></button></template>
		<HataFeedMobileIssueDetail ref="detailView" :issueId="shownIssueId" :isStaff="isStaff" @changed="onIssueChanged" @deleted="emit('closeIssue')" @number="detailNumber = $event" @admin="emit('openManage', $event)"/>
	</HataFeedSlidePanel>
	<!-- イシューの管理（モデレーター）。詳細の上にも重なるので、最後に置く -->
	<HataFeedSlidePanel :open="manageOpen" :label="mobileCopy.manageIssues" title="" bare :to="overlay" @close="emit('closeManage')">
		<HataFeedIssueAdminMobile :projectId="projectId" :active="active" :issueId="manageIssueId" :overlay="overlay" @close="emit('closeManage')" @openIssue="openFromManage" @changed="onIssueChanged" @projectsChanged="emit('projectsChanged')"/>
	</HataFeedSlidePanel>
</div>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiChangeRequest, HataFeedEmojiRequest, HataFeedNotif } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { EmojiReviewKind, EmojiReviewLogResponse } from '@/utility/hatafeed-emoji-review.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedTodo, HataFeedTrailGroup } from '@/utility/hatafeed-home-data.js';
import type { PortalRemoteEmoji } from '@/utility/hatafeed-emoji-portal.js';
import HataFeedEmojiPortalPanel from '@/components/hatafeed/HataFeedEmojiPortalPanel.vue';
import HataFeedEmojiReviewPanel from '@/components/hatafeed/HataFeedEmojiReviewPanel.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedLookBeta from '@/components/hatafeed/HataFeedLookBeta.vue';
import HataFeedLookRoadmap from '@/components/hatafeed/HataFeedLookRoadmap.vue';
import HataFeedMobileEmoji from '@/components/hatafeed/HataFeedMobileEmoji.vue';
import HataFeedIssueAdminMobile from '@/components/hatafeed/HataFeedIssueAdminMobile.vue';
import HataFeedMobileIssueDetail from '@/components/hatafeed/HataFeedMobileIssueDetail.vue';
import HataFeedMobileIssues from '@/components/hatafeed/HataFeedMobileIssues.vue';
import HataFeedSlidePanel from '@/components/hatafeed/HataFeedSlidePanel.vue';
import { hataFeedTodoIssues } from '@/utility/hatafeed-activity.js';
import { buildHataFeedTodo, emojiTrail, issueTrail, loadHataFeedHome, mobileHataFeedTodo } from '@/utility/hatafeed-home-data.js';
import { emojiReviewSince } from '@/utility/hatafeed-emoji-review.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const mobileCopy = i18n.ts._hata._hatafeed._mobile;

export type HataFeedMobileTab = 'issues' | 'emoji';
export type HataFeedMobilePanel = 'roadmap' | 'beta' | 'review' | 'portal';

const TABS: readonly { id: HataFeedMobileTab; label: string; icon: HataFeedIconName }[] = [
	{ id: 'issues', label: mobileCopy.issues, icon: 'issue' },
	{ id: 'emoji', label: mobileCopy.emoji, icon: 'smile' },
];

const props = withDefaults(defineProps<{
	projectId: string | null;
	isStaff: boolean;
	/** 絵文字を直接追加・管理できる（カスタム絵文字の管理の権限） */
	canManage?: boolean;
	active: boolean;
	tab: HataFeedMobileTab;
	panel: HataFeedMobilePanel | null;
	issueId: string | null;
	/** イシューの管理（モデレーター）を開いているか・選んでおくイシュー */
	manageOpen: boolean;
	manageIssueId: string | null;
	canAddRoadmap: boolean;
	/** 絵文字の審査を開いたときの種類と、開いておく申請 */
	reviewKind?: EmojiReviewKind;
	reviewFocus?: { id: string; change: boolean } | null;
	/** 開いておく自分の申請（通知から） */
	focusOwn?: string | null;
	emojiRequests: HataFeedEmojiRequest[];
	emojiChangeRequests: HataFeedEmojiChangeRequest[];
	emojiQuota: { limit: number; remaining: number; resetAt?: string | null } | null;
	/** シェルの面（見出しの右・見出しの下の入れ物・全体に重ねる面） */
	hosts: { header: HTMLElement | null; caseHost: HTMLElement | null; overlay: HTMLElement | null };
}>(), { canManage: false, reviewKind: 'add', reviewFocus: null, focusOwn: null });

const emit = defineEmits<{
	tab: [tab: HataFeedMobileTab];
	panel: [panel: HataFeedMobilePanel | null];
	issue: [id: string];
	closeIssue: [];
	create: [kind: 'issue' | 'emoji'];
	review: [];
	addRoadmap: [];
	openBeta: [route: string];
	resubmit: [request: HataFeedEmojiRequest];
	change: [request: HataFeedEmojiRequest, kind: 'updateImage' | 'withdraw' | 'cancel'];
	reviewKind: [kind: EmojiReviewKind];
	emojiChanged: [];
	focused: [];
	changed: [];
	unread: [count: number];
	openManage: [id: string];
	closeManage: [];
	projectsChanged: [];
	/** ポータルで選んだリモートの絵文字を、表で確認して追加する */
	importRemote: [emojis: PortalRemoteEmoji[]];
}>();

// 見えていないとき（別のアプリを見ているあいだ）は、シェルの面に何も残さない
const headerHost = computed(() => props.active ? props.hosts.header : null);
const caseHost = computed(() => props.active ? props.hosts.caseHost : null);
const overlay = computed(() => props.active ? props.hosts.overlay : null);

const ready = ref(false);
const notifications = ref<HataFeedNotif[]>([]);
const trail = ref<HataFeedTrailGroup[]>([emojiTrail([]), issueTrail({ total: 0 })]);
const unassigned = ref<{ count: number; numbers: number[] } | null>(null);
const ownEmoji = ref<HataFeedEmojiRequest[]>([]);
const mine = ref<{ issues: HataFeedHomeIssue[]; total: number }>({ issues: [], total: 0 });
const weekReviews = ref<{ approved: number; held: number; rejected: number } | null>(null);
const actionOpen = ref(true);
const unassignedOnly = ref(false);
const focusEmoji = ref<string | null>(null);
const detailNumber = ref<number | null>(null);
const scroller = useTemplateRef('scroller');
const issuesView = useTemplateRef('issuesView');
const roadmapView = useTemplateRef('roadmapView');
const detailView = useTemplateRef('detailView');
const portalView = useTemplateRef('portalView');
// 閉じる動きのあいだは、閉じる前のイシューを出しておく
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 最初の値。あとは下の watch
const shownIssueId = ref<string | null>(props.issueId);
let generation = 0;

const pendingCount = computed(() => props.emojiRequests.length + props.emojiChangeRequests.length);
const news = computed<ReadonlyMap<string, number>>(() => new Map(hataFeedTodoIssues(notifications.value, 'newComment').map(item => [item.issueId, item.count])));
const actions = computed<HataFeedTodo[]>(() => mobileHataFeedTodo(buildHataFeedTodo({
	questions: hataFeedTodoIssues(notifications.value, 'commentQuestion'),
	replies: hataFeedTodoIssues(notifications.value, 'newComment'),
	heldEmoji: ownEmoji.value.filter(request => request.status === 'held'),
	isStaff: props.isStaff,
	pendingEmoji: props.isStaff ? props.emojiRequests : [],
	pendingChanges: props.isStaff ? props.emojiChangeRequests : [],
	unassigned: unassigned.value,
})));

/** 「絵文字の審査履歴」の今週の件数（モデレーターだけ） */
async function loadWeekReviews(): Promise<void> {
	if (!props.isStaff) { weekReviews.value = null; return; }
	try {
		const response = await misskeyApi('hata/feedback/emoji-reviews' as never, { since: emojiReviewSince('week')?.toISOString(), limit: 0 } as never) as unknown as EmojiReviewLogResponse;
		weekReviews.value = response.counts;
	} catch {
		// 読めなければ、件数の一行を出さない
	}
}

async function reload(): Promise<void> {
	if (!$i) return;
	const request = ++generation;
	void loadWeekReviews();
	const data = await loadHataFeedHome({ projectId: props.projectId, userId: $i.id, isStaff: props.isStaff, issueList: false });
	if (request !== generation) return;
	notifications.value = data.notifications;
	trail.value = data.trail;
	unassigned.value = data.unassigned;
	ownEmoji.value = data.ownEmoji;
	mine.value = data.mine;
	ready.value = true;
	emit('unread', data.unreadCount);
}

async function reloadAll(): Promise<void> {
	await Promise.all([reload(), issuesView.value?.reload(), roadmapView.value?.reload(), portalView.value?.reload(), props.issueId != null ? detailView.value?.reload() : undefined]);
}

function selectTab(tab: HataFeedMobileTab): void {
	if (tab === props.tab) return;
	emit('tab', tab);
}

function onEmojiFocused(): void {
	focusEmoji.value = null;
	emit('focused');
}

function runTodo(item: HataFeedTodo): void {
	switch (item.go.kind) {
		case 'issue': emit('issue', item.go.issueId); break;
		case 'ownEmoji':
			focusEmoji.value = item.go.requestId;
			selectTab('emoji');
			break;
		case 'review': emit('review'); break;
		case 'unassigned':
			unassignedOnly.value = true;
			selectTab('issues');
			break;
	}
}

function onIssueChanged(): void {
	emit('changed');
	void reload();
	void issuesView.value?.reload();
}

/** 管理の画面から、そのイシューの画面へ（管理を閉じると、下の詳細が見える） */
function openFromManage(id: string): void {
	emit('closeManage');
	if (props.issueId !== id) emit('issue', id);
}

function onDetailClosed(): void {
	shownIssueId.value = null;
	detailNumber.value = null;
}

watch(() => props.issueId, id => { if (id != null) shownIssueId.value = id; });
watch(() => props.tab, () => { scroller.value?.scrollTo({ top: 0 }); });
watch(() => [props.projectId, props.isStaff] as const, () => { void reload(); });
watch(() => props.active, shown => { if (shown) void reload(); });
watch(() => props.focusOwn, id => { if (id != null) focusEmoji.value = id; }, { immediate: true });
onMounted(() => { void reload(); });
onActivated(() => { if (props.active) void reload(); });

defineExpose({ reload: reloadAll, markImported: (remote: Record<string, string>) => portalView.value?.markImported(remote) });
</script>

<style module>
.mobile { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; color: var(--hl-text); font-size: 15px; line-height: 1.6; word-break: auto-phrase; line-break: strict; }

.scroll { flex: 1; min-width: 0; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.scroll::-webkit-scrollbar { display: none; }

.alert { position: relative; flex: none; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-accent); cursor: pointer; animation: alertIn 0.5s cubic-bezier(0.2, 0.75, 0.2, 1) both; }

@keyframes alertIn { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }

.tabs { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }

.pill { position: absolute; inset: 0 auto 0 0; width: 50%; height: 40px; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); transition: transform 0.5s cubic-bezier(0.2, 0.75, 0.2, 1); }

.pill[data-tab='emoji'] { transform: translateX(100%); }

.tab { position: relative; z-index: 1; height: 40px; min-width: 0; padding: 0; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: color 0.45s; }

.tab[aria-selected='true'] { color: var(--hl-on-accent); }

.tabIcon { display: flex; animation: tabIcon 0.6s cubic-bezier(0.2, 0.75, 0.2, 1) both; }

.tabWord { animation: tabWord 1.1s cubic-bezier(0.2, 0.75, 0.2, 1) both; }

@keyframes tabIcon { 0% { opacity: 0; transform: scale(0.3) rotate(-35deg); } 55% { opacity: 1; transform: scale(1.2) rotate(6deg); } 100% { opacity: 1; transform: none; } }

@keyframes tabWord { 0%, 50% { opacity: 0; transform: translateY(8px); letter-spacing: 0.32em; filter: blur(3px); } 100% { opacity: 1; transform: none; letter-spacing: 0.02em; filter: blur(0); } }

.tabDot { width: 7px; height: 7px; border-radius: 999px; background: var(--hl-accent); }

/* 「アクションが必要です」。入れ物が .5 秒で伸び、中身は .15 秒遅れて浮かぶ。閉じるときは中身が先に消え、縮み終わってから見えなくする */
.fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.5s cubic-bezier(0.2, 0.75, 0.2, 1); }

.fold[data-open='true'] { grid-template-rows: 1fr; }

.foldInner { min-height: 0; overflow: hidden; }

.region { margin-top: 6px; padding: 0 6px 4px; display: flex; flex-direction: column; opacity: 0; visibility: hidden; transition: opacity 0.35s ease 0s, visibility 0s linear 0.5s; }

.fold[data-open='true'] .region { opacity: 1; visibility: visible; transition: opacity 0.35s ease 0.15s, visibility 0s linear 0s; }

.regionHead { height: 40px; padding: 0 4px; display: flex; align-items: center; gap: 8px; color: var(--hl-accent); }

.regionHead > b { flex: 1; font-size: 14px; }

.regionHead > button { width: 36px; height: 36px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.regionList { max-height: 275px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.action { height: 54px; padding: 0 4px; display: flex; align-items: center; gap: 10px; border-top: 1px solid var(--hl-line); }

.actionMark { flex: none; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; border-radius: 12px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.actionMark > img { width: 26px; height: 26px; object-fit: contain; }

.actionText { flex: 1; min-width: 0; font-size: 13px; font-weight: 700; }

.actionGo { flex: none; height: 34px; padding: 0 13px 0 10px; display: flex; align-items: center; gap: 4px; border: 0; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }

.headButton { flex: none; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

:is(.alert, .tab, .regionHead > button, .actionGo, .headButton):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.pill, .fold, .region) { transition: none; }

:global([data-motion='false']) :is(.tabIcon, .tabWord, .alert) { animation: none; }

@media (prefers-reduced-motion: reduce) {
	.pill, .fold, .region { transition: none; }

	.tabIcon, .tabWord, .alert { animation: none; }
}
</style>
