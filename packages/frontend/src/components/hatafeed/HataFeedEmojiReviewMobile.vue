<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の審査の1列の画面（キャンバス HataFeedEmojiAdminMobile の isAdd・isChg・isLog）。
スマホの面（HataFeedEmojiReviewPanel）と、狭い窓（デッキ UI。モックは無い）で使う。見出しと種類のタブは持ち主が出す。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.screen">
	<template v-if="state.kind === 'add'">
		<div v-if="!state.ready" :class="$style.center">{{ rmCopy.loading }}</div>
		<div v-else-if="!current || !state.open.length" :class="$style.center">
			<span :class="$style.doneMark"><HataFeedIcon name="check" :size="30" :stroke="2.8"/></span>
			<b>{{ state.failed ? rmCopy.couldNotLoad : rmCopy.nothingWaiting }}</b>
			<span v-if="!state.failed" :class="$style.tally">{{ rmCopyX.tally({ held: state.tally.held, approved: state.tally.approved, rejected: state.tally.rejected }) }}</span>
			<button type="button" class="hfl-press" :class="$style.reload" @click="state.reload()"><HataFeedIcon name="refresh" :size="17" :stroke="2"/>{{ rmCopy.reload }}</button>
		</div>
		<template v-else>
			<div role="group" :aria-label="rmCopy.requestsAwaitingReview" :class="$style.strip"><button v-for="request in state.open" :key="request.id" type="button" class="hfl-press" :class="$style.stripItem" :aria-label="rmCopyX.reviewName({ name: request.name })" :aria-current="current.id === request.id ? 'true' : undefined" :disabled="state.busy" @click="state.select(request.id)"><img v-if="request.imageUrl" :src="request.imageUrl" alt="" loading="lazy"><span v-if="request.status === 'held'" :class="$style.heldMark">{{ rmCopy.hold }}</span></button></div>
			<div ref="scroller" :class="$style.body">
				<div :class="$style.head"><b>:{{ current.name }}:</b><span :class="$style.headMeta"><HataFeedEmojiReviewPill small :tone="current.status" :label="EMOJI_REVIEW_STATUS[current.status].label" :icon="EMOJI_REVIEW_STATUS[current.status].icon"/><span :class="$style.position">{{ state.position + 1 }} / {{ state.open.length }}</span></span></div>
				<div :class="$style.pair"><span :class="$style.light"><img v-if="current.imageUrl" :src="current.imageUrl" :alt="`:${current.name}:`"><span>{{ rmCopy.lightBackground }}</span></span><span :class="$style.dark"><img v-if="current.imageUrl" :src="current.imageUrl" alt=""><span>{{ rmCopy.darkBackground }}</span></span></div>
				<div :class="$style.note"><span>{{ rmCopy.inNotes }}</span><HataFeedEmojiNote :face="false" :url="current.imageUrl" :alt="`:${current.name}:`"/></div>
				<dl :class="$style.facts">
					<dt>{{ rmCopy.requester }}</dt><dd><template v-if="current.requestedBy"><MkUserName :user="current.requestedBy"/>{{ rmCopy.requesterSeparator }} </template><MkTime :time="current.createdAt" mode="relative"/></dd>
					<dt>{{ rmCopy.image }}</dt><dd>{{ current.sourceType === 'remote' ? rmCopy.otherServer : rmCopy.ownImage }}<template v-if="original"> ・ <a :href="original" target="_blank" rel="noopener noreferrer">{{ current.remoteHost ?? rmCopy.originalImage }} ↗</a></template></dd>
					<dt>{{ rmCopy.source }}</dt><dd>{{ current.license || rmCopy.noSourceGiven }}</dd>
					<dt>{{ rmCopy.termsUse }}</dt><dd>{{ emojiTermsText(current, true) }}<template v-if="terms"> ・ <a :href="terms" target="_blank" rel="noopener noreferrer">{{ rmCopy.open }}</a></template></dd>
				</dl>
				<HataFeedEmojiReviewBefore :request="current"/>
				<div v-if="current.resolvedComment" :class="$style.past"><b>{{ rmCopy.pastComments }}</b>{{ ' ' }}{{ current.resolvedComment }}</div>
				<button type="button" class="hfl-press" :class="$style.fold" :aria-expanded="editing" @click="editing = !editing"><HataFeedIcon name="pen" :size="18" :stroke="1.9"/><span>{{ rmCopy.editDetails }}</span><HataFeedIcon :class="$style.chevron" :data-open="editing" name="chevronDown" :size="17" :stroke="2"/></button>
				<div v-if="editing" class="hfl-drop" :class="$style.edit"><HataFeedEmojiReviewFields phone :state="state"/></div>
				<label :class="$style.comment">{{ rmCopy.comment }}<input v-model="comment" type="text" maxlength="1024" :placeholder="rmCopy.commentPlaceholder" :disabled="state.busy"></label>
				<p v-if="state.error" role="alert" :class="$style.error">{{ state.error }}</p>
			</div>
			<div :class="$style.foot">
				<button type="button" class="hfl-press" :class="$style.second" :disabled="state.busy" @click="state.resolve('held')"><HataFeedIcon name="pause" :size="17" :stroke="2"/>{{ rmCopy.hold }}</button>
				<button type="button" class="hfl-press" :class="$style.second" :disabled="state.busy" @click="state.resolve('rejected')"><HataFeedIcon name="ban" :size="17" :stroke="2"/>{{ rmCopy.reject }}</button>
				<button type="button" class="hfl-press" :class="$style.primary" :disabled="!state.canApprove" @click="state.resolve('approved')"><HataFeedIcon name="check" :size="18" :stroke="2.4"/>{{ rmCopy.approveNext }}</button>
			</div>
		</template>
	</template>

	<template v-else-if="state.kind === 'chg'">
		<div v-if="!state.ready" :class="$style.center">{{ rmCopy.loading }}</div>
		<div v-else-if="!change" :class="$style.center"><span :class="$style.doneMark"><HataFeedIcon name="check" :size="30" :stroke="2.8"/></span><b>{{ state.failed ? rmCopy.couldNotLoad : rmCopy.nothingWaiting }}</b><button type="button" class="hfl-press" :class="$style.reload" @click="state.reload()"><HataFeedIcon name="refresh" :size="17" :stroke="2"/>{{ rmCopy.reload }}</button></div>
		<template v-else>
			<div role="group" :aria-label="rmCopy.changeRequests" :class="$style.strip"><button v-for="item in state.chgOpen" :key="item.id" type="button" class="hfl-press" :class="$style.card" :aria-current="change.id === item.id ? 'true' : undefined" :disabled="state.chgBusy" @click="state.selectChg(item.id)"><b class="hfl-ell">:{{ item.name }}:</b><span>{{ EMOJI_REVIEW_LOG_KIND[item.kind].label }} ・ {{ EMOJI_REVIEW_STATUS[item.status].label }}</span></button></div>
			<div ref="scroller" :class="$style.body">
				<b :class="$style.title">{{ rmCopyX.changeTitle({ name: change.name, p: EMOJI_REVIEW_LOG_KIND[change.kind].label }) }}</b>
				<span :class="$style.by"><MkUserName v-if="change.requestedBy" :user="change.requestedBy"/>{{ rmCopy.requestedOpen }}<MkTime :time="change.createdAt" mode="relative"/>{{ rmCopy.requestedClose }}{{ EMOJI_REVIEW_STATUS[change.status].label }}</span>
				<div :class="$style.notice" :data-warn="change.kind === 'withdraw' || undefined"><b>{{ change.kind === 'withdraw' ? emojiChangeLines('withdraw')[0] : rmCopy.keepsMeta }}</b>{{ change.kind === 'withdraw' ? emojiChangeLines('withdraw')[1] : rmCopy.updatesImage }}</div>
				<div :class="$style.images">
					<span :class="$style.image"><img :src="change.previousImageUrl" :alt="rmCopyX.currentAlt({ name: change.name })"><span>{{ rmCopy.current }}</span></span>
					<HataFeedIcon name="arrowRight" :size="20" :stroke="2"/>
					<span v-if="change.kind === 'updateImage'" :class="$style.image"><img v-if="change.imageUrl" :src="change.imageUrl" :alt="rmCopyX.newAlt({ name: change.name })"><span>{{ rmCopy.newImage }}</span></span>
					<span v-else :class="$style.removed">{{ rmCopy.deleted }}</span>
				</div>
				<dl :class="$style.facts"><dt>{{ rmCopy.reason }}</dt><dd>{{ change.reason }}</dd><template v-if="change.kind === 'updateImage'"><dt>{{ rmCopy.source }}</dt><dd>{{ change.license || rmCopy.noSourceGiven }}</dd></template><dt>{{ rmCopy.termsUse }}</dt><dd>{{ change.kind === 'withdraw' ? rmCopy.notNeededForWithdraw : emojiTermsText(change, true) }}<template v-if="changeTerms"> ・ <a :href="changeTerms" target="_blank" rel="noopener noreferrer">{{ rmCopy.open }}</a></template></dd></dl>
				<div v-if="pastComment" :class="$style.past"><b>{{ rmCopy.pastComments }}</b>{{ ' ' }}{{ pastComment }}</div>
				<template v-if="state.chgCanResolve">
					<label :class="$style.comment">{{ rmCopy.comment }}<input v-model="changeComment" type="text" maxlength="1024" :placeholder="rmCopy.commentPlaceholder" :disabled="state.chgBusy"></label>
					<label :class="$style.ack" :data-on="state.chgAck"><input v-model="ack" type="checkbox" :disabled="state.chgBusy">{{ change.kind === 'updateImage' ? rmCopy.checkNewImage : rmCopy.checkDeleted }}</label>
				</template>
				<p v-if="state.chgError" role="alert" :class="$style.error">{{ state.chgError }}</p>
			</div>
			<div v-if="state.chgCanResolve" :class="$style.foot" data-change="">
				<button type="button" class="hfl-press" :class="$style.second" :disabled="state.chgBusy" @click="state.resolveChg('held')"><HataFeedIcon name="pause" :size="17" :stroke="2"/>{{ rmCopy.hold }}</button>
				<button type="button" class="hfl-press" :class="$style.second" :disabled="state.chgBusy" @click="state.resolveChg('rejected')"><HataFeedIcon name="ban" :size="17" :stroke="2"/>{{ rmCopy.reject }}</button>
				<button type="button" class="hfl-press" :class="$style.primary" :disabled="!state.chgAck || state.chgBusy" @click="state.resolveChg('approved')"><HataFeedIcon name="check" :size="18" :stroke="2.4"/>{{ rmCopy.approve }}</button>
			</div>
		</template>
	</template>

	<HataFeedEmojiReviewLog v-else phone :log="log" :overlay="overlay"/>
