<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" :class="[$style.stream, compact && $style.compact]" :data-motion="motion" data-hatabo-log>
	<button v-if="more && !compact" type="button" class="_button" :class="$style.older" :disabled="loadingOlder" @click="emit('older')"><ChevronUp :size="14"/>{{ copy.older }}</button>
	<article v-for="line in shown" :key="line.key" :class="$style.turn" :data-arrive="line === active">
		<div :class="$style.user">
			<div :class="$style.bubble"><Mfm :text="line.message" :plain="true"/></div>
			<div v-if="!compact" :class="$style.actions">
				<button type="button" class="_button" :title="i18n.ts.copy" :aria-label="i18n.ts.copy" @click="copyToClipboard(line.message)"><Copy :size="15"/></button>
				<button v-if="(line.saved || line.failedRequest) && line.message !== '[DM]'" type="button" class="_button" :disabled="!!active" :title="copy.editing" :aria-label="copy.editing" @click="input?.fill(line.message, line)"><Pencil :size="15"/></button>
			</div>
		</div>
		<ActivityLine v-if="!review || line !== active" :row="line.activity" :animate="motion" :offline="offline"/>
		<div :class="$style.answers">
			<AnswerCard v-for="(answer, index) in line.answers" :key="index" :answer="answer" :busy="!!active || (!!waiting && !!(answer.resultFilters || answer.resultPages))" @suggest="answer.exampleRequests ? input?.fill($event) : request($event)" @theme="applyTheme" @arrange="applyOrder" @resultPage="showResultPage"/>
			<div v-if="active === line && review" ref="reviewPanel" role="group" tabindex="-1" :aria-label="copy.review" :class="$style.review">
				<span :class="$style.hint">{{ copy.review }}</span>
				<AnswerCard :answer="review.change.answer" busy/>
				<div :class="$style.choices">
					<button type="button" class="_button" :class="[$style.primary, review.change.danger && $style.danger]" @click="decide('approve')">{{ confirmLabel(review.change) }}</button>
					<button v-if="review.remaining" type="button" class="_button" @click="decide('skip')">{{ copy.skip }}</button>
					<button type="button" class="_button" @click="input?.stop()">{{ i18n.ts.cancel }}</button>
				</div>
			</div>
			<FollowUp v-if="waiting && waiting.id === line.id" v-show="!active" :question="waiting.question" :multiple="waiting.work.length > 1" @answer="respond" @skip="respond(copy.skip)" @stop="cancel"/>
		</div>
		<div v-if="!compact && line.answers.length && active !== line" :class="$style.actions">
			<button type="button" class="_button" :title="i18n.ts.copy" :aria-label="i18n.ts.copy" @click="copyToClipboard(line.answers.map(answerText).join('\n\n'))"><Copy :size="15"/></button>
			<template v-if="line.saved">
				<button type="button" class="_button" :aria-pressed="feedback[line.key] === 'up'" :aria-label="copy.good" :title="copy.good" @click="rate(line, 'up')"><ThumbsUp :size="15"/></button>
				<button type="button" class="_button" :aria-pressed="feedback[line.key] === 'down'" :aria-label="copy.bad" :title="copy.bad" @click="rate(line, 'down')"><ThumbsDown :size="15"/></button>
			</template>
		</div>
		<div v-if="!compact && feedback[line.key] === 'down'" :class="$style.report">
			<span>{{ copy.reportHint }}</span>
			<button type="button" class="_button" :disabled="!!active" @click="report"><MessageSquarePlus :size="16"/>{{ copy.report }}</button>
		</div>
	</article>
</div>
</template>

<script lang="ts">
import type { Mutation } from './types.js';
import { copy as labels } from './core.js';
import { i18n as text } from '@/i18n.js';

/** 承認のボタンの字。読み上げの文（ページの側）と同じにする */
export function confirmLabel(change: Mutation | undefined): string {
	if (change?.confirmLabel) return change.confirmLabel;
	if (change?.kind.endsWith('.undo')) return labels.undo;
	return change?.danger && change.kind.endsWith('.delete') ? text.ts.delete : labels.approve;
}

/** ログが使う入力欄。ページでは Composer、設定の板では検索の欄 */
export type HataboInput = {
	focus(): void;
	stop(): void;
	fill(message: string, edit?: import('./conversation.js').Line): unknown;
	canLeaveInput(): boolean;
};
</script>

