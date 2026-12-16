<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section ref="host" data-chat-surface :class="$style.root" :style="themeVars" :data-motion="motion" :aria-label="copy.nameLabel">
	<Teleport :to="header ?? 'body'" :disabled="!header">
		<div :class="[$style.toolbar, header && $style.embedded]">
			<button v-if="showExit" type="button" class="_button" :class="[$style.tool, $style.exit]" :aria-label="i18n.ts.close" :title="i18n.ts.close" @click="exit"><X :size="20"/></button>
			<h1 v-if="!session || header">HATabo</h1>
			<div :class="$style.space"></div>
			<small v-if="quota?.remaining != null">{{ labels.remaining({ n: String(quota.remaining) }) }}</small>
			<button v-if="consent && mode" type="button" class="_button" :class="$style.tool" :aria-label="i18n.ts.options" :title="i18n.ts.options" aria-haspopup="menu" @click="menu"><Ellipsis :size="19"/></button>
			<MkMascotRestoreButton v-if="!session" :active="visible" priority/>
		</div>
	</Teleport>
	<div v-if="!allowed" :class="$style.center">{{ copy.unavailable }}</div>
	<MkLoading v-else-if="loading"/>
	<template v-else>
		<div v-if="error" role="alert" :class="$style.error">
			{{ error }} <button type="button" class="_button" @click="initialize">{{ i18n.ts.retry }}</button>
		</div>
		<div v-if="!consent" :class="$style.center">
			<strong>HATabo</strong><button type="button" class="_button" :class="$style.primary" @click="openModal('welcome')">{{ copy.startButton }}</button>
		</div>
		<template v-else-if="mode">
			<div role="status" aria-live="polite" aria-atomic="true" :class="$style.announcement">{{ reviewAnnouncement }}</div>
			<div ref="scroll" :class="[$style.scroll, '_scrollContainer']" tabindex="0" :aria-label="copy.history" @scroll.passive="track">
				<div v-if="!lines.length" :class="$style.intro">
					<Sparkles :size="28" :strokeWidth="1.55"/>
					<strong>HATabo</strong>
					<div :class="$style.chips">
						<button v-for="example in examples.slice(0, 3)" :key="example" type="button" class="_button" @click="composer?.fill(example)">{{ example }}</button>
					</div>
				</div>
				<div v-else :class="$style.stream">
					<button v-if="more" type="button" class="_button" :class="$style.older" :disabled="older" @click="loadOlder"><ChevronUp :size="14"/>{{ copy.older }}</button>
					<article v-for="line in lines" :key="line.key" :class="$style.turn" :data-arrive="line === active">
						<div :class="$style.user">
							<div :class="$style.bubble"><Mfm :text="line.message" :plain="true"/></div>
							<div :class="$style.actions">
								<button type="button" class="_button" :title="i18n.ts.copy" :aria-label="i18n.ts.copy" @click="copyToClipboard(line.message)"><Copy :size="15"/></button>
								<button v-if="(line.saved || line.failedRequest) && line.message !== '[DM]'" type="button" class="_button" :disabled="!!active" :title="copy.editing" :aria-label="copy.editing" @click="composer?.fill(line.message, line)"><Pencil :size="15"/></button>
							</div>
						</div>
						<ActivityLine v-if="!review || line !== active" :row="line.activity" :animate="motion" :offline="offline"/>
						<div :class="$style.answers">
							<AnswerCard v-for="(answer, index) in line.answers" :key="index" :answer="answer" :busy="!!active || (!!waiting && !!(answer.resultFilters || answer.resultPages))" @suggest="answer.exampleRequests ? composer?.fill($event) : send($event)" @theme="applyTheme" @arrange="applyOrder" @resultPage="showResultPage"/>
							<div v-if="active === line && review" ref="reviewPanel" role="group" tabindex="-1" :aria-label="copy.review" :class="$style.review">
								<span :class="$style.hint">{{ copy.review }}</span>
								<AnswerCard :answer="review.change.answer" busy/>
								<div :class="$style.choices">
									<button type="button" class="_button" :class="[$style.primary, review.change.danger && $style.danger]" @click="decide('approve')">{{ confirmLabel }}</button>
									<button v-if="review.remaining" type="button" class="_button" @click="decide('skip')">{{ copy.skip }}</button>
									<button type="button" class="_button" @click="composer?.stop()">{{ i18n.ts.cancel }}</button>
								</div>
							</div>
							<FollowUp v-if="waiting && waiting.id === line.id" v-show="!active" :question="waiting.question" :multiple="waiting.work.length > 1" @answer="respond" @skip="respond(copy.skip)" @stop="cancel"/>
						</div>
						<div v-if="line.answers.length && active !== line" :class="$style.actions">
							<button type="button" class="_button" :title="i18n.ts.copy" :aria-label="i18n.ts.copy" @click="copyToClipboard(line.answers.map(answerText).join('\n\n'))"><Copy :size="15"/></button>
							<template v-if="line.saved">
								<button type="button" class="_button" :aria-pressed="feedback[line.key] === 'up'" :aria-label="copy.good" :title="copy.good" @click="rate(line, 'up')"><ThumbsUp :size="15"/></button>
								<button type="button" class="_button" :aria-pressed="feedback[line.key] === 'down'" :aria-label="copy.bad" :title="copy.bad" @click="rate(line, 'down')"><ThumbsDown :size="15"/></button>
							</template>
						</div>
						<div v-if="feedback[line.key] === 'down'" :class="$style.report">
							<span>{{ copy.reportHint }}</span>
							<button type="button" class="_button" :disabled="!!active" @click="report"><MessageSquarePlus :size="16"/>{{ copy.report }}</button>
						</div>
					</article>
				</div>
				<TransitionGroup v-if="activityRows.length" tag="div" :class="$style.stream" :name="motion ? 'fade' : undefined" :css="motion">
					<ActivityLine v-for="row in activityRows" :key="row.id" :row="row" :animate="motion" :offline="offline"/>
				</TransitionGroup>
			</div>
			<div v-if="away" :class="$style.jump"><button type="button" class="_button" :aria-label="uiCopy.toEnd" @click="bottom"><ArrowDown :size="17"/></button></div>
			<div ref="dock" :class="$style.dock">
				<Composer ref="composer" :reviewers="reviewers" :mode="mode" :busy="!!active" :waiting="!!waiting" :saving="savingMode || clearing" :examples="examples"
					@send="submit" @stop="stop" @mode="openModal('mode')" @examples="openModal('examples')" @about="openModal('about')"/>
			</div>
		</template>
	</template>

	<Teleport v-if="modal" to="body">
		<div :style="themeVars" :class="$style.modalTheme">
			<MkModalWindow :key="modalKey" ref="dialog" :width="modal === 'examples' ? 676 : 460" :height="modal === 'examples' ? 734 : 625" :panelClass="$style.panel" fitContent fitDrawer @close="close" @esc="close" @closed="modal = null">
				<template #header>
					<span v-if="modal === 'welcome'" :class="$style.wordmark">{{ copy.nameLabel }}</span>
					<template v-else>{{ modal === 'mode' ? copy.mode : modal === 'about' ? copy.about : copy.examples }}</template>
				</template>
				<div :class="[$style.dialog, modal === 'welcome' && $style.welcome]">
					<template v-if="modal === 'welcome'">
						<ol :class="$style.steps">
							<li v-for="(info, index) in terms" :key="info.title">
								<b>{{ index + 1 }}</b><div><strong>{{ info.title }}</strong><p>{{ info.detail }}</p></div>
							</li>
						</ol>
						<div :class="$style.meta"><Info :size="16"/><div>{{ reviewers }} {{ copy.keep }}</div></div>
						<p v-if="error && !consent" role="alert">{{ error }}</p>
						<div :class="$style.choices">
							<button v-if="consent" type="button" class="_button" :class="$style.primary" @click="close">{{ i18n.ts.close }}</button>
							<template v-else>
								<button type="button" class="_button" @click="close">{{ i18n.ts.cancel }}</button>
								<button type="button" class="_button" :class="$style.primary" :disabled="loading" @click="agree">{{ copy.agree }}</button>
							</template>
						</div>
					</template>
					<template v-else-if="modal === 'mode'">
						<button v-for="option in modes" :key="option" type="button" class="_button" :class="$style.mode" :aria-pressed="mode === option" :disabled="savingMode" @click="selectMode(option)">
							<Sparkles v-if="option === 'auto'" :size="17"/><SlidersHorizontal v-else :size="17"/>
							<span>{{ option === 'auto' ? copy.auto : copy.approval }}<small>{{ option === 'auto' ? copy.autoHint : copy.approvalHint }}</small></span>
							<Check v-if="mode === option" :size="17"/>
						</button>
					</template>
					<template v-else-if="modal === 'examples'">
						<label :class="$style.exampleSearch">
							<i class="ti ti-search" aria-hidden="true"></i>
							<input v-model="exampleQuery" type="search" :aria-label="copy.filterExamples" :placeholder="copy.filterExamples" autocomplete="off"/>
						</label>
						<div role="status" :class="filteredExamples.length ? $style.visuallyHidden : $style.emptyExamples">{{ exampleQuery.trim() ? filteredExamples.length ? labels.found({ name: copy.examples, count: String(filteredExamples.length) }) : copy.noMatch : '' }}</div>
						<div :class="$style.exampleGrid">
							<button v-for="tile in filteredExamples" :key="tile.example" type="button" class="_button" :class="$style.example" @click="fill(tile.example)">
								<span :class="$style.tileHead"><i aria-hidden="true" :class="'ti ti-' + tile.icon"></i><strong>{{ tile.label }}</strong></span>
								<span>{{ tile.example }}</span>
							</button>
						</div>
					</template>
					<template v-else>
						<p>{{ copy.keep }}</p><p>{{ reviewers }}</p>
						<div :class="$style.choices"><button type="button" class="_button" @click="exportHistory"><Download :size="16"/>{{ copy.export }}</button><button type="button" class="_button" :disabled="!!active" @click="remove"><Trash2 :size="16"/>{{ copy.clear }}</button></div>
					</template>
				</div>
			</MkModalWindow>
		</div>
	</Teleport>
