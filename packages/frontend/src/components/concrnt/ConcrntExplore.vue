<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: CTL から開く「探す」（設計書 6.10）。コミュニティ・ユーザー・投稿を、コンカレの検索サービス（crawler）で探す。
Hataskey の検索（pages/search.vue）には混ぜない。見た目だけを借りる：検索のカプセル（対象の選び・入力・クリア・検索のボタン）と
同じクラス・同じ形を、この部品の中に写して持つ（search.vue は読み込まない）。「オプション」はコンカレに無いので置かない。
同意が無い間は何も問い合わせず、つなぐ案内を出す。mainnet でない・検索サービスにつながらないときは、サーバーごとの一覧に逃がす。
探すは浮いた板ではなく TL の場所に出すので、外を押しても閉じない（投稿のカードのメニューやリアクションの窓は外に出るため）。
閉じるのは 2 段目の開いたボタン（×）・Esc・ほかのタブ。
-->

<template>
<div :class="$style.root" data-concrnt-explore>
	<div v-if="!consented" :class="$style.empty">
		<i class="concrnt-icon" :class="$style.emptyIcon" aria-hidden="true"></i>
		<b :class="$style.emptyTitle">{{ timelineCopy.link }}</b>
		<p :class="$style.emptyText">{{ timelineCopy.linkLead }}</p>
		<MkButton link to="/settings/link/hata?focusSetting=ccProfile" primary rounded>{{ timelineCopy.openSettings }}</MkButton>
	</div>
	<template v-else>
		<!-- ===== 検索のカプセル（search.vue の形を写す） ===== -->
		<div v-if="mainnet !== false" :class="$style.capsule" role="search">
			<button type="button" :class="$style.target" :aria-label="copy.target" data-concrnt-explore-target @click="openTargetMenu">
				<i :class="targetIcon" aria-hidden="true"></i>
				<span :class="$style.targetLabel">{{ targetLabel }}</span>
				<i class="ti ti-chevron-down" :class="$style.targetChevron" aria-hidden="true"></i>
			</button>
			<span v-for="filter in visibleFilters" :key="`${filter.kind}:${filter.value}`" :class="$style.chip" :title="filter.kind === 'in' ? copy.filterIn : copy.filterAuthor" data-concrnt-filter>
				<i :class="filter.kind === 'in' ? 'ti ti-users-group' : 'ti ti-user'" aria-hidden="true"></i>
				<span :class="$style.chipLabel">{{ filterLabel(filter) }}</span>
				<button type="button" class="_button" :class="$style.chipRemove" :aria-label="copy.removeFilter" :title="copy.removeFilter" @click="removeFilter(filter)"><i class="ti ti-x" aria-hidden="true"></i></button>
			</span>
			<input
				ref="inputEl" v-model="text" type="search" :class="$style.queryInput" :placeholder="placeholder" :aria-label="i18n.ts.search"
				@keydown.enter="onEnter"
			>
			<button v-if="text !== ''" type="button" :class="$style.clearBtn" tabindex="-1" :aria-label="i18n.ts.clear" data-concrnt-explore-clear @click="clearText"><i class="ti ti-x" aria-hidden="true"></i></button>
			<button type="button" :class="$style.searchBtn" :aria-label="i18n.ts.search" data-concrnt-explore-submit @click="submit"><i class="ti ti-search" aria-hidden="true"></i></button>
		</div>
		<p v-if="mainnet !== false" :class="$style.notice" data-concrnt-explore-notice>{{ copy.notice }}</p>

		<!-- ===== サーバーごとの一覧（mainnet でない・検索サービスにつながらないとき） ===== -->
		<template v-if="mode === 'servers'">
			<p v-if="mainnet === false" :class="$style.lead">{{ copy.serversLead }}</p>
			<div :class="$style.bar">
				<button v-if="server" type="button" class="_button" :class="$style.textButton" @click="server = null"><i class="ti ti-arrow-left" aria-hidden="true"></i>{{ copy.backToServers }}</button>
				<b v-else :class="$style.barTitle">{{ copy.servers }}</b>
				<button v-if="mainnet && !server" type="button" class="_button" :class="$style.textButton" @click="backToSearch"><i class="ti ti-search" aria-hidden="true"></i>{{ copy.backToSearch }}</button>
			</div>
			<template v-if="!server">
				<MkLoading v-if="serversLoading"/>
				<p v-else-if="serversFailed" :class="$style.lead" role="alert">{{ copy.serversFailed }}</p>
				<div v-else :class="$style.servers">
					<button
						v-for="item in servers" :key="item.domain" type="button" class="_button" :class="$style.server" :disabled="item.offline"
						:data-domain="item.domain" data-concrnt-server @click="selectServer(item.domain)"
					>
						<img v-if="serverLogo(item.logo)" :class="$style.serverLogo" :src="serverLogo(item.logo)" alt="" decoding="async" referrerpolicy="no-referrer">
						<i v-else class="concrnt-icon" :class="$style.serverLogo" aria-hidden="true"></i>
						<span :class="$style.serverText">
							<b>{{ item.nickname || item.domain }}</b>
							<span>{{ item.offline ? `${item.domain} · ${copy.serverOffline}` : item.domain }}</span>
						</span>
					</button>
				</div>
			</template>
			<template v-else>
				<MkLoading v-if="serverLoading"/>
				<p v-else-if="serverFailed" :class="$style.lead" role="alert">{{ copy.serverFailed }}</p>
				<p v-else-if="!serverHits.length" :class="$style.lead">{{ copy.serverEmpty }}</p>
				<div v-else :class="$style.grid">
					<div v-for="hit in serverHits" :key="hit.cckv" :class="$style.cell" :data-uri="hit.cckv" data-concrnt-community>
						<ConcrntCommunityCard :hit="hit" :inList="inList(hit.cckv)" :addOpen="addOpenFor === hit.cckv" :authorAvatars="authorAvatars" :openable="!addTo" @open="openCommunity(hit)" @toggleAdd="toggleAdd(hit)"/>
						<div v-if="addOpenFor === hit.cckv" :class="$style.popover" data-concrnt-popover-host>
							<ConcrntAddToListPopover :target="hit.cckv" :targetName="hit.name" :lists="concrntListState.items" :pins="concrntPinState.items" @editLists="emit('editLists')"/>
						</div>
					</div>
				</div>
			</template>
		</template>

		<!-- ===== 検索の結果 ===== -->
		<template v-else-if="mainnet">
			<div v-if="target === 'posts' && !hasQuery" :class="$style.empty">
				<i class="ti ti-search" :class="$style.emptyIcon" aria-hidden="true"></i>
				<b :class="$style.emptyTitle">{{ copy.postsLeadTitle }}</b>
				<p :class="$style.emptyText">{{ copy.postsLead }}</p>
			</div>
			<template v-else>
				<div :class="$style.bar">
					<template v-if="hasQuery">
						<span :class="$style.count" data-concrnt-explore-count>{{ countText }}</span>
						<button type="button" class="_button" :class="$style.sortSelect" data-concrnt-explore-sort @click="openSortMenu"><i class="ti ti-arrows-sort" aria-hidden="true"></i>{{ sortLabel(querySortShown) }}<i class="ti ti-chevron-down" :class="$style.sortChevron" aria-hidden="true"></i></button>
					</template>
					<div v-else :class="$style.seg" role="radiogroup" :aria-label="copy.sort">
						<button v-for="option in browseOptions" :key="option" type="button" class="_button" role="radio" :aria-checked="browseSortShown === option" @click="setBrowseSort(option)">{{ sortLabel(option) }}</button>
					</div>
				</div>
				<div v-if="down" :class="$style.empty" data-concrnt-explore-down>
					<i class="ti ti-plug-connected-x" :class="$style.emptyIcon" aria-hidden="true"></i>
					<b :class="$style.emptyTitle">{{ copy.down }}</b>
					<p :class="$style.emptyText">{{ copy.downLead }}</p>
					<button type="button" class="_button" :class="$style.textButton" data-concrnt-explore-servers @click="openServers"><i class="ti ti-list" aria-hidden="true"></i>{{ copy.servers }}</button>
				</div>
				<MkLoading v-else-if="loading && !hits.length"/>
				<p v-else-if="!hits.length" :class="$style.lead">{{ copy.empty }}</p>
				<div v-else-if="target === 'communities'" :class="$style.grid">
					<div v-for="hit in communityHits" :key="hit.cckv" :class="$style.cell" :data-uri="hit.cckv" data-concrnt-community>
						<ConcrntCommunityCard :hit="hit" :inList="inList(hit.cckv)" :addOpen="addOpenFor === hit.cckv" :authorAvatars="authorAvatars" :openable="!addTo" @open="openCommunity(hit)" @toggleAdd="toggleAdd(hit)"/>
						<div v-if="addOpenFor === hit.cckv" :class="$style.popover" data-concrnt-popover-host>
							<ConcrntAddToListPopover :target="hit.cckv" :targetName="hit.name" :lists="concrntListState.items" :pins="concrntPinState.items" @editLists="emit('editLists')"/>
						</div>
					</div>
				</div>
				<div v-else-if="target === 'users'" :class="$style.grid">
					<button v-for="hit in userHits" :key="hit.ccid" type="button" class="_button" :class="$style.userCard" data-concrnt-user @click="openUser(hit.ccid)">
						<img v-if="concrntAvatarUrl(hit.avatar)" :class="$style.userAvatar" :src="concrntAvatarUrl(hit.avatar)" alt="" decoding="async" loading="lazy" referrerpolicy="no-referrer">
						<span v-else :class="[$style.userAvatar, $style.userAvatarEmpty]" aria-hidden="true"><i class="ti ti-user"></i></span>
						<span :class="$style.userBody">
							<b :class="$style.userName">{{ concrntDisplayName(hit.username) }}</b>
							<span v-if="hit.sourceServer" :class="$style.userHandle"><i class="concrnt-icon" aria-hidden="true"></i>{{ hit.sourceServer }}</span>
							<span v-if="hit.description" :class="$style.userDescription">{{ hit.description }}</span>
						</span>
						<svg v-if="spark(hit.activityHistory)" :class="$style.spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
							<polyline :points="spark(hit.activityHistory)" fill="none" stroke="currentColor" stroke-width="1.2" vector-effect="non-scaling-stroke"/>
						</svg>
					</button>
				</div>
				<template v-else>
					<MkLoading v-if="resolving > 0 && !messages.length"/>
					<div v-if="messages.length" :class="$style.notes">
						<ConcrntNote v-for="message in messages" :key="message.uri" :class="$style.note" :message="message" :visualMode="visualMode" @update="replaceMessage"/>
					</div>
					<p v-if="unavailable" :class="$style.lead" role="status" data-concrnt-explore-unavailable>{{ copyX.unavailable({ n: numberFormatter.format(unavailable) }) }}</p>
				</template>
				<button v-if="canMore" type="button" class="_button" :class="$style.more" data-concrnt-explore-more :disabled="loading" @click="run(true)">
					<MkLoading v-if="loading" :inline="true"/><span v-else>{{ copy.more }}</span>
				</button>
			</template>
		</template>
		<MkLoading v-else/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch } from 'vue';
