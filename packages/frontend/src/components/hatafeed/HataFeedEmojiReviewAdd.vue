<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の審査の PC「新しい絵文字」（キャンバス HataFeedEmojiAdminPC の isAdd）。
左 310px＝一覧、真ん中＝プレビュー（確認待ちの並び・前後・見え方・申請者・再申請の前回の結果）、右 380px＝登録内容と保留・リジェクト・承認。
-->
<template>
<div :class="$style.grid">
	<section class="hfl-rise" :class="$style.list" :aria-label="reviewAddCopy.requests">
		<div :class="$style.bar"><HataFeedEmojiReviewChips :modelValue="state.filter" :items="filters" :label="reviewAddCopy.status" counts @update:modelValue="state.setFilter($event)"/><span :class="$style.grow"></span><HataFeedAdminSearch v-model="query" :class="$style.search" :label="reviewAddCopy.searchRequests" :placeholder="reviewAddCopy.nameTag"/></div>
		<div class="hfl-scroll" :class="$style.rows" :aria-busy="state.closedLoading">
			<p v-if="state.closedFailed" role="alert" :class="$style.empty">{{ reviewAddCopy.couldNotLoad }}</p>
			<p v-else-if="state.ready && !state.list.length && !state.closedLoading" :class="$style.empty">{{ reviewAddCopy.none }}</p>
			<button v-for="request in state.list" :key="request.id" type="button" class="hfl-press hfl-row" :class="$style.row" :aria-current="state.current?.id === request.id ? 'true' : undefined" :data-on="state.current?.id === request.id" @click="state.select(request.id)">
				<span :class="$style.thumb"><img v-if="request.imageUrl" :src="request.imageUrl" alt="" loading="lazy"></span>
				<span :class="$style.rowText"><span :class="$style.rowName"><span class="hfl-ell">:{{ request.name }}:</span><span v-if="request.isResubmission" :class="$style.again">{{ reviewAddCopy.resubmitted }}</span></span><span class="hfl-ell" :class="$style.rowMeta"><MkUserName v-if="request.requestedBy" :user="request.requestedBy"/> ・ <MkTime :time="request.createdAt" mode="relative"/></span></span>
				<HataFeedEmojiReviewPill iconOnly :tone="request.status" :label="EMOJI_REVIEW_STATUS[request.status].label" :icon="EMOJI_REVIEW_STATUS[request.status].icon"/>
			</button>
			<button v-if="state.closedFilter && state.closedHasMore" type="button" class="hfl-press" :class="$style.more" :disabled="state.closedLoading" @click="state.loadClosed(true)"><HataFeedIcon name="down" :size="16" :stroke="2.2"/>{{ reviewAddCopy.showMore }}</button>
		</div>
	</section>

	<section v-if="state.allDone || !current" class="hfl-rise" :class="$style.done" :aria-label="reviewAddCopy.reviewResults">
		<template v-if="state.ready">
			<span :class="$style.doneMark"><HataFeedIcon name="check" :size="34" :stroke="2.8"/></span>
			<b>{{ reviewAddCopy.nothingWaiting }}</b>
			<div :class="$style.tally"><span v-for="item in EMOJI_REVIEW_TALLY" :key="item.id"><HataFeedIcon :name="item.icon" :size="16" :stroke="2"/>{{ item.label }} <b>{{ state.tally[item.id] }}</b></span></div>
			<button type="button" class="hfl-press" :class="$style.reload" @click="state.reload()"><HataFeedIcon name="refresh" :size="16" :stroke="2"/>{{ reviewAddCopy.reload }}</button>
		</template>
		<span v-else :class="$style.wait">{{ reviewAddCopy.loading }}</span>
	</section>

	<template v-else>
		<section class="hfl-rise" :class="$style.preview" :style="{ animationDelay: '.04s' }" :aria-label="reviewAddCopy.preview">
			<div :class="$style.previewHead">
				<h2><span class="hfl-ell">:{{ current.name }}:</span><HataFeedEmojiReviewPill :tone="current.status" :label="EMOJI_REVIEW_STATUS[current.status].label" :icon="EMOJI_REVIEW_STATUS[current.status].icon"/></h2>
				<template v-if="state.inQueue"><span :class="$style.position">{{ state.position + 1 }} / {{ state.open.length }}</span><button type="button" class="hfl-press" :class="$style.round" :aria-label="reviewAddCopy.previousRequest" :disabled="state.busy || state.open.length < 2" @click="state.step(-1)"><HataFeedIcon name="chevronLeft" :size="18" :stroke="2"/></button><button type="button" class="hfl-press" :class="$style.round" :aria-label="reviewAddCopy.nextRequest" :disabled="state.busy || state.open.length < 2" @click="state.step(1)"><HataFeedIcon name="chevronRight" :size="18" :stroke="2"/></button></template>
			</div>
			<div v-if="state.inQueue" role="group" :aria-label="reviewAddCopy.awaitingReview" :class="$style.strip"><button v-for="request in state.open" :key="request.id" type="button" class="hfl-press" :class="$style.stripItem" :aria-label="reviewAddCopyX.reviewName({ name: request.name })" :aria-current="current.id === request.id ? 'true' : undefined" :disabled="state.busy" @click="state.select(request.id)"><img v-if="request.imageUrl" :src="request.imageUrl" alt="" loading="lazy"></button></div>
			<div class="hfl-scroll" :class="$style.body">
				<HataFeedEmojiPair :url="current.imageUrl" :alt="`:${current.name}:`" :height="220" :image="96" :radius="20" small/>
				<HataFeedEmojiNote :class="$style.note" :url="current.imageUrl" :alt="`:${current.name}:`"/>
				<div :class="$style.card">
					<div><HfAvatar :user="current.requestedBy" :size="26"/><b class="hfl-ell" :class="$style.flex"><MkUserName v-if="current.requestedBy" :user="current.requestedBy"/></b><span :class="$style.at">{{ formatEmojiTime(current.createdAt) }}</span></div>
					<div><HataFeedIcon :class="$style.muted" :name="current.sourceType === 'remote' ? 'globe' : 'upload'" :size="17" :stroke="2"/><span :class="$style.flex">{{ current.sourceType === 'remote' ? reviewAddCopy.otherServer : reviewAddCopy.ownImage }}</span><a v-if="original" :href="original" target="_blank" rel="noopener noreferrer" :class="$style.link">{{ current.remoteHost ?? reviewAddCopy.originalImage }}<HataFeedIcon name="external" :size="14" :stroke="2"/></a></div>
					<div><HataFeedIcon :class="$style.muted" :data-ok="termsOk || undefined" name="shield" :size="17" :stroke="2"/><span :class="$style.flex">{{ emojiTermsText(current, true) }}</span><a v-if="terms" :href="terms" target="_blank" rel="noopener noreferrer" :aria-label="reviewAddCopy.openTermsUse" :class="$style.link"><HataFeedIcon name="external" :size="16" :stroke="2"/></a></div>
				</div>
				<HataFeedEmojiReviewBefore :request="current"/>
				<div v-if="current.resolvedComment" :class="$style.comment"><HataFeedIcon name="reply" :size="17" :stroke="2"/><span>{{ current.resolvedComment }}</span></div>
			</div>
		</section>

		<section class="hfl-rise" :class="$style.form" :style="{ animationDelay: '.08s' }" :aria-label="reviewAddCopy.submittedDetails">
			<div :class="$style.formHead"><h2>{{ reviewAddCopy.submittedDetails }}</h2><span v-if="!state.inQueue" :class="$style.closed"><HataFeedIcon name="lock" :size="13" :stroke="2"/>{{ reviewAddCopy.processed }}</span></div>
			<div class="hfl-scroll" :class="$style.formBody">
				<HataFeedEmojiReviewFields :state="state"/>
				<label v-if="state.inQueue" :class="$style.reason">{{ reviewAddCopy.comment }}<textarea v-model="comment" rows="2" maxlength="1024" :placeholder="reviewAddCopy.commentPlaceholder" :disabled="state.busy"></textarea></label>
				<p v-if="state.error" role="alert" :class="$style.error">{{ state.error }}</p>
			</div>
			<div v-if="state.inQueue" :class="$style.actions">
				<button type="button" class="hfl-press" :class="$style.second" :disabled="state.busy" @click="state.resolve('held')"><HataFeedIcon name="pause" :size="16" :stroke="2"/>{{ reviewAddCopy.hold }}</button>
				<button type="button" class="hfl-press" :class="$style.second" :disabled="state.busy" @click="state.resolve('rejected')"><HataFeedIcon name="ban" :size="16" :stroke="2"/>{{ reviewAddCopy.reject }}</button>
				<button type="button" class="hfl-press" :class="$style.primary" :disabled="!state.canApprove" @click="state.resolve('approved')"><HataFeedIcon name="check" :size="17" :stroke="2.4"/>{{ reviewAddCopy.approveNext }}</button>
			</div>
		</section>
	</template>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiReviewState } from '@/utility/use-hatafeed-emoji-review.js';
