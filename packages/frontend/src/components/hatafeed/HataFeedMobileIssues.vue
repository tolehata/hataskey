<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホのイシュータブ（キャンバス HataFeedMobile の isIssues）。
やれること（4つを2×2）→ やったこと（自分のイシュー。<> で行き来。無いときは Nothing here yet）→ イシュー（状態のタブ・並べ替え・カテゴリ・表示件数・ページ送り）→ 軌跡。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.tab">
	<section class="hfl-rise" :class="$style.section" :aria-labelledby="ids.can">
		<h2 :id="ids.can" :class="$style.title"><HataFeedIcon :class="$style.titleIcon" name="sparkles" :size="18" :stroke="2"/>{{ mIssuesCopy.canDo }}</h2>
		<div :class="$style.canGrid">
			<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、薄い線画のかわりにそのことをしているハタキュ（data-kyu-tile は hata-kyu-look.scss の印） -->
			<button v-for="item in canDo" :key="item.label" type="button" class="hfl-press" :class="$style.can" data-kyu-tile @click="item.run()">
				<span :class="$style.canBg" data-kyu-tile-bg aria-hidden="true"><HataKyuArt :name="hataKyuTileArt(item.en) ?? 'searching'" :when="hataKyuTileArt(item.en) != null" spot="tile" size="84px"><HataFeedIcon :name="item.icon" :size="84" :stroke="1.2"/></HataKyuArt></span>
				<span lang="en" :class="$style.canEn">{{ item.en }}</span>
				<span :class="$style.canLabel">{{ item.label }}</span>
			</button>
		</div>
	</section>

	<section class="hfl-rise" :class="$style.section" :style="{ animationDelay: '.05s' }" :aria-labelledby="ids.did">
		<h2 :id="ids.did" :class="$style.title"><HataFeedIcon :class="$style.titleIcon" name="user" :size="18" :stroke="2"/>{{ mIssuesCopy.done }}<span :class="$style.count">{{ mine.total }}</span></h2>
		<HataFeedNothingYet v-if="!mineRows.length" :label="ready ? 'Nothing here yet' : '…'"/>
		<div v-else :class="$style.box">
			<button v-for="issue in mineRows" :key="issue.id" type="button" class="hfl-press" :class="$style.mineRow" @click="emit('issue', issue.id)">
				<span :class="$style.mineText">
					<span class="hfl-ell" :class="$style.mineTitle">{{ issue.title }}</span>
					<span :class="$style.mineMeta"><HataFeedStatusPill :status="issue.status" small/><span v-if="news.get(issue.id)" :class="$style.mineNew"><HataFeedIcon name="reply" :size="12" :stroke="2.3"/>{{ mIssuesCopyX.newReplies({ p: news.get(issue.id) ?? 0 }) }}</span></span>
				</span>
				<HataFeedIcon :class="$style.chevron" name="chevronRight" :size="16" :stroke="2"/>
			</button>
		</div>
		<HataFeedMobilePager v-if="mine.total > HATAFEED_MOBILE_PAGE_SIZES[0]" :label="mIssuesCopy.pagerLabel" :page="minePage" :pages="minePages" :size="mineSize" @page="changeMine($event, mineSize)" @size="changeMine(0, $event)"/>
	</section>

	<section ref="listSection" class="hfl-rise" :class="$style.section" :style="{ animationDelay: '.1s' }" :aria-labelledby="ids.issues">
		<h2 :id="ids.issues" :class="$style.title"><HataFeedIcon :class="$style.titleIcon" name="issue" :size="18" :stroke="2"/>{{ mIssuesCopy.issues }}<span :class="$style.count">{{ total }}</span></h2>
		<div :class="$style.bar">
			<div role="tablist" :aria-label="mIssuesCopy.status" :class="$style.tabs">
				<button v-for="item in HATAFEED_STATUS_TABS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.status" :aria-selected="query.tab === item.id" :aria-label="mIssuesCopyX.tabLabel({ label: item.label, p: counts?.[item.id] ?? 0 })" @click="setTab(item.id)"><HataFeedIcon :name="item.icon" :size="18" :stroke="2.1"/><HataTabLabel :on="query.tab === item.id" :gap="6"><span :class="$style.statusLabel">{{ item.label }}</span></HataTabLabel></button>
			</div>
			<button type="button" class="hfl-press" :class="$style.round" :data-on="query.sort !== 'new'" :aria-label="mIssuesCopyX.sortWith({ label: currentSort.label })" aria-haspopup="dialog" @click="sheet = 'sort'"><HataFeedIcon name="sort" :size="19" :stroke="2"/></button>
			<button type="button" class="hfl-press" :class="$style.round" :data-on="categoryActive" :aria-label="query.category ? mIssuesCopyX.categoryWith({ p: categoryLabel[query.category] }) : mIssuesCopy.category" aria-haspopup="dialog" @click="sheet = 'filter'"><HataFeedIcon name="tag" :size="19" :stroke="2"/><span v-if="categoryActive" :class="$style.dot" aria-hidden="true"></span></button>
		</div>
		<div v-if="query.unassigned" :class="$style.chips">
			<button type="button" class="hfl-press" :class="$style.chip" :aria-label="mIssuesCopy.clearUnassigned" @click="clearUnassigned">{{ mIssuesCopy.unassigned }}<HataFeedIcon name="x" :size="13" :stroke="2.2"/></button>
		</div>
		<HataFeedNothingYet v-if="!loading && !issues.length" label="Nothing reported" kyu="heartHug"/>
		<button v-for="issue in issues" :key="issue.id" type="button" class="hfl-press" :class="$style.card" :data-pinned="issue.pinned" @click="emit('issue', issue.id)">
			<span :class="$style.cardTop"><HataFeedIcon v-if="issue.pinned" :class="$style.pin" name="pin" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="mIssuesCopy.pinned"/><HataFeedStatusPill :status="issue.status" small/><span class="hfl-ell">{{ categoryLabel[issue.category] }}</span><span :class="$style.grow"></span><span :class="$style.no">#{{ issue.number }}</span></span>
			<span :class="$style.cardTitle" :data-closed="issue.closed">{{ issue.title }}</span>
			<span :class="$style.cardFoot"><HfAvatar :user="issue.createdBy" :size="22"/><span class="hfl-ell" :class="$style.grow"><template v-if="issue.createdBy"><MkUserName :user="issue.createdBy"/> ・ </template><MkTime :time="issue.createdAt" mode="relative"/></span><span :class="$style.stat"><HataFeedIcon name="reply" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="mIssuesCopy.comments"/>{{ issue.commentsCount }}</span><span :class="$style.stat"><HataFeedIcon name="heart" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="mIssuesCopy.likes"/>{{ issue.agreementsCount }}</span></span>
		</button>
		<HataFeedMobilePager :page="query.page" :pages="pages" :size="query.pageSize" @page="change({ page: $event })" @size="change({ pageSize: $event })"/>
	</section>

	<section class="hfl-rise" :class="$style.section" :style="{ animationDelay: '.15s' }" :aria-labelledby="ids.trail">
		<h2 :id="ids.trail" :class="$style.title"><HataFeedIcon :class="$style.titleIcon" name="route" :size="18" :stroke="2"/>{{ mIssuesCopy.history }}</h2>
		<div v-for="group in trail" :key="group.label" :class="$style.trail">
			<span :class="$style.trailName"><HataFeedIcon :class="$style.titleIcon" :name="group.icon" :size="18" :stroke="2"/>{{ group.label }}</span>
			<dl :class="$style.trailStats"><div v-for="stat in group.stats" :key="stat.label"><dt class="hfl-ell">{{ stat.label }}</dt><dd :data-tone="stat.tone"><b>{{ stat.count }}</b><span>{{ mIssuesCopy.countUnit }}</span></dd></div></dl>
			<span role="img" :aria-label="group.barLabel" :class="$style.barLine"><span v-for="(segment, index) in group.bar" :key="index" :data-tone="segment.tone" :style="{ width: `${segment.percent}%` }"></span></span>
		</div>
	</section>

	<HataFeedBottomSheet :open="sheet === 'filter'" :label="mIssuesCopy.category" :to="overlay" @close="sheet = null">
		<div :class="$style.catGrid"><button v-for="item in categoryItems" :key="item.id ?? 'all'" type="button" class="hfl-press" :class="$style.cat" :aria-pressed="query.category === item.id" @click="change({ category: item.id })"><HataFeedIcon :name="item.icon" :size="18" :stroke="1.9"/><span>{{ item.label }}</span></button></div>
		<button type="button" role="switch" :aria-checked="query.includeClosed" :class="$style.closedRow" @click="change({ includeClosed: !query.includeClosed })"><HataFeedIcon name="lock" :size="18" :stroke="1.9"/><span>{{ mIssuesCopy.showClosed }}</span><span :class="$style.switch" :data-on="query.includeClosed" aria-hidden="true"><span></span></span></button>
		<button type="button" class="hfl-press" :class="$style.apply" @click="sheet = null"><HataFeedIcon name="check" :size="18" :stroke="2.2"/>{{ mIssuesCopyX.showTotal({ total }) }}</button>
	</HataFeedBottomSheet>
	<HataFeedBottomSheet :open="sheet === 'sort'" :label="mIssuesCopy.sort" :to="overlay" @close="sheet = null">
		<div role="radiogroup" :aria-label="mIssuesCopy.sort" :class="$style.sortList"><button v-for="item in HATAFEED_ISSUE_SORTS" :key="item.id" type="button" role="radio" class="hfl-press" :class="$style.sort" :aria-checked="query.sort === item.id" @click="setSort(item.id)"><HataFeedIcon :name="item.icon" :size="19" :stroke="1.9"/><span>{{ item.label }}</span><HataFeedIcon v-if="query.sort === item.id" name="check" :size="18" :stroke="2.4"/></button></div>
	</HataFeedBottomSheet>
