<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8d): Hatady の PC のコレクションの本文（キャンバス HatadyPC の isCollection）。
絞り込み中の札と「範囲 ・ 種類 ・ N件」→ 一覧（全幅。本は表紙としおりと読んだページの帯、映画は★、作業は横長のカード）。
表紙は今の Hatady の表紙（HyBookCover・HyMediaCover）を使う（利用者が選んだ表紙の色を守るため。ボードの淡い色は見本）。
-->
<template>
<section :aria-label="collCopy.collection" class="hfl-rise" :class="$style.root" :data-layout="layout">
	<div :class="$style.top">
		<div v-if="active.length && !mobile" :class="$style.active"><span v-for="item in active" :key="item.key">{{ item.label }}<button type="button" class="hfl-press" :aria-label="item.clearLabel" @click="emit('clear', item.key)"><HatadyIcon name="close" :size="14" :stroke="2.2"/></button></span></div>
		<p role="status" :class="$style.heading">{{ heading }}</p>
	</div>
	<div v-if="loading && !works.length && !error" :class="$style.loading"><HataAppLoading app="hatady" :size="32" :monochrome="dark" :label="collCopy.loading"/></div>
	<p v-if="error" role="alert" :class="$style.error">{{ error }}<button type="button" class="hfl-press" @click="emit('reload')">{{ collCopy.reload }}</button></p>
	<div v-else-if="!loading && !works.length" role="status" :class="$style.empty"><HatadyIcon name="ghost" :size="46" :stroke="1.5"/><span lang="en" :class="$style.emptyEn">Nothing here yet</span><span>{{ emptyText }}</span></div>
	<div :class="$style.grid" :data-kind="kind" :data-switching="switching || undefined" :aria-busy="switching || undefined">
		<article v-for="work in works" :key="work.id" :class="[$style.item, work.kind === 'work' ? $style.workItem : $style.mediaItem]" :data-span="work.kind === 'work' && kind === 'all'">
			<template v-if="work.kind === 'work'">
				<p :class="$style.workHead"><MkAvatar v-if="work.raw.user" :class="$style.workAvatar" :user="work.raw.user" aria-hidden="true"/><span class="hfl-ell">{{ ownerName(work) }}</span><span role="img" :aria-label="visibilityOf(work).label" :title="visibilityOf(work).label" :class="$style.vis"><HatadyIcon :name="visibilityOf(work).icon" :size="14" :stroke="2"/></span><span :class="$style.status" :data-strong="strong(work.status)" style="margin-left: auto">{{ statusName(work.kind, work.status) }}</span></p>
				<h3 :class="$style.workTitle"><HatadyIcon name="briefcase" :size="20" :stroke="2"/><button type="button" :class="$style.stretch" @click="emit('open', work)">{{ work.title }}</button></h3>
				<p v-if="!mobile && work.description" :class="$style.desc">{{ work.description }}</p>
				<div v-if="!mobile && workTags(work).length" :class="$style.chips"><span v-for="tag in workTags(work)" :key="tag.value"><i :class="tag.icon" aria-hidden="true"></i>{{ tag.label }}</span></div>
				<p v-if="!mobile && work.raw.activity?.latest?.body" :class="$style.excerpt">{{ work.raw.activity.latest.body }}</p>
				<div v-if="!mobile" :class="$style.workFoot"><span>{{ workFoot(work) }}</span><HatadyIcon name="arrow" :size="16" :stroke="2"/></div>
			</template>
			<template v-else>
				<!-- 旗鯖fork(2026-11-26 利用者の裁定「形＋種類の札」): 本・映画・ゲームを見分けやすく。左上に種類の札、表紙は種類ごとの形（本＝背表紙と小口、映画＝フィルムの縁、ゲーム＝ケースの帯） -->
				<span v-if="!mobile || kind === 'all'" :class="$style.kindChip" :data-kind="work.kind" data-kind-chip><HatadyIcon :name="KIND_ICONS[work.kind]" :size="12" :stroke="2.2"/>{{ KIND_LABELS[work.kind] }}</span>
				<div :class="$style.coverWrap">
					<span :class="$style.cover" :data-kind="work.kind" aria-hidden="true">
						<HyBookCover v-if="work.kind === 'book'" :title="work.title" :author="work.creator" :width="coverWidth" showTitle :colorIndex="work.colorIndex" kind="book"/>
						<HyMediaCover v-else :kind="mediaKind(work)" :title="work.title" :subtitle="work.creator" :width="coverWidth" :colorIndex="work.colorIndex"/>
						<span v-for="(mark, index) in bookmarks(work)" :key="index" :class="$style.mark" :style="{ left: `${14 + index * 12}px`, background: mark }"></span>
					</span>
					<span v-if="work.raw.isFavorite" role="img" :aria-label="collCopy.favorite" :title="collCopy.favorite" :class="$style.fav"><HatadyIcon name="star" :size="18" fill/></span>
				</div>
				<p v-if="!mobile" class="hfl-ell" :class="$style.genre">{{ genreLine(work) }}</p>
				<h3 :class="$style.mediaTitle"><button type="button" :class="$style.stretch" @click="emit('open', work)">{{ work.title }}</button></h3>
				<p v-if="!mobile" class="hfl-ell" :class="$style.creator">{{ work.creator }}</p>
				<div :class="$style.mediaFoot"><span :class="$style.status" :data-strong="strong(work.status)">{{ statusName(work.kind, work.status) }}</span><span v-if="!mobile" :class="$style.extra">{{ extra(work) }}</span></div>
				<span v-if="!mobile && progress(work) != null" role="img" :aria-label="collCopyX.readPercent({ p: progress(work) ?? 0 })" :class="$style.progress"><span :style="{ width: `${progress(work)}%` }"></span></span>
				<span v-if="!mobile && work.recommended" :class="$style.rec"><HatadyIcon name="thumbUp" :size="12" :stroke="2.2"/>{{ collCopy.recommended }}</span>
			</template>
		</article>
	</div>
	<p v-if="moreError" role="alert" :class="$style.moreError">{{ moreError }}</p>
	<button v-if="hasMore" type="button" class="hfl-press" :class="$style.more" :disabled="loadingMore || switching" @click="emit('loadMore')">{{ i18n.ts._hata._hatady._lookPage.loadMore }}</button>