</section>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import { ArrowDown, Check, ChevronUp, Copy, Download, Ellipsis, Info, MessageSquarePlus, Pencil, SlidersHorizontal, Sparkles, ThumbsDown, ThumbsUp, Trash2, X } from '@lucide/vue';
import { ui } from '@@/js/config.js';
import { DI } from '@/di.js';
import { useAppLauncher } from '@/hatabo/launch.js';
import { $i } from '@/i.js';
import { registerWelcomeBackSink, welcomeBackSink } from '@/utility/welcome-back-display.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import * as os from '@/os.js';
import MkMascotRestoreButton from '@/components/MkMascotRestoreButton.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { focusEditableOrQuiet } from '@/utility/focus-editable.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { useChatHeader } from '@/ui/chat/route-header.js';
import { useFloatingComposer } from '@/ui/chat/use-floating-composer.js';
import { chatSessionKey } from '@/ui/chat/keys.js';
import { createActivityLog, useChatWelcome } from '@/ui/chat/activity.js';
import ActivityLine from '@/ui/chat/ActivityLine.vue';
import { motion, themeVars, loadTheme } from '@/ui/chat/workspace.js';
import { HATA_LOOK_NAMES } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { appExamples, filterExamples } from '@/hatabo/examples.js';
import { canFeed } from '@/hatabo/apps.js';
import { activeUi } from '@/utility/active-ui.js';
import { useConversation } from '@/hatabo/conversation.js';
import type { Line } from '@/hatabo/conversation.js';
import type { Intent, Mode, OrderDraft } from '@/hatabo/types.js';
import { answerText, copy } from '@/hatabo/core.js';
import { resolveRequest } from '@/hatabo/resolve.js';
import { useRouter } from '@/router.js';
import AnswerCard from '@/hatabo/AnswerCard.vue';
import Composer from '@/hatabo/Composer.vue';
import FollowUp from '@/hatabo/FollowUp.vue';