import type { ConcrntCommunityHit, ConcrntPostHit, ConcrntSearchFilter, ConcrntSearchSort, ConcrntSearchTab, ConcrntUserHit } from '@/utility/concrnt/explore.js';
import type { ConcrntKnownServer, ConcrntMessage } from '@/utility/concrnt/types.js';
import type { ConcrntExploreSort } from '@/utility/concrnt/storage.js';
import MkButton from '@/components/MkButton.vue';
import ConcrntNote from '@/components/concrnt/ConcrntNote.vue';
import ConcrntCommunityCard from '@/components/concrnt/ConcrntCommunityCard.vue';
import ConcrntAddToListPopover from '@/components/concrnt/ConcrntAddToListPopover.vue';
import { composeConcrntSearchQuery, isConcrntMainnet, searchConcrnt } from '@/utility/concrnt/explore.js';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { concrntState, loadConcrntExploreSort, runConcrntAction, saveConcrntExploreSort } from '@/utility/concrnt/runtime.js';
import { concrntListState, concrntPinState, concrntPostListKey, openConcrntUser, refreshConcrntLists } from '@/utility/concrnt/composer.js';
import { CONCRNT_SCHEMAS } from '@/utility/concrnt/service.js';
import { isConcrntNotFound } from '@/utility/concrnt/protocol.js';
import { concrntDisplayName } from '@/utility/concrnt/content.js';
import { concrntAvatarUrl } from '@/utility/concrnt/media.js';
import { storeConcrntMessage } from '@/utility/concrnt/message-cache.js';
import { prefer } from '@/preferences.js';
import { versatileLang } from '@/utility/intl-const.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._concrnt._explore;
const copyX = i18n.tsx._hata._concrnt._explore;
const timelineCopy = i18n.ts._hata._concrnt._timeline;

