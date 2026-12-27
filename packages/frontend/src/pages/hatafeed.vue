<!-- SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div ref="pageRoot" class="hatady-scope hatafeed-scope" :class="$style.root" v-bind="feedScope" :data-look-wide="lookWide || undefined" :data-look-narrow="lookNarrow || undefined">
	<!-- 旗鯖fork(2026-11-24): data-look-wide は PC（Hatask のシェルの中）、data-look-narrow はスマホ。配色は Hatask のテーマ（utility/hatafeed-scope.ts） -->
	<div :class="$style.page" :data-look-wide="lookWide || undefined" :data-look-narrow="lookNarrow || undefined" :data-look-home="lookFillShown || undefined" :data-look-compact="lookWide && lookCompact || undefined">
		<!-- 旗鯖fork(2026-11-26 利用者の指摘): 読み込み中のマークは本文の場所の真ん中（前は上の方に出ていた） -->
		<div v-if="loading" class="hf-empty" :class="$style.loadingCenter"><HataAppLoading app="hatafeed" :size="36" :monochrome="!feedLight" :active="paneActive" :label="pageCopy.loading"/></div>
		<div v-else-if="error" class="hf-empty" role="alert">{{ error }}<button type="button" class="hy-secondary" @click="error = ''; init()">{{ pageCopy.reload }}</button></div>
		<p v-else-if="!canAccess" class="hf-empty">{{ pageCopy.unavailable }}</p>
		<!-- 旗鯖fork(2026-11-24): 新しいデザインの PC の全画面の詳細（通知などから開いたとき。一覧つきの詳細はイシューのタブ） -->
		<div v-else-if="issueId && lookWide" :class="$style.lookFull"><HataFeedLookIssueDetail ref="lookFullDetail" fullPage backable :issueId="issueId" :isStaff="isStaff" @back="goList" @changed="onChanged" @deleted="goList" @admin="openIssueAdmin"/></div>
		<main v-else :class="$style.main" :data-look-home="lookFillShown || undefined" :data-look-tab="lookFillShown ? activeTab : undefined" :data-look-compact="lookWide && lookCompact || undefined">
			<!-- 旗鯖fork(2026-11-24): スマホ（キャンバス HataFeedMobile）。詳細・ロードマップ・ベータは横から滑り込む面。ほかは PC（キャンバス HataFeedPC） -->
			<HataFeedMobile
				v-if="lookMobileShown" ref="lookMobile" :projectId="currentProjectId" :isStaff="isStaff" :canManage="canManage" :active="paneActive" :tab="activeTab === 'emoji' ? 'emoji' : 'issues'" :panel="lookMobilePanel" :issueId="issueId" :manageOpen="lookManage && isStaff" :manageIssueId="lookManageIssue" :canAddRoadmap="isStaff && currentProject != null" :reviewKind="lookEmojiKind" :reviewFocus="lookEmojiFocusReview" :focusOwn="lookEmojiFocusOwn"
				:emojiRequests="isStaff ? emojiRequests : []" :emojiChangeRequests="isStaff ? emojiChangeRequests : []" :emojiQuota="emojiQuota" :hosts="lookMobileHosts"
				@tab="selectMobileTab" @panel="selectMobilePanel" @issue="openIssue" @closeIssue="closeMobileIssue" @create="handleCreate" @review="openReviewQueue" @addRoadmap="addRoadmap" @openBeta="router.push($event as never)"
				@resubmit="requestEmojiAgain" @change="openEmojiChange" @reviewKind="lookEmojiKind = $event" @emojiChanged="onEmojiChanged" @focused="lookEmojiFocusOwn = null" @changed="onChanged" @unread="unreadCount = $event" @openManage="openIssueAdmin" @closeManage="lookManage = false" @projectsChanged="refreshProjects" @importRemote="openPortalImport"
			/>
			<HataFeedLookHome
				v-else-if="activeTab === 'home'" ref="lookHome" :projectId="currentProjectId" :isStaff="isStaff" :canManage="canManage" :active="paneActive" :ownEmojiRequests="ownEmojiRequests" :emojiRequests="emojiRequests" :emojiChangeRequests="emojiChangeRequests" :arrangement="lookHomeArrangement"
				@issue="openIssue" @navigate="navigateTab" @create="handleCreate" @ownEmoji="openLookOwnEmoji" @portal="openLookPortal" @review="openReviewQueue" @unassigned="openUnassigned" @notifications="openLookNotifications" @unread="unreadCount = $event"
			/>
			<!-- 旗鯖fork(2026-11-24): イシューの管理（キャンバス HataFeedIssueAdminPC）。モデレーターだけ。イシューのタブの中で開く -->
			<HataFeedIssueAdmin
				v-else-if="lookManageShown" ref="lookManageView" :projectId="currentProjectId" :active="paneActive" :issueId="lookManageIssue" :compact="lookManageCompact" :overlay="lookMobileHosts.overlay"
				@close="lookManage = false" @openIssue="openFromManage" @changed="onChanged" @projectsChanged="refreshProjects"
			/>
			<HataFeedLookIssues
				v-else-if="activeTab === 'issues'" ref="lookIssues" v-model:detailOpen="lookDetailOpen" :projectId="currentProjectId" :isStaff="isStaff" :active="paneActive" :selectedId="lookSelectedId" :unassigned="lookUnassigned" :compact="lookCompact"
				@select="lookSelectedId = $event" @changed="onChanged" @fullscreen="openIssuePage" @admin="openIssueAdmin" @clearUnassigned="lookUnassigned = false"
			/>
			<HataFeedLookRoadmap v-else-if="activeTab === 'roadmap'" ref="lookRoadmap" :projectId="currentProjectId" :active="paneActive" :canAdd="isStaff && currentProject != null" @issue="openIssue" @add="addRoadmap"/>
			<!-- 旗鯖fork(2026-11-24): 絵文字（キャンバス HataFeedEmojiPC・HataFeedEmojiAdminPC）。自分の申請は全員、審査はモデレーターだけ、ポータルはカスタム絵文字の管理の権限がある人だけ -->
			<HataFeedEmojiDesk
				v-else-if="activeTab === 'emoji'" ref="lookEmojiDesk" :isStaff="isStaff" :canManage="canManage" :active="paneActive" :view="lookEmojiView" :kind="lookEmojiKind" :quota="emojiQuota" :focusOwn="lookEmojiFocusOwn" :focusReview="lookEmojiFocusReview" :compact="lookEmojiCompact" :overlay="lookMobileHosts.overlay"
				@view="lookEmojiView = $event" @kind="lookEmojiKind = $event" @request="requestEmoji" @resubmit="requestEmojiAgain" @change="openEmojiChange" @changed="onEmojiChanged" @focused="lookEmojiFocusOwn = null" @reviewFocused="lookEmojiFocusReview = null" @importRemote="openPortalImport" @portalChanged="onChanged"
			/>
			<HataFeedLookBeta v-else @open="router.push($event as never)" @feedback="createIssue"/>
		</main>
	</div>
	<!-- 旗鯖fork(2026-11-24): 絵文字の申請・修正して再申請・画像の更新・取り下げ・取り消し（キャンバス HataFeedEmojiRequest*・HataFeedEmojiPC の modal）。シェルの重ねる面に出す -->
	<HataFeedEmojiRequestDialog v-if="lookEmojiRequest" :key="lookEmojiRequest.key" :initialName="lookEmojiRequest.initialName" :isStaff="isStaff" :manage="canManage" :remotes="lookEmojiRequest.remotes" :resubmit="lookEmojiRequest.resubmit" :phone="lookNarrow" :to="lookEmojiRequestTo" @close="lookEmojiRequest = null" @done="onEmojiChanged" @own="showOwnEmoji" @portal="showPortal" @imported="onPortalImported"/>
	<HataFeedEmojiChangeDialog v-if="lookEmojiChange" :key="`${lookEmojiChange.request.id}-${lookEmojiChange.kind}`" :request="lookEmojiChange.request" :kind="lookEmojiChange.kind" :phone="lookNarrow" :to="lookOverlay" @close="lookEmojiChange = null" @done="onEmojiChanged"/>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onActivated, onDeactivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import type { HataFeedCategory, HataFeedEmojiRequest, HataFeedEmojiChangeRequest } from '@/utility/hatafeed.js';
