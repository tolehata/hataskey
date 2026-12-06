<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の審査の PC「更新・取り下げ」（キャンバス HataFeedEmojiAdminPC の isChg）。左 340px＝一覧、右＝前と後・理由・確認・履歴。
-->
<template>
<div :class="$style.grid">
	<section class="hfl-rise" :class="$style.list" :aria-label="reviewChgCopy.changeRequests">
		<HataFeedEmojiReviewChips :class="$style.chips" :modelValue="state.chgFilter" :items="filters" :label="reviewChgCopy.status" counts @update:modelValue="state.setChgFilter($event)"/>
		<div class="hfl-scroll" :class="$style.rows" :aria-busy="state.chgClosedLoading">
			<p v-if="state.chgClosedFailed" role="alert" :class="$style.empty">{{ reviewChgCopy.couldNotLoad }}</p>
			<p v-else-if="state.ready && !state.chgList.length && !state.chgClosedLoading" :class="$style.empty">{{ reviewChgCopy.none }}</p>
			<button v-for="change in state.chgList" :key="change.id" type="button" class="hfl-press hfl-row" :class="$style.row" :aria-current="current?.id === change.id ? 'true' : undefined" :data-on="current?.id === change.id" @click="state.selectChg(change.id)">
				<span :class="$style.pair"><img :src="change.previousImageUrl" alt="" loading="lazy"><HataFeedIcon name="arrowRight" :size="13" :stroke="2.2"/><img v-if="change.kind === 'updateImage' && change.imageUrl" :src="change.imageUrl" alt="" loading="lazy"><span v-else :class="$style.gone"><HataFeedIcon name="trash" :size="14" :stroke="2"/></span></span>
				<span :class="$style.rowText"><span class="hfl-ell" :class="$style.name">:{{ change.name }}:</span><span class="hfl-ell" :class="$style.meta">{{ EMOJI_REVIEW_LOG_KIND[change.kind].label }} ・ <MkUserName v-if="change.requestedBy" :user="change.requestedBy"/> ・ <MkTime :time="change.createdAt" mode="relative"/></span></span>
				<HataFeedEmojiReviewPill iconOnly :tone="change.status" :label="EMOJI_REVIEW_STATUS[change.status].label" :icon="EMOJI_REVIEW_STATUS[change.status].icon"/>
			</button>
			<button v-if="state.chgClosedFilter && state.chgClosedHasMore" type="button" class="hfl-press" :class="$style.more" :disabled="state.chgClosedLoading" @click="state.loadChgClosed(true)"><HataFeedIcon name="down" :size="16" :stroke="2.2"/>{{ reviewChgCopy.showMore }}</button>
		</div>
	</section>

	<section class="hfl-rise" :class="$style.detail" :style="{ animationDelay: '.05s' }" :aria-label="reviewChgCopy.reviewChangeRequest">
		<div v-if="!current" :class="$style.wait">{{ state.ready ? reviewChgCopy.nothingWaiting : reviewChgCopy.loading }}</div>
		<template v-else>
			<div :class="$style.head"><span :class="$style.mark"><HataFeedIcon :name="current.kind === 'updateImage' ? 'photo' : 'trash'" :size="18" :stroke="1.9"/></span><h2 class="hfl-ell">:{{ current.name }}:</h2><HataFeedEmojiReviewPill :tone="current.status" :label="EMOJI_REVIEW_STATUS[current.status].label" :icon="EMOJI_REVIEW_STATUS[current.status].icon"/></div>
			<div class="hfl-scroll" :class="$style.body">
				<div :class="$style.column">
					<div :class="$style.images">
						<div><span>{{ reviewChgCopy.current }}</span><HataFeedEmojiPair :url="current.previousImageUrl" :alt="reviewChgCopyX.currentAlt({ name: current.name })" :height="88" :image="48" :radius="14"/></div>
						<HataFeedIcon :class="$style.arrow" name="arrowRight" :size="20" :stroke="2"/>
						<div><span>{{ current.kind === 'updateImage' ? reviewChgCopy.newImage : reviewChgCopy.afterApproval }}</span><HataFeedEmojiPair v-if="current.kind === 'updateImage'" :url="current.imageUrl" :alt="reviewChgCopyX.newAlt({ name: current.name })" :height="84" :image="48" :radius="14" strong/><span v-else :class="$style.removed"><HataFeedIcon name="trash" :size="24" :stroke="1.8" role="img" aria-hidden="false" :aria-label="reviewChgCopy.deleted"/></span></div>
					</div>
					<div :class="$style.notice" :data-warn="current.kind === 'withdraw' || undefined"><HataFeedIcon :name="current.kind === 'withdraw' ? 'alertCircle' : 'refresh'" :size="18" :stroke="2"/><span><span v-for="line in emojiChangeLines(current.kind)" :key="line">{{ line }}</span></span></div>
					<div :class="$style.card">
						<div><HfAvatar :user="current.requestedBy" :size="26"/><b class="hfl-ell" :class="$style.flex"><MkUserName v-if="current.requestedBy" :user="current.requestedBy"/></b><span :class="$style.ago"><MkTime :time="current.createdAt" mode="relative"/></span></div>
						<div><HataFeedIcon :class="$style.muted" name="reply" :size="17" :stroke="2"/><span :class="$style.flex">{{ current.reason }}</span></div>
						<div v-if="current.kind === 'updateImage'"><HataFeedIcon :class="$style.muted" name="document" :size="17" :stroke="2"/><span :class="$style.flex">{{ current.license || reviewChgCopy.noSourceGiven }}</span></div>
						<div><HataFeedIcon :class="$style.muted" name="shield" :size="17" :stroke="2"/><span :class="$style.flex">{{ current.kind === 'withdraw' ? reviewChgCopy.notNeededForWithdraw : emojiTermsText(current, true) }}</span><a v-if="terms" :href="terms" target="_blank" rel="noopener noreferrer" :aria-label="reviewChgCopy.openTermsUse" :class="$style.link"><HataFeedIcon name="external" :size="16" :stroke="2"/></a></div>
					</div>
				</div>
				<div :class="$style.column">
					<template v-if="state.chgCanResolve">
						<label :class="$style.reason">{{ reviewChgCopy.comment }}<textarea v-model="comment" rows="3" maxlength="1024" :placeholder="reviewChgCopy.commentPlaceholder" :disabled="state.chgBusy"></textarea></label>
						<label :class="$style.ack" :data-on="state.chgAck"><input v-model="ack" type="checkbox" :disabled="state.chgBusy">{{ current.kind === 'updateImage' ? reviewChgCopy.checkNewImage : reviewChgCopy.checkDeleted }}</label>
						<div :class="$style.actions">
							<button type="button" class="hfl-press" :class="$style.second" :disabled="state.chgBusy" @click="state.resolveChg('held')"><HataFeedIcon name="pause" :size="16" :stroke="2"/>{{ reviewChgCopy.hold }}</button>
							<button type="button" class="hfl-press" :class="$style.second" :disabled="state.chgBusy" @click="state.resolveChg('rejected')"><HataFeedIcon name="ban" :size="16" :stroke="2"/>{{ reviewChgCopy.reject }}</button>
							<button type="button" class="hfl-press" :class="$style.primary" :disabled="!state.chgAck || state.chgBusy" @click="state.resolveChg('approved')"><HataFeedIcon name="check" :size="17" :stroke="2.4"/>{{ reviewChgCopy.approve }}</button>
						</div>
					</template>
					<p v-if="state.chgError" role="alert" :class="$style.error">{{ state.chgError }}</p>
					<div :class="$style.history"><b><HataFeedIcon name="history" :size="15" :stroke="2"/>{{ reviewChgCopy.history }}</b><div v-for="(event, index) in current.events" :key="index"><b>{{ index === 0 ? reviewChgCopy.requested : emojiReviewEventLabel(event.status) }}</b><span :class="$style.at">{{ formatEmojiTime(event.at) }}</span><p v-if="event.comment">{{ event.comment }}</p></div></div>
				</div>
			</div>
		</template>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiReviewState } from '@/utility/use-hatafeed-emoji-review.js';