const props = defineProps<{
	initialTarget?: ConcrntSearchTab;
	/** 開いたときの絞り込みの札（コミュニティの頭の in:・プロフィールの author:）。 */
	initialFilters?: ConcrntSearchFilter[];
	/** 札の値（URI・CCID）ごとの見出し。無ければ値をそのまま出す。 */
	filterLabels?: Record<string, string>;
	/** 足す先のリスト（リストの窓の「探して足す」）。あるときは、カードの ＋ がそのリストへの足し外しになる。 */
	addTo?: string;
}>();

const emit = defineEmits<{
	openCommunity: [uri: string, hit: ConcrntCommunityHit];
	editLists: [];
	close: [];
}>();

const PAGE = 20;
const MAX_HITS = 100;
const DEBOUNCE_MS = 300;
const RESOLVE_CONCURRENCY = 4;

// 投稿の結果のカードからの返信・引用は、ホームだけを既定にする（共有の選びはここに見えていない。裁定 29）。
provide(concrntPostListKey, computed(() => ''));

const consented = hasConcrntConsent();
const numberFormatter = new Intl.NumberFormat(versatileLang);
const visualMode = computed(() => (prefer.r['simpleUi.deckMode']?.value ?? false) ? 'hataskey-deck' as const : 'hataskey-normal' as const);

// ===== 対象・札・検索語 =====
const target = ref<ConcrntSearchTab>(props.initialTarget ?? (props.initialFilters?.length ? 'posts' : 'communities'));
const filters = ref<ConcrntSearchFilter[]>([...(props.initialFilters ?? [])]);
const text = ref('');
const inputEl = ref<HTMLInputElement | null>(null);