import { openAppSettings } from '@/utility/open-app-settings.js';
import type { HataFeedProject, HataFeedTab } from '@/utility/hatafeed-ui.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { openHataFeedEmojiNotification } from '@/utility/hatafeed-emoji-notification.js';
import HataAppLoading from '@/components/HataAppLoading.vue';
import HataFeedLookHome from '@/components/hatafeed/HataFeedLookHome.vue';
import HataFeedEmojiChangeDialog from '@/components/hatafeed/HataFeedEmojiChangeDialog.vue';
import HataFeedEmojiDesk from '@/components/hatafeed/HataFeedEmojiDesk.vue';
import HataFeedEmojiRequestDialog from '@/components/hatafeed/HataFeedEmojiRequestDialog.vue';
import HataFeedIssueAdmin from '@/components/hatafeed/HataFeedIssueAdmin.vue';
import type { PortalRemoteEmoji } from '@/utility/hatafeed-emoji-portal.js';
import type { EmojiReviewKind } from '@/utility/hatafeed-emoji-review.js';
import { canManageEmoji } from '@/utility/hatafeed-emoji-portal.js';
import { hataFeedAdminCompact, hataFeedEmojiCompact, hataFeedHomeArrangement, hataFeedIssuesCompact, useHataFeedWidth } from '@/utility/hatafeed-arrangement.js';
import HataFeedMobile from '@/components/hatafeed/HataFeedMobile.vue';
import type { HataFeedMobilePanel, HataFeedMobileTab } from '@/components/hatafeed/HataFeedMobile.vue';
import HataFeedLookIssues from '@/components/hatafeed/HataFeedLookIssues.vue';
import HataFeedLookIssueDetail from '@/components/hatafeed/HataFeedLookIssueDetail.vue';
import HataFeedLookRoadmap from '@/components/hatafeed/HataFeedLookRoadmap.vue';
import HataFeedLookBeta from '@/components/hatafeed/HataFeedLookBeta.vue';
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { hataFeedNotify, hataFeedProjectId, hataFeedTab } from '@/utility/hatafeed-ui.js';
import '@/components/hatady-fonts.scss';
import '@/components/hatafeed-ui.css';
import { useHataGoesDialogs } from '@/utility/hatagoes-dialogs.js';
import { useHataGoesPopup } from '@/utility/hatagoes-popup.js';
import { useHataMascotSuppression } from '@/utility/hata-mascot-suppression.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { showHataFeedTutorial } from '@/utility/hatafeed-tutorial-launcher.js';
import { definePage } from '@/page.js';
import { mainRouter, useRouter } from '@/router.js';
import { creatableCategoryKeys, emojiChangeError, hataFeedUnreadCount } from '@/utility/hatafeed.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const feedPageCopy = i18n.ts._hata._hatafeed._page;

const popup = useHataGoesPopup();