</section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import HataAppLoading from '@/components/HataAppLoading.vue';
import HyBookCover from '@/components/HyBookCover.vue';
import HyMediaCover from '@/components/HyMediaCover.vue';
import type { HatadyHomeWork } from '@/utility/hatady-home.js';
import { HATADY_LOOK_VISIBILITY, hatadyLookStatusName } from '@/utility/hatady-look.js';
import { HATADY_RECORD_TAGS, hatadyDuration } from '@/utility/hatady-ui.js';
import { hyBookmarkColor } from '@/utility/hatady.js';
import { i18n } from '@/i18n.js';
const collCopy = i18n.ts._hata._hatady._lookCollection;
const collCopyX = i18n.tsx._hata._hatady._lookCollection;

export type HatadyLookCollectionFilter = 'status' | 'favorites' | 'recommended';

const props = defineProps<{
	works: HatadyHomeWork[];
	loading: boolean;
	error: string;
	scope: string;
	scopeLabel: string;
	kind: string;
	status: string;
	favorites: boolean;
	recommended: boolean;
	filtered: boolean;
	/** テーマが暗いとき（読み込み中のマークを白抜きに） */
	dark?: boolean;
	/** 旗鯖fork(2026-11-27 段階8g): スマホ（キャンバス HatadyMobile の isCollection）。表紙の3列・作者とジャンルは出さず状態だけ・状態の札は上の段のチップ */
	layout?: 'desktop' | 'mobile';
	/** 条件に合う総数。渡さないときは works が全件。null はまだ分からない */
	total?: number | null;
	/** 続きがあるか（100 件ずつ読む範囲だけ） */
	hasMore?: boolean;
	loadingMore?: boolean;
	moreError?: string;
	/** 条件を替えて新しい一覧を待っている間（前の一覧を薄くして残す） */
	switching?: boolean;
}>();
const mobile = computed(() => props.layout === 'mobile');
/** 表紙の幅。スマホは 320px の画面で3列に収まる 92px */
const coverWidth = computed(() => mobile.value ? 92 : 112);
const emit = defineEmits<{ open: [work: HatadyHomeWork]; clear: [filter: HatadyLookCollectionFilter]; reload: []; loadMore: [] }>();

