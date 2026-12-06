<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの PC のイシュー（キャンバス HataFeedPC の isIssues）。
左＝一覧（状態のカプセルのタブ・伸びる検索・並べ替え・カテゴリ・作成者のメニュー・ページ送り）、右＝詳細（468px）。
狭い窓（compact。デッキ UI。キャンバス HataFeedDeck）では一覧だけを出し、選ぶと窓の中で詳細に入れ替わる（← で一覧に戻る）。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.issues" :data-compact="compact || undefined">
	<section ref="listEl" class="hfl-rise" :class="$style.list" :aria-label="issuesCopy.issueList" :aria-hidden="listHidden || undefined" :inert="listHidden || undefined">
		<div :class="$style.bar">
			<div role="tablist" :aria-label="issuesCopy.status" :class="$style.tabs">
				<button v-for="item in HATAFEED_STATUS_TABS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.tab" :aria-selected="query.tab === item.id" :aria-label="issuesCopyX.tabCount({ label: item.label, p: counts?.[item.id] ?? 0 })" :title="item.label" @click="setTab(item.id)">
					<HataFeedIcon :name="item.icon" :size="18" :stroke="2"/>
					<HataTabLabel :on="query.tab === item.id" :gap="6"><span :class="$style.tabLabel">{{ item.label }} <span :class="$style.tabCount">{{ counts?.[item.id] ?? '' }}</span></span></HataTabLabel>
				</button>
			</div>
			<button v-if="query.unassigned" type="button" class="hfl-press" :class="$style.filterChip" :aria-label="issuesCopy.clearUnassigned" @click="clearUnassigned">{{ issuesCopy.unassigned }}<HataFeedIcon name="x" :size="13" :stroke="2.2"/></button>
			<span :class="$style.spring"></span>
			<HataFeedExpandSearch v-model="searchText" :label="issuesCopy.searchIssues" :placeholder="issuesCopy.searchPlaceholder"/>
			<div ref="menuRoot" :class="$style.menus">
				<div :class="$style.menuWrap">
					<button type="button" class="hfl-press" :class="$style.iconButton" :data-on="query.sort !== 'new'" :aria-label="issuesCopyX.sortWith({ label: currentSort.label })" :title="issuesCopy.sort" aria-haspopup="menu" :aria-expanded="menu === 'sort'" @click="toggleMenu('sort')"><HataFeedIcon name="sort" :size="18" :stroke="2"/></button>
					<div v-if="menu === 'sort'" role="menu" :aria-label="issuesCopy.sort" class="hfl-drop" :class="$style.menu">
						<button v-for="item in HATAFEED_ISSUE_SORTS" :key="item.id" type="button" role="menuitemradio" :aria-checked="query.sort === item.id" class="hfl-press hfl-row" :class="$style.menuRow" :data-on="query.sort === item.id" @click="setSort(item.id)"><HataFeedIcon :name="item.icon" :size="17" :stroke="1.9"/><span>{{ item.label }}</span><HataFeedIcon v-if="query.sort === item.id" name="check" :size="16" :stroke="2.4"/></button>
					</div>
				</div>
				<div :class="$style.menuWrap">
					<button type="button" class="hfl-press" :class="$style.iconButton" :data-on="categoryActive" :aria-label="query.category ? issuesCopyX.categoryWith({ p: categoryLabel[query.category] }) : issuesCopy.category" :title="issuesCopy.category" aria-haspopup="menu" :aria-expanded="menu === 'category'" @click="toggleMenu('category')"><HataFeedIcon name="tag" :size="18" :stroke="2"/><span v-if="categoryActive" :class="$style.dot" aria-hidden="true"></span></button>
					<div v-if="menu === 'category'" role="menu" :aria-label="issuesCopy.category" class="hfl-drop" :class="[$style.menu, $style.menuWide]">
						<button v-for="item in categoryItems" :key="item.id ?? 'all'" type="button" role="menuitemradio" :aria-checked="query.category === item.id" class="hfl-press hfl-row" :class="$style.menuRow" :data-on="query.category === item.id" @click="setCategory(item.id)"><HataFeedIcon :name="item.icon" :size="17" :stroke="1.9"/><span>{{ item.label }}</span><HataFeedIcon v-if="query.category === item.id" name="check" :size="16" :stroke="2.4"/></button>
						<span :class="$style.menuLine" aria-hidden="true"></span>
						<button type="button" role="menuitemcheckbox" :aria-checked="query.includeClosed" class="hfl-press hfl-row" :class="[$style.menuRow, $style.menuTall]" @click="setIncludeClosed(!query.includeClosed)"><HataFeedIcon name="lock" :size="17" :stroke="1.9"/><span>{{ issuesCopy.showClosedToo }}</span><span :class="$style.switch" :data-on="query.includeClosed" aria-hidden="true"><span :class="$style.knob"></span></span></button>
					</div>
				</div>
				<div :class="$style.menuWrap">
					<button type="button" class="hfl-press" :class="$style.iconButton" :data-on="authorActive" :aria-label="authorLabel ? issuesCopyX.authorWith({ authorLabel }) : issuesCopy.author" :title="issuesCopy.author" aria-haspopup="menu" :aria-expanded="menu === 'author'" @click="toggleMenu('author')"><HataFeedIcon name="user" :size="18" :stroke="2"/><span v-if="authorActive" :class="$style.dot" aria-hidden="true"></span></button>
					<div v-if="menu === 'author'" role="menu" :aria-label="issuesCopy.author" class="hfl-drop" :class="$style.menu">
						<button type="button" role="menuitemradio" :aria-checked="author === 'all'" class="hfl-press hfl-row" :class="$style.menuRow" :data-on="author === 'all'" @click="setAuthor('all')"><HataFeedIcon name="users" :size="17" :stroke="1.9"/><span>{{ issuesCopy.allUsers }}</span><HataFeedIcon v-if="author === 'all'" name="check" :size="16" :stroke="2.4"/></button>
						<button type="button" role="menuitemradio" :aria-checked="author === 'me'" class="hfl-press hfl-row" :class="$style.menuRow" :data-on="author === 'me'" @click="setAuthor('me')"><HataFeedIcon name="user" :size="17" :stroke="1.9"/><span>{{ issuesCopy.me }}</span><HataFeedIcon v-if="author === 'me'" name="check" :size="16" :stroke="2.4"/></button>
						<button type="button" role="menuitemradio" :aria-checked="author === 'other'" class="hfl-press hfl-row" :class="$style.menuRow" :data-on="author === 'other'" @click="pickAuthor"><HataFeedIcon name="search" :size="17" :stroke="1.9"/><span v-if="otherAuthor"><MkUserName :user="otherAuthor"/></span><span v-else>{{ issuesCopy.chooseUser }}</span><HataFeedIcon v-if="author === 'other'" name="check" :size="16" :stroke="2.4"/></button>
					</div>
				</div>
			</div>
		</div>

		<div class="hfl-scroll" :class="$style.rows" :aria-busy="loading">
			<div v-if="!loading && issues.length === 0" :class="$style.empty"><span :class="$style.emptyMark"><HataFeedIcon name="dog" :size="24" :stroke="1.6"/></span><span>Nothing reported</span></div>
			<button v-for="issue in issues" :key="issue.id" type="button" class="hfl-press hfl-row" :class="$style.row" :aria-current="selectedId === issue.id ? 'true' : undefined" :data-on="selectedId === issue.id" :data-issue="issue.id" @click="choose(issue.id)">
				<span role="img" :aria-label="statusLabel[issue.status]" :class="$style.ring" :data-tone="hataFeedTone(issue.status)"><HataFeedIcon :name="HATAFEED_STATUS_ICON[issue.status]" :size="16" :stroke="2.2"/></span>
				<span :class="$style.rowText">
					<span :class="$style.rowTitleLine"><HataFeedIcon v-if="issue.pinned" name="pin" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="issuesCopy.pinned" :class="$style.pin"/><span class="hfl-ell" :class="$style.rowTitle" :data-closed="issue.closed">{{ issue.title }}</span></span>
					<span class="hfl-ell" :class="$style.rowMeta"><span :class="$style.no">#{{ issue.number }}</span> ・ <span :data-tone="hataFeedTone(issue.status)" :class="$style.rowStatus">{{ statusLabel[issue.status] }}</span> ・ {{ categoryLabel[issue.category] }}<template v-if="issue.createdBy"> ・ <MkUserName :user="issue.createdBy"/></template> ・ <MkTime :time="issue.createdAt" mode="relative"/></span>
				</span>
				<span :class="$style.rowSide"><span><HataFeedIcon name="reply" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="issuesCopy.comments"/>{{ issue.commentsCount }}</span><span><HataFeedIcon name="heart" :size="14" :stroke="2" role="img" aria-hidden="false" :aria-label="issuesCopy.likes"/>{{ issue.agreementsCount }}</span></span>
			</button>
		</div>

		<div :class="$style.pager">
			<button type="button" class="hfl-press" :class="$style.pageButton" :aria-label="issuesCopy.previousPage" :disabled="loading || query.page === 0" @click="setPage(query.page - 1)"><HataFeedIcon name="chevronLeft" :size="16" :stroke="2"/></button>
			<span :class="$style.pageNo" aria-live="polite">{{ query.page + 1 }}</span>
			<button type="button" class="hfl-press" :class="$style.pageButton" :aria-label="issuesCopy.nextPage" :disabled="loading || !hasNext" @click="setPage(query.page + 1)"><HataFeedIcon name="chevronRight" :size="16" :stroke="2"/></button>
			<span :class="$style.spring"></span>
			<label :class="$style.pageSize"><span :class="$style.sr">{{ issuesCopy.itemsPerPage }}</span><select :value="query.pageSize" @change="setPageSize(Number(($event.target as HTMLSelectElement).value))"><option v-for="size in HATAFEED_ISSUE_PAGE_SIZES" :key="size" :value="size">{{ issuesCopyX.sizeOption({ size }) }}</option></select></label>
		</div>
	</section>

	<!-- 狭い窓では一覧の上に重ねる。重ねる動きは transform と opacity なので、はじめの浮き上がり（hfl-rise）は付けない -->
	<HataFeedLookIssueDetail ref="detailEl" :class="[$style.detail, compact ? undefined : 'hfl-rise']" :style="compact ? undefined : { animationDelay: '.06s' }" :data-open="compact ? detailOpen : undefined" :aria-hidden="compact && !detailOpen ? true : undefined" :inert="compact && !detailOpen ? true : undefined" :backable="compact" :issueId="selectedId" :isStaff="isStaff" @back="closeDetail" @changed="onChanged" @fullscreen="emit('fullscreen', $event)" @admin="emit('admin', $event)" @deleted="onDeleted"/>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type * as Misskey from 'cherrypick-js';