const props = withDefaults(defineProps<{ issueId?: string; number?: string; initialTab?: HataFeedTab; emojiRequestId?: string; emojiChangeRequestId?: string; /** カスタム絵文字ポータルを開く（従来の画面のお知らせから） */ portal?: string; newEmoji?: string; embedded?: boolean; requestedTab?: string; paneActive?: boolean }>(), { issueId: undefined, number: undefined, initialTab: undefined, emojiRequestId: undefined, emojiChangeRequestId: undefined, portal: undefined, newEmoji: undefined, embedded: false, requestedTab: undefined, paneActive: true });
useHataMascotSuppression(computed(() => props.paneActive));
const emit = defineEmits<{ exit: []; tabChange: [tab: string]; appearanceChange: [appearance: { theme: string; projectName?: string; cssVars?: Record<string, string> }] }>();
const hataGoesHost = inject(HATA_GOES_HOST, null);
// 旗鯖fork(2026-11-25 段階7): HataFeed 専用のテーマはやめて、Hatask のテーマで表示する
const { attrs: feedScope, light: feedLight } = useHataFeedScope();
const dialogs = useHataGoesDialogs();
const copy = i18n.ts._hata._hatafeed._home;
const copyx = i18n.tsx._hata._hatafeed._home;
const pageCopy = i18n.ts._hata._hatafeed._page;

const router = useRouter();

// 旗鯖fork: 「#番号」リンク(/hatafeed/n/:number)から来た場合、番号→idを解決して該当イシューへ。
async function resolveNumber() {
	const requestedNumber = props.number;
	try {
		const res = await misskeyApi('hata/feedback/issues/show', { number: parseInt(requestedNumber as string, 10) });
		if (props.number !== requestedNumber) return;
		router.replace('/hatafeed/:issueId', { params: { issueId: res.issue.id } });
	} catch {
		if (props.number !== requestedNumber) return;
		router.replace('/hatafeed');
	}
}

const loading = ref(true);
// 旗鯖fork(2026-11-25): HataFeed は Hatask のシェルの中だけで開く。幅の狭いシェルはスマホ（キャンバス HataFeedMobile）、ほかは PC（HataFeedPC）
const lookNarrow = computed(() => props.embedded && hataGoesHost?.wide?.value === false);
const lookWide = computed(() => props.embedded && !lookNarrow.value);
const lookMobile = useTemplateRef('lookMobile');
const lookReviewOpen = ref(false);
const lookPortalOpen = ref(false);
const lookMobileHosts = computed(() => ({ header: hataGoesHost?.feed?.header.value ?? null, caseHost: hataGoesHost?.feed?.caseHost.value ?? null, overlay: hataGoesHost?.feed?.overlay.value ?? null }));
/** 絵文字の申請の札を出す先（見えていないときは出さない） */
const lookOverlay = computed(() => props.paneActive ? lookMobileHosts.value.overlay : null);
// 旗鯖fork(2026-11-28 利用者の報告): Hatask や Hatady の画面を見ているときに＋メニューから「絵文字を追加／絵文字申請」を選ぶと、
// この画面（HataFeed）は見えていないので札の出し先が無く、何も起きなかった。ほかの画面の上で開いた札（anywhere）は、見えていなくても出す
const lookEmojiRequestTo = computed(() => lookEmojiRequest.value?.anywhere ? lookMobileHosts.value.overlay : lookOverlay.value);
const lookHome = useTemplateRef('lookHome');
const lookIssues = useTemplateRef('lookIssues');
const lookRoadmap = useTemplateRef('lookRoadmap');
const lookFullDetail = useTemplateRef('lookFullDetail');
/** イシューのタブで選んでいるイシュー（住所は変えない。通知などからは /hatafeed/:id で全画面の詳細） */
const lookSelectedId = ref<string | null>(null);
const lookUnassigned = ref(false);
/** 狭い窓（デッキ UI）で、イシューのタブの詳細を出しているか。タブを移ると閉じる（キャンバス HataFeedDeck の wdetail） */
const lookDetailOpen = ref(false);
/** イシューの管理（モデレーター）を開いているか・選んでおくイシュー */
const lookManage = ref(false);
const lookManageIssue = ref<string | null>(null);
const lookManageView = useTemplateRef('lookManageView');
/** 絵文字タブ（PC）の画面・審査の種類・開いておく申請 */
const lookEmojiDesk = useTemplateRef('lookEmojiDesk');
const lookEmojiView = ref<'own' | 'review' | 'portal'>('own');
const lookEmojiKind = ref<EmojiReviewKind>('add');
const lookEmojiFocusOwn = ref<string | null>(null);
const lookEmojiFocusReview = ref<{ id: string; change: boolean } | null>(null);
/** 開いている申請の札（修正して再申請なら、元の申請）と、変更の申請の札 */
const lookEmojiRequest = ref<{ key: number; initialName?: string; resubmit: HataFeedEmojiRequest | null; remotes: PortalRemoteEmoji[] | null; /** ほかのアプリの画面の上で開いた（＋メニューから） */ anywhere: boolean } | null>(null);
const lookEmojiChange = ref<{ request: HataFeedEmojiRequest; kind: 'updateImage' | 'withdraw' | 'cancel' } | null>(null);

const canAccess = ref(false);
const isStaff = ref(false);
/** 絵文字を、申請でなく直接追加・管理できる（管理者と、カスタム絵文字の管理の権限を持つ人） */
const canManage = canManageEmoji();
const refreshing = ref(false);

const projects = ref<HataFeedProject[]>([]);
const currentProjectId = hataFeedProjectId;

