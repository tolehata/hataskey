<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="[]" :swipable="true" :notification="notification">
	<!-- 旗鯖fork: 画面中央上部のピル型タブ (Hataskey UI 統一デザイン) -->
	<div :class="$style.htkPillTabs">
		<div ref="capsuleEl" :class="$style.htkPillCapsule" data-notification-capsule :data-connection="connectionStripOpen" :data-pull-phase="pullPhase" :data-pull-motion="pullRefresh.motion.value ? true : undefined" :style="pullPhase ? pullRefresh.style.value : undefined">
			<nav :class="$style.htkPillTabsInner" :aria-label="i18n.ts.notifications" :inert="pullRefresh.state.value.height > 8">
				<!-- 旗鯖fork: 選んだタブの塗りは 1 つのピルで描き、切り替えたら前のタブから滑らせる。字は幅が開く・閉じるのに合わせて出入りする -->
				<HataSlidingPill :selected="tab"/>
				<button v-for="t in headerTabs" :key="t.key" type="button" :class="[$style.htkPillTab, { [$style.htkPillTabActive]: tab === t.key }]" :aria-label="t.title" :aria-current="tab === t.key ? 'page' : undefined" @click="tab = t.key">
					<i v-if="t.icon" :class="t.icon" aria-hidden="true"></i>
					<Transition :css="pillMotion()" :duration="HATA_SLIDING_PILL_MS" :enterFromClass="$style.htkPillLabelHidden" :enterActiveClass="$style.htkPillLabelEnterActive" :leaveActiveClass="$style.htkPillLabelLeaveActive" :leaveToClass="$style.htkPillLabelHidden">
						<span v-if="tab === t.key" :class="$style.htkPillLabel"><span>{{ t.title }}</span></span>
					</Transition>
				</button>
			</nav>
			<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 切断の帯はタブの下（引っ張って更新で伸びるのと同じ所）に入れる -->
			<MkConnectionStrip v-if="connectionOwned" place="case"/>
			<div v-if="useCapsulePull" :class="$style.pullPrompt" role="status" aria-atomic="true">
				<i v-if="pullPhase" class="ti ti-refresh" :class="$style.pullIcon" aria-hidden="true"></i>
				<span>{{ pullPrompt }}</span>
			</div>
		</div>
		<MkConnectionOutline v-if="connectionOwned" :target="capsuleEl" :radius="23"/>
	</div>
	<div ref="pullTarget" :class="{['_spacer']: !notification }" style="--MI_SPACER-w: 800px;">
		<MkStreamingNotificationsTimeline
			v-if="isNotificationTab"
			:key="notificationBrand"
			ref="notificationTimeline"
			data-notification-surface
			:class="[$style.notifications, { [$style.noRadius]: notification }]"
			:brand="notificationBrand"
			:includeBrands="includeBrands"
			:includeHataskApp="includeHataskApp"
			:excludeTypes="excludeTypes"
			:includeHatadySubtypes="includeHatadySubtypes"
			:excludeBots="excludeBots"
			:pullToRefresh="!useCapsulePull"
			:active="props.active"
		/>
		<MkNotesTimeline v-else-if="tab === 'mentions'" key="mentions" :paginator="mentionsPaginator" :notification="notification" :pullToRefresh="!useCapsulePull"/>
		<MkNotesTimeline v-else-if="tab === 'directNotes'" key="directNotes" :paginator="directNotesPaginator" :notification="true" :pullToRefresh="!useCapsulePull"/>
		<!-- 旗鯖fork: コンカレントの通知を外部の通知として同じページに並べる -->
		<ConcrntNotificationList v-else-if="tab === 'concrnt'" ref="concrntList" key="concrnt"/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, markRaw, onActivated, onBeforeUnmount, onDeactivated, onMounted, provide, ref, useTemplateRef, watch } from 'vue';