<script lang="ts" setup>
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { ChevronUp, Copy, MessageSquarePlus, Pencil, ThumbsDown, ThumbsUp } from '@lucide/vue';
import type { Line, useConversation } from './conversation.js';
import type { Intent, OrderDraft } from './types.js';
import { answerText, copy } from './core.js';
import AnswerCard from './AnswerCard.vue';
import FollowUp from './FollowUp.vue';
import Mfm from '@/components/global/MkMfm.js';
import ActivityLine from '@/ui/chat/ActivityLine.vue';
import { i18n } from '@/i18n.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { focusEditableOrQuiet } from '@/utility/focus-editable.js';
import { HATA_LOOK_NAMES } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';

type Conversation = Pick<ReturnType<typeof useConversation>, 'lines' | 'active' | 'review' | 'waiting' | 'more' | 'send'>;

const props = withDefaults(defineProps<{
	conversation: Conversation;
	input?: HataboInput | null;
	/** 設定の板。最新の数件と承認待ちだけを、余白を詰めて出す */
	compact?: boolean;
	/** 出す会話を絞る（設定画面の欄では、そこから送った会話だけ） */
	only?: (line: Line) => boolean;
	motion?: boolean;
	offline?: boolean;
	loadingOlder?: boolean;
}>(), { input: null, compact: false, motion: false, offline: false, loadingOlder: false });

const emit = defineEmits<{
	/** 前の会話を読む。読む前後の位置はページが合わせる */
	(ev: 'older'): void;
	/** 依頼を送った。ページは最後まで送る */
	(ev: 'sending'): void;
	/** 高さが変わった */
	(ev: 'grow'): void;
}>();

/** 設定の板に出す会話の数 */
const COMPACT_TURNS = 3;
const uiCopy = i18n.ts._hata._uiC;
const format = i18n.tsx._hata._hatabo;
const { lines, active, review, waiting, more, send } = props.conversation;
const shown = computed(() => {
	const only = props.only;
	const kept = only != null ? lines.value.filter(line => only(line)) : lines.value;
	return props.compact ? kept.slice(-COMPACT_TURNS) : kept;
});
const feedback = ref<Record<string, 'up' | 'down'>>({});
const reviewPanel = useTemplateRef<HTMLElement[]>('reviewPanel');
const rootEl = useTemplateRef('rootEl');

// 履歴を消したら、評価も消す
watch(() => lines.value.length === 0, empty => { if (empty) feedback.value = {}; });

function request(message: string, options?: Parameters<Conversation['send']>[1]) {
	emit('sending');
	return send(message, options);
}

function decide(action: 'approve' | 'skip') {
	const pending = review.value;
	if (!pending) return;
	props.input?.focus();
	pending.choose(action);
}

async function respond(message: string, patch?: Partial<Intent>) {
	const question = waiting.value;
	const origin = window.document.activeElement;
	// 補足欄が隠れる前にキーボードの操作先を確保する。承認が必要なら通常の確認欄に引き継ぐ。
	const keyboard = origin instanceof HTMLElement && !!rootEl.value?.contains(origin) && origin.matches('article form :focus-visible');
	const accepted = keyboard ? () => props.input?.focus() : undefined;
	const sent = await request(message, patch ? { patch, accepted } : { skip: true, accepted });
	if (!sent || !keyboard || !question || waiting.value !== question) return;

	// 受付に失敗したときだけ、次の依頼を入力中でなければ元の欄に戻す。
	await nextTick();
	if (origin.isConnected && props.input?.canLeaveInput()) focusEditableOrQuiet(origin);
}

function cancel() {
	props.input?.stop();
	emit('sending');
	void send(copy.stopRequest);
}

function showResultPage(intent: Intent, filter?: string) {
	if (!['issueQuery', 'contentList'].includes(intent.kind) || !intent.list || !intent.page || active.value || waiting.value) return;
	const page = String(intent.page);
	const raw = filter && intent.app === 'across' ? copy.crossSearch + ' · ' + filter :
		intent.kind === 'issueQuery' ? format.issuePage({ page }) : format.contentPage({ name: copy.results, page });
	void request(raw, { intents: [{ raw, intent }] });
}