// 旗鯖fork: バッジは共有の状態を見る(標準通知から既読にしたときも消えるように)。
const unreadCount = hataFeedUnreadCount;
const emojiRequests = ref<HataFeedEmojiRequest[]>([]);
const emojiChangeRequests = ref<HataFeedEmojiChangeRequest[]>([]);
const emojiQuota = ref<{ limit: number; remaining: number; resetAt?: string | null } | null>(null);

const issueId = computed(() => props.issueId ?? null);
const currentProject = computed(() => projects.value.find(project => project.id === currentProjectId.value));
const projectName = computed(() => currentProject.value?.name ?? copy.noProjects);

// アクティブなタブ
const activeTab = ref<HataFeedTab>(props.initialTab ?? hataFeedTab.value);
// 旗鯖fork(2026-11-24): 新しいデザインのスマホを出しているとき（イシューの詳細は、その上に横から滑り込む）
const lookMobileShown = computed(() => lookNarrow.value && canAccess.value && !loading.value && !error.value);
const lookMobilePanel = computed<HataFeedMobilePanel | null>(() => lookPortalOpen.value && canManage ? 'portal' : lookReviewOpen.value && isStaff.value ? 'review' : activeTab.value === 'roadmap' || activeTab.value === 'beta' ? activeTab.value : null);
// 旗鯖fork(2026-11-24): 新しいデザインの画面を出しているとき（読み込み中・全画面の詳細のあいだは出さない）
const lookFillShown = computed(() => lookWide.value && !issueId.value && canAccess.value && !loading.value && !error.value);
const pageRoot = useTemplateRef('pageRoot');
// 旗鯖fork(2026-11-24): デッキの窓（キャンバス HataFeedDeck）は、窓の幅でホームの並びとイシューの出し方を変える
const lookWidth = useHataFeedWidth(pageRoot);
const lookHomeArrangement = computed(() => hataFeedHomeArrangement(lookWidth.value));
const lookCompact = computed(() => hataFeedIssuesCompact(lookWidth.value));
const lookManageShown = computed(() => lookFillShown.value && activeTab.value === 'issues' && lookManage.value && isStaff.value);
const lookManageCompact = computed(() => hataFeedAdminCompact(lookWidth.value));
const lookEmojiCompact = computed(() => hataFeedEmojiCompact(lookWidth.value));
watch(activeTab, tab => { if (tab !== 'beta') hataFeedTab.value = tab; }, { flush: 'sync' });

onActivated(() => {
	tutorialActive = props.embedded && props.paneActive;
	if (loading.value) return;
	const tab = embeddedTab();
	if (activeTab.value !== tab) selectTab(tab);
	if (canAccess.value) refreshProjects();
	maybeShowTutorial();
});

const ownEmojiRequests = ref<HataFeedEmojiRequest[]>([]);
const error = ref('');

let tutorialActive = props.embedded && props.paneActive;
let stopTutorial: (() => void) | undefined;
/** 自分のイシューがあるか。はじめての人向けの案内か、新しくなった所の案内かを決めるのに使う */
const hasOwnIssue = ref(false);
/** 案内の種類を決める物（自分のイシュー・絵文字申請）を読み終えたか。読み終わるまで案内は出さない */
let activityLoaded = false;

async function maybeShowTutorial() {
	if (!tutorialActive || !activityLoaded || loading.value || !canAccess.value || error.value || issueId.value || props.number) return;
	const hasExistingActivity = ownEmojiRequests.value.length > 0 || hasOwnIssue.value || projects.value.some(project => !project.isOfficial && project.ownerId === $i?.id);
	const stop = await showHataFeedTutorial({ isActive: () => tutorialActive && !issueId.value, isStaff: isStaff.value, canManage, hasExistingActivity, popup });
	if (!stop) return;
	if (tutorialActive) stopTutorial = stop;
	else stop?.();
}

function stopOwnedTutorial() { tutorialActive = false; stopTutorial?.(); }

onDeactivated(stopOwnedTutorial);
onUnmounted(stopOwnedTutorial);

async function init() {
	loading.value = true;
	try {
		// プロジェクトは並べて読み始める。使えない人の分はサーバーが断るので、その失敗は捨てる
		const projectsLoaded = loadProjects();
		projectsLoaded.catch(() => {});
		const av = await misskeyApi('hata/feedback/available', {});
		canAccess.value = av.available;
		isStaff.value = av.isStaff;
		if (!canAccess.value) return;
		await projectsLoaded;
	} catch {
		error.value = pageCopy.loadError;
	} finally {
		loading.value = false;
	}
	if (canAccess.value && !error.value) await loadDetails();
}

/** 最初の画面を出すのに要らない物は、画面を出してから読む */
async function loadDetails() {
	// 未読の数は、スマホの画面と PC のホームが自分の読み込みで知らせる
	const homeCountsUnread = lookMobileShown.value || (lookFillShown.value && activeTab.value === 'home');
	try {
		await Promise.all([loadOwnIssue(), homeCountsUnread ? undefined : loadNotifications(), loadEmojiRequests()]);
	} catch {
		// 読めなかった分は出さない（それぞれの画面が自分で読み直す）
		return;
	}
	activityLoaded = true;
	maybeShowTutorial();
}

async function loadProjects() {
	projects.value = await misskeyApi('hata/feedback/projects', {}) as HataFeedProject[];
	currentProjectId.value = currentProject.value?.id ?? projects.value[0]?.id ?? null;
}

async function loadOwnIssue() {
	if ($i == null || currentProjectId.value == null) return;
	const own = await misskeyApi('hata/feedback/issues', { projectId: currentProjectId.value, createdById: $i.id, includeClosed: true, limit: 1 }).catch(() => []);
	hasOwnIssue.value = own.length > 0;
}