import { notificationTypes, hatadyNotificationSubtypes } from 'cherrypick-js';
import { getScrollContainer } from '@@/js/scroll.js';
import MkStreamingNotificationsTimeline from '@/components/MkStreamingNotificationsTimeline.vue';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import MkConnectionStrip from '@/components/MkConnectionStrip.vue';
import MkConnectionOutline from '@/components/MkConnectionOutline.vue';
import HataSlidingPill from '@/components/HataSlidingPill.vue';
import { connectionStatus, useConnectionHost } from '@/utility/connection-status.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { deviceKind } from '@/utility/device-kind.js';
import { globalEvents } from '@/events.js';
import { hataNotificationView, setHataNotificationView } from '@/utility/hatasaba-device-prefs.js';
import { NOTIFICATION_FILTER_CATEGORIES, HATASK_NOTIFICATION_TYPES, STANDARD_NOTIFICATION_TYPES } from '@/utility/notification-filter.js';
import type { HataNotificationBrand, HataNotificationCategory } from '@/utility/hatasaba-device-prefs.js';
import { miLocalStorage } from '@/local-storage.js';
import { prefer } from '@/preferences.js';
import { Paginator } from '@/utility/paginator.js';
import { attachNavbarPullGesture, createNavbarPullRefresh, navbarPullRefreshKey, notificationNavbarPullKey } from '@/utility/navbar-pull-refresh.js';
import { $i } from '@/i.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
import { HATA_SLIDING_PILL_MS, hataPrefersReducedMotion } from '@/utility/hata-sliding-pill.js';

const ConcrntNotificationList = defineAsyncComponent(() => import('@/components/concrnt/ConcrntNotificationList.vue'));

// The notification page owns its gesture independently of the timeline navbar.
provide(navbarPullRefreshKey, null);

onMounted(() => {
	if (miLocalStorage.getItem('hataNotificationView') == null) {
		setHataNotificationView({ excludeBots: prefer.r.notificationExcludeBots.value });
	}
});

type NoteTab = 'mentions' | 'directNotes' | 'concrnt';
const noteTab = ref<NoteTab | null>(null);
const concrntList = useTemplateRef<{ reload: () => Promise<void>; markAllRead: () => Promise<void> }>('concrntList');
const showConcrnt = computed(() => concrntState.connection != null && concrntState.settings.enabled);
const notificationBrand = computed(() => hataNotificationView.value.brand);
const tab = computed<HataNotificationBrand | NoteTab>({
	get: () => noteTab.value ?? notificationBrand.value,
	set: value => {
		if (value === 'mentions' || value === 'directNotes' || value === 'concrnt') {
			noteTab.value = value;
		} else {
			noteTab.value = null;
			setHataNotificationView({ brand: value });
		}
	},
});
const isNotificationTab = computed(() => noteTab.value === null);
// 旗鯖fork: 選んだタブの字を、ピル（HataSlidingPill）と同じ長さで開く・閉じる（アプリの「アニメーション」が切れているときと、OS で動きを減らしているときは、すぐ切り替える）
const pillMotion = () => !!prefer.s.animation && !hataPrefersReducedMotion();
const mentionsPaginator = markRaw(new Paginator('notes/mentions', { limit: 10 }));
const directNotesPaginator = markRaw(new Paginator('notes/mentions', { limit: 10, params: { visibility: 'specified' } }));
const includeTypes = computed(() => hataNotificationView.value.includeTypes);
const excludeTypes = computed(() => includeTypes.value == null ? null : notificationTypes.filter(t => t !== 'hatady' && !includeTypes.value!.includes(t)));
const includeBrands = computed(() => hataNotificationView.value.includeBrands);
const includeHataskApp = computed(() => hataNotificationView.value.includeHataskApp);
const includeHatadySubtypes = computed(() => hataNotificationView.value.includeHatadySubtypes == null ? null : hatadyNotificationSubtypes.filter(t => hataNotificationView.value.includeHatadySubtypes!.includes(t)));
const excludeBots = computed(() => hataNotificationView.value.excludeBots);
const showBots = computed({
	get: () => !excludeBots.value,
	set: value => setHataNotificationView({ excludeBots: !value }),
});

