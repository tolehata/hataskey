<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の審査一覧（キャンバス HataFeedEmojiAdminPC / Mobile の isLog）。
PC＝絞り込み（結果・種類・審査した人・期間・検索）→ 結果ごとの件数 → 表、右 400px に詳細。
スマホ＝結果のカプセル → 種類・期間・検索 → 件数 → 一覧、選ぶと下からシート。
-->
<template>
<div :class="$style.log" :data-phone="phone || undefined">
	<section :class="[$style.main, phone ? undefined : 'hfl-rise']" :aria-label="reviewLogCopy.reviewLog">
		<template v-if="phone">
			<HataFeedEmojiReviewChips v-model="result" phone :items="results" :label="reviewLogCopy.result"/>
			<div :class="$style.phoneBar" :data-search="searching || undefined">
				<label :class="$style.select"><span :class="$style.sr">{{ reviewLogCopy.type }}</span><select v-model="kind"><option v-for="item in KINDS" :key="item.id" :value="item.id">{{ item.label }}</option></select><HataFeedIcon name="chevronDown" :size="15" :stroke="2"/></label>
				<label :class="$style.select"><span :class="$style.sr">{{ reviewLogCopy.period }}</span><select v-model="period"><option v-for="item in EMOJI_REVIEW_PERIODS" :key="item.id" :value="item.id">{{ item.label }}</option></select><HataFeedIcon name="chevronDown" :size="15" :stroke="2"/></label>
				<form role="search" :class="$style.phoneSearch" @submit.prevent><input v-if="searching" ref="input" v-model="text" type="search" :aria-label="reviewLogCopy.searchReviewLog" :placeholder="reviewLogCopy.searchPlaceholder" @blur="onBlur" @keydown.esc.stop="toggleSearch"><button type="button" class="hfl-press" :aria-label="searching ? reviewLogCopy.closeSearch : reviewLogCopy.searchReviewLog" :aria-expanded="searching" @mousedown.prevent @click="toggleSearch"><HataFeedIcon :name="searching ? 'x' : 'search'" :size="20" :stroke="2"/></button></form>
			</div>
		</template>
		<div v-else :class="$style.bar">
			<HataFeedEmojiReviewChips v-model="result" :items="results" :label="reviewLogCopy.result"/>
			<label :class="$style.select" :style="{ width: '150px' }"><span :class="$style.sr">{{ reviewLogCopy.type }}</span><select v-model="kind"><option v-for="item in KINDS" :key="item.id" :value="item.id">{{ item.label }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></label>
			<label :class="$style.select" :style="{ width: '150px' }"><span :class="$style.sr">{{ reviewLogCopy.reviewer }}</span><select v-model="reviewerId"><option value="all">{{ reviewLogCopy.allReviewers }}</option><option v-for="user in log.reviewers" :key="user.id" :value="user.id">{{ hfPlainName(user) }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></label>
			<label :class="$style.select" :style="{ width: '130px' }"><span :class="$style.sr">{{ reviewLogCopy.period }}</span><select v-model="period"><option v-for="item in EMOJI_REVIEW_PERIODS" :key="item.id" :value="item.id">{{ item.label }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></label>
			<span :class="$style.grow"></span>
			<HataFeedAdminSearch v-model="query" :class="$style.search" :label="reviewLogCopy.searchReviewLog" :placeholder="reviewLogCopy.searchPlaceholder"/>
		</div>

		<div v-if="!phone" :class="$style.stats"><div v-for="item in EMOJI_REVIEW_TALLY" :key="item.id"><HataFeedIcon :name="item.icon" :size="18" :stroke="2"/><span>{{ item.label }}</span><b>{{ log.counts[item.id] }}</b></div></div>
		<div v-if="!phone" :class="$style.columns" aria-hidden="true"><span>{{ reviewLogCopy.time }}</span><span>{{ reviewLogCopy.emoji }}</span><span>{{ reviewLogCopy.type }}</span><span>{{ reviewLogCopy.result }}</span><span>{{ reviewLogCopy.reviewer }}</span><span>{{ reviewLogCopy.requester }}</span></div>

		<div class="hfl-scroll" :class="$style.rows" :aria-busy="log.loading">
			<div v-if="phone" :class="$style.stats"><div v-for="item in EMOJI_REVIEW_TALLY" :key="item.id"><span><HataFeedIcon :name="item.icon" :size="13" :stroke="2"/>{{ item.label }}</span><b>{{ log.counts[item.id] }}</b></div></div>
			<p v-if="log.failed" role="alert" :class="$style.empty">{{ reviewLogCopy.couldNotLoad }}<button type="button" class="hfl-press" :class="$style.retry" @click="log.load()"><HataFeedIcon name="refresh" :size="15" :stroke="2"/>{{ reviewLogCopy.reload }}</button></p>
			<p v-else-if="log.ready && !log.rows.length" :class="$style.empty">{{ reviewLogCopy.noMatchingReviews }}</p>
			<template v-for="item in log.groups" :key="item.row.id">
				<h3 v-if="item.heading" :class="$style.day">{{ item.heading }}</h3>
				<button type="button" class="hfl-press hfl-row" :class="$style.row" :aria-current="!phone && log.selected?.id === item.row.id ? 'true' : undefined" :aria-haspopup="phone ? 'dialog' : undefined" :aria-label="rowLabel(item.row)" :data-on="!phone && log.selected?.id === item.row.id" @click="open(item.row.id)">
					<template v-if="phone">
						<span :class="$style.thumb"><img v-if="item.row.imageUrl" :src="item.row.imageUrl" alt="" loading="lazy"></span>
						<span :class="$style.rowText"><b class="hfl-ell">:{{ item.row.name }}:</b><span class="hfl-ell" :class="$style.rowMeta"><HataFeedIcon :name="EMOJI_REVIEW_LOG_KIND[item.row.kind].icon" :size="13" :stroke="2"/>{{ EMOJI_REVIEW_LOG_KIND[item.row.kind].label }} ・ <span :class="$style.number">{{ formatEmojiClock(item.row.at) }}</span></span></span>
						<span :class="$style.rowSide"><HataFeedEmojiReviewPill accent small :tone="item.row.result" :label="EMOJI_REVIEW_RESULT[item.row.result].label" :icon="EMOJI_REVIEW_RESULT[item.row.result].icon"/><span v-if="item.row.reviewer" class="hfl-ell"><MkUserName :user="item.row.reviewer"/></span></span>
					</template>
					<template v-else>
						<span :class="$style.number">{{ formatEmojiClock(item.row.at) }}</span>
						<span :class="$style.cell"><span :class="$style.face"><img v-if="item.row.imageUrl" :src="item.row.imageUrl" alt="" loading="lazy"></span><b class="hfl-ell">:{{ item.row.name }}:</b></span>
						<span :class="[$style.cell, $style.kind]"><HataFeedIcon :name="EMOJI_REVIEW_LOG_KIND[item.row.kind].icon" :size="14" :stroke="2"/><span class="hfl-ell">{{ EMOJI_REVIEW_LOG_KIND[item.row.kind].label }}</span></span>
						<HataFeedEmojiReviewPill accent :tone="item.row.result" :label="EMOJI_REVIEW_RESULT[item.row.result].label" :icon="EMOJI_REVIEW_RESULT[item.row.result].icon"/>
						<span :class="$style.cell"><HfAvatar :user="item.row.reviewer" :size="22"/><span class="hfl-ell"><MkUserName v-if="item.row.reviewer" :user="item.row.reviewer"/></span></span>
						<span class="hfl-ell" :class="$style.applicant"><MkUserName v-if="item.row.applicant" :user="item.row.applicant"/></span>
					</template>
				</button>
			</template>
			<button v-if="log.hasMore" type="button" class="hfl-press" :class="$style.more" :disabled="log.loading" @click="log.load(true)"><HataFeedIcon name="down" :size="16" :stroke="2.2"/>{{ reviewLogCopyX.showMore({ p: log.total - log.rows.length }) }}</button>
		</div>
	</section>

	<section v-if="!phone" class="hfl-rise" :class="$style.side" :style="{ animationDelay: '.05s' }" :aria-label="reviewLogCopy.reviewDetails">
		<div v-if="log.selected" class="hfl-scroll" :class="$style.sideBody"><HataFeedEmojiReviewLogDetail :key="log.selected.id" :row="log.selected"/></div>
		<div v-else :class="$style.wait">{{ log.ready ? reviewLogCopy.noMatchingReviews : log.failed ? reviewLogCopy.couldNotLoad : reviewLogCopy.loading }}</div>
	</section>
	<HataFeedBottomSheet v-else :open="sheet" :label="reviewLogCopy.reviewDetails" :to="overlay" @close="sheet = false"><HataFeedEmojiReviewLogDetail v-if="log.selected" phone :row="log.selected"/></HataFeedBottomSheet>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { EmojiReviewLogKind, EmojiReviewLogRow } from '@/utility/hatafeed-emoji-review.js';
import type { HataFeedEmojiReviewLogState } from '@/utility/use-hatafeed-emoji-review-log.js';
import HfAvatar from '@/components/HfAvatar.vue';
import HataFeedAdminSearch from '@/components/hatafeed/HataFeedAdminSearch.vue';
import HataFeedBottomSheet from '@/components/hatafeed/HataFeedBottomSheet.vue';
import HataFeedEmojiReviewChips from '@/components/hatafeed/HataFeedEmojiReviewChips.vue';
import HataFeedEmojiReviewLogDetail from '@/components/hatafeed/HataFeedEmojiReviewLogDetail.vue';
import HataFeedEmojiReviewPill from '@/components/hatafeed/HataFeedEmojiReviewPill.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { EMOJI_REVIEW_LOG_KIND, EMOJI_REVIEW_PERIODS, EMOJI_REVIEW_RESULT, EMOJI_REVIEW_RESULTS, EMOJI_REVIEW_TALLY } from '@/utility/hatafeed-emoji-review.js';
import { formatEmojiClock, formatEmojiDayHeading } from '@/utility/hatafeed-emoji-format.js';
import { hfPlainName } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const reviewLogCopy = i18n.ts._hata._hatafeed._emojiReviewLog;
const reviewLogCopyX = i18n.tsx._hata._hatafeed._emojiReviewLog;

const KINDS: readonly { id: EmojiReviewLogKind | 'all'; label: string }[] = [{ id: 'all', label: reviewLogCopy.allTypes }, ...(['add', 'updateImage', 'withdraw'] as const).map(id => ({ id, label: EMOJI_REVIEW_LOG_KIND[id].label }))];

const props = withDefaults(defineProps<{ log: HataFeedEmojiReviewLogState; phone?: boolean; overlay?: HTMLElement | null }>(), { phone: false, overlay: null });

const result = computed({ get: () => props.log.result, set: value => { props.log.result = value; } });
const kind = computed({ get: () => props.log.kind, set: value => { props.log.kind = value; } });
const reviewerId = computed({ get: () => props.log.reviewerId, set: value => { props.log.reviewerId = value; } });
const period = computed({ get: () => props.log.period, set: value => { props.log.period = value; } });
const query = computed({ get: () => props.log.query, set: value => { props.log.query = value; } });

const results = computed(() => EMOJI_REVIEW_RESULTS.map(item => ({ ...item, count: props.log.countOf(item.id) })));
const sheet = ref(false);
const searching = ref(props.log.query !== '');
const input = ref<HTMLInputElement>();
// 打ち終わってから探す（PC の検索と同じ .3 秒）
const text = ref(props.log.query);
let typeTimer: number | undefined;
let closeTimer: number | undefined;
onMounted(() => { if (!props.log.ready && !props.log.loading) void props.log.load(); });

function open(id: string): void {
	props.log.selectedId = id;
	if (props.phone) sheet.value = true;
}

function rowLabel(row: EmojiReviewLogRow): string {
	return `${formatEmojiDayHeading(row.at)} ${formatEmojiClock(row.at)} :${row.name}: ${EMOJI_REVIEW_LOG_KIND[row.kind].label} ${EMOJI_REVIEW_RESULT[row.result].label}（${row.reviewer?.name || row.reviewer?.username || reviewLogCopy.unknown}）`;
}

watch(text, value => {
	window.clearTimeout(typeTimer);
	typeTimer = window.setTimeout(() => { query.value = value; }, 300);
});

async function toggleSearch(): Promise<void> {
	window.clearTimeout(closeTimer);
	if (searching.value) {
		window.clearTimeout(typeTimer);
		searching.value = false;
		text.value = '';
		query.value = '';
		return;
	}
	searching.value = true;
	await nextTick();
	input.value?.focus();
}

/** 言葉が入っていなければ、離れてから .12 秒で閉じる */
function onBlur(): void {
	window.clearTimeout(closeTimer);
	closeTimer = window.setTimeout(() => { if (!text.value) searching.value = false; }, 120);
}

onBeforeUnmount(() => { window.clearTimeout(typeTimer); window.clearTimeout(closeTimer); });
</script>

<style module>
.log { flex: 1; min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 400px; grid-template-rows: minmax(0, 1fr); gap: 14px; }

.log[data-phone='true'] { display: flex; flex-direction: column; gap: 0; }

.main, .side { min-width: 0; min-height: 0; box-sizing: border-box; display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.main { padding: 14px 10px 8px; gap: 12px; }

.log[data-phone='true'] > .main { flex: 1; padding: 0; gap: 0; border: 0; border-radius: 0; background: transparent; }

.bar { flex: none; padding: 0 6px; display: flex; align-items: center; gap: 8px; }

.grow { flex: 1; }

.select { position: relative; flex: 0 1 auto; min-width: 0; display: flex; }

.select > select { box-sizing: border-box; width: 100%; height: 34px; padding: 0 30px 0 12px; border: 1px solid var(--hl-line2); border-radius: 999px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; appearance: none; cursor: pointer; text-overflow: ellipsis; }

.select > svg { position: absolute; top: 50%; right: 11px; transform: translateY(-50%); pointer-events: none; color: var(--hl-sub); }

.log[data-phone='true'] .select > select { height: 44px; background: var(--hl-panel); font-size: 14px; }

.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

.bar > .search { border-color: var(--hl-line); }

.bar > .search[data-open='true'] { width: 220px; border-color: var(--hl-accent); }

.phoneBar { flex: none; padding: 8px 16px 2px; display: flex; align-items: center; }

.phoneBar > .select { flex: 1 1 0; margin-right: 8px; overflow: hidden; transition: flex 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), margin 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.3s, visibility 0.45s; }

.phoneBar[data-search='true'] > .select { flex: 0 1 0; margin-right: 0; opacity: 0; visibility: hidden; }

.phoneSearch { flex: 0 0 44px; box-sizing: border-box; min-width: 44px; height: 44px; display: flex; align-items: center; overflow: hidden; border: 1px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel); transition: flex 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), border-color 0.3s; }

.phoneBar[data-search='true'] > .phoneSearch { flex: 1 0 44px; border-color: var(--hl-accent); }

.phoneSearch > input { flex: 1; min-width: 0; height: 40px; padding: 0 0 0 12px; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 15px; }

.phoneSearch > button { flex: none; width: 42px; height: 42px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

.stats { flex: none; padding: 0 6px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }

.stats > div { min-width: 0; padding: 10px 16px; display: flex; align-items: center; gap: 10px; border-radius: 16px; background: var(--hl-panel2); color: var(--hl-sub); }

.stats > div > span { flex: 1; min-width: 0; font-size: 13px; }

.stats b { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 24px; line-height: 1; color: var(--hl-text); }

.log[data-phone='true'] .stats { margin-bottom: 4px; padding: 0; gap: 6px; }

.log[data-phone='true'] .stats > div { padding: 8px 12px; flex-direction: column; align-items: flex-start; gap: 2px; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel); }

.log[data-phone='true'] .stats > div > span { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--hl-muted); }