async function refreshProjects() {
	try {
		await loadProjects();
	} catch {
		hataFeedNotify(pageCopy.projectsLoadError);
	}
}

/** 見出しのプロジェクト名から、プロジェクトの切り替え・概要 */
async function openProjectSwitch() {
	const selected = currentProject.value;
	if (!selected) {
		if (isStaff.value) await openDisplaySettings('projects');
		else hataFeedNotify(copy.noProjects);
		return;
	}
	const projectItems = projects.value.map(project => ({
		id: project.id,
		name: project.name + (project.suspended ? copy.suspendedSuffix : ''),
		icon: project.suspended ? 'ti ti-player-pause' : project.isOfficial ? 'ti ti-flag-2' : 'ti ti-cube',
	}));
	const component = (await import('@/components/HataFeedProjectSheet.vue')).default;
	const { dispose } = popup(component, {
		title: feedPageCopy.project, currentId: currentProjectId.value,
		projects: projectItems,
	}, { select: selectProject, overview: () => { void showProjectOverview(selected); }, closed: () => dispose() });
}

// 旗鯖fork: 未読件数のみ取得(シェルのベルのバッジ用)。一覧はシェルの通知の画面が担う。
async function loadNotifications() {
	const res = await misskeyApi('hata/feedback/notifications', { limit: 1 });
	unreadCount.value = res.unreadCount;
}

async function loadEmojiRequests() {
	const [own, pending, changes] = await Promise.all([
		misskeyApi('hata/feedback/emoji-requests', { mine: true, limit: 20 }),
		isStaff.value ? misskeyApi('hata/feedback/emoji-requests', { status: 'pending', limit: 20 }) : Promise.resolve([]),
		isStaff.value ? misskeyApi('hata/feedback/emoji-change-requests', { status: 'pending', limit: 20 }) : Promise.resolve([]),
	]);
	ownEmojiRequests.value = own as unknown as HataFeedEmojiRequest[];
	emojiRequests.value = isStaff.value ? pending as unknown as HataFeedEmojiRequest[] : ownEmojiRequests.value;
	emojiChangeRequests.value = changes as unknown as HataFeedEmojiChangeRequest[];
	emojiQuota.value = await misskeyApi('hata/feedback/emoji-quota', {}).catch(() => null);
}

function selectProject(id: string) {
	currentProjectId.value = id;
	if (issueId.value) { activeTab.value = 'home'; router.push('/hatafeed'); }
}

function openIssue(id: string) {
	// 新しいデザインの PC では、イシューのタブの中の詳細で開く（一覧と並べて見られる）
	if (lookWide.value && !issueId.value) {
		lookSelectedId.value = id;
		lookUnassigned.value = false;
		lookDetailOpen.value = true;
		navigateTab('issues');
		return;
	}
	router.push('/hatafeed/:issueId', { params: { issueId: id } });
}

function openBeta() {
	activeTab.value = 'beta';
	if (props.initialTab !== 'beta') router.push('/hatafeed/beta');
}

function goList() { navigateTab('issues'); }

function onChanged() { hataGoesHost?.changed(); }

async function createIssue() { await createIssueWithSignal(); }

// 旗鯖fork(2026-11-24): ＋メニューの「不具合を報告」などは、種類を選んだ状態で開く
function issueKindCategory(kind: string): HataFeedCategory | undefined {
	const category = kind.startsWith('issue:') ? kind.slice('issue:'.length) : '';
	return (creatableCategoryKeys as readonly string[]).includes(category) ? category as HataFeedCategory : undefined;
}

async function createIssueWithSignal(signal?: AbortSignal, initialCategory?: HataFeedCategory) {
	if (signal?.aborted) return;
	const project = currentProject.value;
	if (!project) { hataFeedNotify(copy.noProjects); return; }
	const component = (await import('@/components/HataFeedIssueWizard.vue')).default;
	if (signal?.aborted) return;
	const { dispose } = popup(component, {
		projectId: project.id,
		projects: projects.value,
		initialCategory,
	}, {
		done: () => { void Promise.all(lookReloads()); onChanged(); },
		closed: () => dispose(),
	});
}

function requestEmoji() { openLookEmojiRequest(null); }

// HATabo から受け取るのは名前の候補だけ。直接追加の権限と入力・同意は通常の申請画面で確認する。
function openLinkedNewEmoji() {
	if (!canAccess.value || props.newEmoji == null || lookEmojiRequest.value) return;
	const name = props.newEmoji.trim();
	openLookEmojiRequest(null, undefined, null, false, /^[a-z0-9_]{1,128}$/i.test(name) ? name : undefined);
	router.replaceByPath('/hatafeed?tab=emoji');
}

watch(() => props.newEmoji, openLinkedNewEmoji);

// 旗鯖fork(2026-11-24): 新しいデザインの申請の札。＋メニューから開いたときは、閉じるように言われたら閉じる
let lookEmojiRequestKey = 0;

function openLookEmojiRequest(resubmit: HataFeedEmojiRequest | null, signal?: AbortSignal, remotes: PortalRemoteEmoji[] | null = null, anywhere = false, initialName?: string) {
	const key = ++lookEmojiRequestKey;
	lookEmojiRequest.value = { key, resubmit, remotes, anywhere, initialName };
	signal?.addEventListener('abort', () => { if (lookEmojiRequest.value?.key === key) lookEmojiRequest.value = null; }, { once: true });
}

/** ポータルで選んだリモートの絵文字を、表で確認して追加する */
function openPortalImport(emojis: PortalRemoteEmoji[]) { openLookEmojiRequest(null, undefined, emojis); }