const targets = computed(() => [
	{ value: 'communities' as const, label: copy.communities, icon: 'ti ti-users-group', placeholder: copy.placeholderCommunities },
	{ value: 'users' as const, label: copy.users, icon: 'ti ti-user', placeholder: copy.placeholderUsers },
	{ value: 'posts' as const, label: copy.posts, icon: 'ti ti-pencil', placeholder: copy.placeholderPosts },
]);
const currentTarget = computed(() => targets.value.find(item => item.value === target.value)!);
const targetLabel = computed(() => currentTarget.value.label);
const targetIcon = computed(() => currentTarget.value.icon);
const placeholder = computed(() => currentTarget.value.placeholder);
/** in: は投稿にだけ効く（ほかの対象では札を出さず、送らない）。 */
const visibleFilters = computed(() => filters.value.filter(filter => target.value === 'posts' || filter.kind !== 'in'));
const hasQuery = computed(() => text.value.trim() !== '' || visibleFilters.value.length > 0);

function filterLabel(filter: ConcrntSearchFilter): string {
	return props.filterLabels?.[filter.value] ?? filter.value;
}

function openTargetMenu(ev: MouseEvent): void {
	os.popupMenu(targets.value.map(item => ({
		type: 'button' as const, text: item.label, icon: item.icon, active: item.value === target.value,
		action: () => { target.value = item.value; },
	})), (ev.currentTarget ?? ev.target) as HTMLElement);
}

function removeFilter(filter: ConcrntSearchFilter): void {
	filters.value = filters.value.filter(item => item !== filter);
	searchNow();
}

// ===== 並び =====
const browseSort = reactive<ConcrntExploreSort>({});
const querySort = ref<ConcrntSearchSort>('relevance');
const browseOptions = computed<ConcrntSearchSort[]>(() => target.value === 'communities' ? ['createdAt:desc', 'followee', 'activityScore:desc'] : ['createdAt:desc', 'activityScore:desc']);
const browseSortShown = computed<ConcrntSearchSort>(() => (target.value === 'communities' ? browseSort.communities : browseSort.users) ?? 'createdAt:desc');
/**
 * 「フォロー中が活発」は検索語を送らない（world-app と同じ）ので、検索語があるときの並びには出さない。
 * 入力なしでその並びを覚えていても、ここでは関連度にする（覚えた並び browseSort は書き換えない）。
 */
const querySortShown = computed<ConcrntSearchSort>(() => querySort.value === 'followee' ? 'relevance' : querySort.value);
const effectiveSort = computed(() => hasQuery.value ? querySortShown.value : browseSortShown.value);

function sortLabel(sort: ConcrntSearchSort): string {
	return sort === 'relevance' ? copy.sortRelevance : sort === 'createdAt:desc' ? copy.sortNew : sort === 'followee' ? copy.sortFollowee : copy.sortActive;
}

function setBrowseSort(sort: ConcrntSearchSort): void {
	if (target.value === 'communities' && (sort === 'createdAt:desc' || sort === 'followee' || sort === 'activityScore:desc')) browseSort.communities = sort;
	else if (target.value === 'users' && (sort === 'createdAt:desc' || sort === 'activityScore:desc')) browseSort.users = sort;
	else return;
	// 端末の中だけに覚える（設定の同期・書き出しには載せない）。
	saveConcrntExploreSort({ ...browseSort }).catch(() => { /* 覚えられなくても探すは続ける */ });
	searchNow();
}

function openSortMenu(ev: MouseEvent): void {
	const options: ConcrntSearchSort[] = ['relevance', 'createdAt:desc', 'activityScore:desc'];
	os.popupMenu(options.map(option => ({
		type: 'button' as const, text: sortLabel(option), active: option === querySortShown.value,
		action: () => { querySort.value = option; searchNow(); },
	})), (ev.currentTarget ?? ev.target) as HTMLElement);
}

// ===== 検索サービスへの問い合わせ =====
const mainnet = ref<boolean | null>(null);
const mode = ref<'search' | 'servers'>('search');
const hits = shallowRef<Array<ConcrntCommunityHit | ConcrntUserHit | ConcrntPostHit>>([]);
const total = ref(0);
const exhausted = ref(false);
const loading = ref(false);
const down = ref(false);
const communityHits = computed(() => hits.value as ConcrntCommunityHit[]);
const userHits = computed(() => hits.value as ConcrntUserHit[]);
const countText = computed(() => copyX.count({ target: targetLabel.value, n: numberFormatter.format(total.value) }));
const canMore = computed(() => !down.value && hits.value.length > 0 && !exhausted.value && hits.value.length < Math.min(MAX_HITS, total.value));
/**
 * 検索の世代。検索語・並び・札・対象が替わったとき（もっと見るでないとき）だけ進め、前の世代の答えと投稿の読み直しを捨てる。
 * もっと見るでは進めないので、前のページの投稿の読み直しは最後まで続く。
 */
let generation = 0;
/** 検索サービスへの問い合わせの番号。問い合わせのたびに進め、着いた答えがいちばん新しい問い合わせのものかを見る。 */
let request = 0;
let controller: AbortController | null = null;
let timer: number | null = null;
let alive = true;