</div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiReviewLogState } from '@/utility/use-hatafeed-emoji-review-log.js';
import type { HataFeedEmojiReviewState } from '@/utility/use-hatafeed-emoji-review.js';
import HataFeedEmojiNote from '@/components/hatafeed/HataFeedEmojiNote.vue';
import HataFeedEmojiReviewBefore from '@/components/hatafeed/HataFeedEmojiReviewBefore.vue';
import HataFeedEmojiReviewFields from '@/components/hatafeed/HataFeedEmojiReviewFields.vue';
import HataFeedEmojiReviewLog from '@/components/hatafeed/HataFeedEmojiReviewLog.vue';
import HataFeedEmojiReviewPill from '@/components/hatafeed/HataFeedEmojiReviewPill.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { EMOJI_REVIEW_LOG_KIND, EMOJI_REVIEW_STATUS, emojiChangeLines, safeReviewUrl } from '@/utility/hatafeed-emoji-review.js';
import { emojiTermsText } from '@/utility/hatafeed-own-emoji.js';
import { i18n } from '@/i18n.js';
const rmCopy = i18n.ts._hata._hatafeed._emojiReviewMobile;
const rmCopyX = i18n.tsx._hata._hatafeed._emojiReviewMobile;

const props = withDefaults(defineProps<{ state: HataFeedEmojiReviewState; log: HataFeedEmojiReviewLogState; overlay?: HTMLElement | null }>(), { overlay: null });