/** 修正して再申請 */
function requestEmojiAgain(request: HataFeedEmojiRequest) { openLookEmojiRequest(request); }

/** 申請・変更の申請・審査のあとの読み直し */
function onEmojiChanged() {
	void loadEmojiRequests().catch(() => {});
	void Promise.all(lookReloads());
	onChanged();
}

/** 申請の札の「申請の状況を確認する」 */
function showOwnEmoji() {
	lookEmojiRequest.value = null;
	openLookOwnEmoji();
	showEmojiTabInShell();
}

/** 追加のあとの「カスタム絵文字で見る」 */
function showPortal() {
	lookEmojiRequest.value = null;
	openLookPortal();
	showEmojiTabInShell();
}

/** ほかのアプリの画面の上で開いた札から来たときは、シェルの表示も HataFeed の絵文字タブへ移す（見えていないと、移った先が見えない） */
function showEmojiTabInShell() {
	if (props.embedded && !props.paneActive) hataGoesHost?.home?.navigate('/hatafeed?tab=emoji');
}

/** 表で確認して追加したあと。ポータルの「追加済み」の印と一覧に反映する */
function onPortalImported(remote: Record<string, string>) {
	void lookEmojiDesk.value?.markImported(remote);
	void lookMobile.value?.markImported(remote);
}

/** 絵文字の審査（モデレーターだけ） */
function openReviewQueue() { if (isStaff.value) openLookReview('add'); }

// 旗鯖fork: プロジェクトの概要(タイトル/ジャンル/説明/リポジトリURL)を表示する。
async function showProjectOverview(project: HataFeedProject) {
	const lines: string[] = [];
	if (project.genre) lines.push(copyx.genreValue({ genre: project.genre }));
	if (project.description) lines.push(project.description);
	if (project.url) lines.push(copyx.repositoryValue({ url: project.url }));
	if (lines.length === 0) lines.push(copy.noProjectDescription);
	const { dispose } = popup((await import('@/components/HataFeedProjectSheet.vue')).default, { title: project.name, lines }, { closed: () => dispose() });
}

// スタッフ: 近々の修正・改善予定を掲示する。ロードマップ専用の作成画面(ウィザード)を開く。
async function addRoadmap() {
	const project = currentProject.value;
	if (!isStaff.value || !project) return;
	const { dispose } = popup((await import('@/components/HataFeedRoadmapWizard.vue')).default, { projectId: project.id, isInitialProject: project.isOfficial }, {
		done: () => { void Promise.all(lookReloads()); onChanged(); },
		closed: () => dispose(),
	});
}

watch(() => props.issueId, (v, old) => {
	if (old != null && v == null) { loadNotifications(); maybeShowTutorial(); }
});
watch(() => props.number, (number, previous) => {
	if (number && number !== previous) void resolveNumber();
});

onMounted(() => {
	// 旗鯖fork(2026-11-25): 単独の画面はやめた。シェルの外のルーター（通報の確認の中など）から開かれたときは、Hatask の中の HataFeed へ送る
	if (!props.embedded) { mainRouter.pushByPath(router.getCurrentFullPath()); return; }
	if (props.number) void resolveNumber();
	init().then(() => {
		selectTab(embeddedTab());
		openLinkedEmojiRequest();
		openLinkedPortal();
		openLinkedNewEmoji();
	});
});

/** 住所に portal があれば、ポータルを開く（従来の画面のお知らせの「ポータルを開く」） */
function openLinkedPortal() {
	if (!canAccess.value || props.portal == null) return;
	openLookPortal();
	// 住所に残すと、次に同じところから来たときに開かない
	router.replaceByPath('/hatafeed?tab=emoji');
}

function openLinkedEmojiRequest() {
	if (canAccess.value && (props.emojiRequestId || props.emojiChangeRequestId)) void openEmojiNotification({ emojiRequestId: props.emojiRequestId, emojiChangeRequestId: props.emojiChangeRequestId });
}

/** 通知・検索から開く絵文字の申請。審査（モデレーター）か自分の申請の画面で開く。どちらでもないもの（ほかの人の処理済みの申請・見つからない申請）は知らせるだけ */
async function openEmojiNotification(refs: { emojiRequestId?: string | null; emojiChangeRequestId?: string | null }) {
	try {
		if (!await openLookEmojiNotification(refs)) await openHataFeedEmojiNotification(refs, dialogs.alert);
	} catch (failure) {
		await dialogs.alert({ type: 'error', text: emojiChangeError(failure) });
	}
}

async function openLookEmojiNotification(refs: { emojiRequestId?: string | null; emojiChangeRequestId?: string | null }): Promise<boolean> {
	if (refs.emojiChangeRequestId) {
		if (isStaff.value) { openLookReview('chg', { id: refs.emojiChangeRequestId, change: true }); return true; }
		const [change] = await misskeyApi('hata/feedback/emoji-change-requests', { id: refs.emojiChangeRequestId, limit: 1 }) as unknown as HataFeedEmojiChangeRequest[];
		if (change?.requestedBy?.id !== $i?.id) return false;
		openLookOwnEmoji(change.originalRequestId);
		return true;
	}
	if (!refs.emojiRequestId) return false;
	const [request] = await misskeyApi('hata/feedback/emoji-requests', { id: refs.emojiRequestId, limit: 1 }) as unknown as HataFeedEmojiRequest[];
	if (!request) return false;
	if (isStaff.value && ['pending', 'held'].includes(request.status)) openLookReview('add', { id: request.id, change: false });
	// 再申請に置き換わった申請は一覧に出ないので、置き換わった先を開く
	else if (request.requestedBy?.id === $i?.id) openLookOwnEmoji(request.resubmittedById && request.status === 'cancelled' ? request.resubmittedById : request.id);
	else return false;
	return true;
}