const router = useRouter();
const uiCopy = i18n.ts._hata._uiC;
const labels = i18n.tsx._hata._hatabo;
const modes = ['auto', 'approval'] as const;
const terms = [
	{ title: copy.notAI, detail: copy.first },
	{ title: copy.responsibility, detail: copy.warning },
	{ title: copy.feedback, detail: copy.feedbackHint },
];
const exampleTiles = computed(() => [
	{ icon: 'checkbox', label: copy.task, example: copy.sampleTask, tags: 'Hatask はたすく' },
	{ icon: 'zoom-question', label: copy.foundApps, example: copy.sampleFindApp },
	{ icon: 'tools-kitchen-2', label: copy.meal, example: copy.sampleMeal, tags: 'Hatask はたすく' },
	{ icon: 'pencil', label: i18n.ts.note, example: copy.sampleNote },
	{ icon: 'calendar-event', label: copy.event, example: copy.sampleCalendar, tags: 'Hatask はたすく' },
	{ icon: 'calendar-time', label: copy.scheduleGaps, example: copy.sampleFree, tags: 'Hatask はたすく' },
	{ icon: 'calendar-stats', label: copy.scheduleClashes, example: copy.sampleClash, tags: 'Hatask はたすく' },
	{ icon: 'flower', label: copy.flowers, example: copy.sampleFlowers, tags: 'Hatask はたすく' },
	{ icon: 'seeding', label: copy.catalog, example: copy.sampleHints, tags: 'Hatask はたすく' },
	{ icon: 'droplet', label: copy.festival, example: copy.sampleGarden, tags: 'Hatask はたすく' },
	{ icon: 'bell', label: i18n.ts.notifications, example: copy.sampleSearch },
	{ icon: 'qrcode', label: i18n.ts.qr, example: copy.sampleQr },
	{ icon: 'apps', label: copy.exampleApp, example: copy.sampleApp },
	{ icon: 'school', label: copy.study, example: copy.sampleStudy, tags: 'Hatady はたでぃ 学習 勉強' },
	{ icon: 'chart-bar', label: copy.subject, example: copy.sampleSubjects, tags: 'Hatady はたでぃ 学習 勉強' },
	{ icon: 'bookmark', label: i18n.ts.favorites, example: copy.sampleFavoriteFolders },
	{ icon: 'books', label: copy.book, example: copy.bookExample, tags: 'Hatady はたでぃ 読書 本棚' },
	{ icon: 'chef-hat', label: i18n.ts._hata._hatask._recipe.title, example: copy.sampleRecipe, tags: 'Hatask はたすく' },
	...(canFeed() ? [
		{ icon: 'message-report', label: copy.issue, example: copy.sampleIssue, tags: 'HataFeed はたふぃーど' },
		{ icon: 'map', label: i18n.ts._hata._hatafeed._lookRoadmap.roadmap, example: copy.sampleRoadmap, tags: 'はたふぃーど 改善案' },
		{ icon: 'filter', label: 'HataFeed', example: copy.sampleIssueSort, tags: 'HataFeed はたふぃーど' },
		{ icon: 'hourglass', label: copy.emojiLeft, example: copy.sampleQuota, tags: 'HataFeed はたふぃーど' },
		{ icon: 'mood-smile', label: copy.emojiRequest, example: copy.sampleEmoji, tags: 'HataFeed はたふぃーど' },
	] : []),
	...appExamples(),
	{ icon: 'settings', label: i18n.ts.settings, example: copy.sampleSettings },
	...(['simple', 'hataskey3', 'code', 'virtual'].includes(activeUi || '') ? [
		{ icon: 'arrows-sort', label: uiCopy.timelines, example: copy.sampleArrange },
	] : []),
	{ icon: 'help-circle', label: copy.exampleHelp, example: copy.sampleHelp },
	{ icon: 'messages', label: copy.exampleChat, example: copy.sampleChat },
]);
const exampleQuery = ref('');
const filteredExamples = computed(() => filterExamples(exampleTiles.value, exampleQuery.value));
const examples = computed(() => exampleTiles.value.map(t => t.example));
type ModalPage = 'mode' | 'examples' | 'about' | 'welcome';
const modal = ref<ModalPage | null>(null);
const modalKey = ref(0);
const dialog = useTemplateRef('dialog');
const composer = useTemplateRef('composer');
const reviewPanel = useTemplateRef('reviewPanel');
const reviewers = computed(() => $i?.isAdmin ? copy.adminReviewers : copy.reviewers);
const scroll = useTemplateRef('scroll');
const away = ref(false);
const host = useTemplateRef('host');
const header = useChatHeader(host);
useFloatingComposer(host, useTemplateRef('dock'), () => !away.value, bottom);
const older = ref(false);
const feedback = ref<Record<string, 'up' | 'down'>>({});
const session = inject(chatSessionKey, null);
// UI C は共通バー、ウィンドウとデッキは外側の操作を使う。
const showExit = !session && !inject(DI.pageWindowClose, null) && activeUi !== 'deck' && !(activeUi === 'zen' && ui === 'deck');
const openApp = useAppLauncher();
const online = ref(window.navigator.onLine);
const offline = computed(() => !online.value || !!session?.offline.value);
const { lines, consent, initialize, accept, history, clear, send, stop, setMode, mode, error, savingMode, clearing,
	loading, allowed, active, review, waiting, more, quota } = useConversation(resolveRequest, redraw, link => { if (visible.value) void openApp(link); });

