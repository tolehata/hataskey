<!-- SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<MkStickyContainer>
	<div :class="[$style.root, 'hatady-scope']" v-bind="rootTheme" :data-hatady-lang="versatileLang" :data-look-wide="lookWide || undefined" :data-look-narrow="lookNarrow || undefined">
		<!-- 旗鯖fork(2026-11-27 段階8g): スマホの見出し（キャンバス HatadyMobile）。1段目の右（横断検索・設定か「…」・じぶん）と2段目（3タブ・通知・＋）をシェルの置き場に差し込む -->
		<HatadyLookMobileHeader
			v-if="lookNarrow && paneActive && hataGoesHost?.active.value"
			:actionsTarget="lookActionsTarget" :row2Target="lookRow2Target" :current="activeTab" :staff="canModerate"
			:avatarUrl="$i?.avatarUrl ?? null" :initial="lookInitial" :unread="unread" :createLabel="headerCreateLabel"
			@search="openFullSearch('')" @menu="openLookMenu" @settings="openSettings()" @profile="openLookProfile" @tab="setTab($event, true)" @notifications="openNotifications" @create="openHeaderCreate"
		/>
		<!-- 旗鯖fork(2026-11-27 段階8g): スマホの じぶん・管理 は画面全体に開く（キャンバス HatadyMobile。タブはそのまま）。中身は今の「じぶん」「内容の確認」 -->
		<HatadyLookFullView v-if="lookNarrow && lookView && paneActive && hataGoesHost?.active.value" :target="lookOverlayTarget" :title="lookView === 'profile' ? pageCopy.myself : pageCopy.moderation" @back="lookView = null">
			<template #default="{ actionsTarget }">
				<HatadyProfile
					v-if="lookView === 'profile'"
					:key="revision"
					inline
					look
					:active="true"
					:headerActionsTarget="actionsTarget"
					@changed="refresh"
					@openLog="openConversation"
					@openBook="openBookDetail"
					@openMedia="openMediaDetailById"
					@openProfile="openProfile"
				/>
				<HatadyModeration v-else-if="canModerate"/>
			</template>
		</HatadyLookFullView>
		<!-- 旗鯖fork(2026-11-26 段階8): PC はシェルの融合型の見出し（キャンバス HatadyPC）。右の先頭に ＋（活動を記録／コレクションでは作品を登録）と横断検索を差し込む -->
		<Teleport v-if="lookWide && paneActive && hataGoesHost?.active.value && lookActionsTarget" :to="lookActionsTarget">
			<button type="button" :class="[$style.lookHeaderButton, $style.lookHeaderCreate]" :aria-label="headerCreateLabel" :title="headerCreateLabel" @click="openHeaderCreate"><HatadyIcon name="plus" :size="20" :stroke="2.2"/></button>
			<button type="button" :class="$style.lookHeaderButton" :aria-label="hPageCopy.searchAllAria" :title="hPageCopy.searchEverywhere" @click="openFullSearch('')"><HatadyIcon name="search" :size="20" :stroke="1.8"/></button>
		</Teleport>
		<!-- 旗鯖fork(2026-11-26 段階8c): ナビのカプセルの2段目（タイムライン・コレクション・管理）。入れ物はタブをまたいで置き、開くときに下へ伸びる -->
		<Teleport v-if="lookWide && paneActive && hataGoesHost?.active.value && lookRow2Target" :to="lookRow2Target">
			<HatadyLookNavRow :open="lookCtxTab">
				<HatadyLookTimelineNav
					v-if="activeTab === 'records'"
					v-model:sinceDraft="sinceDraft" v-model:untilDraft="untilDraft" v-model:jumpDraft="jumpDraft"
					:scope="recordScope" :scopeOptions="scopeOptions" :kind="recordKind" :periodActive="periodActive" :periodText="periodText" :periodError="recordsError === pageCopy.invalidDateRange ? recordsError : ''" :popTarget="lookPopTarget"
					@update:scope="setRecordScope" @update:kind="setRecordKind" @applyPeriod="applyPeriod()" @clearPeriod="clearPeriod" @presetPeriod="presetPeriod" @jump="jumpToDate"
				/>
				<HatadyLookCollectionNav
					v-else-if="activeTab === 'collection'"
					:scope="collectionScope" :scopeOptions="scopeOptions" :kind="collectionKind" :status="collectionStatus.includes(':') ? '' : collectionStatus" :favorites="favoritesOnly" :recommended="recommendedOnly" :sort="collectionSort" :asc="sortAsc" :query="collectionQuery" :filters="mediaFiltersDraft" :sessionKinds="lookSessionKinds" :popTarget="lookPopTarget"
					@update:scope="setCollectionScope" @update:kind="setCollectionKind" @pickStatus="pickCollectionStatus" @update:favorites="favoritesOnly = $event" @update:recommended="recommendedOnly = $event" @update:sort="collectionSort = $event" @update:asc="sortAsc = $event" @update:query="collectionQuery = $event" @update:filters="mediaFiltersDraft = $event" @applyFilters="applyMediaFilters" @resetFilters="resetMediaFilters"
				/>
			</HatadyLookNavRow>
		</Teleport>
		<Teleport v-if="hostedHeader && paneActive && hataGoesHost?.active.value && headerActionsTarget" :to="headerActionsTarget">
			<button type="button" :class="[$style.hostedRecord, 'hy-primary']" :aria-label="headerCreateLabel" :title="headerCreateLabel" @click="openHeaderCreate">
				<i class="ti ti-plus" aria-hidden="true"></i>
			</button>
		</Teleport>
		<main ref="mainEl" :class="$style.main" :data-home-fit="hostedHeader && activeTab === 'home'" :data-look-tab="lookAny ? activeTab : undefined" @scroll.passive="onPageScroll">
			<!-- 旗鯖fork(2026-11-26 段階8b): PC のホーム（キャンバス HatadyPC）。右の列のタイムラインは「記録」と同じ状態（範囲・種類・期間）
			     2026-11-27 段階8g：スマホの「記録」タブも同じ部品（1列。右の列のタイムラインは無し。キャンバス HatadyMobile の isRecord） -->
			<HatadyLookHome
				v-if="activeTab === 'home' && lookAny"
				:layout="lookNarrow ? 'mobile' : 'desktop'"
				:active="paneActive"
				:revision="revision"
				@record="openActivityComposer"
				@recordBook="recordBook"
				@recordWork="recordWork"
				@recordMedia="recordMedia"
				@addCollection="addCollectionWork($event, 'all')"
				@addTask="addCollectionWork(undefined, 'work')"
				@addGoal="addGoal"
				@stats="openStatsDetail"
				@search="openFullSearch('')"
				@activity="openActivity"
				@openMine="showRecords()"
				@ready="playListEntrance()"
			>
				<template v-if="lookWide" #timeline>
					<HatadyLookFeedColumn
						v-model:sinceDraft="sinceDraft" v-model:untilDraft="untilDraft" v-model:jumpDraft="jumpDraft"
						:activities="activities" :loading="recordsLoading" :switching="recordsSwitching" :hasMore="hasMore" :error="recordsError" :scope="recordScope" :scopeOptions="scopeOptions" :kind="recordKind"
						:periodActive="periodActive" :periodText="periodText" :periodError="recordsError === pageCopy.invalidDateRange ? recordsError : ''"
						@update:scope="setRecordScope" @update:kind="setRecordKind" @applyPeriod="applyPeriod()" @clearPeriod="clearPeriod" @presetPeriod="presetPeriod" @jump="jumpToDate" @loadMore="loadRecords(true)"
						@openLog="openConversation" @openBook="openBookDetail" @openMedia="openMediaDetailById" @openSession="openSession" @openProfile="openProfile" @edit="editActivity" @deleted="onActivityDeleted" @menu="openActivityMenu"
					/>
				</template>
			</HatadyLookHome>
			<!-- 旗鯖fork(2026-11-26 段階8c): PC のタイムライン（キャンバス HatadyPC の isTimeline）。範囲・種類・期間・ジャンプはナビの2段目。本文は投稿だけ -->
			<!-- 旗鯖fork(2026-11-27 段階8g): スマホのタイムライン（キャンバス HatadyMobile の isTimeline）。上の段＝期間・ジャンプ｜記録の範囲｜活動の種類（下に開く）、本文＝活動カード → さらに読み込む -->
			<div v-else-if="activeTab === 'records' && lookNarrow" class="hatafeed-look-scope" :class="$style.lookMobileStack">
				<HatadyLookTimelineMobileBar
					v-model:sinceDraft="sinceDraft" v-model:untilDraft="untilDraft" v-model:jumpDraft="jumpDraft"
					:scope="recordScope" :scopeOptions="scopeOptions" :kind="recordKind" :periodActive="periodActive" :periodText="periodText" :periodError="recordsError === pageCopy.invalidDateRange ? recordsError : ''"
					@update:scope="setRecordScope" @update:kind="setRecordKind" @applyPeriod="applyPeriod()" @clearPeriod="clearPeriod" @presetPeriod="presetPeriod" @jump="jumpToDate"
				/>
				<section :aria-label="hPageCopy.dailyRecords" :class="$style.lookMobileStack" data-hy-records-list :data-switching="recordsSwitching || undefined" :aria-busy="recordsSwitching || undefined">
					<div v-if="recordsLoading && !activities.length && !recordsError" :class="$style.lookLoading"><HataAppLoading app="hatady" :size="32" :monochrome="pageOnDark" :active="paneActive" :label="copy.loading"/></div>
					<p v-if="recordsError" role="alert" :class="$style.lookEmpty">{{ recordsError }}</p>
					<p v-else-if="!recordsLoading && !activities.length" role="status" :class="$style.lookEmpty">{{ periodActive ? hPageCopy.noRecordsPeriod : recordKind !== 'all' ? hPageCopy.noRecordsMatchFilters : hPageCopy.noActivity }}</p>
					<HatadyLookActivityCard
						v-for="activity in activities" :key="activity.id" :activity="activity" :showAuthor="recordScope !== 'mine'" :showKindChip="recordScope !== 'mine'" :data-hy-entrance="activityKind(activity)"
						@openLog="openConversation" @openBook="openBookDetail" @openMedia="openMediaDetailById" @openSession="openSession" @openProfile="openProfile" @edit="editActivity" @deleted="onActivityDeleted(activity)" @menu="openActivityMenu"
					/>
					<button v-if="hasMore" type="button" class="hfl-press" :class="$style.lookMore" :disabled="recordsLoading" @click="loadRecords(true)">{{ hPageCopy.loadMore }}</button>
				</section>
			</div>
			<div v-else-if="activeTab === 'records' && lookWide" class="hatafeed-look-scope" :class="$style.lookTimelineWrap">
				<section :aria-label="hPageCopy.dailyRecords" class="hfl-rise" :class="$style.lookTimeline">
					<div :class="$style.lookTimelineInner" data-hy-records-list :data-switching="recordsSwitching || undefined" :aria-busy="recordsSwitching || undefined">
						<div :class="$style.lookTimelineTop">
							<p v-if="periodActive" :class="$style.lookPeriodChip"><HatadyIcon name="calendar" :size="14" :stroke="2"/>{{ periodText }}<button type="button" class="hfl-press" :aria-label="hPageCopy.clearPeriod" @click="clearPeriod"><HatadyIcon name="close" :size="14" :stroke="2.2"/></button></p>
						</div>
						<div v-if="recordsLoading && !activities.length && !recordsError" :class="$style.lookLoading"><HataAppLoading app="hatady" :size="32" :monochrome="pageOnDark" :active="paneActive" :label="copy.loading"/></div>
						<p v-if="recordsError" role="alert" :class="$style.lookEmpty">{{ recordsError }}</p>
						<p v-else-if="!recordsLoading && !activities.length" role="status" :class="$style.lookEmpty">{{ periodActive ? hPageCopy.noRecordsPeriod : recordKind !== 'all' ? hPageCopy.noRecordsMatchFilters : hPageCopy.noActivity }}</p>
						<HatadyLookActivityCard
							v-for="activity in activities" :key="activity.id" :activity="activity" :showAuthor="recordScope !== 'mine'" :showKindChip="recordScope !== 'mine'" :data-hy-entrance="activityKind(activity)"
							@openLog="openConversation" @openBook="openBookDetail" @openMedia="openMediaDetailById" @openSession="openSession" @openProfile="openProfile" @edit="editActivity" @deleted="onActivityDeleted(activity)" @menu="openActivityMenu"
						/>
						<button v-if="hasMore" type="button" class="hfl-press" :class="$style.lookMore" :disabled="recordsLoading" @click="loadRecords(true)">{{ hPageCopy.loadMore }}</button>
					</div>
				</section>
			</div>
			<!-- 旗鯖fork(2026-11-27 段階8g): スマホのコレクション（キャンバス HatadyMobile の isCollection）。種類と＋、範囲・状態・絞り込みと並び順、種類を選ぶと状態（件数つき）、件数の文、表紙の3列 -->
			<div v-else-if="activeTab === 'collection' && lookNarrow" class="hatafeed-look-scope" :class="$style.lookMobileStack">
				<HatadyLookCollectionMobileBar
					:kinds="collectionKinds" :kind="collectionKind" :status="collectionStatus.includes(':') ? '' : collectionStatus" :statuses="lookMobileStatuses" :allCount="collectionAllCount" :addLabel="headerCreateLabel"
					:scope="collectionScope" :scopeOptions="scopeOptions" :favorites="favoritesOnly" :recommended="recommendedOnly" :sort="collectionSort" :asc="sortAsc" :query="collectionQuery" :filters="mediaFiltersDraft" :sessionKinds="lookSessionKinds"
					@update:kind="setCollectionKind" @pickStatus="pickCollectionStatus" @add="addCollectionWork($event)"
					@update:scope="setCollectionScope" @update:favorites="favoritesOnly = $event" @update:recommended="recommendedOnly = $event" @update:sort="collectionSort = $event" @update:asc="sortAsc = $event" @update:query="collectionQuery = $event" @update:filters="mediaFiltersDraft = $event" @applyFilters="applyMediaFilters" @resetFilters="resetMediaFilters"
				/>
				<HatadyLookCollection
					layout="mobile" :works="filteredWorks" :loading="collectionLoading" :error="collectionError" :scope="collectionScope" :scopeLabel="scopeOptions.find(option => option.value === collectionScope)?.label ?? ''" :kind="collectionKind" :status="collectionStatus.includes(':') ? '' : collectionStatus" :favorites="favoritesOnly" :recommended="recommendedOnly" :filtered="!!collectionQuery.trim()" :dark="pageOnDark"
					:total="collectionShared ? collectionTotal : undefined" :hasMore="collectionShared && !!collectionCursor" :loadingMore="collectionLoadingMore" :moreError="collectionMoreError" :switching="collectionSwitching"
					@open="openWork" @clear="clearCollectionFilter" @reload="loadCollection" @loadMore="loadMoreCollection"
				/>
			</div>
			<!-- 旗鯖fork(2026-11-26 段階8d): PC のコレクション（キャンバス HatadyPC の isCollection）。範囲・種類・状態・絞り込みと並び順はナビの2段目 -->
			<div v-else-if="activeTab === 'collection' && lookWide" class="hatafeed-look-scope" :class="$style.lookTimelineWrap">
				<HatadyLookCollection
					:works="filteredWorks" :loading="collectionLoading" :error="collectionError" :scope="collectionScope" :scopeLabel="scopeOptions.find(option => option.value === collectionScope)?.label ?? ''" :kind="collectionKind" :status="collectionStatus.includes(':') ? '' : collectionStatus" :favorites="favoritesOnly" :recommended="recommendedOnly" :filtered="!!collectionQuery.trim()" :dark="pageOnDark"
					:total="collectionShared ? collectionTotal : undefined" :hasMore="collectionShared && !!collectionCursor" :loadingMore="collectionLoadingMore" :moreError="collectionMoreError" :switching="collectionSwitching"
					@open="openWork" @clear="clearCollectionFilter" @reload="loadCollection" @loadMore="loadMoreCollection"
				/>
			</div>
			<HatadyProfile
				v-else-if="activeTab === 'profile'"
				:key="revision"
				inline
				:active="paneActive && hataGoesHost?.active.value !== false"
				:headerActionsTarget="headerActionsTarget"
				@changed="refresh"
				@openLog="openConversation"
				@openBook="openBookDetail"
				@openMedia="openMediaDetailById"
				@openProfile="openProfile"
			/>
			<HatadyModeration
				v-if="canModerate && moderationVisited"
				v-show="activeTab === 'moderation'"
			/>
		</main>
	</div>