/** 絵文字の審査を開く（PC は絵文字タブの中、スマホは横から滑り込む面） */
function openLookReview(kind: EmojiReviewKind, focus: { id: string; change: boolean } | null = null) {
	lookEmojiKind.value = kind;
	lookEmojiFocusReview.value = focus;
	lookEmojiView.value = 'review';
	if (lookNarrow.value) {
		activeTab.value = 'emoji';
		if (issueId.value) closeMobileIssue();
		lookPortalOpen.value = false;
		lookReviewOpen.value = true;
		return;
	}
	openLookEmojiTab();
}

function openLookEmojiTab() {
	if (issueId.value) router.pushByPath('/hatafeed?tab=emoji');
	else navigateTab('emoji');
}

/** カスタム絵文字ポータルを開く（PC は絵文字タブの中、スマホは横から滑り込む面） */
function openLookPortal() {
	if (!canManage) return;
	lookEmojiView.value = 'portal';
	if (lookNarrow.value) {
		activeTab.value = 'emoji';
		if (issueId.value) closeMobileIssue();
		lookReviewOpen.value = false;
		lookPortalOpen.value = true;
		return;
	}
	openLookEmojiTab();
}

/** 自分の申請を開く */
function openLookOwnEmoji(id: string | null = null) {
	lookEmojiFocusOwn.value = id;
	lookEmojiView.value = 'own';
	if (lookNarrow.value) {
		selectMobileTab('emoji');
		if (issueId.value) closeMobileIssue();
		return;
	}
	openLookEmojiTab();
}

watch([() => props.emojiRequestId, () => props.emojiChangeRequestId], openLinkedEmojiRequest);
watch(() => props.portal, openLinkedPortal);

/** シェルの見出しの更新 */
async function refreshAll() {
	if (refreshing.value) return;
	refreshing.value = true;
	const results = await Promise.allSettled([loadProjects(), loadNotifications(), loadEmojiRequests(), ...lookReloads()]);
	if (results.some(result => result.status === 'rejected')) hataFeedNotify(pageCopy.refreshPartial);
	else hataFeedNotify(pageCopy.refreshed);
	refreshing.value = false;
}

definePage(() => ({
	title: 'HataFeed',
	icon: 'ti ti-message-report',
	hataApp: 'hatafeed',
}));

// 旗鯖fork(2026-11-24): 新しいデザインの「通知をすべて表示」は、シェルの通知の画面（HataFeed のタブ）
function openLookNotifications() { hataGoesHost?.home?.notifications(); }

/** 新しいデザインの画面の読み直し（出している画面だけ） */
function lookReloads(): Promise<void>[] {
	return [lookHome.value, lookIssues.value, lookManageView.value, lookRoadmap.value, lookEmojiDesk.value, lookMobile.value, lookFullDetail.value].flatMap(view => view ? [view.reload()] : []);
}

/** スマホの2タブ。絵文字は全員（自分の申請とできること） */
function selectMobileTab(tab: HataFeedMobileTab) {
	lookReviewOpen.value = false;
	lookPortalOpen.value = false;
	activeTab.value = tab === 'emoji' ? 'emoji' : 'home';
}

/** スマホの横から滑り込む面。閉じると、開いたときのタブに戻る */
function selectMobilePanel(panel: HataFeedMobilePanel | null) {
	if (panel === 'review') { openLookReview('log'); return; }
	if (panel === 'portal') { openLookPortal(); return; }
	if (panel != null) { activeTab.value = panel; return; }
	if (lookPortalOpen.value) {
		lookPortalOpen.value = false;
		lookEmojiView.value = 'own';
		return;
	}
	if (lookReviewOpen.value) {
		lookReviewOpen.value = false;
		lookEmojiFocusReview.value = null;
		return;
	}
	activeTab.value = 'home';
	if (props.initialTab === 'beta') router.push('/hatafeed');
}

/** スマホの詳細を閉じる。履歴を増やさないよう、今の住所を一覧に置き換える */
function closeMobileIssue() { router.replaceByPath(`/hatafeed?tab=${activeTab.value}`); }

/** 自分の絵文字の 画像の更新・取り下げの申請・申請の取り消し */
function openEmojiChange(request: HataFeedEmojiRequest, kind: 'updateImage' | 'withdraw' | 'cancel') { lookEmojiChange.value = { request, kind }; }

/** 新しいデザインの「全画面で表示」 */
function openIssuePage(id: string) { router.push('/hatafeed/:issueId', { params: { issueId: id } }); }

/** ホームの「担当未定のイシュー」。イシューのタブを、担当の決まっていないものだけで開く */
function openUnassigned() {
	lookUnassigned.value = true;
	navigateTab('issues');
}

/** イシューの管理（モデレーター）を開く。PC はイシューのタブの中、スマホは横から滑り込む面 */
function openIssueAdmin(id: string | null) {
	if (!isStaff.value) {
		if (id != null) openIssuePage(id);
		return;
	}
	lookManageIssue.value = id;
	lookManage.value = true;
	if (lookNarrow.value) return;
	if (issueId.value) router.pushByPath('/hatafeed?tab=issues');
	else navigateTab('issues');
}

/** ＋メニューの「イシューの管理」。見ているイシューがあれば、それを選んで開く */
function openIssueAdminFromMenu() {
	openIssueAdmin(issueId.value ?? (lookCompact.value && !lookDetailOpen.value ? null : lookSelectedId.value));
}