const scroller = ref<HTMLElement>();
const editing = ref(false);

// スマホの審査では、処理を終えた申請は並べない（一覧は審査一覧で見る）
const current = computed(() => props.state.current && props.state.inQueue ? props.state.current : props.state.open[0] ?? null);
const change = computed(() => props.state.chgOpen.find(item => item.id === props.state.chgCurrent?.id) ?? props.state.chgOpen[0] ?? null);
const original = computed(() => current.value?.sourceType === 'remote' ? safeReviewUrl(current.value.originalUrl) : null);
const terms = computed(() => safeReviewUrl(current.value?.termsUrl));
const changeTerms = computed(() => change.value?.kind === 'updateImage' ? safeReviewUrl(change.value.termsUrl) : null);
const pastComment = computed(() => change.value?.events.findLast(event => event.comment != null && event.comment !== '')?.comment ?? null);

const comment = computed({ get: () => props.state.comment, set: value => { props.state.comment = value; } });
const changeComment = computed({ get: () => props.state.chgComment, set: value => { props.state.chgComment = value; } });
const ack = computed({ get: () => props.state.chgAck, set: value => { props.state.chgAck = value; } });

// 選んでいる申請と、見せている申請をそろえる（処理済みを選んだまま開いたとき）
watch([() => props.state.kind, current, change], ([kind, request, item]) => {
	if (kind === 'add' && request && props.state.current?.id !== request.id) props.state.select(request.id);
	if (kind === 'chg' && item && props.state.chgCurrent?.id !== item.id) props.state.selectChg(item.id);
}, { immediate: true });
watch([() => current.value?.id, () => change.value?.id, () => props.state.kind], () => {
	editing.value = false;
	scroller.value?.scrollTo({ top: 0 });
});
</script>