function keyOf(hit: ConcrntCommunityHit | ConcrntUserHit | ConcrntPostHit): string {
	return 'ccid' in hit ? hit.ccid : hit.cckv;
}

function resetResults(): void {
	hits.value = [];
	total.value = 0;
	exhausted.value = false;
	down.value = false;
	messages.value = [];
	resolved.clear();
	unavailable.value = 0;
	resolving.value = 0;
	addOpenFor.value = null;
}

function cancelPending(): void {
	if (timer != null) { window.clearTimeout(timer); timer = null; }
}

async function run(more = false): Promise<void> {
	cancelPending();
	if (!consented || !alive || mainnet.value !== true || mode.value !== 'search') return;
	if (more && (loading.value || !canMore.value)) return;
	const id = ++request;
	if (!more) generation++;
	const gen = generation;
	controller?.abort();
	if (target.value === 'posts' && !hasQuery.value) { loading.value = false; resetResults(); return; }
	if (!more) resetResults();
	const tab = target.value;
	const sort = effectiveSort.value;
	const offset = more ? hits.value.length : 0;
	const current = new AbortController();
	controller = current;
	loading.value = true;
	try {
		const result = await searchConcrnt<ConcrntCommunityHit | ConcrntUserHit | ConcrntPostHit>(tab, {
			q: composeConcrntSearchQuery(filters.value, text.value, tab), sort, limit: Math.min(PAGE, MAX_HITS - offset), offset,
			...(sort === 'followee' ? { ccid: concrntState.connection?.ccid } : {}), signal: current.signal,
		});
		if (!alive || id !== request) return;
		if (!result) { if (!more) down.value = true; else exhausted.value = true; return; }
		const known = new Set(more ? hits.value.map(keyOf) : []);
		const fresh = result.hits.filter(hit => !known.has(keyOf(hit)));
		hits.value = [...(more ? hits.value : []), ...fresh];
		total.value = result.estimatedTotalHits;
		exhausted.value = result.hits.length < Math.min(PAGE, MAX_HITS - offset);
		if (tab === 'posts') void resolvePosts(fresh as ConcrntPostHit[], gen);
		if (tab === 'communities') void loadAuthors(fresh as ConcrntCommunityHit[]);
	} finally {
		if (alive && id === request) loading.value = false;
	}
}

function searchNow(): void {
	if (mainnet.value && mode.value === 'servers') mode.value = 'search';
	void run(false);
}

function submit(): void { searchNow(); }

function onEnter(event: KeyboardEvent): void {
	// 日本語の変換を決める Enter では探さない。
	if (event.isComposing) return;
	searchNow();
}

/** クリアは待たずに探し直す（下の見張りの 300ms を 1 回だけ飛ばす）。 */
let skipDebounce = false;

function clearText(): void {
	skipDebounce = true;
	text.value = '';
	inputEl.value?.focus();
	searchNow();
}

// 打つ間は 300ms 待ってから問い合わせる。
watch(text, () => {
	cancelPending();
	if (skipDebounce) { skipDebounce = false; return; }
	timer = window.setTimeout(() => { timer = null; searchNow(); }, DEBOUNCE_MS);
});
watch(target, () => { querySort.value = querySortShown.value; searchNow(); });

// ===== 投稿の結果：元の文書を取って描く（CW・センシティブの印はそこで守る） =====
const messages = ref<ConcrntMessage[]>([]);
/** 読めた投稿（検索の答えの cckv ごと）。並べるときは検索の答えの順にする（ページの読みが追い越しても並びは崩さない）。 */
const resolved = new Map<string, ConcrntMessage>();
const unavailable = ref(0);
/** 読み直しの途中のページの数（もっと見るで、前のページの読みと重なることがある）。 */
const resolving = ref(0);

function showResolved(): void {
	const shown = new Set<string>();
	const list: ConcrntMessage[] = [];
	for (const hit of hits.value) {
		const message = resolved.get(keyOf(hit));
		if (!message || shown.has(message.uri)) continue;
		shown.add(message.uri);
		list.push(message);
	}
	messages.value = list;
}

async function resolvePosts(found: ConcrntPostHit[], gen: number): Promise<void> {
	resolving.value++;
	try {
		for (let index = 0; index < found.length; index += RESOLVE_CONCURRENCY) {
			const batch = found.slice(index, index + RESOLVE_CONCURRENCY);
			const results = await Promise.allSettled(batch.map(hit => runConcrntAction(client => client.getMessage(hit.cckv))));
			// 検索語などが替わったときだけ捨てる（もっと見るでは捨てない）。
			if (!alive || gen !== generation) return;
			results.forEach((result, i) => {
				if (result.status !== 'fulfilled') return;
				storeConcrntMessage(result.value);
				resolved.set(batch[i].cckv, result.value);
			});
			showResolved();
			// 消えた投稿（404）は数えずに黙って飛ばす（service の countUnavailable と同じ）。
			unavailable.value += results.filter(result => result.status === 'rejected' && !isConcrntNotFound(result.reason)).length;
		}
	} finally {
		if (alive && gen === generation) resolving.value--;
	}
}