const KIND_LABELS: Record<string, string> = { all: collCopy.all, book: collCopy.books, movie: collCopy.movies, game: collCopy.games, work: collCopy.work };
const KIND_ICONS: Record<string, HatadyIconName> = { book: 'book', movie: 'movie', game: 'game', work: 'briefcase' };
const EMPTY: Record<string, string> = { all: collCopy.noTitlesWorkYet, book: collCopy.noBooksYetLets, movie: collCopy.noMoviesYet, game: collCopy.noGamesYet, work: collCopy.noWorkYet };
const statusName = hatadyLookStatusName;
const active = computed(() => [
	...(props.status ? [{ key: 'status' as const, label: collCopyX.statusWith({ p: statusName(props.kind, props.status) }), clearLabel: collCopy.clearStatusFilter }] : []),
	...(props.favorites ? [{ key: 'favorites' as const, label: collCopy.favorite, clearLabel: collCopy.clearFavoritesFilter }] : []),
	...(props.recommended ? [{ key: 'recommended' as const, label: collCopy.recommended, clearLabel: collCopy.clearRecommendedFilter }] : []),
]);
const heading = computed(() => collCopyX.heading({ scopeLabel: props.scopeLabel, p: KIND_LABELS[props.kind] ?? props.kind, worksCount: props.total === undefined ? props.works.length : props.total ?? '…' }));
const emptyText = computed(() => active.value.length || props.filtered ? collCopy.noTitlesMatchFilters : EMPTY[props.kind] ?? EMPTY.all);

function mediaKind(work: HatadyHomeWork): 'movie' | 'game' { return work.kind === 'movie' ? 'movie' : 'game'; }

function strong(status: string): boolean { return status === 'reading' || status === 'in_progress'; }

function ownerName(work: HatadyHomeWork): string { return work.mine ? collCopy.you : String(work.raw.user?.name || work.raw.user?.username || ''); }

function visibilityOf(work: HatadyHomeWork) { return HATADY_LOOK_VISIBILITY[String(work.raw.visibility)] ?? HATADY_LOOK_VISIBILITY.public; }

function genreLine(work: HatadyHomeWork): string { return [work.genre, props.scope !== 'mine' ? ownerName(work) : ''].filter(Boolean).join(' · '); }

function bookmarks(work: HatadyHomeWork): string[] { return work.kind === 'book' && Array.isArray(work.raw.bookmarks) ? work.raw.bookmarks.slice(0, 6).map((mark: { color?: string }) => hyBookmarkColor(mark.color)) : []; }

function progress(work: HatadyHomeWork): number | null {
	const total = Number(work.raw.totalPages);
	if (work.kind !== 'book' || !total) return null;
	return Math.max(0, Math.min(100, Math.round((Number(work.raw.currentPage) || 0) / total * 100)));
}

function extra(work: HatadyHomeWork): string {
	if (work.kind === 'book' && Number(work.raw.totalPages)) return `${Number(work.raw.currentPage) || 0}/${Number(work.raw.totalPages)}p`;
	const rating = work.raw.recommendationRating;
	return rating != null && Number.isFinite(Number(rating)) ? `★ ${(Number(rating) / 2).toFixed(1)}` : '';
}

function workTags(work: HatadyHomeWork) {
	const tags: string[] = Array.isArray(work.raw.activity?.tags) ? work.raw.activity.tags : [];
	return tags.map(tag => HATADY_RECORD_TAGS.find(item => item.value === tag)).filter((tag): tag is (typeof HATADY_RECORD_TAGS)[number] => !!tag);
}

function workFoot(work: HatadyHomeWork): string {
	const count = Number(work.raw.activity?.count) || 0;
	const seconds = Number(work.raw.activity?.seconds) || 0;
	return seconds ? collCopyX.recordsWithTime({ count, p: hatadyDuration(seconds) }) : collCopyX.records({ count });
}
</script>