<style module>
.screen { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; color: var(--hl-text); font-size: 15px; line-height: 1.6; }

.center { flex: 1; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; color: var(--hl-muted); }

.center > b { font-size: 19px; color: var(--hl-text); }

.doneMark { width: 60px; height: 60px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); }

.tally { font-size: 14px; color: var(--hl-sub); }

.reload { height: 46px; padding: 0 18px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 14px; cursor: pointer; }

.strip { flex: none; padding: 12px 16px 4px; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; }

.strip::-webkit-scrollbar { display: none; }

.stripItem { position: relative; flex: none; box-sizing: border-box; width: 52px; height: 52px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel); color: var(--hl-text); cursor: pointer; }

.stripItem[aria-current='true'], .card[aria-current='true'] { border: 2px solid var(--hl-accent); background: var(--hl-accent-soft); }

.stripItem > img { max-width: 72%; max-height: 72%; object-fit: contain; }

.heldMark { position: absolute; top: -4px; right: -4px; padding: 0 5px; border: 1px solid var(--hl-accent); border-radius: 999px; background: var(--hl-panel); color: var(--hl-accent); font-size: 9px; font-weight: 700; }

.card { flex: none; box-sizing: border-box; width: 160px; padding: 10px 12px; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel); color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.card > b { max-width: 100%; font-size: 13px; }

.card > span { font-size: 11px; color: var(--hl-muted); }

.body { flex: 1; min-height: 0; padding: 8px 16px 16px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.body::-webkit-scrollbar { display: none; }

.body > * { flex: none; }

.head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }

.head > b { flex: 1 1 auto; min-width: 0; max-width: 100%; font-size: 19px; overflow-wrap: anywhere; }

.headMeta { flex: none; margin-left: auto; display: inline-flex; align-items: center; gap: 8px; }

.position { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 13px; color: var(--hl-muted); }

.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }

.light, .dark { height: 150px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; border-radius: 18px; font-size: 11px; }