</MkStickyContainer>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import { store } from '@/store.js';
import { openAppSettings } from '@/utility/open-app-settings.js';
import HataAppLoading from '@/components/HataAppLoading.vue';
import type { HatadyActivity, HatadyMediaAdvancedFilters, HatadyMediaKind, HatadyMediaWork } from '@/utility/hatady-media.js';
import type { HatadyHomeWork } from '@/utility/hatady-home.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { $i } from '@/i.js';
import { useRouter } from '@/router.js';
import { definePage } from '@/page.js';
import { useHataGoesDialogs } from '@/utility/hatagoes-dialogs.js';
import { useHataGoesPopup, useHataGoesPopupMenu } from '@/utility/hatagoes-popup.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { versatileLang } from '@/utility/intl-const.js';
// 旗鯖fork(2026-11-26 利用者の指示): 本の見開きの動きをやめ、左右に滑るフェードで入れ替える
import { captureHatadyPageSlide } from '@/utility/hatady-page-slide.js';
import { createHatadyListEntrance } from '@/utility/hatady-list-motion.js';
import HatadyProfile from '@/components/HatadyProfile.vue';
import HatadyModeration from '@/components/HatadyModeration.vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HatadyLookHome from '@/components/hatady/HatadyLookHome.vue';
import HatadyLookFeedColumn from '@/components/hatady/HatadyLookFeedColumn.vue';
import HatadyLookActivityCard from '@/components/hatady/HatadyLookActivityCard.vue';
import HatadyLookNavRow from '@/components/hatady/HatadyLookNavRow.vue';
import HatadyLookTimelineNav from '@/components/hatady/HatadyLookTimelineNav.vue';
import HatadyLookCollectionNav from '@/components/hatady/HatadyLookCollectionNav.vue';
import HatadyLookCollection from '@/components/hatady/HatadyLookCollection.vue';
import HatadyLookMobileHeader from '@/components/hatady/HatadyLookMobileHeader.vue';
import HatadyLookCollectionMobileBar from '@/components/hatady/HatadyLookCollectionMobileBar.vue';
import HatadyLookTimelineMobileBar from '@/components/hatady/HatadyLookTimelineMobileBar.vue';
import HatadyLookFullView from '@/components/hatady/HatadyLookFullView.vue';
import type { HatadyLookCollectionFilter } from '@/components/hatady/HatadyLookCollection.vue';
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { loadHySubjects } from '@/utility/hatady-subjects.js';
import {
	hatadyTheme as savedHatadyTheme,
	loadHatadyDisplay,
} from '@/utility/hatady-prefs.js';
import { showHatadyTutorial } from '@/utility/hatady-tutorial-launcher.js';
import { hataDarkSyncedTheme } from '@/utility/hatask-home-layout.js';
import {
	hatadyMediaCopy,
	mediaSessionTypes,
	mediaStatusCopyKey,
	mediaStatusOptions,
	requireHatadyActivityPage,
	normalizeHatadyLogKinds,
} from '@/utility/hatady-media.js';
import { activityKind, localDateKey } from '@/utility/hatady-home.js';
import { loadHatadyCollection, loadHatadySharedCollectionPage } from '@/utility/hatady-collection.js';
import type { HatadySharedCollectionPage, HatadySharedCollectionQuery } from '@/utility/hatady-collection.js';
import { useHatadyActivityActions } from '@/utility/hatady-activity-actions.js';
import { openHatadyRecord } from '@/utility/hatady-record-launcher.js';
import { useHataMascotSuppression } from '@/utility/hata-mascot-suppression.js';
import { HATADY_ACTIVITY_CHOICES, hatadyDialogSurfaces } from '@/utility/hatady-ui.js';
import '@/components/hatady-fonts.scss';
import '@/components/hatady-ui.css';
const hPageCopy = i18n.ts._hata._hatady._lookPage;