// 演出は画面内だけで扱い、相談の記録・書き出し・使用回数には含めない。
const visible = ref(true);
const activity = session?.log ?? createActivityLog();
const activityRows = computed(() => activity.entries.filter(row => row.scope === 'hatabo'));
useChatWelcome(activity, () => visible.value && consent.value && !loading.value && !modal.value ? 'hatabo' : undefined);
watch(activityRows, redraw);
onActivated(() => { visible.value = true; });
onDeactivated(() => { visible.value = false; });
if (!session) {
	watch(visible, (activePage, _, onCleanup) => {
		if (!activePage || welcomeBackSink()) return;
		onCleanup(registerWelcomeBackSink(message => {
			if ($i) activity.welcome.value = { user: $i, message };
		}));
	}, { immediate: true });
	onBeforeUnmount(activity.dispose);
}

definePage(() => ({ title: 'HATabo', icon: 'ti ti-message-chatbot' }));

function bottom() {
	away.value = false;
	const el = scroll.value;
	if (el) el.scrollTop = el.scrollHeight;
}

function redraw() {
	if (!away.value) void nextTick(bottom);
}

function track() {
	const el = scroll.value;
	if (el) away.value = el.scrollHeight - el.scrollTop - el.clientHeight > 68;
}

async function loadOlder() {
	const el = scroll.value;
	if (older.value || !el) return;
	const top = el.scrollTop;
	const height = el.scrollHeight;
	older.value = true;
	try {
		await history();
		await nextTick();
		el.scrollTop = top + el.scrollHeight - height;
	} catch {
		await os.alert({ type: 'error', text: copy.failed });
	} finally {
		older.value = false;
	}
}