import type { HataFeedCategory } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedIssueQuery, HataFeedIssueSort } from '@/utility/hatafeed-issue-list.js';
import type { HataFeedStatusTab } from '@/utility/hatafeed-look.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedExpandSearch from '@/components/hatafeed/HataFeedExpandSearch.vue';
import HataFeedLookIssueDetail from '@/components/hatafeed/HataFeedLookIssueDetail.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { HATAFEED_CATEGORY_ICON, HATAFEED_STATUS_ICON, HATAFEED_STATUS_TABS, hataFeedTone } from '@/utility/hatafeed-look.js';
import { HATAFEED_ISSUE_PAGE_SIZES, HATAFEED_ISSUE_SORTS, loadHataFeedIssueCounts, loadHataFeedIssues } from '@/utility/hatafeed-issue-list.js';
import { categoryKeys, categoryLabel, staffOnlyCategoryKeys, statusLabel } from '@/utility/hatafeed.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const issuesCopy = i18n.ts._hata._hatafeed._lookIssues;
const issuesCopyX = i18n.tsx._hata._hatafeed._lookIssues;

const props = withDefaults(defineProps<{
	projectId: string | null;
	isStaff: boolean;
	active: boolean;
	selectedId: string | null;
	/** 狭い窓。一覧か詳細のどちらか一方だけを出す */
	compact?: boolean;
	/** 狭い窓で、詳細を出しているか */
	detailOpen?: boolean;
	/** 開いたときの絞り込み（ホームの「担当未定のイシュー」から） */
	unassigned?: boolean;
}>(), { compact: false, detailOpen: false, unassigned: false });