function applyOrder(draft: OrderDraft, items: OrderDraft['items']) {
	const raw = uiCopy[draft.section] + ' · ' + items.map(row => row.label).join(' → ');
	void request(raw, { intents: [{ raw, intent: {
		kind: 'order', verb: 'configure', how: 'sequence', section: draft.section, orderTarget: draft.target,
		item: items[0]?.id, ids: items.map(row => row.id), orderBase: draft.items.map(row => row.id),
	} }] });
}

function applyTheme(theme: HataLookTheme) {
	const raw = format.themeRequest({ name: HATA_LOOK_NAMES[theme].en });
	void request(raw, { intents: [{ raw, intent: { kind: 'look', value: theme, verb: 'configure' } }] });
}

function rate(line: Line, score: 'up' | 'down') {
	if (feedback.value[line.key] === score) delete feedback.value[line.key];
	else feedback.value[line.key] = score;
	emit('grow');
}

function report() {
	const raw = copy.issuePrompt;
	void request(raw, { intents: [{ raw, intent: { kind: 'issue', verb: 'create', action: 'feedback', title: copy.issueTitle, category: 'bug' } }] });
}

/** 承認待ちの確認欄に移る。Enter の連打で確定しない、操作ボタンの手前 */
function focusReview(): void {
	reviewPanel.value?.[0]?.focus({ preventScroll: true });
}

defineExpose({ focusReview });
</script>

<style lang="scss" module>
.actions, .choices, .report { display: flex; align-items: center; gap: 8px; }
.actions button { display: grid; place-items: center; width: 31px; height: 31px; border-radius: 10px; color: var(--hl-sub); &:hover { background: var(--hl-panel2); color: var(--hl-text); } }
.choices { flex-wrap: wrap; justify-content: center; }
.choices button, .report button, .primary { display: inline-flex; gap: 7px; align-items: center; padding: 9px 14px; border-radius: 13px; background: var(--hl-panel); border: 1px solid var(--hl-line); font-size: 13px; color: var(--hl-text); &:hover { background: var(--hl-panel2); } }
.older { display: flex; gap: 6px; align-items: center; margin: 12px auto 20px; color: var(--hl-sub); font-size: 13px; }
.stream { max-width: 744px; margin: 0 auto; padding: 6px 24px 24px; }
.turn { display: flex; flex-direction: column; gap: 4px; margin: 0 0 27px; &:last-child { margin-bottom: 0; } }
.user { align-self: end; display: grid; justify-items: end; margin-bottom: 2px; max-width: min(82%, 580px); min-width: 0; }
.bubble { color: var(--hl-text); background-color: var(--hl-panel2); border: 1px solid var(--hl-line); border-radius: 23px; padding: 10px 16px; max-width: 100%; box-sizing: border-box; line-height: 1.7; overflow-wrap: anywhere; white-space: pre-wrap; }
.actions { gap: 1px; margin-top: 3px; }
.actions button[aria-pressed=true] { color: var(--hl-accent); background: var(--hl-accent-soft); }
.review:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 3px; border-radius: 12px; }
.answers { min-width: 0; }
.answers .choices { justify-content: flex-start; }
.choices .primary, .primary, .choices .primary:hover, .primary:hover { color: var(--hl-on-accent); background: var(--hl-accent-fill); font-weight: 600; }
.choices .danger, .choices .danger:hover { background: var(--MI_THEME-error); color: white; }
.report { flex-wrap: wrap; font-size: 13px; line-height: 1.65; margin-top: 8px; }
.hint { color: var(--hl-sub); font-size: 14px; }
/* 設定の欄の中。枠を付けず、依頼は右に寄せた吹き出し、答えはその下に置く */
.compact { max-width: none; margin: 0; padding: 4px 0 8px; font-size: 13.5px; .turn { gap: 8px; margin-bottom: 14px; } .bubble { padding: 8px 14px; border: 0; border-radius: 18px 18px 5px 18px; line-height: 1.6; } .user { max-width: 80%; } }
@container (max-width: 600px) { .stream:not(.compact) { padding-inline: 16px; } .turn { margin-bottom: 20px; } .actions button { width: 34px; height: 34px; } }
@media (prefers-reduced-motion: no-preference) {
	.stream[data-motion=true] .turn[data-arrive=true] .bubble, .stream[data-motion=true] .turn[data-arrive=true] .answers > * { animation: appear .26s cubic-bezier(.2,.8,.2,1); }
}
@keyframes appear { from { opacity: 0; transform: translateY(6px); } }
</style>