const props = withDefaults(defineProps<{
	disableRefreshButton?: boolean;
	notification?: boolean;
	initialTab?: string;
	/**
	 * 旗鯖fork(Hataskey UI V): いま見えている画面か。見えていない間は、通知の一覧が既読にしない。
	 * UI V のガラスの板は、前もって描いた板・となりで透明な板でも画面の枠に重なるので、止まっている板だけ true を渡す。
	 * 省くとこれまでどおり見えている扱い（Vue は省いた真偽値の props を false にするので、既定値を置く）
	 */
	active?: boolean;
}>(), {
	initialTab: undefined,
	active: true,
});

const pullContext = inject(notificationNavbarPullKey, null);
const useCapsulePull = computed(() => pullContext?.mobile.value === true && !props.notification);
const pageActive = ref(true);
const pullTarget = useTemplateRef<HTMLElement>('pullTarget');
const notificationTimeline = useTemplateRef<InstanceType<typeof MkStreamingNotificationsTimeline>>('notificationTimeline');
const pullRefresh = createNavbarPullRefresh(computed(() => pageActive.value && useCapsulePull.value && prefer.r.enablePullToRefresh.value), pullContext?.motion ?? ref(false));
const pullPhase = computed(() => pullRefresh.active.value ? pullRefresh.state.value.phase : undefined);
const pullPrompt = computed(() => {
	if (pullPhase.value === 'refreshing') return i18n.ts.refreshing;
	if (pullPhase.value === 'ready') return i18n.ts.releaseToRefresh;
	return pullPhase.value ? i18n.ts.pullDownToRefresh : '';
});

async function refreshActiveTab() {
	switch (noteTab.value) {
		case 'mentions': await mentionsPaginator.reload(); break;
		case 'directNotes': await directNotesPaginator.reload(); break;
		case 'concrnt': await concrntList.value?.reload(); break;
		case null: await notificationTimeline.value?.reload(); break;
	}
}

watch([pullTarget, pullRefresh.enabled, tab], ([target, enabled], _previous, onCleanup) => {
	if (!target || !enabled) return;
	const scrollContainer = getScrollContainer(target);
	if (!scrollContainer) return;
	const gesture = attachNavbarPullGesture(scrollContainer, scrollContainer, pullRefresh, refreshActiveTab);
	onCleanup(gesture.dispose);
}, { flush: 'post' });
onActivated(() => { pageActive.value = true; });
onDeactivated(() => { pageActive.value = false; });

// 旗鯖fork(2026-12-09 切断表示の作り直し): 通知ページを開いている間は、ナビバーのピルや右下のカードより、このページのタブのカプセルに切断の帯を出す
const capsuleEl = useTemplateRef<HTMLElement>('capsuleEl');
const connectionOwned = useConnectionHost('page', pageActive);
const connectionStripOpen = computed(() => connectionOwned.value && connectionStatus.stripOpen.value);
onBeforeUnmount(pullRefresh.dispose);

// 旗鯖fork: /my/notifications?tab=concrnt から開いたときはコンカレントのタブを選ぶ。
watch(() => [props.initialTab, showConcrnt.value] as const, ([initial, available]) => {
	if (initial === 'concrnt' && available) noteTab.value = 'concrnt';
}, { immediate: true });
watch(showConcrnt, available => { if (!available && noteTab.value === 'concrnt') noteTab.value = null; });

function typeSwitch(type: string, choices: readonly string[], key: 'includeTypes' | 'includeHatadySubtypes') {
	return computed({
		get: () => hataNotificationView.value[key]?.includes(type) ?? true,
		set: enabled => {
			const selected = new Set(hataNotificationView.value[key] ?? choices);
			if (enabled) selected.add(type);
			else selected.delete(type);
			if (key === 'includeTypes') setHataNotificationView({ includeTypes: [...selected] });
			else setHataNotificationView({ includeHatadySubtypes: [...selected] });
		},
	});
}

function categorySwitch(category: HataNotificationCategory) {
	return computed({
		get: () => includeBrands.value?.includes(category) ?? true,
		set: enabled => {
			const selected = new Set(includeBrands.value ?? NOTIFICATION_FILTER_CATEGORIES);
			if (enabled) selected.add(category);
			else selected.delete(category);
			setHataNotificationView({ includeBrands: NOTIFICATION_FILTER_CATEGORIES.filter(value => selected.has(value)) });
		},
	});
}