</div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, useId, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedCategory } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedIssueQuery, HataFeedIssueSort } from '@/utility/hatafeed-issue-list.js';
import type { HataFeedStatusTab } from '@/utility/hatafeed-look.js';
import type { HataFeedTrailGroup } from '@/utility/hatafeed-home-data.js';
import HataFeedBottomSheet from '@/components/hatafeed/HataFeedBottomSheet.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedMobilePager from '@/components/hatafeed/HataFeedMobilePager.vue';
import HataFeedNothingYet from '@/components/hatafeed/HataFeedNothingYet.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { hataKyuTileArt } from '@/utility/hata-kyu-look.js';
import HataFeedStatusPill from '@/components/hatafeed/HataFeedStatusPill.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import HfAvatar from '@/components/HfAvatar.vue';
import { HATAFEED_CATEGORY_ICON, HATAFEED_STATUS_TABS } from '@/utility/hatafeed-look.js';
import { HATAFEED_ISSUE_SORTS, HATAFEED_MOBILE_PAGE_SIZES, loadHataFeedIssueCounts, loadHataFeedIssues } from '@/utility/hatafeed-issue-list.js';
import { categoryKeys, categoryLabel, staffOnlyCategoryKeys } from '@/utility/hatafeed.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const mIssuesCopy = i18n.ts._hata._hatafeed._mobileIssues;
const mIssuesCopyX = i18n.tsx._hata._hatafeed._mobileIssues;