/** 管理の画面から、そのイシューの画面へ */
function openFromManage(id: string) {
	lookManage.value = false;
	openIssue(id);
}

function navigateTab(tab: HataFeedTab) {
	if (tab === 'emoji' && lookNarrow.value) { selectMobileTab('emoji'); return; }
	if (tab === 'beta') { openBeta(); return; }
	selectTab(tab);
	if (issueId.value || props.initialTab === 'beta') router.push('/hatafeed');
}

function selectTab(tab: HataFeedTab) { activeTab.value = tab; }

function handleCreate(kind: 'emoji' | 'issue') {
	if (kind === 'emoji') requestEmoji();
	else createIssue();
}

async function openDisplaySettings(initialSection?: string) {
	// 旗鯖fork(2026-12-20): 新しい設定画面の端末では、設定画面のそのアプリのページへ移る（utility/open-app-settings.ts）
	await openAppSettings('hatafeed', initialSection, async () => {
		const { dispose } = popup((await import('@/components/HataFeedDisplaySettings.vue')).default, { initialSection }, { projectsChanged: refreshProjects, closed: () => dispose() });
	});
}

function embeddedTab(): HataFeedTab {
	const tab = props.requestedTab;
	return tab === 'home' || tab === 'issues' || tab === 'roadmap' || tab === 'beta' || tab === 'emoji' ? tab : 'home';
}

watch(() => props.requestedTab, () => {
	// スマホの新しいデザインでは、詳細（/hatafeed/:id）を開いても後ろのタブはそのまま
	if (lookNarrow.value && issueId.value) return;
	if (props.embedded && !loading.value && canAccess.value) selectTab(embeddedTab());
});
watch(activeTab, tab => { if (props.embedded && props.paneActive && tab !== embeddedTab()) emit('tabChange', tab); });
watch([activeTab, issueId], () => { if (activeTab.value !== 'issues' || issueId.value) lookDetailOpen.value = false; });
watch(activeTab, tab => { if (lookWide.value && tab !== 'issues') lookManage.value = false; });
watch(projectName, name => { if (props.embedded) emit('appearanceChange', { theme: 'look', projectName: name }); }, { immediate: true });
watch(() => props.paneActive, active => {
	if (!props.embedded) return;
	if (!active) stopOwnedTutorial();
	else { tutorialActive = true; void loadNotifications(); void maybeShowTutorial(); }
});
let goesOwnerDisposed = false;
const goesReadyWaiters = new Set<() => void>();

watch(loading, pending => {
	if (!pending) { for (const resolve of goesReadyWaiters) resolve(); goesReadyWaiters.clear(); }
});

async function waitForGoesOwner(signal?: AbortSignal): Promise<boolean> {
	if (loading.value && !goesOwnerDisposed) await new Promise<void>(resolve => goesReadyWaiters.add(resolve));
	if (goesOwnerDisposed || signal?.aborted) return false;
	if (!canAccess.value || error.value) { await dialogs.alert({ type: 'error', text: error.value || pageCopy.unavailable }); return false; }
	return true;
}

onUnmounted(() => {
	goesOwnerDisposed = true;
	for (const resolve of goesReadyWaiters) resolve();
	goesReadyWaiters.clear();
});
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- The owner registration is fixed for this mounted pane.
const unregisterHataGoes = props.embedded ? hataGoesHost?.register('hatafeed', {
	openSettings: openDisplaySettings,
	// 見出しの選んでいるタブをもう一度押すと、狭い窓の詳細を閉じて一覧へ戻る
	reselect() {
		lookDetailOpen.value = false;
		lookManage.value = false;
		lookEmojiView.value = 'own';
	},
	async openProjectSwitch() {
		if (!await waitForGoesOwner() || !props.paneActive) return;
		await openProjectSwitch();
	},
	async create(kind, signal?: AbortSignal) {
		if (signal?.aborted || !await waitForGoesOwner(signal) || signal?.aborted) return;
		// 旗鯖fork(2026-11-28): ほかのアプリの画面を見ているとき（この画面は見えていない）も、その画面の上に札を出す
		if (kind === 'emoji') openLookEmojiRequest(null, signal, null, !props.paneActive);
		// 旗鯖fork(2026-11-24): 新しいデザインの＋メニューから
		else if (kind === 'ownEmoji') openLookOwnEmoji();
		else if (kind === 'portal') openLookPortal();
		else if (kind === 'addRoadmap') await addRoadmap();
		else if (kind === 'review') openReviewQueue();
		else if (kind === 'admin') openIssueAdminFromMenu();
		else await createIssueWithSignal(signal, issueKindCategory(kind));
	},
	refresh: refreshAll,
	async openResult(kind, id) {
		if (!await waitForGoesOwner() || !props.paneActive) return;
		if (kind === 'issue') openIssue(id);
		else if (kind === 'emojiRequest') await openEmojiNotification({ emojiRequestId: id });
		else if (kind === 'emojiChangeRequest') await openEmojiNotification({ emojiChangeRequestId: id });
		else if (kind === 'project') {
			await refreshProjects();
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- The active pane can change while refreshProjects awaits.
			if (!props.paneActive) return;
			const project = projects.value.find(item => item.id === id);
			if (!project) { await dialogs.alert({ type: 'error', text: feedPageCopy.projectNotFound }); return; }
			selectProject(project.id);
			navigateTab('issues');
		} else await dialogs.alert({ type: 'error', text: feedPageCopy.searchDetailFailed });
	},
}) : undefined;
onUnmounted(() => unregisterHataGoes?.());
</script>

<style module src="../components/hatafeed-page.module.css"></style>