const popup = useHataGoesPopup();
const popupMenu = useHataGoesPopupMenu();

const copy = i18n.ts._hata._hatady._home,
	mediaCopy = hatadyMediaCopy(),
	pageCopy = i18n.ts._hata._hatady._page;
// 旗鯖fork(2026-12-04): 単独の画面（/hatady）はやめた。Hatady は Hatask（シェル）のペインの中でだけ描く。
//   embedded はペインがどの画面にも渡すので受け取るだけ（いつも true）
const props = withDefaults(defineProps<{ embedded?: boolean; requestedTab?: string; requestedScope?: string; paneActive?: boolean }>(), { embedded: true, requestedTab: undefined, requestedScope: undefined, paneActive: true });
useHataMascotSuppression(computed(() => props.paneActive));
const emit = defineEmits<{ tabChange: [tab: string]; scopeChange: [scope: string]; appearanceChange: [appearance: { theme: string; cssVars?: Record<string, string> }] }>();
const hataGoesHost = inject(HATA_GOES_HOST, null);
// 旗鯖fork: Hatask 統合の段階⑥。Hatask のテーマが暗い系でダーク連動がオンなら、表示だけ暗くする（保存したテーマは変えない）
const hatadyTheme = computed(() => hataDarkSyncedTheme(savedHatadyTheme.value, hataGoesHost?.darkSync?.value === true));
const headerActionsTarget = computed(() => hataGoesHost?.hatadyHeader?.actions.value ?? null);
// 旗鯖fork(2026-11-26 段階8): PC の新しいデザイン（シェルの融合型の見出し・Hatask のテーマ）。スマホは新しい見出しができるまで今のまま
// シェルが新しい見出しの置き場（hatadyLook）を渡したときだけ。置き場を渡さない入れ物（旧い見出し）では今までどおり
const lookWide = computed(() => hataGoesHost?.wide?.value === true && !!hataGoesHost.hatadyLook);
// 旗鯖fork(2026-11-27 段階8g): スマホの新しいデザイン（キャンバス HatadyMobile）。シェルが置き場（hatadyLook）を渡したときだけ
const lookNarrow = computed(() => hataGoesHost?.wide?.value === false && !!hataGoesHost.hatadyLook);
/** PC かスマホの新しいデザイン（Hatask のテーマ） */
const lookAny = computed(() => lookWide.value || lookNarrow.value);
/** スマホの見出しのじぶん（アイコンが無いとき）の頭文字 */
const lookInitial = computed(() => Array.from(($i?.name || $i?.username || '?').trim())[0] ?? '?');
const lookActionsTarget = computed(() => lookAny.value ? hataGoesHost?.hatadyLook?.actions.value ?? null : null);
const lookRow2Target = computed(() => lookAny.value ? hataGoesHost?.hatadyLook?.row2.value ?? null : null);
/** スマホの画面全体の面（じぶん・管理）を出す、シェルの重ねる面 */
const lookOverlayTarget = computed(() => lookNarrow.value ? hataGoesHost?.hatadyLook?.overlay?.value ?? null : null);
const lookPopTarget = computed(() => lookWide.value ? hataGoesHost?.hatadyLook?.pop.value ?? null : null);
const dyScope = useHataFeedScope();
const pageOnDark = computed(() => lookAny.value ? !dyScope.light.value : hatadyTheme.value === 'dark' || hatadyTheme.value === 'espresso' || hatadyTheme.value === 'hataskey' && store.r.darkMode.value);
const rootTheme = computed(() => lookAny.value ? dyScope.attrs.value : { 'data-hatady-theme': hatadyTheme.value });
/** 見出しの操作（＋・題名）をシェルが持つ。PC の新しいデザインでも同じ */
const hostedHeader = computed(() => !!headerActionsTarget.value || lookWide.value);
const dialogs = useHataGoesDialogs();
const router = useRouter(),
	mainEl = useTemplateRef('mainEl');
const canModerate = computed(() => !!($i?.isAdmin || $i?.isModerator));
const tabs = computed(() => [
	{ value: 'home', label: i18n.ts.home, icon: 'ti ti-home' },
	{ value: 'records', label: copy.logs, icon: 'ti ti-notebook' },
	{ value: 'collection', label: pageCopy.collection, icon: 'ti ti-books' },
	{ value: 'profile', label: pageCopy.myself, icon: 'ti ti-user' },
	...(canModerate.value ? [{ value: 'moderation', label: pageCopy.moderation, icon: 'ti ti-shield' }] : []),
]);