const props = defineProps<{
	projectId: string | null;
	isStaff: boolean;
	active: boolean;
	/** 読み込みが終わっているか（まだのときに「無い」と出さない） */
	ready: boolean;
	mine: { issues: HataFeedHomeIssue[]; total: number };
	/** イシューごとの新しい返信の数 */
	news: ReadonlyMap<string, number>;
	trail: HataFeedTrailGroup[];
	unassigned: boolean;
	overlay: HTMLElement | null;
}>();

const emit = defineEmits<{
	issue: [id: string];
	create: [];
	panel: [panel: 'roadmap' | 'beta'];
	clearUnassigned: [];
}>();

const uid = useId();
const ids = { can: `${uid}-can`, did: `${uid}-did`, issues: `${uid}-issues`, trail: `${uid}-trail` };

// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 最初の値。プロジェクトと担当未定の変化は下の watch
const query = reactive<HataFeedIssueQuery>({ projectId: props.projectId, tab: 'all', sort: 'new', category: null, includeClosed: false, createdById: null, query: '', unassigned: props.unassigned, page: 0, pageSize: 5 });
const issues = ref<HataFeedHomeIssue[]>([]);
const counts = ref<Record<HataFeedStatusTab, number> | null>(null);
const loading = ref(true);
const sheet = ref<'filter' | 'sort' | null>(null);
const listSection = useTemplateRef('listSection');
let generation = 0;