const confirmLabel = computed(() => {
	const change = review.value?.change;
	if (change?.confirmLabel) return change.confirmLabel;
	if (change?.kind.endsWith('.undo')) return copy.undo;
	return change?.danger && change.kind.endsWith('.delete') ? i18n.ts.delete : copy.approve;
});

// 承認待ちの前から読み上げ領域を用意する。更新のたびに本文や秒数を読み直さない。
const reviewAnnouncement = computed(() => {
	const pending = review.value;
	if (!pending || !visible.value) return '';
	return [copy.review, pending.change.answer.text, confirmLabel.value,
		pending.remaining ? copy.skip : '', i18n.ts.cancel].filter(Boolean).join(' ');
});

watch(review, pending => {
	if (!pending || !visible.value || modal.value || away.value || !composer.value?.canLeaveInput()) return;
	// Enter の連打で確定しない、操作ボタンの手前に移す。
	reviewPanel.value?.[0]?.focus({ preventScroll: true });
}, { flush: 'post' });

function decide(action: 'approve' | 'skip') {
	const pending = review.value;
	if (!pending) return;
	composer.value?.focus();
	pending.choose(action);
}

function submit(message: string, edit: Line | undefined, accepted: () => void) {
	away.value = false;
	void send(message, { edit, accepted });
}

async function respond(text: string, patch?: Partial<Intent>) {
	away.value = false;
	const question = waiting.value;
	const origin = window.document.activeElement;
	// 補足欄が隠れる前にキーボードの操作先を確保する。承認が必要なら通常の確認欄に引き継ぐ。
	const keyboard = origin instanceof HTMLElement && host.value?.contains(origin) && origin.matches('article form :focus-visible');
	const accepted = keyboard ? () => composer.value?.focus() : undefined;
	const sent = await send(text, patch ? { patch, accepted } : { skip: true, accepted });
	if (!sent || !keyboard || !question || waiting.value !== question) return;

	// 受付に失敗したときだけ、次の依頼を入力中でなければ元の欄に戻す。
	await nextTick();
	if (visible.value && !modal.value && !away.value && origin.isConnected && composer.value?.canLeaveInput()) {
		focusEditableOrQuiet(origin);
	}
}

function cancel() {
	composer.value?.stop();
	void send(copy.stopRequest);
}

function openModal(page: ModalPage) {
	exampleQuery.value = '';
	// 前の画面が閉じる途中でも、新しい画面の表示とフォーカスは独立させる。
	modalKey.value++;
	modal.value = page;
}

function close() {
	dialog.value?.close();
}

function exit() {
	router.pushByPath('/');
}

function exportHistory() {
	close();
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkHataSettingsTransfer.vue')), {
		focusHatabo: true,
	}, { closed: () => dispose() });
}