const emit = defineEmits<{
	select: [id: string | null];
	'update:detailOpen': [open: boolean];
	changed: [];
	fullscreen: [id: string];
	admin: [id: string];
	clearUnassigned: [];
}>();

const { selectUser } = useHataGoesPickers();

const query = reactive<HataFeedIssueQuery>({ projectId: props.projectId, tab: 'all', sort: 'new', category: null, includeClosed: false, createdById: null, query: '', unassigned: props.unassigned, page: 0, pageSize: 50 });
const issues = ref<HataFeedHomeIssue[]>([]);
const hasNext = ref(false);
const loading = ref(true);
const counts = ref<Record<HataFeedStatusTab, number> | null>(null);
const searchText = ref('');
const menu = ref<'sort' | 'category' | 'author' | null>(null);
const menuRoot = useTemplateRef('menuRoot');
const listEl = useTemplateRef('listEl');
const detailEl = useTemplateRef('detailEl');
const author = ref<'all' | 'me' | 'other'>('all');
const otherAuthor = ref<Misskey.entities.UserLite | null>(null);
let generation = 0;

const listHidden = computed(() => props.compact && props.detailOpen);
const currentSort = computed(() => HATAFEED_ISSUE_SORTS.find(item => item.id === query.sort) ?? HATAFEED_ISSUE_SORTS[0]);
const authorLabel = computed(() => author.value === 'me' ? issuesCopy.me : otherAuthor.value ? (otherAuthor.value.name || otherAuthor.value.username) : '');
const categoryActive = computed(() => query.category != null || query.includeClosed);
const authorActive = computed(() => author.value !== 'all');
const categoryItems = computed<{ id: HataFeedCategory | null; label: string; icon: HataFeedIconName }[]>(() => [
	{ id: null, label: issuesCopy.allCategories, icon: 'list' },
	...categoryKeys.filter(key => key !== 'improvement' && (props.isStaff || !(staffOnlyCategoryKeys as readonly string[]).includes(key))).map(key => ({ id: key, label: categoryLabel[key], icon: HATAFEED_CATEGORY_ICON[key] })),
]);