const total = computed(() => counts.value?.[query.tab] ?? 0);
const pages = computed(() => Math.max(1, Math.ceil(total.value / query.pageSize)));
const currentSort = computed(() => HATAFEED_ISSUE_SORTS.find(item => item.id === query.sort) ?? HATAFEED_ISSUE_SORTS[0]);
const categoryActive = computed(() => query.category != null || query.includeClosed);
const categoryItems = computed<{ id: HataFeedCategory | null; label: string; icon: HataFeedIconName }[]>(() => [
	{ id: null, label: mIssuesCopy.all, icon: 'list' },
	...categoryKeys.filter(key => key !== 'improvement' && (props.isStaff || !(staffOnlyCategoryKeys as readonly string[]).includes(key))).map(key => ({ id: key, label: categoryLabel[key], icon: HATAFEED_CATEGORY_ICON[key] })),
]);

const canDo: { label: string; en: string; icon: HataFeedIconName; run: () => void }[] = [
	{ label: mIssuesCopy.createIssue, en: 'NEW ISSUE', icon: 'issuePlus', run: () => emit('create') },
	{ label: mIssuesCopy.viewIssues, en: 'ISSUES', icon: 'issue', run: () => scrollToList() },
	{ label: mIssuesCopy.checkRoadmap, en: 'ROADMAP', icon: 'map', run: () => emit('panel', 'roadmap') },
	{ label: mIssuesCopy.tryBetaFeatures, en: 'BETA', icon: 'flask', run: () => emit('panel', 'beta') },
];