async function agree() {
	await accept();
	if (consent.value) close();
}

async function selectMode(next: Mode) {
	const key = modalKey.value;
	if (await setMode(next) && modalKey.value === key) close();
}

function showResultPage(intent: Intent, filter?: string) {
	if (!['issueQuery', 'contentList'].includes(intent.kind) || !intent.list || !intent.page || active.value || waiting.value) return;
	const page = String(intent.page);
	const raw = filter && intent.app === 'across' ? copy.crossSearch + ' · ' + filter :
		intent.kind === 'issueQuery' ? labels.issuePage({ page }) : labels.contentPage({ name: copy.results, page });
	away.value = false;
	void send(raw, { intents: [{ raw, intent }] });
}

function applyOrder(draft: OrderDraft, items: OrderDraft['items']) {
	const raw = uiCopy[draft.section] + ' · ' + items.map(row => row.label).join(' → ');
	void send(raw, { intents: [{ raw, intent: {
		kind: 'order', verb: 'configure', how: 'sequence', section: draft.section, orderTarget: draft.target,
		item: items[0]?.id, ids: items.map(row => row.id), orderBase: draft.items.map(row => row.id),
	} }] });
}

function applyTheme(theme: HataLookTheme) {
	const raw = labels.themeRequest({ name: HATA_LOOK_NAMES[theme].en });
	void send(raw, { intents: [{ raw, intent: { kind: 'look', value: theme, verb: 'configure' } }] });
}

function fill(example: string) {
	close();
	void composer.value?.fill(example);
}

function rate(line: Line, score: 'up' | 'down') {
	if (feedback.value[line.key] === score) delete feedback.value[line.key];
	else feedback.value[line.key] = score;
	redraw();
}

function report() {
	const raw = copy.issuePrompt;
	void send(raw, { intents: [{ raw, intent: { kind: 'issue', verb: 'create', action: 'feedback', title: copy.issueTitle, category: 'bug' } }] });
}

async function remove() {
	if (active.value || clearing.value) return;
	const { canceled } = await os.confirm({ type: 'warning', title: copy.clearQuestion, text: copy.keep, okText: copy.clear });
	if (canceled) return;
	const cleared = await clear(() => composer.value?.clear());
	if (cleared) feedback.value = {};
	if (modal.value) close();
}

function menu(ev: MouseEvent) {
	os.popupMenu([
		{ text: copy.consentDetails, icon: 'ti ti-file-check', action: () => { openModal('welcome'); } },
		{ text: copy.about, icon: 'ti ti-info-circle', action: () => { openModal('about'); } },
		{ text: copy.export, icon: 'ti ti-download', action: exportHistory },
		{ text: copy.clear, icon: 'ti ti-trash', danger: true, disabled: !!active.value, action: remove },
	], ev.currentTarget);
}