function saved(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function remember(key: string, value: string): void {
	try {
		localStorage.setItem(key, value);
	} catch {
		/* View preferences never block recording. */
	}
}

function initialTab(): string {
	return tabs.value.find(tab => tab.value === props.requestedTab)?.value ?? 'home';
}

const activeTab = ref(initialTab()),
	revision = ref(0),
	unread = ref(0);
// Keep review-note drafts when visiting another Hatady tab; discard the private
// component immediately if the viewer no longer has the staff role.
// 旗鯖fork(2026-11-27 段階8g): スマホの じぶん・管理 は画面全体の面（タブではない）。住所や PC から じぶん・管理 で開かれたときも面で開き、下のタブは記録にする
const lookView = ref<'profile' | 'moderation' | null>(null);
watch([lookNarrow, activeTab], ([narrow, tab]) => {
	if (!narrow || (tab !== 'profile' && tab !== 'moderation')) return;
	if (tab === 'moderation' && !canModerate.value) return;
	lookView.value = tab;
	activeTab.value = 'home';
}, { immediate: true });
watch(lookNarrow, narrow => { if (!narrow) lookView.value = null; });
const moderationVisited = ref(activeTab.value === 'moderation');
watch(activeTab, value => {
	if (value === 'moderation') moderationVisited.value = true;
}, { flush: 'sync' });
watch(() => router.currentRef.value._parsedRoute.queryString, query => {
	const requested = new URLSearchParams(query ?? '').get('tab');
	if (requested && tabs.value.some(tab => tab.value === requested)) void setTab(requested, true);
	void openNotificationLink(query);
});

let openedNotificationLink: string | null = null;

async function openNotificationLink(query: string | null | undefined): Promise<void> {
	const parameters = new URLSearchParams(query ?? '');
	const notificationId = parameters.get('notificationId');
	const ownerId = $i?.id;
	if (!ownerId || !notificationId || !/^[a-zA-Z0-9]{1,80}$/.test(notificationId)) return;
	const linkKey = `${ownerId}:${notificationId}`;
	if (openedNotificationLink === linkKey) return;
	openedNotificationLink = linkKey;
	try {
		const [notification] = await misskeyApi('notifications/show', { notificationIds: [notificationId] });
		if ($i?.id !== ownerId || new URLSearchParams(router.currentRef.value._parsedRoute.queryString ?? '').get('notificationId') !== notificationId) return;
		parameters.delete('notificationId');
		const remainingQuery = parameters.toString();
		router.replaceByPath(`/hatady${remainingQuery ? `?${remainingQuery}` : ''}`);
		if (notification?.type !== 'hatady') return;
		const logId = notification.logId ?? (notification.targetType === 'log' ? notification.targetId : null);
		const sessionId = notification.mediaSessionId ?? (notification.targetType === 'session' ? notification.targetId : null);
		const workId = notification.mediaWorkId ?? (notification.targetType === 'work' ? notification.targetId : null);
		if (logId) await openConversation(logId);
		else if (sessionId) await openSession(sessionId, notification.mediaWorkId);
		else if (workId) await openMediaDetailById(workId);
		else if (notification.subtype === 'follow' && notification.userId) await openProfile(notification.userId);
	} catch {
		openedNotificationLink = null;
	}
}

watch(canModerate, allowed => {
	if (!allowed) {
		moderationVisited.value = false;
		if (activeTab.value === 'moderation') void setTab('home');
	}
}, { flush: 'sync' });

const requestedRecordScope = props.requestedScope != null && ['mine', 'recent', 'following', 'all'].includes(props.requestedScope) && (props.requestedScope !== 'all' || canModerate.value)
	? props.requestedScope
	: null;
const recordScope = ref(requestedRecordScope ?? (saved('hatadyActiveTab') === 'discover' ? 'recent' : 'mine'));
const previousKinds = normalizeHatadyLogKinds(saved('hatadyLogKinds'));
const recordKind = ref(
	previousKinds.length === 1
		? previousKinds[0]
		: previousKinds.length === HATADY_ACTIVITY_CHOICES.length
			? 'all'
			: 'saved',
);
const recordKinds = computed(() => [
	{ value: 'all', label: copy.filterAll, icon: 'ti ti-notebook' },
	...HATADY_ACTIVITY_CHOICES,
	...(recordKind.value === 'saved' ? [{ value: 'saved', label: pageCopy.savedFilter, icon: 'ti ti-filter' }] : []),
]);
const scopeOptions = computed(() => [
	{ value: 'mine', label: pageCopy.myRecords, icon: 'ti ti-user' },
	{ value: 'recent', label: pageCopy.everyone, icon: 'ti ti-users' },
	{ value: 'following', label: copy.tabFollowing, icon: 'ti ti-user-check' },
	...(($i as any)?.isModerator || ($i as any)?.isAdmin ? [{ value: 'all', label: pageCopy.moderation, icon: 'ti ti-shield' }] : []),
]);
const activities = ref<HatadyActivity[]>([]),
	recordsLoading = ref(false),
	/** 範囲・種別を切り替えて、新しい一覧を待っている間（前の一覧を薄くして残す） */
	recordsSwitching = ref(false),
	recordsError = ref(''),
	cursor = ref<string | null>(null),
	hasMore = ref(false);
const since = ref(''),
	until = ref(''),
	sinceDraft = ref(''),
	untilDraft = ref(''),
	jumpDraft = ref('');
const periodActive = computed(() => !!(since.value || until.value));

/** 期間の札（「11月1日 〜 11月23日」） */
function periodDay(value: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
	return match ? new Intl.DateTimeFormat(versatileLang, { timeZone: 'UTC', month: 'long', day: 'numeric' }).format(new Date(`${value}T00:00:00Z`)) : '…';
}

const periodText = computed(() => `${since.value ? periodDay(since.value) : '…'} 〜 ${until.value ? periodDay(until.value) : '…'}`);
// 旗鯖fork(2026-11-26 段階8b): PC のホームの右の列にも記録（タイムライン）を出す
/** ナビのカプセルが2段になるタブ（キャンバス HatadyPC の hasCtx。コレクション・管理は段階8d・8f で足す） */
const lookCtxTab = computed(() => lookWide.value && (activeTab.value === 'records' || activeTab.value === 'collection'));
const recordsShown = computed(() => activeTab.value === 'records' || lookWide.value && activeTab.value === 'home');
let recordsRequest = 0,
	collectionRequest = 0,
	motionFrame = 0,
	motionPending = false,
	motionRevision = 0,
	recordsQuery = '',
	collectionRequestQuery = '',
	/** 最後に読みに行った条件・いま出している一覧の条件・続きを読むときの条件（ほかの利用者の記録も入る範囲だけ） */
	collectionRequestedKey = '',
	collectionShownKey = '',
	collectionPageQuery: HatadySharedCollectionQuery | undefined,
	collectionSearchTimer: number | undefined,
	activeMotion: ReturnType<typeof captureHatadyPageSlide> | undefined,
	listEntrance: ReturnType<typeof createHatadyListEntrance> | undefined;
const scrollPositions = new Map<string, number>();

function resetListEntrance(): void {
	listEntrance?.cancel();
	listEntrance = mainEl.value ? createHatadyListEntrance(mainEl.value, () => props.paneActive && hataGoesHost?.active.value !== false) : undefined;
}

function playListEntrance(startTime?: CSSNumberish | null): void {
	if (!motionPending && !hatadyDialogSurfaces.value.length) listEntrance?.play(startTime);
}

function cancelPageMotion(): void {
	motionRevision++;
	cancelAnimationFrame(motionFrame);
	motionFrame = 0;
	motionPending = false;
	activeMotion?.cancel();
	activeMotion = undefined;
	listEntrance?.finish();
}

function preparePageMotion(direction = 1, container: HTMLElement | null = mainEl.value, entrance = true): void {
	cancelPageMotion();
	const current = captureHatadyPageSlide(container, direction),
		revision = motionRevision;
	motionPending = true;
	// Restore the destination's scroll position before mounting the decorative leaf.
	nextTick(() => {
		if (motionRevision !== revision) {
			current.cancel();
			return;
		}
		motionFrame = requestAnimationFrame(() => {
			motionFrame = 0;
			if (motionRevision !== revision) {
				current.cancel();
				return;
			}
			motionPending = false;
			activeMotion = current;
			const start = window.document.timeline.currentTime;
			current.play(start);
			if (entrance) playListEntrance(start);
		});
	});
}

function onPageScroll(): void {
	if (activeMotion) cancelPageMotion();
}

async function setTab(value: string, animate = false): Promise<void> {
	if (!tabs.value.some((tab) => tab.value === value) || activeTab.value === value) return;
	if (mainEl.value) scrollPositions.set(activeTab.value, mainEl.value.scrollTop);
	const before = tabs.value.findIndex((tab) => tab.value === activeTab.value),
		after = tabs.value.findIndex((tab) => tab.value === value);
	if (animate) preparePageMotion(after > before ? 1 : -1);
	else cancelPageMotion();
	activeTab.value = value;
	remember('hatadyActiveTab', value);
	if (value === 'records' || lookWide.value && value === 'home') loadRecords();
	if (value === 'collection') loadCollection();
	await nextTick();
	if (mainEl.value) mainEl.value.scrollTop = scrollPositions.get(value) || 0;
}

/*
旗鯖fork(2026-11-26 利用者の指摘): 範囲・種別を切り替えるたびに画面全体を読み直したように見えていた
（一覧を空にして読み込みの印に差し替え、ページ全体の写しを横に滑らせていた）。
前の一覧は薄くして残し、新しい一覧が届いたところで、一覧の入れ物（data-hy-records-list）だけを横に滑らせて差し替える。
*/
function setRecordScope(value: string): void {
	if (value === recordScope.value) return;
	const direction = scopeOptions.value.findIndex(option => option.value === value) > scopeOptions.value.findIndex(option => option.value === recordScope.value) ? 1 : -1;
	recordScope.value = value;
	switchRecords(direction);
}

function setRecordKind(value: string): void {
	if (value === recordKind.value) return;
	const direction = recordKinds.value.findIndex(option => option.value === value) > recordKinds.value.findIndex(option => option.value === recordKind.value) ? 1 : -1;
	recordKind.value = value;
	remember(
		'hatadyLogKinds',
		JSON.stringify(value === 'all' ? HATADY_ACTIVITY_CHOICES.map((item) => item.value) : [value]),
	);
	switchRecords(direction);
}

function recordsListElement(): HTMLElement | null {
	return mainEl.value?.querySelector<HTMLElement>('[data-hy-records-list]') ?? null;
}

function switchRecords(direction: number): void {
	cancelPageMotion();
	void loadRecords(false, direction);
}

function epoch(value: string, end = false): number | undefined {
	return value ? new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}`).getTime() : undefined;
}

/** switchDirection を渡すと、範囲・種別の切り替え：前の一覧を残して読み、届いたら一覧だけを滑らせて差し替える */
async function loadRecords(append = false, switchDirection?: number): Promise<void> {
	if (append && recordsLoading.value) return;
	const query = JSON.stringify([recordScope.value, recordKind.value, since.value, until.value]);
	const keep = switchDirection != null && activities.value.length > 0;
	if (recordsQuery !== query) {
		if (!keep) activities.value = [];
		cursor.value = null;
		hasMore.value = false;
		recordsQuery = query;
	}
	const request = ++recordsRequest;
	recordsLoading.value = true;
	recordsSwitching.value = keep;
	recordsError.value = '';
	if (recordKind.value === 'saved' && previousKinds.length === 0) {
		recordsLoading.value = false;
		recordsSwitching.value = false;
		activities.value = [];
		return;
	}
	try {
		const page = requireHatadyActivityPage(
			await misskeyApi(
				'hata/hatady/activities' as never,
				{
					scope: recordScope.value,
					limit: 50,
					...(recordKind.value === 'all'
						? {}
						: { kinds: recordKind.value === 'saved' ? previousKinds : [recordKind.value] }),
					...(since.value ? { sinceDate: epoch(since.value) } : {}),
					...(until.value ? { untilDate: epoch(until.value, true) } : {}),
					...(append && cursor.value ? { cursor: cursor.value } : {}),
				} as never,
			),
		);
		if (request !== recordsRequest) return;
		// 切り替え：前の一覧の写しを取ってから差し替え、一覧の入れ物だけを滑らせる（ページ全体は動かさない）
		if (switchDirection != null) preparePageMotion(switchDirection, recordsListElement(), false);
		const previous = append ? activities.value : [];
		activities.value = [...new Map([...previous, ...page.items].map((row) => [row.id, row])).values()];
		cursor.value = page.nextCursor;
		hasMore.value = page.hasMore && !!page.nextCursor;
	} catch {
		if (request === recordsRequest) {
			// 残していた一覧は前の条件のもの。見せずに空にする
			if (keep) activities.value = [];
			recordsError.value = pageCopy.recordsLoadFailed;
		}
	} finally {
		if (request === recordsRequest) {
			recordsLoading.value = false;
			recordsSwitching.value = false;
		}
	}
}

function applyPeriod(): void {
	if (sinceDraft.value && untilDraft.value && sinceDraft.value > untilDraft.value) {
		recordsError.value = pageCopy.invalidDateRange;
		return;
	}
	since.value = sinceDraft.value;
	until.value = untilDraft.value;
	loadRecords();
}

function clearPeriod(): void {
	since.value = '';
	until.value = '';
	sinceDraft.value = '';
	untilDraft.value = '';
	jumpDraft.value = '';
	loadRecords();
}

function presetPeriod(value: string): void {
	const today = new Date(),
		start = new Date(today),
		end = new Date(today);
	if (value === 'month') {
		start.setDate(1);
		end.setMonth(end.getMonth() + 1, 0);
	} else if (value === 'lastMonth') {
		start.setDate(1);
		start.setMonth(start.getMonth() - 1);
		end.setDate(0);
	} else start.setDate(start.getDate() - 29);
	sinceDraft.value = localDateKey(start);
	untilDraft.value = localDateKey(end);
	applyPeriod();
}

function jumpToDate(): void {
	if (!jumpDraft.value) return;
	sinceDraft.value = jumpDraft.value;
	untilDraft.value = jumpDraft.value;
	applyPeriod();
}

function showRecords(kind = 'all'): void {
	recordScope.value = 'mine';
	recordKind.value = kind;
	if (activeTab.value === 'records') loadRecords();
	else setTab('records');
}

const collectionKinds = [
	{ value: 'all', label: copy.filterAll, icon: 'ti ti-layout-grid' },
	{ value: 'book', label: copy.books, icon: 'ti ti-books' },
	{ value: 'movie', label: pageCopy.movie, icon: 'ti ti-movie' },
	{ value: 'game', label: pageCopy.game, icon: 'ti ti-device-gamepad-2' },
	{ value: 'work', label: pageCopy.work, icon: 'ti ti-briefcase' },
];
const collectionKind = ref(
	({ books: 'book', movies: 'movie', games: 'game' } as Record<string, string>)[saved('hatadyCollectionKind') || ''] ||
		(collectionKinds.some((kind) => kind.value === saved('hatadyCollectionKind'))
			? saved('hatadyCollectionKind')!
			: 'all'),
);
const collectionScope = ref('mine'),
	collectionWorks = ref<HatadyHomeWork[]>([]),
	collectionLoading = ref(false),
	collectionError = ref('');
// 旗鯖fork: ほかの利用者の記録も入る範囲は、サーバーで絞って並べた一覧を 100 件ずつ読む。件数もサーバーが全件を数えた値だけを出す
const collectionShared = computed(() => collectionScope.value !== 'mine'),
	collectionCursor = ref<string | null>(null),
	collectionTotal = ref<number | null>(null),
	collectionStatusCounts = ref<Record<string, number> | null>(null),
	collectionSwitching = ref(false),
	collectionLoadingMore = ref(false),
	collectionMoreError = ref('');
const collectionAllCount = computed(() => !collectionShared.value ? collectionWorks.value.length : collectionStatusCounts.value && Object.values(collectionStatusCounts.value).reduce((sum, count) => sum + count, 0));

function collectionStatusCount(status: string): number | null {
	if (!collectionShared.value) return collectionWorks.value.filter(work => work.status === status).length;
	return collectionStatusCounts.value && (collectionStatusCounts.value[status] ?? 0);
}

const collectionQuery = ref(''),
	collectionStatus = ref(''),
	collectionSort = ref('updatedAt'),
	favoritesOnly = ref(false),
	recommendedOnly = ref(false),
	sortAsc = ref(false);
// PC の新しいデザインでも、コレクションでは見出しの＋が「作品を登録／作業を登録」になる（キャンバス HatadyPC の createLabel）
const collectionHeaderCreate = computed(() => lookAny.value && activeTab.value === 'collection');
const headerCreateLabel = computed(() => collectionHeaderCreate.value
	? collectionKind.value === 'work' ? pageCopy.addWork : pageCopy.addMedia
	: copy.recordActivity);

function statusesFor(kind: string): string[] {
	return kind === 'book' ? ['want', 'reading', 'finished', 'tsundoku'] : mediaStatusOptions(kind as HatadyMediaKind);
}

/** 旗鯖fork(2026-11-27 段階8g): スマホのコレクションの状態のチップ（種類を選んだときだけ） */
const lookMobileStatuses = computed(() => collectionKind.value === 'all' ? [] : statusesFor(collectionKind.value).map(status => ({ value: status, label: statusLabel(status), n: collectionStatusCount(status) })));

function statusLabel(status: string, kind = collectionKind.value): string {
	if (kind === 'book') return String((copy as any)[`status_${status}`] || status);
	if (kind === 'work') return ({ in_progress: pageCopy.workInProgress, completed: pageCopy.workCompleted, on_hold: pageCopy.workOnHold } as Record<string, string>)[status] || status;
	return String(
		mediaCopy.status?.[mediaStatusCopyKey(kind as HatadyMediaKind, status as any)] ?? status,
	);
}

const collator = new Intl.Collator(versatileLang, { usage: 'sort', sensitivity: 'base' });
const filteredWorks = computed(() => {
	if (collectionShared.value) return collectionWorks.value;
	const query = collectionQuery.value.normalize('NFKC').toLowerCase(),
		dir = sortAsc.value ? 1 : -1;
	return collectionWorks.value
		.filter(
			(work) =>
				(!collectionStatus.value || (collectionKind.value === 'all' ? `${work.kind}:${work.status}` : work.status) === collectionStatus.value) &&
				(!favoritesOnly.value || work.raw.isFavorite) &&
				(!recommendedOnly.value || work.recommended) &&
				(!query ||
					[work.title, work.creator, work.genre].some((value) =>
						value.normalize('NFKC').toLowerCase().includes(query),
					)),
		)
		.sort((a, b) => {
			if (!!a.raw.isFavorite !== !!b.raw.isFavorite) return a.raw.isFavorite ? -1 : 1;
			const av = a.raw[collectionSort.value],
				bv = b.raw[collectionSort.value];
			if (av == null || av === '' || bv == null || bv === '') return av == null || av === '' ? (bv == null || bv === '' ? 0 : 1) : -1;
			return (
				dir * (typeof av === 'number' && typeof bv === 'number' ? av - bv : collator.compare(String(av), String(bv))) ||
				a.id.localeCompare(b.id)
			);
		});
});
const mediaGameSessionTypes = mediaSessionTypes('game');

function emptyMediaFilters(): HatadyMediaAdvancedFilters {
	return {
		origin: '',
		viewingMode: '',
		isRecommended: null,
		minRecommendation: null,
		sessionKind: '',
		result: '',
		weapon: '',
		rank: '',
		route: '',
		since: '',
		until: '',
	};
}

const mediaFiltersDraft = ref(emptyMediaFilters()),
	mediaFiltersApplied = ref(emptyMediaFilters());

function applyMediaFilters(): void {
	mediaFiltersApplied.value = { ...mediaFiltersDraft.value };
	loadCollection();
}

function resetMediaFilters(): void {
	mediaFiltersDraft.value = emptyMediaFilters();
	mediaFiltersApplied.value = emptyMediaFilters();
	loadCollection();
}

function setCollectionKind(value: string, status = ''): void {
	if (value === collectionKind.value) return;
	preparePageMotion(collectionKinds.findIndex(option => option.value === value) > collectionKinds.findIndex(option => option.value === collectionKind.value) ? 1 : -1);
	collectionKind.value = value;
	remember('hatadyCollectionKind', value);
	collectionStatus.value = status;
	collectionSort.value = 'updatedAt';
	mediaFiltersDraft.value = emptyMediaFilters();
	mediaFiltersApplied.value = emptyMediaFilters();
	loadCollection();
}

/** 状態（キャンバス HatadyPC）：すべてのときに選ぶと、種類もその種類に切り替わる。空は「すべての状態」 */
function pickCollectionStatus(kind: string, status: string): void {
	if (status && kind !== collectionKind.value) setCollectionKind(kind, status);
	else collectionStatus.value = status ? collectionKind.value === 'all' ? `${kind}:${status}` : status : '';
}

function clearCollectionFilter(filter: HatadyLookCollectionFilter): void {
	if (filter === 'status') collectionStatus.value = '';
	else if (filter === 'favorites') favoritesOnly.value = false;
	else recommendedOnly.value = false;
}

const lookSessionKinds = computed(() => mediaGameSessionTypes.map(type => ({ value: type, label: String((mediaCopy.session.types as Record<string, string>)[type] ?? type) })));

function setCollectionScope(value: string): void {
	if (value === collectionScope.value) return;
	preparePageMotion(scopeOptions.value.findIndex(option => option.value === value) > scopeOptions.value.findIndex(option => option.value === collectionScope.value) ? 1 : -1);
	collectionScope.value = value;
	loadCollection();
}

async function loadCollection(): Promise<void> {
	const request = ++collectionRequest,
		kind = collectionKind.value,
		query = JSON.stringify([kind, collectionScope.value, kind === 'book' || kind === 'all' ? null : mediaFiltersApplied.value]);
	if (query !== collectionRequestQuery) {
		collectionRequestQuery = query;
		collectionWorks.value = [];
		collectionShownKey = '';
		collectionTotal.value = null;
		collectionStatusCounts.value = null;
	}
	collectionLoading.value = true;
	collectionError.value = '';
	collectionLoadingMore.value = false;
	collectionMoreError.value = '';
	collectionSwitching.value = false;
	if (collectionShared.value) return loadSharedCollection(request);
	try {
		const list = await loadHatadyCollection(kind as 'all' | HatadyHomeWork['kind'], collectionScope.value, $i?.id, mediaFiltersApplied.value);
		if (request === collectionRequest) collectionWorks.value = list;
	} catch {
		if (request === collectionRequest) collectionError.value = String(mediaCopy.loadFailed);
	} finally {
		if (request === collectionRequest) collectionLoading.value = false;
	}
}

function sharedCollectionQuery(): HatadySharedCollectionQuery {
	return {
		kind: collectionKind.value as HatadySharedCollectionQuery['kind'], scope: collectionScope.value, status: collectionStatus.value,
		favorites: favoritesOnly.value, recommended: recommendedOnly.value, query: collectionQuery.value.trim(), sort: collectionSort.value, asc: sortAsc.value,
		lang: versatileLang, filters: mediaFiltersApplied.value,
	};
}

async function loadSharedCollection(request: number): Promise<void> {
	const query = sharedCollectionQuery(), key = JSON.stringify(query);
	// 同じ条件の読み直し（記録を保存したあとなど）では、開いていた件数まで読んで、見ていた場所を保つ
	const keep = key === collectionShownKey ? collectionWorks.value.length : 0;
	collectionRequestedKey = key;
	collectionSwitching.value = collectionWorks.value.length > 0 && key !== collectionShownKey;
	try {
		const first = await loadHatadySharedCollectionPage(query, $i?.id);
		let works = first.works, page: HatadySharedCollectionPage = first;
		while (request === collectionRequest && page.nextCursor && works.length < keep) {
			page = await loadHatadySharedCollectionPage(query, $i?.id, page.nextCursor);
			works = mergeCollectionWorks(works, page.works);
		}
		if (request !== collectionRequest) return;
		collectionWorks.value = works;
		collectionCursor.value = page.nextCursor;
		collectionTotal.value = first.total ?? null;
		collectionStatusCounts.value = first.statusCounts ?? null;
		collectionShownKey = key;
		collectionPageQuery = query;
	} catch {
		if (request !== collectionRequest) return;
		collectionError.value = String(mediaCopy.loadFailed);
		// 残していた一覧と件数は前の条件のもの。見せずに空にする
		if (key !== collectionShownKey) {
			collectionWorks.value = [];
			collectionCursor.value = null;
			collectionTotal.value = null;
			collectionShownKey = '';
		}
	} finally {
		if (request === collectionRequest) {
			collectionLoading.value = false;
			collectionSwitching.value = false;
		}
	}
}

function mergeCollectionWorks(current: HatadyHomeWork[], added: HatadyHomeWork[]): HatadyHomeWork[] {
	return [...new Map([...current, ...added].map(work => [`${work.kind}:${work.id}`, work])).values()];
}

async function loadMoreCollection(): Promise<void> {
	const cursor = collectionCursor.value, query = collectionPageQuery, request = collectionRequest;
	if (!cursor || !query || collectionLoading.value || collectionLoadingMore.value) return;
	collectionLoadingMore.value = true;
	collectionMoreError.value = '';
	try {
		const page = await loadHatadySharedCollectionPage(query, $i?.id, cursor);
		if (request !== collectionRequest) return;
		collectionWorks.value = mergeCollectionWorks(collectionWorks.value, page.works);
		collectionCursor.value = page.nextCursor;
	} catch {
		if (request === collectionRequest) collectionMoreError.value = String(mediaCopy.loadFailed);
	} finally {
		if (request === collectionRequest) collectionLoadingMore.value = false;
	}
}

/** 条件が変わったら、サーバーに読みに行く（自分の記録は全件が手元にあるので、手元で絞って並べる） */
function reloadChangedCollection(): void {
	window.clearTimeout(collectionSearchTimer);
	if (activeTab.value !== 'collection' || !collectionShared.value || JSON.stringify(sharedCollectionQuery()) === collectionRequestedKey) return;
	void loadCollection();
}

watch([collectionStatus, favoritesOnly, recommendedOnly, collectionSort, sortAsc], reloadChangedCollection);
watch(collectionQuery, () => {
	window.clearTimeout(collectionSearchTimer);
	if (collectionShared.value) collectionSearchTimer = window.setTimeout(reloadChangedCollection, 300);
});
onUnmounted(() => { window.clearTimeout(collectionSearchTimer); });

async function refresh(): Promise<void> {
	revision.value++;
	hataGoesHost?.changed();
	loadUnread();
	if (recordsShown.value) loadRecords();
	if (activeTab.value === 'collection') loadCollection();
}

let unreadRequest = 0;

async function loadUnread(): Promise<void> {
	const request = ++unreadRequest;
	try {
		const result = (await misskeyApi('hata/hatady/notifications/unread-count', {})) as any;
		if (request === unreadRequest) unread.value = result.count;
	} catch {
		/* A failed refresh cannot mark notifications read. */
	}
}

async function openActivityComposer(_kind?: unknown): Promise<void> {
	await openHatadyRecord({ onDone: refresh, popup });
}

async function openHeaderCreate(event: MouseEvent): Promise<void> {
	if (collectionHeaderCreate.value) await addCollectionWork(event);
	else await openActivityComposer();
}

async function addCollectionWork(event?: MouseEvent, kind = collectionKind.value): Promise<void> {
	if (kind === 'all') {
		const anchorElement = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		const { dispose } = popup(
			(await import('@/components/HatadyCollectionCreateChooser.vue')).default,
			{ anchorElement },
			{ choose: (selectedKind) => { void addCollectionWork(undefined, selectedKind); }, closed: () => dispose() },
		);
		return;
	}
	if (kind === 'book') {
		const { dispose } = popup(
			(await import('@/components/HatadyBookForm.vue')).default,
			{},
			{ done: refresh, closed: () => dispose() },
		);
	} else {
		const { dispose } = popup(
			(await import('@/components/HatadyMediaWorkForm.vue')).default,
			{ kind: kind as HatadyMediaKind },
			{ done: refresh, closed: () => dispose() },
		);
	}
}

function openWork(work: HatadyHomeWork): void {
	if (work.kind === 'book') openBookDetail(work.id);
	else openMediaDetailById(work.id, work.kind);
}

const activityActions = useHatadyActivityActions({
	onChanged: refresh,
	onDeleted: removeActivity,
	onBookDeleted: removeCollectionWork,
	onMediaDeleted: removeCollectionWork,
	onOwnProfile: () => { void setTab('profile'); },
});

function openActivity(activity: HatadyActivity): void { activityActions.openActivity(activity); }

function editActivity(activity: HatadyActivity): Promise<void> { return activityActions.editActivity(activity); }

function openActivityMenu(activity: HatadyActivity, event: MouseEvent): void { activityActions.openActivityMenu(activity, event); }

function removeActivity(activity: HatadyActivity): void {
	activities.value = activities.value.filter(row => row.id !== activity.id);
}

function onActivityDeleted(activity: HatadyActivity): void {
	removeActivity(activity);
	void refresh();
}

function removeCollectionWork(id: string): void {
	const removed = collectionShared.value ? collectionWorks.value.find(work => work.id === id) : undefined;
	if (removed && collectionTotal.value != null) collectionTotal.value--;
	if (removed && collectionStatusCounts.value?.[removed.status]) collectionStatusCounts.value[removed.status]--;
	collectionWorks.value = collectionWorks.value.filter(work => work.id !== id);
}

function openConversation(value: any): Promise<void> { return activityActions.openConversation(typeof value === 'string' ? value : value.id); }

function openSession(sessionId: string, workId?: string): Promise<void> { return activityActions.openSession(sessionId, workId); }

function openBookDetail(bookId: string): Promise<void> { return activityActions.openBookDetail(bookId); }

function openMediaDetailById(workId: string, kind?: HatadyMediaKind): Promise<void> { return activityActions.openMediaDetailById(workId, kind); }

function openProfile(userId?: string | null): Promise<void> { return activityActions.openProfile(userId); }

async function openNotifications(event?: MouseEvent): Promise<void> {
	const anchorElement = (event?.currentTarget as HTMLElement | null | undefined) ?? null;
	const { dispose } = popup(
		(await import('@/components/HatadyNotifications.vue')).default,
		{ anchorElement },
		{
			read: (allRead?: boolean) => {
				if (allRead) unread.value = 0;
				void loadUnread();
			},
			openLog: openConversation,
			openProfile,
			openMedia: openMediaDetailById,
			openSession,
			closed: () => {
				loadUnread();
				dispose();
			},
		},
	);
}

/** 記録状況「続きを記録」：本の記録（Hatask のホームの読書と同じ窓） */
async function recordBook(bookId: string): Promise<void> {
	const { dispose } = popup((await import('@/components/HatadyActivityRecordChooser.vue')).default, { initialKind: 'study', initialBookId: bookId, variant: 'hatady' }, { done: refresh, closed: () => dispose() });
}

/** 記録状況「進みを記録」：その作業の記録 */
async function recordWork(work: HatadyMediaWork): Promise<void> {
	const { dispose } = popup((await import('@/components/HatadyComposer.vue')).default, { kind: 'work', work }, { done: refresh, closed: () => dispose() });
}

/** 記録状況「観たら記録・遊んだら記録」：その作品の鑑賞・プレイの記録 */
async function recordMedia(work: HatadyMediaWork): Promise<void> {
	const { dispose } = popup((await import('@/components/HatadyMediaSessionForm.vue')).default, { work }, { done: refresh, closed: () => dispose() });
}

/** やれること「目標を立てる」・軌跡の「目標を追加」 */
async function addGoal(): Promise<void> {
	const { dispose } = popup((await import('@/components/HatadyGoalEditor.vue')).default, {}, { done: refresh, closed: () => dispose() });
}

async function openFullSearch(initialQuery = ''): Promise<void> {
	const { dispose } = popup(
		(await import('@/components/HatadySearch.vue')).default,
		// 旗鯖fork(2026-11-27 段階8g-5): スマホの新しいデザインでは、キャンバス HatadyMobile の横断検索の見た目（全画面に ← と検索窓・チップ・種類ごとの結果）
		{ initialQuery, look: lookNarrow.value },
		{
			jumpLog: (date: string) => {
				recordScope.value = 'mine';
				recordKind.value = 'all';
				since.value = localDateKey(new Date(date));
				until.value = since.value;
				sinceDraft.value = since.value;
				untilDraft.value = until.value;
				if (activeTab.value === 'records') loadRecords();
				else setTab('records');
			},
			closed: () => dispose(),
		},
	);
}

async function openStatsDetail(): Promise<void> {
	const { dispose } = popup(
		(await import('@/components/HatadyStatsDetail.vue')).default,
		{},
		{ closed: () => dispose() },
	);
}

async function openSettings(initialSection?: string): Promise<void> {
	// 旗鯖fork(2026-12-20): 新しい設定画面の端末では、設定画面のそのアプリのページへ移る（utility/open-app-settings.ts）
	await openAppSettings('hatady', initialSection, async () => {
		const { dispose } = popup(
			(await import('@/components/HatadyDisplaySettings.vue')).default,
			{ initialSection },
			{ closed: () => dispose() },
		);
	});
}

/** 旗鯖fork(2026-11-27 段階8g): スマホの見出しの「…」（モデレーターだけ。設定・管理。ほかの入口があるものは置かない＝キャンバス HatadyMobile の menuDefs） */
function openLookMenu(event: MouseEvent): void {
	popupMenu(
		[
			{ text: copy.settings, icon: 'ti ti-settings', action: () => openSettings() },
			{ text: pageCopy.moderation, icon: 'ti ti-shield', action: () => { lookView.value = 'moderation'; } },
		],
		event.currentTarget as HTMLElement,
	);
}

/** 旗鯖fork(2026-11-27 段階8g): スマホの見出しのじぶん（自分のアイコン） */
function openLookProfile(): void {
	lookView.value = 'profile';
}

let tutorialActive = props.paneActive;
let stopTutorial: (() => void) | undefined;

async function maybeShowTutorial(): Promise<void> {
	const stop = await showHatadyTutorial({ isActive: () => tutorialActive, popup });
	if (!stop) return;
	if (tutorialActive) stopTutorial = stop;
	else stop();
}

let unreadTimer: number | undefined, resize: ResizeObserver | undefined;

watch([activeTab, recordScope, recordKind, collectionScope, collectionKind], resetListEntrance, { flush: 'sync' });
// API results can arrive after the paper finishes. Animate the newly rendered
// cards then, while preserving cards already shown during this tab visit.
watch([activities, filteredWorks], () => playListEntrance(), { flush: 'post' });
watch(hatadyDialogSurfaces, () => {
	if (hatadyDialogSurfaces.value.length) cancelPageMotion();
	else playListEntrance();
}, { flush: 'post' });

function onFocus(): void {
	if (!props.paneActive) return;
	if (!window.document.hidden) loadUnread();
	else cancelPageMotion();
}

onMounted(() => {
	void openNotificationLink(router.currentRef.value._parsedRoute.queryString);
	resetListEntrance();
	loadHatadyDisplay();
	loadHySubjects().catch(() => {});
	loadUnread();
	if (recordsShown.value) loadRecords();
	if (activeTab.value === 'collection') loadCollection();
	unreadTimer = window.setInterval(() => {
		if (!window.document.hidden && props.paneActive) loadUnread();
	}, 30000);
	window.addEventListener('focus', onFocus);
	window.document.addEventListener('visibilitychange', onFocus);
	let lastSize: { width: number; height: number } | undefined;
	resize = new ResizeObserver(entries => {
		const size = entries[0]?.contentRect;
		if (!size) return;
		// The observer's initial delivery is not a resize or a user interruption.
		if (lastSize && (lastSize.width !== size.width || lastSize.height !== size.height)) cancelPageMotion();
		lastSize = { width: size.width, height: size.height };
	});
	if (mainEl.value) resize.observe(mainEl.value);
	maybeShowTutorial();
});
watch(() => props.requestedTab, tab => {
	void setTab(tab ?? 'home', true);
});
watch(() => props.requestedScope, scope => {
	if (scope != null && scopeOptions.value.some(option => option.value === scope)) setRecordScope(scope);
});
watch(recordScope, scope => { if (props.paneActive && scope !== props.requestedScope) emit('scopeChange', scope); });
watch(activeTab, tab => { if (props.paneActive && tab !== (props.requestedTab ?? 'home')) emit('tabChange', tab); });
watch([hatadyTheme, lookWide], ([theme, look]) => { emit('appearanceChange', { theme: look ? 'look' : theme }); }, { immediate: true });
watch(() => props.paneActive, active => {
	tutorialActive = active;
	if (!active) { stopTutorial?.(); cancelPageMotion(); } else { void loadUnread(); void maybeShowTutorial(); void nextTick(() => playListEntrance()); }
});
const unregisterHataGoes = hataGoesHost?.register('hatady', {
	openSettings,
	async recordReading(bookId) {
		if (!bookId) throw new Error('Book unavailable');
		await loadHatadyDisplay();
		const component = (await import('@/components/HatadyActivityRecordChooser.vue')).default;
		const { dispose } = popup(component, { initialKind: 'study', initialBookId: bookId, variant: 'hatady' }, {
			done: () => { refresh(); hataGoesHost?.changed(); }, closed: () => dispose(),
		});
	},
	async create(kind, signal?: AbortSignal) {
		if (signal?.aborted) return;
		await loadHatadyDisplay();
		if (signal?.aborted) return;
		const kinds = ['study', 'movie', 'game', 'exercise', 'work', 'cooking'] as const;
		const goesRecordKind = kinds.find(value => value === kind);
		if (kind === 'movie' || kind === 'game' || kind === 'work') {
			const component = (await import('@/components/HatadyMediaWorkForm.vue')).default;
			if (signal?.aborted) return;
			const { dispose } = popup(component, { kind }, {
				done: refresh, closed: () => dispose(),
			});
		} else if (kind === 'book') {
			const component = (await import('@/components/HatadyBookForm.vue')).default;
			if (signal?.aborted) return;
			const { dispose } = popup(component, {}, {
				done: refresh, closed: () => dispose(),
			});
		} else {
			const component = (await import('@/components/HatadyActivityRecordChooser.vue')).default;
			if (signal?.aborted) return;
			const { dispose } = popup(component, { initialKind: goesRecordKind, variant: 'hatady' }, {
				done: refresh, closed: () => dispose(),
			});
		}
	},
	refresh,
	async openResult(kind, id, onClosed) {
		if (!props.paneActive) return;
		if (kind === 'book' || kind === 'books') await activityActions.openBookDetail(id, onClosed);
		else if (kind === 'user' || kind === 'users') await activityActions.openProfile(id, onClosed);
		else if (kind === 'work' || kind === 'mediaWork' || kind === 'mediaWorks') await activityActions.openMediaDetailById(id, undefined, onClosed);
		else if (kind === 'session' || kind === 'mediaSession') await activityActions.openSession(id, undefined, onClosed);
		else if (kind === 'log') await activityActions.openConversation(id, onClosed);
		else {
			await dialogs.alert({ type: 'error', text: hPageCopy.searchDetailFailed });
			onClosed?.();
		}
	},
});
onUnmounted(() => unregisterHataGoes?.());
onUnmounted(() => {
	tutorialActive = false;
	stopTutorial?.();
	recordsRequest++;
	collectionRequest++;
	unreadRequest++;
	window.clearInterval(unreadTimer);
	resize?.disconnect();
	cancelPageMotion();
	listEntrance?.cancel();
	listEntrance = undefined;
	window.removeEventListener('focus', onFocus);
	window.document.removeEventListener('visibilitychange', onFocus);
});
definePage(() => ({ title: 'Hatady', icon: 'ti ti-book-2', hataApp: 'hatady' }));
</script>

<style lang="scss" module>
/* 旗鯖fork(2026-11-26 段階8): PC の新しいデザイン（キャンバス HatadyPC）。地はシェルの地、字は Hatask のテーマ */
/* 高さは今までどおり（.root の 100cqh。親の入れ物には高さが無いので 100% にしない） */
.root[data-look-wide='true'] { background: transparent; color: var(--hl-text); font-size: 14px; line-height: 1.5; word-break: auto-phrase; line-break: strict; }
/* 見出しの右の ＋・横断検索（キャンバスの 44px の丸。＋はアクセントの地） */
.lookHeaderButton { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.25s; }
.lookHeaderButton:hover { opacity: 0.92; }
.lookHeaderButton:active { transform: scale(0.95); }
.lookHeaderButton:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.lookHeaderCreate { background: var(--hl-accent); color: var(--hl-on-accent); }
:global([data-motion='false']) .lookHeaderButton { transition: none; }
@media (prefers-reduced-motion: reduce) { .lookHeaderButton { transition: none; } }
/* PC の本文（キャンバスの main）：見出しの下 14px、左右 28px、下 16px。ホームは高さいっぱい（小さい窓では 760px まで） */
.root[data-look-wide='true'] .main[data-look-tab] { box-sizing: border-box; display: flex; flex-direction: column; padding: 14px 28px calc(16px + var(--MI-page-bottom-inset, 0px)); }
.root[data-look-wide='true'] .main[data-look-tab='home'] > * { min-height: 730px; }
/* 旗鯖fork(2026-11-27 段階8g): スマホの本文（キャンバス HatadyMobile の main）：上 6px・左右 12px・下 24px、カードの間 12px。スクロールバーは出さない */
.root[data-look-narrow='true'] .main[data-look-tab] { box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; padding: 6px 12px calc(24px + var(--MI-page-bottom-inset, 0px)); scrollbar-width: none; }
.root[data-look-narrow='true'] .main[data-look-tab]::-webkit-scrollbar { display: none; }
.root[data-look-narrow='true'] .main[data-look-tab] > :not([data-hy-page-leaf]) { max-width: none; margin-inline: 0; }
/* 今の Hatady の本文の最大幅（1280px・中央寄せ）は当てない。キャンバスは左右 28px の全幅 */
.root[data-look-wide='true'] .main[data-look-tab] > :not([data-hy-page-leaf]) { max-width: none; margin-inline: 0; }
/* タイムラインの本文：投稿だけ・幅は 720px まで（キャンバス HatadyPC の isTimeline） */
.lookTimelineWrap { flex: 1; min-height: 0; display: flex; flex-direction: column; }
/* 旗鯖fork(2026-11-27 段階8g): スマホの本文のまとまり（コレクション・タイムライン）。カードの間 12px（キャンバス HatadyMobile の main の gap） */
.lookMobileStack { flex: none; display: flex; flex-direction: column; gap: 12px; }
.lookTimeline { flex: 1; min-height: 0; display: flex; justify-content: center; overflow-y: auto; scrollbar-width: none; }
.lookTimeline::-webkit-scrollbar { display: none; }
/* 読み込み中のマーク（旗鯖fork 2026-11-26 利用者の指摘：真ん中に） */
.lookLoading { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 240px; }
.lookTimelineInner { box-sizing: border-box; min-height: 100%; width: 100%; max-width: 720px; display: flex; flex-direction: column; gap: 10px; padding: 6px 4px 24px; }
/* 旗鯖fork(2026-11-26): 範囲・種別の切り替え。一覧の写しはこの入れ物の中に重ねる。新しい一覧を待つ間は前の一覧を薄く・触れないように */
[data-hy-records-list] { position: relative; transition: opacity .25s ease; }
[data-hy-records-list][data-switching] { opacity: .45; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { [data-hy-records-list] { transition: none; } }
.lookTimelineTop { flex: none; min-height: 40px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.lookPeriodChip { margin: 0; display: flex; align-items: center; gap: 5px; height: 36px; padding: 0 2px 0 12px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 12px; font-weight: 700; }
.lookPeriodChip > button { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; }
.lookEmpty { flex: none; margin: 0; padding: 26px 14px; border: 1px dashed var(--hl-line2); border-radius: 18px; background: var(--hl-panel); text-align: center; font-size: 13px; color: var(--hl-muted); }
.lookMore { flex: none; min-height: 44px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }
.lookMore:disabled { opacity: .6; cursor: default; }
:is(.lookPeriodChip > button, .lookMore):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.root {
	--hy-header-height: 72px;
	display: flex;
	position: relative;
	flex-direction: column;
	height: calc(100cqh - var(--MI-stickyTop, 0px));
	min-height: 0;
	background: color-mix(in srgb, var(--hy-bg) var(--bambu-page-alpha, 100%), transparent);
	overflow: hidden;
	container: hatady / inline-size;
}
.main {
	position: relative;
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 0 24px calc(24px + var(--MI-page-bottom-inset, 0px));
	scrollbar-width: none;
	overscroll-behavior: contain;
	scroll-padding-top: 12px;
	scroll-padding-bottom: var(--MI-page-bottom-inset, 0px);
}
.main::-webkit-scrollbar {
	display: none;
}
.main[data-home-fit='true'] {
	container: hatady-home-viewport / size;
	padding-bottom: 8px;
}
.main > :not([data-hy-page-leaf]) {
	max-width: 1280px;
	margin-inline: auto;
}
.hostedRecord {
	display: inline-grid;
	place-items: center;
	width: 44px;
	min-height: 44px;
	padding: 0;
	font-size: 23px;
}
@container hatady (max-width: 800px) {
	.main {
		padding: 0 14px calc(20px + var(--MI-page-bottom-inset, 0px));
	}
}
</style>