const categoryIcons: Record<HataNotificationCategory, string> = { standard: 'ti ti-message', hatady: 'ti ti-book-2', hatask: 'ti ti-flower', hataFeed: 'ti ti-message-report' };
const hataskAppSwitch = computed({
	get: () => includeHataskApp.value,
	set: enabled => setHataNotificationView({ includeHataskApp: enabled }),
});

function setFilter(ev: Event) {
	const notificationTypeSwitch = (type: typeof notificationTypes[number]) => ({
		type: 'switch' as const,
		text: i18n.ts._notification._types[type],
		ref: typeSwitch(type, notificationTypes, 'includeTypes'),
	});
	const filterItems = [{
		type: 'switch' as const,
		text: i18n.ts._hata._notificationFilter.botNotifications,
		ref: showBots,
	}, ...NOTIFICATION_FILTER_CATEGORIES.flatMap(category => [{ type: 'divider' as const }, {
		type: 'switch' as const,
		icon: categoryIcons[category],
		text: i18n.ts._hata._notificationBrands[category],
		ref: categorySwitch(category),
	}, ...category === 'standard'
		? STANDARD_NOTIFICATION_TYPES.map(notificationTypeSwitch)
		: category === 'hatady'
			? hatadyNotificationSubtypes.map(subtype => ({
				type: 'switch' as const,
				text: i18n.ts._hata._hatady._notification[subtype],
				ref: typeSwitch(subtype, hatadyNotificationSubtypes, 'includeHatadySubtypes'),
			}))
			: category === 'hatask'
				? [...HATASK_NOTIFICATION_TYPES.map(notificationTypeSwitch), { type: 'switch' as const, text: i18n.ts._hata._notificationFilter.otherHatask, ref: hataskAppSwitch }]
				: [notificationTypeSwitch('hataFeed')]])];
	const resetItems = [{
		icon: 'ti ti-x',
		text: i18n.ts._hata._notificationFilter.selectAll,
		action: () => {
			setHataNotificationView({ includeBrands: null, includeTypes: null, includeHatadySubtypes: null, includeHataskApp: true, excludeBots: false });
		},
	}, {
		icon: 'ti ti-square',
		text: i18n.ts._hata._notificationFilter.clearSelection,
		action: () => setHataNotificationView({ includeBrands: [], includeTypes: [], includeHatadySubtypes: [], includeHataskApp: false }),
	}, { type: 'divider' as const }];
	const items = [...resetItems, ...filterItems];
	const appearance = miLocalStorage.getItem('ui') === 'hataskey3' ? { appearance: 'uiS-composer' as const, motionPreset: 'postform' as const } : undefined;
	os.popupMenu(items, (ev.currentTarget ?? ev.target) as HTMLElement, appearance);
}

const headerActions = computed(() => noteTab.value === 'concrnt' ? [{
	icon: 'ti ti-refresh',
	text: i18n.ts.reload,
	handler: () => { void concrntList.value?.reload(); },
}, {
	text: i18n.ts.markAllAsRead,
	icon: 'ti ti-check',
	handler: () => { void concrntList.value?.markAllRead(); },
}] : [deviceKind === 'desktop' && !props.disableRefreshButton ? {
	icon: 'ti ti-refresh',
	text: i18n.ts.reload,
	handler: (ev: Event) => {
		globalEvents.emit('reloadNotification');
	},
} : undefined, isNotificationTab.value ? {
	text: i18n.ts.filter,
	icon: 'ti ti-filter',
	highlighted: includeBrands.value != null || includeTypes.value != null || includeHatadySubtypes.value != null || !includeHataskApp.value || excludeBots.value,
	handler: setFilter,
} : undefined, isNotificationTab.value ? {
	text: i18n.ts.markAllAsRead,
	icon: 'ti ti-check',
	handler: async () => {
		const ownerId = $i?.id;
		try {
			await os.apiWithDialog('notifications/mark-all-as-read', {});
			await refreshNotificationUnreadState(ownerId);
		} catch {
			// apiWithDialog reports the failed read request.
		}
	},
} : undefined].filter(x => x !== undefined));