const connectivity = () => { online.value = navigator.onLine; };
watch([loading, consent], () => { if (consent.value && !loading.value) redraw(); });
onMounted(async () => {
	void loadTheme();
	window.addEventListener('online', connectivity);
	window.addEventListener('offline', connectivity);
	await initialize();
	if (allowed.value && !consent.value && !error.value) openModal('welcome');
	else redraw();
});
onBeforeUnmount(() => {
	window.removeEventListener('online', connectivity);
	window.removeEventListener('offline', connectivity);
});
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: flex;
	flex-direction: column;
	isolation: isolate;
	min-width: 0;
	min-height: 0;
	height: 100%;
	overflow: hidden;
	container-type: inline-size;
	color: var(--hl-text);
	background: var(--hl-bg);
	background-image: var(--hl-bg-image);
	font-size: 15px;
	button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }
}
.toolbar, .actions, .chips, .choices, .meta, .mode, .report, .error { display: flex; align-items: center; gap: 8px; }
.toolbar { min-height: 34px; margin-inline: auto; width: min(744px, calc(100% - 32px)); color: var(--hl-sub); h1 { margin: 0; font-synthesis: none; font: 400 19px 'Righteous', system-ui, sans-serif; color: var(--hl-text); } }
.toolbar {
	min-width: 0;
	h1 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.tool { flex: none; }
	small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	> [data-mascot-restore] { width: 40px; height: 40px; padding: 4px; &:hover { background: var(--hl-panel2); } }
	&.embedded { width: 100%; gap: 5px; }
}
@container (max-width: 220px) {
	.toolbar.embedded small { display: none; }
}
.space { flex: 1; }
.tool, .actions button, .jump button { display: grid; place-items: center; width: 31px; height: 31px; border-radius: 10px; color: var(--hl-sub); &:hover { background: var(--hl-panel2); color: var(--hl-text); } }
.tool.exit { display: none; }
@container (max-width: 879px) {
	.toolbar { width: calc(100% - 16px); min-height: 46px; }
	.tool.exit { display: grid; width: 40px; height: 40px; }
}
.center, .intro { display: grid; justify-items: center; align-content: center; gap: 14px; height: 100%; text-align: center; padding-inline: 12px; }
.center > strong, .intro > strong { font-synthesis: none; font: 400 29px 'Righteous', system-ui, sans-serif; }
.intro > svg { color: var(--hl-accent); }
.chips, .choices { flex-wrap: wrap; justify-content: center; }
.chips { max-width: 420px; }
.chips button, .choices button, .report button, .primary { display: inline-flex; gap: 7px; align-items: center; padding: 9px 14px; border-radius: 13px; background: var(--hl-panel); border: 1px solid var(--hl-line); font-size: 13px; color: var(--hl-text); &:hover { background: var(--hl-panel2); } }
.dock {
	position: absolute;
	z-index: 1;
	inset-inline: 0;
	bottom: var(--chat-keyboard, 0px);
	max-height: var(--chat-dock-limit, 94%);
	overflow: auto;
	overscroll-behavior: contain;
	pointer-events: none;
}
.scroll { flex: 1; margin-bottom: var(--chat-keyboard, 0px); padding-bottom: var(--chat-dock, 0px); scroll-padding-bottom: var(--chat-dock, 0px); min-height: 0; overflow: auto; overflow-anchor: none; scrollbar-width: thin; overscroll-behavior: contain; }
.older { display: flex; gap: 6px; align-items: center; margin: 12px auto 20px; color: var(--hl-sub); font-size: 13px; }
.stream { max-width: 744px; margin: 0 auto; padding: 6px 24px 24px; }
.turn { display: flex; flex-direction: column; gap: 4px; margin: 0 0 27px; &:last-child { margin-bottom: 0; } }
.user { align-self: end; display: grid; justify-items: end; margin-bottom: 2px; max-width: min(82%, 580px); min-width: 0; }
.bubble { color: var(--hl-text); background-color: var(--hl-panel2); border: 1px solid var(--hl-line); border-radius: 23px; padding: 10px 16px; max-width: 100%; box-sizing: border-box; line-height: 1.7; overflow-wrap: anywhere; white-space: pre-wrap; }
.actions { gap: 1px; margin-top: 3px; }
.actions button[aria-pressed=true] { color: var(--hl-accent); background: var(--hl-accent-soft); }
.announcement { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.review:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 3px; border-radius: 12px; }
.answers { min-width: 0; }
.answers .choices { justify-content: flex-start; }
.choices .primary, .primary, .choices .primary:hover, .primary:hover { color: var(--hl-on-accent); background: var(--hl-accent-fill); font-weight: 600; }
.choices .danger, .choices .danger:hover { background: var(--MI_THEME-error); color: white; }
.report { flex-wrap: wrap; font-size: 13px; line-height: 1.65; margin-top: 8px; }
.hint, .error { color: var(--hl-sub); font-size: 14px; }
.error { justify-content: center; margin: 12px; }
.jump { position: absolute; inset-inline: 0; bottom: calc(var(--chat-keyboard, 0px) + var(--chat-dock, 0px)); z-index: 2; height: 0; display: flex; justify-content: center; }
.jump button { transform: translateY(-43px); width: 36px; height: 36px; background: var(--hl-panel); border-radius: 50%; border: 1px solid var(--hl-line2); box-shadow: 0 2px 8px #0002; color: var(--hl-text); }
.root, .modalTheme, .panel {
	--MI_THEME-panel: var(--hl-panel);
	--MI_THEME-panelHighlight: var(--hl-panel2);
	--MI_THEME-divider: var(--hl-line);
	--MI_THEME-fgTransparentWeak: var(--hl-sub);
	color: var(--hl-text);
	--MI_THEME-windowHeader: var(--hl-panel);
	--MI_THEME-bg: var(--hl-panel);
	--MI_THEME-fg: var(--hl-text);
	--MI_THEME-accent: var(--hl-accent);
	--MI_THEME-fgOnAccent: var(--hl-on-accent);
	--MI_THEME-accentedBg: var(--hl-accent-soft);
	--MI_THEME-buttonGradateA: var(--hl-accent);
	--MI_THEME-buttonGradateB: var(--hl-accent);
}
.modalTheme { display: contents; }
.panel { background-color: var(--hl-panel); }
.exampleSearch {
	display: flex;
	align-items: center;
	gap: 10px;
	border-radius: 15px;
	border: 1px solid var(--hl-line);
	padding: 0 12px;
	color: var(--hl-sub);
	background: var(--hl-panel2);
	margin: 1px 0 10px;
	&:focus-within { outline: 2px solid var(--hl-accent); outline-offset: 1px; }
	input { flex: 1; min-width: 0; padding: 10px 0; font: inherit; font-size: 16px; color: var(--hl-text); border: 0; outline: 0; background: transparent; }
	input::placeholder { color: var(--hl-sub); opacity: 1; }
}
.emptyExamples { padding: 16px 6px; color: var(--hl-sub); text-align: center; }
.visuallyHidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.exampleGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 174px), 1fr)); gap: 10px; padding: 3px 0; }
.example {
	display: flex;
	flex-direction: column;
	align-items: stretch;
	text-align: start;
	gap: 7px;
	padding: 13px 14px;
	border-radius: 16px;
	border: 1px solid var(--hl-line);
	background: var(--hl-panel2);
	font-size: 13px;
	line-height: 1.55;
	color: var(--hl-sub);
	overflow-wrap: anywhere;
	line-break: strict;
	text-wrap: pretty;
	&:hover, &:focus-visible { border-color: var(--hl-accent); background: var(--hl-accent-soft); }
	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 1px; }
	&:active { transform: scale(.98); }
}
.tileHead { display: flex; align-items: center; gap: 9px; color: var(--hl-text); font-size: 14px; line-height: 1.35; }
.tileHead strong { font-weight: 600; }
.tileHead i { display: grid; place-items: center; flex: none; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 18px; width: 32px; height: 32px; border-radius: 11px; }
@media (max-width: 440px) {
	.exampleGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.example { padding: 11px; }
	.tileHead { gap: 6px; }
	.tileHead i { width: 26px; height: 26px; }
}
@media (prefers-reduced-motion: no-preference) {
	.example { transition: background-color .14s ease, border-color .14s ease, transform .14s ease; }
}
@media (prefers-reduced-motion: reduce) { .example:active { transform: none; } }
.wordmark { font-family: 'Righteous', system-ui, sans-serif; font-weight: 400; }
.dialog { padding: 12px 18px 14px; background: var(--hl-panel); color: var(--hl-text); font-size: 14px; line-height: 1.65; p { margin: 4px 0 10px; color: var(--hl-sub); } }
@media (max-width: 600px) {
	.welcome { padding-bottom: 12px; }
	.welcome .choices button { min-height: 40px; }
}
.steps { display: grid; list-style: none; gap: 13px; padding: 0; margin: 6px 0; li { display: grid; grid-template-columns: 29px 1fr; gap: 12px; } b { border-radius: 50%; height: 29px; display: grid; place-items: center; color: var(--hl-accent); background: var(--hl-accent-soft); } strong { font-weight: 620; font-size: 15px; } p { font-size: 13px; text-wrap: pretty; } }
.meta { border-top: 1px solid var(--hl-line); padding: 14px 0 16px; font-size: 12px; color: var(--hl-sub); align-items: flex-start; svg { flex: none; margin-top: 2px; } }
.mode[aria-pressed=true] { color: var(--hl-accent); background: var(--hl-accent-soft); }
.mode { width: 100%; padding: 10px; border-radius: 10px; text-align: start; justify-content: space-between; &:hover { background: var(--hl-panel2); } > span { flex: 1; } small { display: block; font-size: 12.5px; color: var(--hl-sub); } }
@container (max-width: 600px) { .stream { padding-inline: 16px; } .turn { margin-bottom: 20px; } .actions button { width: 34px; height: 34px; } }
@media (prefers-reduced-motion: no-preference) {
	.root[data-motion=true] .turn[data-arrive=true] .bubble, .root[data-motion=true] .turn[data-arrive=true] .answers > * { animation: appear .26s cubic-bezier(.2,.8,.2,1); }
}
@keyframes appear { from { opacity: 0; transform: translateY(6px); } }
</style>