.log[data-phone='true'] .stats b { font-size: 22px; line-height: 1.1; }

.columns { flex: none; padding: 0 19px; display: grid; grid-template-columns: 62px minmax(0, 1.5fr) minmax(0, 1fr) 112px minmax(0, 1fr) minmax(0, 0.9fr); gap: 10px; font-size: 11px; font-weight: 700; color: var(--hl-muted); }

.rows { flex: 1; min-height: 0; padding: 0 6px; display: flex; flex-direction: column; gap: 2px; }

.log[data-phone='true'] .rows { padding: 8px 16px 24px; gap: 6px; overscroll-behavior: contain; scrollbar-width: none; }

.rows > * { flex: none; }

.empty { margin: 24px 0; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; font-size: 13px; color: var(--hl-muted); }

.retry { height: 38px; padding: 0 14px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }

.day { margin: 8px 12px 2px; font-size: 12px; color: var(--hl-muted); }

.log[data-phone='true'] .day { margin: 8px 4px 0; }

.row { min-width: 0; padding: 8px 12px; display: grid; grid-template-columns: 62px minmax(0, 1.5fr) minmax(0, 1fr) 112px minmax(0, 1fr) minmax(0, 0.9fr); align-items: center; gap: 10px; border: 1px solid transparent; border-radius: 14px; background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.row[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.log[data-phone='true'] .row { width: 100%; padding: 10px 12px; display: flex; gap: 12px; border-color: var(--hl-line); border-radius: 16px; background: var(--hl-panel); }

.number { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 13px; color: var(--hl-sub); }

.cell { min-width: 0; display: flex; align-items: center; gap: 8px; font-size: 13px; }

.kind { gap: 5px; font-size: 12px; color: var(--hl-sub); }

.face { flex: none; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; }

.face > img { max-width: 100%; max-height: 100%; object-fit: contain; }

.applicant { font-size: 12px; color: var(--hl-muted); }

.thumb { flex: none; width: 46px; height: 46px; display: flex; align-items: center; justify-content: center; border-radius: 14px; background: var(--hl-panel2); }

.thumb > img { max-width: 76%; max-height: 76%; object-fit: contain; }

.rowText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; font-size: 14px; }

.rowMeta { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--hl-muted); }

.rowMeta > .number { font-size: 12px; color: inherit; }

.rowSide { flex: none; max-width: 40%; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; font-size: 11px; color: var(--hl-muted); }

.rowSide > :last-child { max-width: 100%; }

.more { height: 40px; margin: 8px auto; padding: 0 18px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; cursor: pointer; }

.side { overflow: hidden; }

.sideBody { flex: 1; min-height: 0; padding: 16px 18px; }

.wait { flex: 1; display: flex; align-items: center; justify-content: center; font-size: 13px; color: var(--hl-muted); }

:is(.row, .more, .retry, .phoneSearch > button, .select > select):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.phoneBar > .select, .phoneSearch) { transition: none; }

@media (prefers-reduced-motion: reduce) { .phoneBar > .select, .phoneSearch { transition: none; } }
</style>