function scrollToList(): void { listSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

async function load(): Promise<void> {
	const request = ++generation;
	loading.value = true;
	try {
		const snapshot = { ...query };
		const [page, tabCounts] = await Promise.all([loadHataFeedIssues(snapshot), loadHataFeedIssueCounts(snapshot).catch(() => null)]);
		if (request !== generation) return;
		issues.value = page.issues;
		counts.value = tabCounts;
	} catch {
		if (request === generation) issues.value = [];
	} finally {
		if (request === generation) loading.value = false;
	}
}

/** 絞り込み・並べ替え・表示件数を変えると1ページ目に戻る。 */
function change(patch: Partial<HataFeedIssueQuery>): void {
	Object.assign(query, patch, { page: patch.page ?? 0 });
	void load();
}

function setTab(tab: HataFeedStatusTab): void { change({ tab, includeClosed: tab === 'resolved' ? true : query.includeClosed }); }

function setSort(sort: HataFeedIssueSort): void { sheet.value = null; change({ sort }); }

function clearUnassigned(): void { emit('clearUnassigned'); change({ unassigned: false }); }

// ---- やったこと（自分のイシュー）。1ページ目の5件はホームの読み込みに入っている
const minePage = ref(0);
const mineSize = ref<number>(HATAFEED_MOBILE_PAGE_SIZES[0]);
const mineLoaded = ref<HataFeedHomeIssue[]>([]);
let mineGeneration = 0;

const minePages = computed(() => Math.max(1, Math.ceil(props.mine.total / mineSize.value)));
const mineRows = computed(() => minePage.value === 0 && mineSize.value === HATAFEED_MOBILE_PAGE_SIZES[0] ? props.mine.issues : mineLoaded.value);

/** 読み終えてから入れ替える（途中で空にしない）。読めなければ、今のページのまま */
async function changeMine(page: number, size: number): Promise<void> {
	const request = ++mineGeneration;
	if (page > 0 || size !== HATAFEED_MOBILE_PAGE_SIZES[0]) {
		try {
			const result = await loadHataFeedIssues({ projectId: props.projectId, tab: 'all', sort: 'updated', category: null, includeClosed: true, createdById: $i?.id ?? null, query: '', unassigned: false, page, pageSize: size });
			if (request !== mineGeneration) return;
			mineLoaded.value = result.issues;
		} catch {
			if (request === mineGeneration) hataFeedNotify(mIssuesCopy.couldNotLoad);
			return;
		}
	}
	minePage.value = page;
	mineSize.value = size;
}

// 読み直したとき：今のページを読み直す。減って無くなったページからは、最後のページへ
watch(() => props.mine, () => {
	if (minePage.value === 0 && mineSize.value === HATAFEED_MOBILE_PAGE_SIZES[0]) return;
	void changeMine(Math.min(minePage.value, minePages.value - 1), mineSize.value);
});
watch(() => props.projectId, projectId => {
	void changeMine(0, HATAFEED_MOBILE_PAGE_SIZES[0]);
	change({ projectId });
});
watch(() => props.unassigned, value => {
	if (value === query.unassigned) return;
	change({ unassigned: value, tab: 'all' });
	if (value) scrollToList();
});
watch(() => props.active, active => { if (active) void load(); });
onMounted(() => {
	void load();
	if (props.unassigned) scrollToList();
});

defineExpose({ reload: load });
</script>

<style module>
.tab { padding: 16px 16px 24px; display: flex; flex-direction: column; gap: 22px; }

.section { display: flex; flex-direction: column; gap: 10px; scroll-margin-top: 8px; }

.title { margin: 0 4px; display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 700; }

.titleIcon { flex: none; color: var(--hl-accent); }

.grow { flex: 1; min-width: 0; }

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
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 12px;
	line-height: 1;
}

.canGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }

/* やれることのタイル（キャンバスの hf-mcan）。押すと背景のアイコンが起きて大きくなる */
.can {
	position: relative;
	isolation: isolate;
	overflow: hidden;
	box-sizing: border-box;
	min-height: 96px;
	padding: 12px 10px 10px 12px;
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

.canLabel { font-size: 12.5px; font-weight: 700; line-height: 1.35; }

.box { display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel); }

.mineRow {
	padding: 12px 14px;
	display: flex;
	align-items: center;
	gap: 10px;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.mineRow + .mineRow { border-top: 1px solid var(--hl-line); }

.mineText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }

.mineTitle { font-size: 14px; font-weight: 700; }

.mineMeta { display: flex; align-items: center; gap: 8px; }

.mineNew { display: flex; align-items: center; gap: 3px; font-size: 11px; font-weight: 700; color: var(--hl-accent); }

.chevron { flex: none; color: var(--hl-muted); }

.bar { display: flex; align-items: center; gap: 6px; }

.tabs { flex: 1; min-width: 0; display: flex; justify-content: space-between; padding: 4px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }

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