import HfAvatar from '@/components/HfAvatar.vue';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiReviewChips from '@/components/hatafeed/HataFeedEmojiReviewChips.vue';
import HataFeedEmojiReviewPill from '@/components/hatafeed/HataFeedEmojiReviewPill.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { EMOJI_REVIEW_FILTERS, EMOJI_REVIEW_LOG_KIND, EMOJI_REVIEW_STATUS, emojiChangeLines, emojiReviewEventLabel, safeReviewUrl } from '@/utility/hatafeed-emoji-review.js';
import { formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { emojiTermsText } from '@/utility/hatafeed-own-emoji.js';
import { i18n } from '@/i18n.js';
const reviewChgCopy = i18n.ts._hata._hatafeed._emojiReviewChange;
const reviewChgCopyX = i18n.tsx._hata._hatafeed._emojiReviewChange;

const props = defineProps<{ state: HataFeedEmojiReviewState }>();

const current = computed(() => props.state.chgCurrent);
const filters = computed(() => EMOJI_REVIEW_FILTERS.map(item => ({ ...item, count: props.state.chgCount(item.id) })));
const terms = computed(() => current.value?.kind === 'updateImage' ? safeReviewUrl(current.value.termsUrl) : null);
const comment = computed({
	get: () => props.state.chgComment,
	set: value => { props.state.chgComment = value; },
});
const ack = computed({
	get: () => props.state.chgAck,
	set: value => { props.state.chgAck = value; },
});
</script>

<style module>
.grid { flex: 1; min-width: 0; min-height: 0; display: grid; grid-template-columns: 340px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 14px; }

.list, .detail { min-width: 0; min-height: 0; box-sizing: border-box; display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.list { padding: 12px 8px 8px; gap: 10px; }

.list > .chips { align-self: flex-start; margin-left: 4px; }

.rows { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 2px; }

.empty { margin: 24px 0; text-align: center; font-size: 13px; color: var(--hl-muted); }

.row { flex: none; min-width: 0; padding: 8px 10px; display: flex; align-items: center; gap: 10px; border: 1px solid transparent; border-radius: 14px; background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.row[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.pair { flex: none; display: flex; align-items: center; gap: 2px; color: var(--hl-muted); }

.pair > img { width: 28px; height: 28px; object-fit: contain; }

.gone { box-sizing: border-box; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border: 1.5px dashed var(--hl-line2); border-radius: 999px; }

.rowText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }

.name { font-size: 13px; font-weight: 700; }

.meta { font-size: 11px; color: var(--hl-muted); }

.more { flex: none; height: 38px; margin: 6px auto; padding: 0 16px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; cursor: pointer; }

.detail { overflow: hidden; }

.wait { flex: 1; display: flex; align-items: center; justify-content: center; font-size: 13px; color: var(--hl-muted); }

.head { flex: none; padding: 14px 18px 12px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid var(--hl-line); }

.head > h2 { flex: 1; min-width: 0; margin: 0; font-size: 17px; font-weight: 700; }

.mark { flex: none; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.body { flex: 1; min-height: 0; padding: 16px 18px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-content: start; gap: 18px; }

.column { min-width: 0; display: flex; flex-direction: column; gap: 12px; }

.images { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px; }

.images > div { min-width: 0; display: flex; flex-direction: column; gap: 6px; }

.images > div > span:first-child { font-size: 12px; color: var(--hl-muted); }

.arrow { margin-top: 24px; color: var(--hl-muted); }

.removed { height: 88px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; border: 2px dashed var(--hl-line2); border-radius: 14px; color: var(--hl-muted); }

.notice { padding: 12px 14px; display: flex; gap: 10px; border: 1px solid transparent; border-radius: 14px; background: var(--hl-panel2); color: var(--hl-sub); font-size: 13px; line-height: 1.7; }

.notice[data-warn='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-text); }

.notice > svg { flex: none; margin-top: 2px; color: var(--hl-accent); }

.notice > span > span { display: block; }

.card { display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 16px; font-size: 13px; }

.card > div { min-width: 0; padding: 10px 14px; display: flex; gap: 10px; align-items: center; }

.card > div + div { border-top: 1px solid var(--hl-line); }

.flex { flex: 1; min-width: 0; overflow-wrap: anywhere; }

.ago { font-size: 12px; color: var(--hl-muted); }

.muted { flex: none; color: var(--hl-muted); }

.link { flex: none; display: flex; color: var(--hl-accent); }

.reason { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 700; }

.reason > textarea { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 1px solid var(--hl-line2); border-radius: 12px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 400; line-height: 1.6; resize: none; }

.reason > textarea:focus { border-color: var(--hl-accent); }

.ack { padding: 12px; display: flex; align-items: center; gap: 8px; border: 1px solid var(--hl-line2); border-radius: 12px; font-size: 13px; cursor: pointer; }

.ack[data-on='true'] { border-color: var(--hl-accent); }

.ack > input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--hl-accent); }

.actions { display: grid; grid-template-columns: 1fr 1fr 1.3fr; gap: 8px; }

.second, .primary { height: 46px; padding: 0 4px; display: flex; align-items: center; justify-content: center; gap: 5px; border-radius: 999px; font: inherit; white-space: nowrap; cursor: pointer; }

.second { border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); font-size: 13px; }

.primary { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 14px; font-weight: 700; }

.primary:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: not-allowed; }

.second:disabled { opacity: 0.5; cursor: default; }

.error { margin: 0; font-size: 13px; font-weight: 700; color: var(--hl-accent); }

.history { display: flex; flex-direction: column; font-size: 12px; }

.history > b { margin-bottom: 8px; display: flex; align-items: center; gap: 6px; font-size: 13px; }

.history > div { padding: 8px 0; display: flex; flex-wrap: wrap; gap: 2px 10px; border-top: 1px solid var(--hl-line); }

.history > div > b { flex: none; width: 64px; }

.history p { flex: 1 0 100%; margin: 0; color: var(--hl-sub); overflow-wrap: anywhere; }

.at { flex: 1; font-family: Righteous, sans-serif; font-synthesis: none; color: var(--hl-muted); }

:is(.row, .more, .ack > input, .second, .primary):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }
</style>