.light { background: #fff; color: #5f6573; }

.dark { background: #14161c; color: #a1aabb; }

:is(.light, .dark) > img { max-width: 80%; height: 72px; object-fit: contain; }

.note { padding: 10px 12px; border-radius: 14px; background: var(--hl-panel); font-size: 14px; }

.note > span { display: block; font-size: 11px; color: var(--hl-muted); }

.facts { margin: 0; padding: 12px 14px; display: grid; grid-template-columns: 80px minmax(0, 1fr); gap: 8px 10px; border-radius: 16px; background: var(--hl-panel); font-size: 13px; }

.facts > dt { color: var(--hl-muted); }

.facts > dd { margin: 0; overflow-wrap: anywhere; }

.facts a { color: var(--hl-accent); font-weight: 700; text-decoration: none; }

.past { padding: 10px 12px; border: 1px solid var(--hl-accent); border-radius: 12px; font-size: 13px; line-height: 1.6; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; }

.fold { height: 48px; padding: 0 14px; display: flex; align-items: center; gap: 8px; border: 1px solid var(--hl-line2); border-radius: 14px; background: var(--hl-panel); color: var(--hl-text); font: inherit; font-size: 14px; cursor: pointer; }

.fold > span { flex: 1; text-align: left; }

.chevron { transition: transform 0.3s; }

.chevron[data-open='true'] { transform: rotate(180deg); }

.edit { padding: 14px; border-radius: 16px; background: var(--hl-panel); }

.comment { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 700; }

.comment > input { box-sizing: border-box; width: 100%; height: 46px; padding: 0 14px; border: 1px solid var(--hl-line2); border-radius: 14px; outline: none; background: var(--hl-panel); color: var(--hl-text); font: inherit; font-size: 15px; font-weight: 400; }

.comment > input:focus { border-color: var(--hl-accent); }

.error { margin: 0; font-size: 13px; font-weight: 700; color: var(--hl-accent); }

.foot { flex: none; padding: 10px 16px calc(18px + env(safe-area-inset-bottom)); display: grid; grid-template-columns: 1fr 1fr 1.6fr; gap: 8px; border-top: 1px solid var(--hl-line); background: var(--hl-panel); }

.foot[data-change] { grid-template-columns: 1fr 1fr 1.4fr; }

.second, .primary { height: 52px; padding: 0 4px; display: flex; align-items: center; justify-content: center; gap: 4px; border-radius: 999px; font: inherit; white-space: nowrap; cursor: pointer; }

.second { border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); font-size: 13px; }

.primary { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 14px; font-weight: 700; }

.primary:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: not-allowed; }

.second:disabled { opacity: 0.5; cursor: default; }

.title { font-size: 17px; }

.by { font-size: 13px; color: var(--hl-sub); }

.notice { padding: 12px 14px; border: 1px solid transparent; border-radius: 14px; background: var(--hl-panel); color: var(--hl-sub); font-size: 13px; line-height: 1.7; }

.notice[data-warn='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-text); }

.notice > b { display: block; }

.images { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px; }

.image { height: 96px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border-radius: 16px; background: var(--hl-panel); font-size: 11px; color: var(--hl-muted); }

.image > img { max-width: 80%; height: 48px; object-fit: contain; }

.removed { box-sizing: border-box; height: 96px; display: flex; align-items: center; justify-content: center; border: 2px dashed var(--hl-line2); border-radius: 16px; font-size: 12px; color: var(--hl-muted); }

.ack { padding: 12px; display: flex; align-items: flex-start; gap: 10px; border: 1px solid var(--hl-line2); border-radius: 14px; background: var(--hl-panel); font-size: 14px; line-height: 1.6; cursor: pointer; }

.ack[data-on='true'] { border-color: var(--hl-accent); }

.ack > input { flex: none; width: 22px; height: 22px; margin: 1px 0 0; accent-color: var(--hl-accent); }

:is(.reload, .stripItem, .card, .fold, .second, .primary, .ack > input):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) .chevron { transition: none; }

@media (prefers-reduced-motion: reduce) { .chevron { transition: none; } }
</style>