function replaceMessage(message: ConcrntMessage): void {
	for (const [key, item] of resolved) if (item.uri === message.uri) resolved.set(key, message);
	messages.value = messages.value.map(item => item.uri === message.uri ? message : item);
}

// ===== フォロー中の投稿者のアイコン（同時に 4 つまで読み、覚えておく） =====
const authorAvatars = reactive<Record<string, string | undefined>>({});
const authorsRequested = new Set<string>();

async function loadAuthors(found: ConcrntCommunityHit[]): Promise<void> {
	const wanted = [...new Set(found.flatMap(hit => (hit.topAuthors ?? []).slice(0, 5)))].filter(ccid => !authorsRequested.has(ccid));
	for (const ccid of wanted) authorsRequested.add(ccid);
	for (let index = 0; index < wanted.length; index += RESOLVE_CONCURRENCY) {
		const batch = wanted.slice(index, index + RESOLVE_CONCURRENCY);
		const results = await Promise.allSettled(batch.map(ccid => runConcrntAction(client => client.getUserProfile(ccid))));
		if (!alive) return;
		results.forEach((result, i) => { if (result.status === 'fulfilled') authorAvatars[batch[i]] = result.value.avatarUrl; });
	}
}

function spark(history: { posts: number[] } | undefined): string {
	const posts = (history?.posts ?? []).slice(-30).map(value => Math.max(0, value));
	const max = Math.max(0, ...posts);
	if (posts.length < 2 || max === 0) return '';
	return posts.map((value, index) => `${(index / (posts.length - 1) * 100).toFixed(1)},${(28 - value / max * 24).toFixed(1)}`).join(' ');
}

function openUser(ccid: string): void {
	void openConcrntUser(ccid);
}

// ===== サーバーごとの一覧 =====
const servers = ref<ConcrntKnownServer[]>([]);
const serversLoading = ref(false);
const serversFailed = ref(false);
const server = ref<string | null>(null);
const serverHits = ref<ConcrntCommunityHit[]>([]);
const serverLoading = ref(false);
const serverFailed = ref(false);
let serverRequest = 0;

function serverLogo(url: string | undefined): string | undefined {
	return concrntAvatarUrl(url);
}

/** サーバーの一覧を開く。知っているサーバーは、開くたびに 1 回だけ聞く（サーバーのコミュニティから戻るときは聞き直さない）。 */
async function openServers(): Promise<void> {
	if (!consented) return;
	cancelPending();
	request++;
	generation++;
	controller?.abort();
	mode.value = 'servers';
	server.value = null;
	addOpenFor.value = null;
	const id = ++serverRequest;
	serversLoading.value = true;
	serversFailed.value = false;
	try {
		const result = await runConcrntAction(client => client.getKnownServers());
		if (alive && id === serverRequest) servers.value = result;
	} catch {
		if (alive && id === serverRequest) serversFailed.value = true;
	} finally {
		if (alive && id === serverRequest) serversLoading.value = false;
	}
}

async function selectServer(domain: string): Promise<void> {
	server.value = domain;
	serverHits.value = [];
	serverFailed.value = false;
	serverLoading.value = true;
	addOpenFor.value = null;
	const id = ++serverRequest;
	try {
		const communities = await runConcrntAction(client => client.getServerCommunities(domain));
		if (!alive || id !== serverRequest) return;
		serverHits.value = communities.map(item => ({ cckv: item.uri, name: item.name, sourceServer: domain, ...(item.description ? { description: item.description } : {}), ...(item.banner ? { banner: item.banner } : {}), ...(item.icon ? { icon: item.icon } : {}) }));
	} catch {
		if (alive && id === serverRequest) serverFailed.value = true;
	} finally {
		if (alive && id === serverRequest) serverLoading.value = false;
	}
}

function backToSearch(): void {
	mode.value = 'search';
	void run(false);
}

// ===== リストに足す =====
const addOpenFor = ref<string | null>(null);

function inList(uri: string): boolean {
	if (props.addTo) return concrntListState.items.find(list => list.uri === props.addTo)?.timelines.includes(uri) ?? false;
	return concrntListState.items.some(list => list.timelines.includes(uri));
}

/** 旗鯖fork: 足す先があるとき（リストの窓の中）は、カードを押してもコミュニティを開かない（＋ だけが動く）。 */
function openCommunity(hit: ConcrntCommunityHit): void {
	if (props.addTo) return;
	emit('openCommunity', hit.cckv, hit);
}

const addBusy = new Set<string>();