async function load(): Promise<void> {
	const request = ++generation;
	loading.value = true;
	try {
		const snapshot = { ...query };
		const [page, tabCounts] = await Promise.all([loadHataFeedIssues(snapshot), loadHataFeedIssueCounts(snapshot).catch(() => null)]);
		if (request !== generation) return;
		issues.value = page.issues;
		hasNext.value = page.hasNext;
		counts.value = tabCounts;
		selectFirst();
	} catch {
		if (request === generation) { issues.value = []; hasNext.value = false; }
	} finally {
		if (request === generation) loading.value = false;
	}
}

/** 一覧と詳細を並べているときだけ、先頭の（固定でない）イシューを選んでおく。 */
function selectFirst(): void {
	if (props.compact || props.selectedId != null || issues.value.length === 0) return;
	emit('select', (issues.value.find(issue => !issue.pinned) ?? issues.value[0]).id);
}

function choose(id: string): void {
	emit('select', id);
	if (!props.compact) return;
	menu.value = null;
	emit('update:detailOpen', true);
}

function closeDetail(): void { emit('update:detailOpen', false); }

/** 絞り込み・並べ替えを変えると1ページ目に戻る。 */
function change(patch: Partial<HataFeedIssueQuery>): void {
	Object.assign(query, patch, { page: patch.page ?? 0 });
	void load();
}

function setTab(tab: HataFeedStatusTab): void { change({ tab, includeClosed: tab === 'resolved' ? true : query.includeClosed }); }

function clearUnassigned(): void { emit('clearUnassigned'); change({ unassigned: false }); }

function setSort(sort: HataFeedIssueSort): void { menu.value = null; change({ sort }); }

function setCategory(category: HataFeedCategory | null): void { change({ category }); }

function setIncludeClosed(value: boolean): void { change({ includeClosed: value }); }

function setPage(page: number): void { change({ page }); }

function setPageSize(size: number): void { change({ pageSize: size }); }

function setAuthor(value: 'all' | 'me'): void {
	author.value = value;
	menu.value = null;
	change({ createdById: value === 'me' ? $i?.id ?? null : null });
}

async function pickAuthor(): Promise<void> {
	menu.value = null;
	const user = await selectUser({ includeSelf: true }).catch(() => null);
	if (!user) return;
	otherAuthor.value = user;
	author.value = 'other';
	change({ createdById: user.id });
}