import HfAvatar from '@/components/HfAvatar.vue';
import HataFeedAdminSearch from '@/components/hatafeed/HataFeedAdminSearch.vue';
import HataFeedEmojiNote from '@/components/hatafeed/HataFeedEmojiNote.vue';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiReviewBefore from '@/components/hatafeed/HataFeedEmojiReviewBefore.vue';
import HataFeedEmojiReviewChips from '@/components/hatafeed/HataFeedEmojiReviewChips.vue';
import HataFeedEmojiReviewFields from '@/components/hatafeed/HataFeedEmojiReviewFields.vue';
import HataFeedEmojiReviewPill from '@/components/hatafeed/HataFeedEmojiReviewPill.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { EMOJI_REVIEW_FILTERS, EMOJI_REVIEW_STATUS, EMOJI_REVIEW_TALLY, safeReviewUrl } from '@/utility/hatafeed-emoji-review.js';
import { formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { emojiTermsText } from '@/utility/hatafeed-own-emoji.js';
import { i18n } from '@/i18n.js';
const reviewAddCopy = i18n.ts._hata._hatafeed._emojiReviewAdd;
const reviewAddCopyX = i18n.tsx._hata._hatafeed._emojiReviewAdd;

const props = defineProps<{ state: HataFeedEmojiReviewState }>();

const current = computed(() => props.state.current);
const filters = computed(() => EMOJI_REVIEW_FILTERS.map(item => ({ ...item, count: props.state.addCount(item.id) })));
const original = computed(() => current.value?.sourceType === 'remote' ? safeReviewUrl(current.value.originalUrl) : null);
const terms = computed(() => safeReviewUrl(current.value?.termsUrl));
const termsOk = computed(() => current.value?.termsRequired === true && current.value.termsAcceptedAt != null);
const query = computed({
	get: () => props.state.query,
	set: value => { props.state.query = value; },
});
const comment = computed({
	get: () => props.state.comment,
	set: value => { props.state.comment = value; },
});
</script>

<style module>
.grid { flex: 1; min-width: 0; min-height: 0; display: grid; grid-template-columns: 310px minmax(0, 1fr) 380px; grid-template-rows: minmax(0, 1fr); gap: 14px; }

.list, .preview, .form, .done { min-width: 0; min-height: 0; box-sizing: border-box; display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.list { padding: 12px 8px 8px; gap: 10px; }

.bar { flex: none; position: relative; padding: 0 4px; display: flex; align-items: center; gap: 6px; }

.grow { flex: 1; }

/* 伸びた検索は、カプセルの上に重なる（左の列は狭いので、カプセルを押しつぶさない） */
.bar > .search { border-color: var(--hl-line); }

.bar > .search[data-open='true'] { position: absolute; right: 4px; width: calc(100% - 8px); }

.rows { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 2px; }

.empty { margin: 24px 0; text-align: center; font-size: 13px; color: var(--hl-muted); }

.row { flex: none; min-width: 0; padding: 7px 10px; display: flex; align-items: center; gap: 10px; border: 1px solid transparent; border-radius: 14px; background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.row[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.thumb { flex: none; box-sizing: border-box; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 12px; background: var(--hl-panel2); }

.thumb > img { max-width: 78%; max-height: 78%; object-fit: contain; }

.rowText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }

.rowName { min-width: 0; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; }

.again { flex: none; padding: 0 6px; border: 1px solid var(--hl-accent); border-radius: 999px; color: var(--hl-accent); font-size: 10px; font-weight: 700; line-height: 1.6; }

.rowMeta { font-size: 11px; color: var(--hl-muted); }

.more { flex: none; height: 38px; margin: 6px auto; padding: 0 16px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; cursor: pointer; }

.done { grid-column: span 2; padding: 24px; align-items: center; justify-content: center; gap: 14px; text-align: center; }

.done > b { font-size: 20px; }

.doneMark { width: 68px; height: 68px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); }

.tally { display: flex; gap: 8px; }

.tally > span { height: 34px; padding: 0 14px 0 10px; display: flex; align-items: center; gap: 6px; border-radius: 999px; background: var(--hl-panel2); font-size: 13px; }

.tally b { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.reload { height: 42px; margin-top: 6px; padding: 0 18px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }

.wait { font-size: 13px; color: var(--hl-muted); }

.preview, .form { overflow: hidden; }

.previewHead { flex: none; padding: 12px 14px 10px 18px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid var(--hl-line); }

.previewHead > h2 { flex: 1; min-width: 0; margin: 0; display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 700; }

.position { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 14px; color: var(--hl-muted); }

.round { flex: none; width: 36px; height: 36px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.round:disabled { opacity: 0.4; cursor: default; }

.strip { flex: none; padding: 10px 18px 0; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }

.stripItem { flex: none; box-sizing: border-box; width: 46px; height: 46px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel2); cursor: pointer; }

.stripItem[aria-current='true'] { border: 2px solid var(--hl-accent); background: var(--hl-accent-soft); }

.stripItem > img { max-width: 72%; max-height: 72%; object-fit: contain; }

.body { flex: 1; min-height: 0; padding: 14px 18px; display: flex; flex-direction: column; gap: 14px; }

.body > * { flex: none; }

.note { padding: 12px 14px; border-radius: 16px; background: var(--hl-panel2); }

.card { display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 16px; font-size: 13px; }

.card > div { min-width: 0; padding: 10px 14px; display: flex; align-items: center; gap: 10px; }

.card > div + div { border-top: 1px solid var(--hl-line); }

.flex { flex: 1; min-width: 0; }

.at { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 12px; color: var(--hl-muted); }

.muted { flex: none; color: var(--hl-muted); }

.muted[data-ok='true'] { color: var(--hl-accent); }

.link { flex: none; max-width: 60%; display: flex; align-items: center; gap: 4px; color: var(--hl-accent); font-weight: 700; text-decoration: none; overflow-wrap: anywhere; }

.comment { padding: 10px 14px; display: flex; gap: 10px; border-radius: 14px; background: var(--hl-panel2); color: var(--hl-sub); font-size: 13px; line-height: 1.6; }

.comment > svg { flex: none; margin-top: 2px; }

.comment > span { white-space: pre-wrap; overflow-wrap: anywhere; }

.formHead { flex: none; padding: 14px 18px 10px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--hl-line); }

.formHead > h2 { flex: 1; margin: 0; font-size: 15px; font-weight: 700; }

.closed { padding: 2px 10px 2px 8px; display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; background: var(--hl-panel2); color: var(--hl-muted); font-size: 11px; font-weight: 700; }

.formBody { flex: 1; min-height: 0; padding: 14px 18px; display: flex; flex-direction: column; gap: 14px; }

.formBody > * { flex: none; }

.reason { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 700; }

.reason > textarea { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 1px solid var(--hl-line2); border-radius: 12px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 400; line-height: 1.6; resize: none; }

.reason > textarea:focus { border-color: var(--hl-accent); }

.error { margin: 0; font-size: 13px; font-weight: 700; color: var(--hl-accent); }

.actions { flex: none; padding: 12px 18px 14px; display: grid; grid-template-columns: 1fr 1fr 1.5fr; gap: 8px; border-top: 1px solid var(--hl-line); }

.second, .primary { height: 46px; padding: 0 4px; display: flex; align-items: center; justify-content: center; gap: 5px; border-radius: 999px; font: inherit; white-space: nowrap; cursor: pointer; }

.second { border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); font-size: 13px; }

.primary { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 14px; font-weight: 700; }

.primary:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: not-allowed; }

.second:disabled { opacity: 0.5; cursor: default; }

:is(.row, .more, .reload, .round, .stripItem, .second, .primary):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }
</style>