async function toggleAdd(hit: ConcrntCommunityHit): Promise<void> {
	if (!props.addTo) {
		addOpenFor.value = addOpenFor.value === hit.cckv ? null : hit.cckv;
		return;
	}
	// 足す先のリストがあるときは、その場で足す・外す（書き込みは service の送った記録を通る）。
	const listUri = props.addTo;
	if (addBusy.has(hit.cckv) || !hasConcrntConsent()) return;
	addBusy.add(hit.cckv);
	const present = inList(hit.cckv);
	try {
		const result = await runConcrntAction(client => present ? client.removeListItem(listUri, hit.cckv) : client.addListItem(listUri, hit.cckv, CONCRNT_SCHEMAS.communityTimeline));
		// 書けなかった・結果が分からない（failed・unknown など）も知らせる（リストの窓の removeEntry と同じ形）。
		if (result.status !== 'complete') os.toast(result.error || copy.saveFailed);
		await refreshConcrntLists();
	} catch {
		os.toast(copy.saveFailed);
	} finally {
		addBusy.delete(hit.cckv);
	}
}

// ===== 閉じる =====
function onKeydown(event: KeyboardEvent): void {
	// 日本語の変換中の Esc は変換を取り消すだけ。ほかの部品が先に受けた Esc でも閉じない。
	if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
	event.preventDefault();
	if (escape()) return;
	emit('close');
}

/** 旗鯖fork: 「リストに足す」の小さな板が開いていれば、それだけを閉じて true（リストの窓の中に出したときも、窓がこれを呼ぶ）。 */
function escape(): boolean {
	if (!addOpenFor.value) return false;
	addOpenFor.value = null;
	return true;
}

defineExpose({ escape });

function onPointerdown(event: Event): void {
	// 「リストに足す」の板だけは、外を押すと閉じる（開いたボタンは自分で開け閉めする）。
	if (!addOpenFor.value) return;
	const node = event.target as Element | null;
	if (!node || !(node instanceof Element)) return;
	const cell = node.closest('[data-concrnt-community]');
	if (cell?.getAttribute('data-uri') === addOpenFor.value && (node.closest('[data-concrnt-popover-host]') || node.closest('[data-concrnt-add-opener]'))) return;
	addOpenFor.value = null;
}

onMounted(async () => {
	window.document.addEventListener('keydown', onKeydown);
	window.document.addEventListener('pointerdown', onPointerdown, true);
	if (!consented) return;
	try { Object.assign(browseSort, await loadConcrntExploreSort()); } catch { /* 覚えた並びが読めなくても新着で探す */ }
	if (!alive) return;
	let onMainnet = false;
	try { onMainnet = await runConcrntAction(client => isConcrntMainnet(client)); } catch { onMainnet = false; }
	if (!alive) return;
	mainnet.value = onMainnet;
	if (!onMainnet) { void openServers(); return; }
	void run(false);
});

onBeforeUnmount(() => {
	alive = false;
	request++;
	serverRequest++;
	cancelPending();
	controller?.abort();
	window.document.removeEventListener('keydown', onKeydown);
	window.document.removeEventListener('pointerdown', onPointerdown, true);
});
</script>

<style lang="scss" module>
.root {
	display: grid;
	gap: 12px;
	max-width: 780px;
	margin-inline: auto;
	padding: 12px 12px 24px;
	color: var(--MI_THEME-fg);
	word-break: auto-phrase;
	line-break: strict;
}

/* ===== カプセル（pages/search.vue の .capsule と同じ形） ===== */
.capsule {
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 6px 6px 6px 12px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
	transition: border-color 0.15s, box-shadow 0.15s;
}

.capsule:focus-within {
	border-color: var(--MI_THEME-accent);
	box-shadow: 0 0 0 3px color(from var(--MI_THEME-accent) srgb r g b / 0.15);
}

.target {
	display: inline-flex;
	flex: none;
	align-items: center;
	gap: 6px;
	padding: 6px 10px;
	background: transparent;
	border: none;
	border-radius: 999px;
	font-size: 14px;
	color: var(--MI_THEME-fg);
	cursor: pointer;
	white-space: nowrap;
	transition: background 0.1s;
}

.target:hover { background: color(from var(--MI_THEME-fg) srgb r g b / 0.06); }
.targetLabel { font-weight: 500; }

.targetChevron {
	font-size: 0.75em;
	opacity: 0.6;
}

.queryInput {
	flex: 1;
	min-width: 0;
	padding: 8px 4px;
	background: transparent;
	border: none;
	outline: none;
	color: var(--MI_THEME-fg);
	font-size: 15px;
	font-family: inherit;
}

.queryInput::placeholder { color: var(--MI_THEME-fgMuted, color(from var(--MI_THEME-fg) srgb r g b / 0.5)); }

.clearBtn {
	display: inline-flex;
	flex: none;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	background: transparent;
	border: none;
	border-radius: 50%;
	color: var(--MI_THEME-fg);
	opacity: 0.55;
	cursor: pointer;
	transition: opacity 0.1s, background 0.1s;
}

.clearBtn:hover {
	opacity: 1;
	background: color(from var(--MI_THEME-fg) srgb r g b / 0.08);
}