function toggleMenu(name: 'sort' | 'category' | 'author'): void { menu.value = menu.value === name ? null : name; }

function onDocumentPointer(event: PointerEvent): void {
	if (menu.value != null && !menuRoot.value?.contains(event.target as Node)) menu.value = null;
}

function onKeydown(event: KeyboardEvent): void {
	if (event.key === 'Escape' && menu.value != null) { event.stopPropagation(); menu.value = null; }
}

function onChanged(): void { emit('changed'); void load(); }

function onDeleted(): void { closeDetail(); emit('select', null); emit('changed'); void load(); }

watch(searchText, value => { change({ query: value }); });
watch(() => props.projectId, projectId => { change({ projectId }); });
watch(() => props.unassigned, value => { change({ unassigned: value }); });
watch(() => props.compact, compact => { if (!compact) selectFirst(); });
// 入れ替えた先へフォーカスを移す（隠れた側に残さない）。詳細を閉じたら、開いていた行へ戻す
watch(() => props.compact && props.detailOpen, async open => {
	await nextTick();
	if (open) { (detailEl.value?.$el as HTMLElement | undefined)?.focus({ preventScroll: true }); return; }
	if (!props.compact || props.selectedId == null) return;
	listEl.value?.querySelector<HTMLElement>(`[data-issue="${CSS.escape(props.selectedId)}"]`)?.focus({ preventScroll: true });
});
watch(() => props.active, active => { if (active) void load(); });

onMounted(() => {
	void load();
	window.document.addEventListener('pointerdown', onDocumentPointer);
	window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
	window.document.removeEventListener('pointerdown', onDocumentPointer);
	window.removeEventListener('keydown', onKeydown);
});

defineExpose({ reload: load });
</script>

<style module>
.issues {
	flex: 1;
	min-height: 0;
	display: grid;
	grid-template-columns: minmax(0, 1fr) 468px;
	grid-template-rows: minmax(0, 1fr);
	gap: 14px;
	color: var(--hl-text);
}

.list {
	min-width: 0;
	min-height: 0;
	box-sizing: border-box;
	padding: 12px 8px 8px;
	display: flex;
	flex-direction: column;
	gap: 10px;
	border: 1px solid var(--hl-line);
	border-radius: 22px;
	background: var(--hl-panel);
}

.detail { min-width: 0; min-height: 0; }

/* 狭い窓：一覧の上に重ね、右から少し滑り込む（キャンバス HataFeedDeck の wDetailStyle） */
.issues[data-compact='true'] { position: relative; display: flex; flex-direction: column; }

.issues[data-compact='true'] > .list { flex: 1; }

.issues[data-compact='true'] > .detail {
	position: absolute;
	inset: 0;
	z-index: 6;
	opacity: 0;
	transform: translateX(28px);
	visibility: hidden;
	outline: none;
	transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0.45s;
}

.issues[data-compact='true'] > .detail[data-open='true'] {
	opacity: 1;
	transform: none;
	visibility: visible;
	transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0s;
}

:global([data-motion='false']) .issues[data-compact='true'] > .detail,
:global([data-motion='false']) .issues[data-compact='true'] > .detail[data-open='true'] { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.issues[data-compact='true'] > .detail,
	.issues[data-compact='true'] > .detail[data-open='true'] { transition: none; }
}

.bar {
	position: relative;
	z-index: 3;
	flex: none;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 0 6px;
}

.tabs {
	display: flex;
	align-items: center;
	gap: 2px;
	padding: 4px;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel2);
}