const headerTabs = computed(() => ([
	{ key: 'all', icon: 'ti ti-bell' },
	{ key: 'mentions', icon: 'ti ti-at' },
	{ key: 'directNotes', icon: 'ti ti-mail' },
	{ key: 'standard', icon: 'ti ti-message' },
	{ key: 'hatady', icon: 'ti ti-book-2' },
	{ key: 'hatask', icon: 'ti ti-flower' },
	{ key: 'hataFeed', icon: 'ti ti-message-report' },
] as const).map((item): { key: HataNotificationBrand | NoteTab; icon: string; title: string } => ({ ...item, title: item.key === 'mentions' ? i18n.ts.mentions : item.key === 'directNotes' ? i18n.ts.directNotes : i18n.ts._hata._notificationBrands[item.key] }))
	.concat(showConcrnt.value ? [{ key: 'concrnt', icon: 'concrnt-icon', title: i18n.ts._hata._concrnt.notificationsTab }] : []));

definePage(() => !props.notification ? {
	title: i18n.ts.notifications,
	icon: 'ti ti-bell',
} : {
	title: '',
	icon: 'ti ti-bell',
});

</script>

<style lang="scss" module>
.notifications {
	border-radius: var(--MI-radius);
	overflow: clip;

	&.noRadius {
		border-radius: 0;
	}
}

// Keep rows, date separators and the load-more button on one glass surface.
:global(html.hataGlassUi) .notifications {
	background: color-mix(in srgb,
		color-mix(in srgb, var(--MI_THEME-accent) 18%, var(--MI_THEME-panel))
		var(--htk-glass-card-opacity, 55%), transparent);
	-webkit-backdrop-filter: var(--MI-blur, blur(22px) saturate(1.6));
	backdrop-filter: var(--MI-blur, blur(22px) saturate(1.6));
}

:global(html[data-color-scheme=light].hataGlassUi) .notifications {
	background: color-mix(in srgb,
		color-mix(in srgb, var(--MI_THEME-accent) 8%, var(--MI_THEME-panel))
		var(--htk-glass-card-opacity, 55%), transparent);
}

:global(html[data-hk3-ui]) .notifications {
	background: var(--hk3-notifications-bg, var(--hk3-glass-soft, var(--MI_THEME-panel)));
	-webkit-backdrop-filter: var(--hk3-notifications-blur, var(--MI-blur, blur(16px)));
	backdrop-filter: var(--hk3-notifications-blur, var(--MI-blur, blur(16px)));
}

/* 旗鯖fork: ピル型タブ (中央上部配置、Hataskey UI 統一デザイン) */
.htkPillTabs {
	position: sticky;
	top: 0;
	z-index: 50;
	display: flex;
	justify-content: center;
	padding: 12px 16px;
	background: var(--MI-page-controls-background, color-mix(in srgb, var(--MI_THEME-bg) 80%, transparent));
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	margin-bottom: 8px;
}

.htkPillCapsule {
	// 旗鯖fork(2026-12-09 切断表示の作り直し): 切断の帯の色は Misskey のテーマの色
	--hata-conn-fg: var(--MI_THEME-fg);
	--hata-conn-line: var(--MI_THEME-divider);
	--hata-conn-line-strong: color-mix(in srgb, var(--MI_THEME-fg) 16%, transparent);
	--hata-conn-hover: var(--MI_THEME-buttonHoverBg);
	--hata-conn-muted: color-mix(in srgb, var(--MI_THEME-fg) 64%, transparent);
	position: relative;
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
	padding-bottom: var(--navbar-pull-height, 0px);
	background: var(--MI-page-tabs-background, var(--MI_THEME-panel));
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	overflow: clip;
}

// 帯を出している間と、帯が閉じる動きの間は、角を 999px と同じ見え方の 23px に固定する（下へ伸びても、縮む途中でも角が膨らまないように）。
// 帯は閉じ終わると data-collapsed が付く
.htkPillCapsule:has(> [data-connection-strip]:not([data-collapsed])) {
	border-radius: 23px;
}