.searchBtn {
	display: inline-flex;
	flex: none;
	align-items: center;
	justify-content: center;
	width: 36px;
	height: 36px;
	background: var(--MI_THEME-accent);
	border: none;
	border-radius: 50%;
	color: var(--MI_THEME-fgOnAccent, #fff);
	cursor: pointer;
	transition: filter 0.1s, transform 0.05s;
}

.searchBtn:hover { filter: brightness(1.08); }
.searchBtn:active { transform: scale(0.96); }

/* 絞り込みの札（in:・author:） */
.chip {
	display: inline-flex;
	flex: none;
	align-items: center;
	gap: 4px;
	max-width: 40%;
	height: 26px;
	margin-left: 4px;
	padding: 0 4px 0 10px;
	box-sizing: border-box;
	border-radius: 999px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: 13px;
}

.chipLabel {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.chipRemove {
	display: grid;
	flex: none;
	place-items: center;
	width: 20px;
	height: 20px;
	border-radius: 50%;

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); }
}

.notice {
	margin: -4px 4px 0;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 12px;
	line-height: 1.6;
	text-wrap: pretty;
}

.bar {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 34px;
}

.barTitle {
	font-size: 14px;
	text-wrap: balance;
}

.count {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 13px;
}

.seg {
	display: inline-flex;
	padding: 3px;
	border-radius: 999px;
	background: var(--MI_THEME-panel);
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);

	> button {
		height: 28px;
		padding: 0 14px;
		border-radius: 999px;
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: 13px;

		&[aria-checked='true'] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: 700;
		}

		&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	}
}

.sortSelect {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	height: 30px;
	margin-left: auto;
	padding: 0 12px;
	border-radius: 999px;
	font-size: 13px;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
}

.sortChevron { opacity: .5; }

.textButton {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	height: 28px;
	margin-left: auto;
	padding: 0 10px;
	border-radius: 999px;
	color: var(--MI_THEME-accent);
	font-size: 12px;
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--MI_THEME-accent) 35%, transparent);

	&:first-child { margin-left: 0; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.empty {
	display: grid;
	justify-items: center;
	gap: 6px;
	padding: 40px 24px;
	color: var(--MI_THEME-fgTransparentWeak);
	text-align: center;

	.textButton { margin: 6px 0 0; }
}

.emptyIcon {
	font-size: 28px;
	opacity: .6;
}

.emptyTitle {
	color: var(--MI_THEME-fg);
	text-wrap: balance;
}

.emptyText {
	max-width: 30em;
	margin: 0;
	font-size: 13px;
	line-height: 1.6;
	text-wrap: pretty;
}

.lead {
	margin: 0;
	padding: 8px 4px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 13px;
	line-height: 1.6;
	text-wrap: pretty;
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
	gap: 10px;
}

.cell {
	position: relative;
	min-width: 0;
}

.popover {
	position: absolute;
	top: 48px;
	right: 10px;
	z-index: 5;
}

.userCard {
	position: relative;
	display: flex;
	align-items: flex-start;
	gap: 12px;
	min-width: 0;
	min-height: 96px;
	box-sizing: border-box;
	padding: 12px;
	overflow: hidden;
	border-radius: 14px;
	background: var(--MI_THEME-panel);
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
	text-align: start;

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.userAvatar {
	flex: none;
	width: 48px;
	height: 48px;
	border-radius: 50%;
	object-fit: cover;
}

.userAvatarEmpty {
	display: grid;
	place-items: center;
	background: var(--MI_THEME-buttonBg);
	font-size: 20px;
}

.userBody {
	position: relative;
	z-index: 1;
	display: grid;
	flex: 1;
	align-content: start;
	gap: 3px;
	min-width: 0;
}

.userName {
	overflow: hidden;
	font-size: 15px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.userHandle {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 12px;
}

.userDescription {
	display: -webkit-box;
	overflow: hidden;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 13px;
	line-height: 1.5;
	text-wrap: pretty;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
}

/* 投稿の推移：塗りも光も無い、細く薄い線。 */
.spark {
	position: absolute;
	right: 0;
	bottom: 0;
	width: 46%;
	height: 34px;
	color: var(--MI_THEME-accent);
	opacity: .22;
	pointer-events: none;
}

.servers {
	display: grid;
	gap: 6px;
}

.server {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 12px;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
	text-align: start;

	&:disabled { opacity: .5; }
	&:hover:not(:disabled) { background: var(--MI_THEME-buttonHoverBg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.serverLogo {
	flex: none;
	width: 32px;
	height: 32px;
	border-radius: 8px;
	object-fit: cover;
	font-size: 24px;
	line-height: 32px;
	text-align: center;
}

.serverText {
	display: grid;
	min-width: 0;

	> b, > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	> span {
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: 12px;
	}
}

.notes {
	display: grid;
	overflow: hidden;
	border-radius: 14px;
	background: var(--MI_THEME-panel);
}

.more {
	display: block;
	width: 100%;
	padding: 14px;
	color: var(--MI_THEME-accent);
}
</style>