.round {
	position: relative;
	flex: none;
	box-sizing: border-box;
	width: 42px;
	height: 42px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel);
	color: var(--hl-sub);
	cursor: pointer;
}

.round[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }

.dot { position: absolute; top: 6px; right: 6px; width: 8px; height: 8px; border-radius: 999px; background: var(--hl-accent); box-shadow: 0 0 0 2px var(--hl-panel); }

.chips { display: flex; flex-wrap: wrap; gap: 6px; }

.chip {
	height: 34px;
	padding: 0 10px 0 14px;
	display: flex;
	align-items: center;
	gap: 5px;
	border: 1px solid var(--hl-accent);
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font: inherit;
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
}

.card {
	box-sizing: border-box;
	width: 100%;
	padding: 12px 14px;
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: 6px;
	border: 1px solid var(--hl-line);
	border-radius: 18px;
	background: var(--hl-panel);
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.card[data-pinned='true'] { border-color: var(--hl-line2); }

.cardTop, .cardFoot { min-width: 0; display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--hl-muted); }

.pin { flex: none; color: var(--hl-accent); }

.no, .stat { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.cardTitle { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 15px; font-weight: 700; line-height: 1.5; }

.cardTitle[data-closed='true'] { color: var(--hl-muted); }

.stat { flex: none; display: flex; align-items: center; gap: 3px; font-size: 13px; color: var(--hl-sub); }

.trail { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 10px; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel); }

.trailName { display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 700; }

.trailStats { margin: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }

.trailStats > div { min-width: 0; display: flex; flex-direction: column-reverse; gap: 1px; }

.trailStats dt { font-size: 12px; color: var(--hl-muted); }

.trailStats dd { margin: 0; display: flex; align-items: baseline; gap: 2px; }

.trailStats dd[data-tone='accent'] { color: var(--hl-accent); }

.trailStats dd[data-tone='sub'] { color: var(--hl-sub); }

.trailStats dd > b { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 26px; line-height: 1.1; }

.trailStats dd > span { font-size: 12px; }

.barLine { display: flex; height: 6px; overflow: hidden; border-radius: 999px; background: var(--hl-accent-soft); }

.barLine > span { flex: none; background: var(--hl-accent); }

.barLine > span[data-tone='sub'] { background: var(--hl-sub); }

.barLine > span + span { margin-left: 2px; }

.catGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }

.cat {
	height: 48px;
	padding: 0 12px;
	display: flex;
	align-items: center;
	gap: 8px;
	border: 1px solid var(--hl-line);
	border-radius: 14px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 14px;
	text-align: left;
	cursor: pointer;
}

.cat > span { flex: 1; }

.cat[aria-pressed='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); font-weight: 700; }

.closedRow { height: 52px; padding: 0 14px; display: flex; align-items: center; gap: 10px; border: 0; border-radius: 14px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 14px; text-align: left; cursor: pointer; }

.closedRow > span:nth-child(2) { flex: 1; }

.switch { position: relative; flex: none; width: 44px; height: 26px; border-radius: 999px; background: var(--hl-line2); }

.switch > span { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 999px; background: #fff; transition: left 0.25s; }

.switch[data-on='true'] { background: var(--hl-accent); }

.switch[data-on='true'] > span { left: 21px; }

.apply { height: 50px; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }

.sortList { display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 16px; }

.sort { height: 54px; padding: 0 14px; display: flex; align-items: center; gap: 12px; border: 0; background: transparent; color: var(--hl-text); font: inherit; font-size: 15px; text-align: left; cursor: pointer; }

.sort + .sort { border-top: 1px solid var(--hl-line); }

.sort > span { flex: 1; }

.sort[aria-checked='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); font-weight: 700; }

:is(.can, .mineRow, .status, .round, .chip, .card, .cat, .closedRow, .apply, .sort):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.canBg, .status, .switch > span) { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.canBg, .status, .switch > span { transition: none; }
}
</style>