.tab {
	flex: none;
	box-sizing: border-box;
	height: 36px;
	min-width: 36px;
	padding: 0 9px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;
	transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.tab[aria-selected='true'] { padding: 0 13px 0 10px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.tabLabel { display: inline-block; }

.tabCount { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; opacity: 0.8; }

.spring { flex: 1; }

.filterChip {
	height: 34px;
	padding: 0 8px 0 14px;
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

.menus { display: flex; gap: 6px; }

.menuWrap { position: relative; }

.iconButton {
	position: relative;
	box-sizing: border-box;
	width: 40px;
	height: 40px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	cursor: pointer;
}

.iconButton:is([data-on='true'], [aria-expanded='true']) { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }

.dot {
	position: absolute;
	top: 4px;
	right: 4px;
	width: 8px;
	height: 8px;
	border-radius: 999px;
	background: var(--hl-accent);
	box-shadow: 0 0 0 2px var(--hl-panel);
}

.menu {
	position: absolute;
	top: 46px;
	right: 0;
	z-index: 5;
	box-sizing: border-box;
	width: 220px;
	padding: 6px;
	display: flex;
	flex-direction: column;
	gap: 2px;
	border: 1px solid var(--hl-line2);
	border-radius: 18px;
	background: var(--hl-panel);
	box-shadow: 0 18px 40px rgb(0 0 0 / 28%);
}

.menuWide { width: 236px; }

.menuRow {
	height: 40px;
	padding: 0 10px;
	display: flex;
	align-items: center;
	gap: 10px;
	border: 0;
	border-radius: 12px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
	cursor: pointer;
}

.menuRow > span:nth-child(2) { flex: 1; text-align: left; }

.menuRow[data-on='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); font-weight: 700; }

.menuRow:not([data-on='true']):hover { background: var(--hl-panel2); }

.menuTall { height: 42px; }

.menuLine { height: 1px; margin: 4px 6px; background: var(--hl-line); }

.switch {
	position: relative;
	flex: none !important;
	width: 38px;
	height: 22px;
	border-radius: 999px;
	background: var(--hl-line2);
	transition: background-color 0.25s;
}

.switch[data-on='true'] { background: var(--hl-accent); }

.knob {
	position: absolute;
	top: 3px;
	left: 3px;
	width: 16px;
	height: 16px;
	border-radius: 999px;
	background: #fff;
	transition: left 0.25s;
}

.switch[data-on='true'] > .knob { left: 19px; }

.rows {
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.row {
	flex: none;
	box-sizing: border-box;
	width: 100%;
	min-height: 60px;
	padding: 8px 12px;
	display: flex;
	align-items: center;
	gap: 12px;
	border: 1px solid transparent;
	border-radius: 14px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.row[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.ring {
	flex: none;
	width: 32px;
	height: 32px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
}

.ring[data-tone='active'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.ring[data-tone='done'] { background: var(--hl-panel2); color: var(--hl-sub); }

.ring[data-tone='off'] { border: 1px dashed var(--hl-line2); color: var(--hl-muted); }

.rowText {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 3px;
}

.rowTitleLine {
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 8px;
}

.pin { flex: none; color: var(--hl-accent); }

.rowTitle { font-size: 14px; font-weight: 500; }

.rowTitle[data-closed='true'] { color: var(--hl-muted); }

.rowMeta { font-size: 12px; color: var(--hl-muted); }

.no { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.rowStatus { color: var(--hl-sub); }

.rowStatus[data-tone='active'] { color: var(--hl-accent); font-weight: 700; }

.rowSide {
	flex: none;
	display: flex;
	align-items: center;
	gap: 12px;
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 13px;
	color: var(--hl-sub);
}

.rowSide > span {
	display: flex;
	align-items: center;
	gap: 4px;
}

.empty {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 6px;
	color: var(--hl-muted);
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-size: 14px;
	letter-spacing: 0.04em;
}

.emptyMark {
	width: 44px;
	height: 44px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
}

.pager {
	flex: none;
	padding: 6px 8px 2px;
	display: flex;
	align-items: center;
	gap: 6px;
	border-top: 1px solid var(--hl-line);
}

.pageButton {
	width: 36px;
	height: 36px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	cursor: pointer;
}

.pageButton:disabled { border-color: var(--hl-line); color: var(--hl-muted); opacity: 0.5; cursor: default; }

.pageNo { min-width: 28px; text-align: center; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 14px; }

.pageSize > select {
	height: 32px;
	padding: 0 8px;
	border: 1px solid var(--hl-line2);
	border-radius: 10px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	font-size: 12px;
}

.sr {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip: rect(0 0 0 0);
}

:is(.tab, .iconButton, .menuRow, .row, .pageButton, .pageSize > select):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.tab, .switch, .knob) { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.tab, .switch, .knob { transition: none; }
}
</style>