// 旗鯖fork: ピルが滑る長さと曲線。字の幅が開く・閉じる動きも同じにする（utility/hata-sliding-pill.ts の HATA_SLIDING_PILL_MS・HATA_SLIDING_PILL_EASING と同じ値）
$htk-pill-motion: 320ms cubic-bezier(0.2, 0, 0, 1);

.htkPillTabsInner {
	// 旗鯖fork: ピルの位置の基準（タブの offsetLeft もここから測る）。isolation で、ピルをタブの下・カプセルの上に描く
	position: relative;
	isolation: isolate;
	display: flex;
	gap: 4px;
	padding: 4px;
	overflow-x: auto;
	-webkit-overflow-scrolling: touch;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

.htkPillCapsule[data-pull-phase] .htkPillTabsInner {
	opacity: var(--navbar-pull-nav-opacity, 1);
	transform: translateY(var(--navbar-pull-shift, 0px));
}

.pullPrompt {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 10px;
	padding: 0 16px;
	color: var(--MI_THEME-accent);
	font-size: 13px;
	font-weight: 700;
	line-height: 1.5;
	opacity: var(--navbar-pull-prompt-opacity, 0);
	pointer-events: none;
}

.htkPillCapsule[data-connection='true'] .pullPrompt {
	// 引っ張って更新の案内は、帯に重ねず、帯の下に伸びた所に出す
	inset: auto 0 0;
	height: var(--navbar-pull-height, 0px);
	overflow: hidden;
}

.pullIcon {
	font-size: 19px;
	transform: rotate(var(--navbar-pull-turn, 0deg));
}

.htkPillCapsule[data-pull-phase='refreshing'][data-pull-motion='true'] .pullIcon {
	animation: pullSpin 1.6s linear infinite;
}

@keyframes pullSpin {
	to { transform: rotate(calc(var(--navbar-pull-turn, 0deg) + 360deg)); }
}

.htkPillTab {
	display: inline-flex;
	flex: 0 0 auto;
	align-items: center;
	// 旗鯖fork: 絵と字の間の 6px は字の側（.htkPillLabel の margin）が持つ。字が閉じきると間も無くなる
	gap: 0;
	padding: 6px 16px;
	min-width: 38px;
	border: none;
	background: transparent;
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
	font-weight: 500;
	border-radius: 999px;
	cursor: pointer;
	white-space: nowrap;
	transition: background 0.15s, color 0.15s;

	&:hover {
		background: var(--MI_THEME-accentedBg);
	}

	&.htkPillTabActive {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent);
	}

	i {
		font-size: 1em;
		line-height: 1;
	}
}

/* 旗鯖fork: 選んだタブの塗りは HataSlidingPill が描く。描けるまで（初めの描画・隠れている間）は、これまでどおり選んだタブ自身を塗る */
.htkPillTabsInner[data-pill-ready] .htkPillTab {
	// 字と絵の色は、ピルが重なっている割合（--hata-pill-cover）で塗りの上の色へ変える。滑る途中で、暗い地に暗い字が出ないように
	color: color-mix(in srgb, var(--MI_THEME-fgOnAccent) calc(var(--hata-pill-cover, 0) * 100%), var(--MI_THEME-fg));
	transition: background 0.15s;

	&.htkPillTabActive {
		background: transparent;
	}
}

// 絵との間の 6px は margin で持つ（字の側の padding にすると、閉じても 6px が残って、字が消えた瞬間にタブが縮んで飛ぶ）
.htkPillLabel {
	display: inline-grid;
	grid-template-columns: 1fr;
	margin-left: 6px;
	overflow: hidden;

	> span {
		min-width: 0;
	}
}

// 字は、幅が開くのに少し遅れて浮かび、閉じるときは先に薄れる
.htkPillLabelEnterActive {
	transition: grid-template-columns $htk-pill-motion, margin-left $htk-pill-motion, opacity 200ms ease 100ms;
}

.htkPillLabelLeaveActive {
	transition: grid-template-columns $htk-pill-motion, margin-left $htk-pill-motion, opacity 140ms ease;
}

.htkPillLabelHidden {
	grid-template-columns: 0fr;
	margin-left: 0;
	opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
	.htkPillLabelEnterActive,
	.htkPillLabelLeaveActive {
		transition: none;
	}
}
</style>