<style module>
.root { flex: 1; min-height: 0; box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; padding: 6px 2px 24px; overflow-y: auto; scrollbar-width: none; }
.root::-webkit-scrollbar { display: none; }
/* 読み込み中のマークは一覧の場所の真ん中（旗鯖fork 2026-11-26 利用者の指摘） */
.loading { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 240px; }
.top { flex: none; min-height: 40px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.active { flex: none; display: flex; flex-wrap: wrap; gap: 6px; }
.active > span { height: 36px; display: flex; align-items: center; gap: 4px; padding: 0 2px 0 12px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 12px; font-weight: 700; }
.active button { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; }
.heading { margin: 0; font-size: 13px; color: var(--hl-muted); text-align: center; }
.empty { flex: none; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 16px; border: 1px dashed var(--hl-line2); border-radius: 20px; background: var(--hl-panel); color: var(--hl-muted); font-size: 13px; }
.emptyEn { font-family: Righteous, sans-serif; font-size: 15px; letter-spacing: .04em; }
.error { flex: none; margin: 0; display: flex; align-items: center; justify-content: center; gap: 10px; padding: 20px; border: 1px dashed var(--hl-line2); border-radius: 20px; color: var(--hl-muted); font-size: 13px; }
.error > button { height: 36px; padding: 0 14px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; cursor: pointer; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); grid-auto-flow: dense; align-items: stretch; gap: 14px; }
.grid[data-kind='work'] { grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); }
.grid[data-switching] { opacity: .45; pointer-events: none; }
.more { flex: none; min-height: 44px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }
.more:disabled { opacity: .6; cursor: default; }
.moreError { flex: none; margin: 0; text-align: center; font-size: 13px; color: var(--hl-muted); }
.item { position: relative; min-width: 0; box-sizing: border-box; display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 20px; background: var(--hl-panel); color: var(--hl-text); transition: box-shadow .45s cubic-bezier(.2, .75, .2, 1), transform .45s cubic-bezier(.2, .75, .2, 1); }
.item:is(:hover, :focus-within) { box-shadow: inset 0 0 0 1.5px var(--hl-line2); transform: translateY(-2px); }
.mediaItem { padding: 14px 16px; }
.workItem { padding: 18px 20px 14px; }
.workItem[data-span='true'] { grid-column: span 2; }
/* 押せる範囲はカード全体（ボードの .hd-stretch） */
.stretch { padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.stretch::after { content: ''; position: absolute; inset: 0; border-radius: 20px; }
.stretch:focus-visible { outline: none; }
.stretch:focus-visible::after { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.workHead { margin: 0; display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; color: var(--hl-muted); }
.workAvatar { flex: none; width: 22px; height: 22px; }
.vis { flex: none; display: inline-flex; }
.status { flex: none; padding: 1px 8px; border: 1px solid var(--hl-line2); border-radius: 999px; color: var(--hl-sub); font-size: 11px; font-weight: 700; }
.status[data-strong='true'] { border-color: transparent; background: var(--hl-accent-soft); color: var(--hl-accent); }
.workTitle { margin: 12px 0 0; display: flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 700; line-height: 1.4; }
.workTitle > svg { flex: none; color: var(--hl-accent); }
.workTitle > .stretch { min-width: 0; }
.desc { margin: 6px 0 0; font-size: 13px; line-height: 1.75; color: var(--hl-sub); }
.chips { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 4px; }
.chips > span { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px 2px 6px; border: 1px solid var(--hl-line2); border-radius: 999px; color: var(--hl-sub); font-size: 11px; font-weight: 700; }
.chips i { font-size: 12px; }
.excerpt { margin: 12px 0 0; padding-top: 10px; border-top: 1px solid var(--hl-line); font-size: 13px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.workFoot { margin-top: auto; padding-top: 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--hl-muted); }
.workFoot > svg { flex: none; color: var(--hl-accent); }
/* 種類の札（左上）。形と合わせて、本・映画・ゲームを一目で見分ける */
.kindChip { position: absolute; top: 12px; left: 12px; z-index: 1; display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px 2px 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel); color: var(--hl-sub); font-size: 11px; font-weight: 700; line-height: 1.5; }
.coverWrap { position: relative; display: flex; justify-content: center; padding: 22px 0 14px; }
.cover { position: relative; display: flex; }
.cover[data-kind='book'] > :first-child { border-radius: 4px 10px 10px 4px; box-shadow: inset 5px 0 0 rgba(0, 0, 0, .14), 0 6px 14px rgba(0, 0, 0, .18); }
.cover[data-kind='movie'] > :first-child { border-radius: 10px; box-shadow: 0 6px 14px rgba(0, 0, 0, .18); }
.cover[data-kind='game'] > :first-child { border-radius: 14px; box-shadow: inset 0 -26px 0 rgba(0, 0, 0, .1), 0 6px 14px rgba(0, 0, 0, .18); }
/* しおり（ボードの marks：表紙の上から下がるリボン） */
/* 本：左に背表紙、右に紙の小口 */
.cover[data-kind='book']::before { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 10px; border-radius: 4px 0 0 4px; background: linear-gradient(90deg, rgba(0, 0, 0, .34), rgba(0, 0, 0, .1) 70%, rgba(255, 255, 255, .12)); pointer-events: none; }
.cover[data-kind='book']::after { content: ''; position: absolute; top: 5px; bottom: 5px; right: -5px; width: 5px; border-radius: 0 3px 3px 0; background: repeating-linear-gradient(180deg, #f6f1e6 0 2px, #d8d0bf 2px 3px); box-shadow: 0 2px 4px rgba(0, 0, 0, .12); pointer-events: none; }
/* 映画：左右にフィルムの穴の縁 */
.cover[data-kind='movie']::before, .cover[data-kind='movie']::after { content: ''; position: absolute; top: 0; bottom: 0; width: 9px; background: radial-gradient(circle, rgba(255, 255, 255, .88) 1.6px, transparent 2.1px) center top / 9px 11px repeat-y, rgba(12, 14, 20, .78); pointer-events: none; }
.cover[data-kind='movie']::before { left: 0; border-radius: 10px 0 0 10px; }
.cover[data-kind='movie']::after { right: 0; border-radius: 0 10px 10px 0; }
/* ゲーム：上にケースの帯（真ん中に小さな切り欠き） */
.cover[data-kind='game']::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 14px; border-radius: 14px 14px 0 0; background: linear-gradient(90deg, transparent calc(50% - 10px), rgba(255, 255, 255, .35) calc(50% - 10px) calc(50% + 10px), transparent calc(50% + 10px)) center 5px / 100% 3px no-repeat, rgba(12, 14, 20, .55); pointer-events: none; }
.mark { position: absolute; top: -4px; width: 8px; height: 20px; clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%); }
.fav { position: absolute; top: 2px; right: 0; display: flex; color: var(--hl-accent); }
.genre { margin: 0; font-size: 12px; color: var(--hl-muted); }
.mediaTitle { margin: 4px 0 2px; font-size: 15px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; }
.creator { margin: 0; font-size: 12px; color: var(--hl-muted); }
.mediaFoot { margin-top: auto; padding-top: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }
.extra { font-family: Righteous, sans-serif; color: var(--hl-sub); }
.progress { margin-top: 8px; display: block; height: 4px; overflow: hidden; border-radius: 999px; background: var(--hl-accent-soft); }
.progress > span { display: block; height: 100%; border-radius: 999px; background: var(--hl-accent); }
.rec { margin-top: 10px; align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px 2px 6px; border: 1px solid var(--hl-line2); border-radius: 999px; color: var(--hl-sub); font-size: 11px; font-weight: 700; }
:is(.active button, .error > button, .more):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
:global([data-motion='false']) .item { transition: none; }
@media (prefers-reduced-motion: reduce) { .item { transition: none; } .item:is(:hover, :focus-within) { transform: none; } }
/* 旗鯖fork(2026-11-27 段階8g): スマホ（キャンバス HatadyMobile の isCollection）。本文の入れ物（ページ）がスクロールするので自分ではしない。
   表紙は3列（間 12px 10px）。カードの枠は出さず、表紙＋題名＋状態。作業は小さな札（題名と状態） */
.root[data-layout='mobile'] { flex: none; min-height: 0; padding: 0; overflow: visible; }
.root[data-layout='mobile'] .top { min-height: 0; justify-content: center; }
.root[data-layout='mobile'] .heading { font-size: 12px; }
.root[data-layout='mobile'] .grid, .root[data-layout='mobile'] .grid[data-kind='work'] { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 10px; }
.root[data-layout='mobile'] .item { border: 0; border-radius: 12px; background: transparent; }
.root[data-layout='mobile'] .item:is(:hover, :focus-within) { box-shadow: none; transform: none; }
.root[data-layout='mobile'] .mediaItem { padding: 0; }
.root[data-layout='mobile'] .stretch::after { border-radius: 12px; }
.root[data-layout='mobile'] .kindChip { top: 4px; left: 4px; padding: 1px 6px 1px 4px; font-size: 10px; }
.root[data-layout='mobile'] .coverWrap { padding: 0 0 6px; }
.root[data-layout='mobile'] .mediaTitle { margin: 0; font-size: 12px; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.root[data-layout='mobile'] .mediaFoot { padding-top: 4px; justify-content: flex-start; }
.root[data-layout='mobile'] .workItem { aspect-ratio: 3 / 4; padding: 10px 9px; border: 1px solid var(--hl-line); background: var(--hl-panel2); }
.root[data-layout='mobile'] .workItem[data-span='true'] { grid-column: auto; }
.root[data-layout='mobile'] .workHead { order: 2; margin-top: auto; }
.root[data-layout='mobile'] .workHead > :not(.status) { display: none; }
.root[data-layout='mobile'] .workHead > .status { margin-left: 0 !important; }
.root[data-layout='mobile'] .workTitle { margin: 0; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 1.35; }
.root[data-layout='mobile'] .workTitle > svg { width: 18px; height: 18px; }
</style>
