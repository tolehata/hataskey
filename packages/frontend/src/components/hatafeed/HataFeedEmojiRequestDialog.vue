<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの絵文字の申請（キャンバス HataFeedEmojiRequestPC / Mobile）。
書きかけの確認 → 選択 → 名前と分類 → 出典 → 最終確認 → 完了。PC は真ん中の 960px の札（右にプレビューと申請枠）、スマホは画面いっぱい。
シェルの重ねる面に差し込む。書きかけは端末に残し、閉じても続きから再開できる。
「修正して再申請」は、前回の内容を引き継いで開き、上に理由を出す。申請枠は使わない。
2026-11-25：カスタム絵文字の管理の権限がある人（manage）には「絵文字を追加」（キャンバス HataFeedEmojiAdd*）。審査なしで追加し、ZIP・リモート・画像2枚以上は表で確かめる（札が広がる）。
-->
<template>
<Teleport v-if="to" :to="to">
	<div class="hatafeed-look-scope" :class="$style.layer" :data-phone="phone || undefined" @keydown.esc="onEscape">
		<div v-if="!phone" :class="$style.dim" aria-hidden="true" @click="close"></div>
		<section ref="dialog" role="dialog" aria-modal="true" :aria-labelledby="`${uid}-title`" class="hfl-rise" :class="$style.dialog" :data-wide="tableShown || undefined" tabindex="-1" @keydown.tab="trap">
			<header :class="$style.header">
				<template v-if="phone">
					<div><button type="button" class="hfl-press" :class="$style.round" :aria-label="requestCopy.close" :disabled="importer.phase === 'run'" @click="close"><HataFeedIcon name="x" :size="20" :stroke="2"/></button></div>
					<h1 :id="`${uid}-title`" :class="$style.title">{{ heading }}</h1>
					<div :class="$style.stepText"><span v-if="!state.done && !state.offer">{{ stepText }}</span></div>
				</template>
				<template v-else>
					<span :class="$style.mark"><HataFeedIcon name="emoji" :size="19" :stroke="1.9"/></span>
					<h1 :id="`${uid}-title`" :class="[$style.title, tableShown && $style.titleShort]">{{ heading }}</h1>
					<span v-if="tableShown" class="hfl-fade" :class="$style.origin"><HataFeedIcon :name="importer.origin === 'zip' ? 'archive' : importer.origin === 'remote' ? 'globe' : 'image'" :size="17" :stroke="1.8"/><b class="hfl-ell">{{ importer.label }}</b><small>{{ requestCopyX.rowsCount({ rowsCount: importer.rows.length }) }}</small></span>
					<button type="button" class="hfl-press" :class="$style.round" :aria-label="requestCopy.close" :disabled="importer.phase === 'run'" @click="close"><HataFeedIcon name="x" :size="18" :stroke="2"/></button>
				</template>
			</header>
			<HataFeedNoticeSlot ref="notice" :class="$style.notice"/>

			<!-- まとめて追加：確認の表と結果 -->
			<HataFeedEmojiImportResult v-if="importer.open && importer.phase === 'result'" :state="importer" :phone="phone" @again="restartAll" @portal="emit('portal')"/>
			<HataFeedEmojiImport v-else-if="importer.open" :state="importer" :categories="state.categories" :phone="phone" :sheetHost="sheetHost" @back="backFromTable"/>

			<!-- リモートの絵文字から始めるとき。カテゴリを読み終えるまで -->
			<div v-else-if="starting" class="hfp-none" role="status">{{ requestCopy.loading }}</div>

			<!-- 書きかけの確認 -->
			<div v-else-if="state.offer" class="hfl-rise" :class="$style.gate">
				<span :class="$style.gateMark"><HataFeedIcon name="pen" :size="28" :stroke="2"/></span>
				<h2>{{ adding ? requestCopy.draftAdd : requestCopy.draftRequest }}</h2>
				<div :class="$style.gateCard">
					<HataFeedEmojiPair :class="$style.gatePair" :url="offerUrl" :height="phone ? 56 : 64" :image="phone ? 34 : 40" :radius="14"/>
					<span :class="$style.gateText"><b class="hfl-ell">{{ state.offer.draft.name ? `:${state.offer.draft.name}:` : requestCopy.noNameYet }}</b><span>{{ offerProgress }}</span><span :class="$style.gateSaved">{{ requestCopyX.savedOnDevice({ p: formatEmojiTime(state.offer.savedAt) }) }}</span></span>
				</div>
				<div :class="$style.gateButtons">
					<button type="button" class="hfl-press" :class="$style.primary" @click="resume"><HataFeedIcon name="pen" :size="17" :stroke="2"/>{{ requestCopy.resume }}</button>
					<button type="button" class="hfl-press" :class="$style.secondary" @click="dismiss"><HataFeedIcon name="trash" :size="17" :stroke="2"/>{{ adding ? requestCopy.discardAdd : requestCopy.discardRequest }}</button>
				</div>
			</div>

			<!-- 完了 -->
			<div v-else-if="state.done" class="hfl-rise" :class="$style.done">
				<span :class="$style.doneMark"><img v-if="state.previewUrl" :src="state.previewUrl" :alt="`:${state.form.name}:`"><span :class="$style.doneCheck"><HataFeedIcon name="check" :size="20" :stroke="3"/></span></span>
				<h2>{{ (adding ? requestCopyX.doneAdded : state.resubmit ? requestCopyX.doneResubmitted : requestCopyX.doneRequested)({ name: state.form.name }) }}</h2>
				<p>{{ adding ? requestCopy.readyNow : requestCopy.waitReview }}</p>
				<div v-if="state.resubmit" :class="$style.free"><b><HataFeedIcon name="refresh" :size="16" :stroke="2"/>{{ requestCopy.noQuota }}</b><span>{{ resubmitRule }}</span></div>
				<HataFeedEmojiQuotaCard v-else-if="state.quota && !isStaff && !adding" :class="$style.doneQuota" :quota="state.quota"/>
				<div :class="$style.doneButtons">
					<button v-if="!state.resubmit" type="button" class="hfl-press" :class="$style.secondary" @click="state.restart()"><HataFeedIcon name="plus" :size="17" :stroke="2.2"/>{{ adding ? requestCopy.addAnother : requestCopy.requestAnother }}</button>
					<button v-if="adding" type="button" class="hfl-press" :class="$style.primary" @click="emit('portal')"><HataFeedIcon name="grid" :size="17" :stroke="2"/>{{ requestCopy.viewInCustom }}</button>
					<button v-else type="button" class="hfl-press" :class="$style.primary" @click="emit('own')"><HataFeedIcon name="todoList" :size="17" :stroke="2"/>{{ requestCopy.checkStatus }}</button>
				</div>
			</div>

			<template v-else>
				<ol v-if="!phone" :aria-label="adding ? requestCopy.addSteps : requestCopy.requestSteps" :class="$style.steps" :data-three="state.zipMode || undefined">
					<li v-for="item in steps" :key="item.step"><button type="button" class="hfl-press" :class="$style.step" :data-state="stepState(item.step)" :aria-current="state.form.step === item.step ? 'step' : undefined" :disabled="item.step > state.form.step" @click="state.go(item.step)"><span :class="$style.stepNo"><HataFeedIcon v-if="state.form.step > item.step" name="check" :size="14" :stroke="3"/><template v-else>{{ item.step }}</template></span><span class="hfl-ell">{{ item.label }}</span></button><span :class="$style.stepBar" :data-on="state.form.step >= item.step" aria-hidden="true"></span></li>
				</ol>
				<div v-else role="progressbar" :aria-label="(adding ? requestCopyX.addStepProgress : requestCopyX.requestStepProgress)({ step: stepText, label: steps[state.form.step - 1].label })" aria-valuemin="1" :aria-valuemax="steps.length" :aria-valuenow="state.form.step" :class="$style.progress" :data-three="state.zipMode || undefined"><span v-for="item in steps" :key="item.step" :class="$style.progressItem"><span :class="$style.progressBar" :data-on="state.form.step >= item.step"></span><span :class="$style.progressLabel" :data-on="state.form.step === item.step">{{ item.label }}</span></span></div>

				<div v-if="state.resubmit" role="note" :class="$style.reason"><HataFeedIcon name="info" :size="18" :stroke="2"/><span><span><b>{{ state.resubmit.status === 'held' ? requestCopy.heldReason : requestCopy.declinedReason }}</b><span :class="$style.reasonMeta"><template v-if="state.resubmit.resolvedBy"><MkUserName :user="state.resubmit.resolvedBy"/>・</template>{{ state.resubmit.resolvedAt ? formatEmojiTime(state.resubmit.resolvedAt) : '' }}</span></span><span class="hfl-ell" :title="state.resubmit.resolvedComment ?? ''">{{ state.resubmit.resolvedComment || requestCopy.noReasonGiven }}</span></span></div>
				<div v-if="phone && state.previewUrl && state.form.step > 1" :class="$style.mini"><HataFeedEmojiPair :class="$style.miniPair" :url="state.previewUrl" :height="50" :image="30" :radius="12"/><HataFeedEmojiNote :url="state.previewUrl" :face="false"/></div>

				<div :class="$style.main">
					<div ref="scroller" :class="[$style.content, phone ? undefined : 'hfl-scroll']">
						<h2 :class="$style.stepTitle">{{ stepTitle }}</h2>
						<HataFeedEmojiStepImage v-if="state.form.step === 1" :state="state" :phone="phone" :importer="adding ? importer : null"/>
						<HataFeedEmojiStepName v-else-if="state.form.step === 2" :state="state" :phone="phone"/>
						<HataFeedEmojiStepSource v-else-if="state.form.step === 3" :state="state" :phone="phone"/>
						<HataFeedEmojiStepConfirm v-else :state="state" :phone="phone"/>
						<p v-if="state.error" role="alert" :class="$style.error"><HataFeedIcon name="alertCircle" :size="15" :stroke="2.2"/>{{ state.error }}</p>
					</div>
					<aside v-if="!phone" :aria-label="requestCopy.preview" :class="$style.aside">
						<template v-if="state.zipMode"><span class="hfp-thumbs" :class="$style.zipThumbs"><span v-for="(entry, index) in zipPreviews" :key="`${entry.path}-${index}`" class="hfp-popin" :style="{ '--hfp-d': `${Math.min(index, 30) * 0.02}s` }"><img :src="entry.preview!" :alt="`:${entry.name}:`" loading="lazy"></span></span></template>
						<template v-else><HataFeedEmojiPair :url="state.previewUrl" :alt="state.form.name ? `:${state.form.name}:` : ''" :height="120" :image="64"/>
						<div :class="$style.notePreview"><HataFeedEmojiNote :url="state.previewUrl" bar/></div></template>
						<span :class="$style.grow"></span>
						<div v-if="state.resubmit" :class="$style.free"><b><HataFeedIcon name="refresh" :size="16" :stroke="2"/>{{ requestCopy.noQuota }}</b><span>{{ resubmitRule }}</span></div>
						<span v-else-if="adding" :class="$style.direct"><HataFeedIcon name="shieldPlain" :size="16" :stroke="2"/>{{ requestCopy.addWithoutReview }}</span>
						<HataFeedEmojiQuotaCard v-else-if="state.quota && !isStaff" :class="$style.quota" :quota="state.quota"/>
						<span v-else-if="isStaff" :class="$style.staffNote"><HataFeedIcon name="shieldPlain" :size="14" :stroke="2"/>{{ requestCopy.moderatorNoQuota }}</span>
					</aside>
				</div>

				<footer :class="$style.footer">
					<template v-if="phone">
						<button v-if="state.form.step === 4 && !state.resubmit" type="button" class="hfl-press" :class="$style.more" :disabled="!state.canSubmit" @click="state.submit(true)"><HataFeedIcon name="plus" :size="17" :stroke="2.2"/>{{ moreLabel }}</button>
						<div :class="$style.footRow">
							<button v-if="state.form.step > 1" type="button" class="hfl-press" :class="$style.backRound" :aria-label="requestCopy.back" @click="state.back()"><HataFeedIcon name="chevronLeft" :size="20" :stroke="2.2"/></button>
							<button v-if="state.form.step === 4" type="button" class="hfl-press" :class="[$style.next, $style.wide]" :disabled="!state.canSubmit" @click="state.submit(false)"><HataFeedIcon :name="adding ? 'check' : 'send'" :size="18" :stroke="2"/>{{ submitLabel }}</button>
							<button v-else type="button" class="hfl-press" :class="[$style.next, $style.wide]" :disabled="nextLocked" @click="next">{{ nextLabel }}<HataFeedIcon name="chevronRight" :size="18" :stroke="2.2"/></button>
						</div>
					</template>
					<template v-else>
						<button v-if="state.form.step === 1" type="button" class="hfl-press" :class="$style.back" @click="close"><HataFeedIcon name="x" :size="16" :stroke="2.2"/>{{ requestCopy.cancel }}</button>
						<button v-else type="button" class="hfl-press" :class="$style.back" @click="state.back()"><HataFeedIcon name="chevronLeft" :size="16" :stroke="2.2"/>{{ requestCopy.back }}</button>
						<span :class="$style.grow"></span>
						<template v-if="state.form.step === 4">
							<button v-if="!state.resubmit" type="button" class="hfl-press" :class="$style.more" :disabled="!state.canSubmit" @click="state.submit(true)"><HataFeedIcon name="plus" :size="16" :stroke="2.2"/>{{ moreLabel }}</button>
							<button type="button" class="hfl-press" :class="$style.next" :disabled="!state.canSubmit" @click="state.submit(false)"><HataFeedIcon :name="adding ? 'check' : 'send'" :size="16" :stroke="2"/>{{ submitLabel }}</button>
						</template>
						<button v-else type="button" class="hfl-press" :class="$style.next" :disabled="nextLocked" @click="next">{{ nextLabel }}<HataFeedIcon name="chevronRight" :size="16" :stroke="2.2"/></button>
					</template>
				</footer>
			</template>
			<div ref="sheetHost" :class="$style.sheetHost"></div>
		</section>
	</div>
</Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { PortalRemoteEmoji } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiStep } from '@/utility/use-hatafeed-emoji-request.js';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import HataFeedEmojiImport from '@/components/hatafeed/HataFeedEmojiImport.vue';
import HataFeedEmojiImportResult from '@/components/hatafeed/HataFeedEmojiImportResult.vue';
import HataFeedEmojiNote from '@/components/hatafeed/HataFeedEmojiNote.vue';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiQuotaCard from '@/components/hatafeed/HataFeedEmojiQuotaCard.vue';
import HataFeedEmojiStepConfirm from '@/components/hatafeed/HataFeedEmojiStepConfirm.vue';
import HataFeedEmojiStepImage from '@/components/hatafeed/HataFeedEmojiStepImage.vue';
import HataFeedEmojiStepName from '@/components/hatafeed/HataFeedEmojiStepName.vue';
import HataFeedEmojiStepSource from '@/components/hatafeed/HataFeedEmojiStepSource.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedNoticeSlot from '@/components/hatafeed/HataFeedNoticeSlot.vue';
import { HATAFEED_EMOJI_STEPS, useHataFeedEmojiRequest } from '@/utility/use-hatafeed-emoji-request.js';
import { formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { registerHatadySurface } from '@/utility/hatady-ui.js';
import { useHataFeedEmojiImport } from '@/utility/use-hatafeed-emoji-import.js';
import { i18n } from '@/i18n.js';
const requestCopy = i18n.ts._hata._hatafeed._emojiRequest;
const requestCopyX = i18n.tsx._hata._hatafeed._emojiRequest;

const ADD_STEPS: readonly { step: HataFeedEmojiStep; label: string }[] = [{ step: 1, label: requestCopy.image }, { step: 2, label: requestCopy.nameCategory }, { step: 3, label: requestCopy.sourceVisibility }, { step: 4, label: requestCopy.finalCheck }];
const ZIP_STEPS: readonly { step: HataFeedEmojiStep; label: string }[] = [{ step: 1, label: requestCopy.chooseZip }, { step: 2, label: requestCopy.reviewTable }, { step: 3, label: requestCopy.import }];
const STEP_TITLES: Record<HataFeedEmojiStep, string> = { 1: requestCopy.chooseImage, 2: requestCopy.nameCategory, 3: requestCopy.sourceVisibility, 4: requestCopy.finalCheckRequest };

const props = withDefaults(defineProps<{
	isStaff: boolean;
	initialName?: string;
	/** 修正して再申請するときの、元の申請 */
	resubmit?: HataFeedEmojiRequest | null;
	/** 申請でなく、直接追加する（カスタム絵文字の管理の権限がある人） */
	manage?: boolean;
	/** ポータルで選んだリモートの絵文字。表から始める */
	remotes?: readonly PortalRemoteEmoji[] | null;
	phone?: boolean;
	/** 差し込む先（シェルの重ねる面） */
	to: HTMLElement | null;
}>(), { initialName: undefined, resubmit: null, manage: false, remotes: null, phone: false });

const emit = defineEmits<{ close: []; done: []; own: []; portal: []; imported: [remote: Record<string, string>] }>();

const uid = useId();
const dialog = ref<HTMLElement>();
const scroller = ref<HTMLElement>();
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いているあいだ変わらない（開き直すと作り直す）
const state = useHataFeedEmojiRequest({ isStaff: props.isStaff, resubmit: props.resubmit, manage: props.manage, onDone: () => emit('done'), onMany: files => importer.openFiles(files) });
const importer = useHataFeedEmojiImport({ onImported: remote => {
	emit('done');
	emit('imported', remote);
} });
const sheetHost = ref<HTMLElement | null>(null);
const notice = ref<InstanceType<typeof HataFeedNoticeSlot>>();
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いたときの値だけを使う
const starting = ref(props.remotes != null && props.remotes.length > 0);
const adding = computed(() => state.adding);
const tableShown = computed(() => importer.open && importer.phase !== 'result');

const heading = computed(() => {
	if (importer.open) return importer.phase === 'result' ? requestCopy.importResults : importer.origin === 'zip' ? requestCopy.checkZip : requestCopy.checkAdd;
	return adding.value ? requestCopy.addEmoji : props.resubmit ? requestCopy.resubmitEmoji : requestCopy.requestEmoji;
});
const steps = computed<readonly { step: HataFeedEmojiStep; label: string }[]>(() => state.zipMode ? ZIP_STEPS : adding.value ? ADD_STEPS : HATAFEED_EMOJI_STEPS);
const stepText = computed(() => importer.open ? `${importer.phase === 'table' ? 2 : 3} / 3` : `${state.form.step} / ${steps.value.length}`);
const stepTitle = computed(() => state.zipMode ? requestCopy.chooseZip : adding.value && state.form.step === 4 ? requestCopy.finalCheckAdd : STEP_TITLES[state.form.step]);
const zipPreviews = computed(() => importer.zip?.entries.filter(entry => entry.preview != null) ?? []);
const nextLocked = computed(() => state.zipMode ? importer.zip == null : state.nextLocked);
const nextLabel = computed(() => state.zipMode ? requestCopy.reviewTable : requestCopy.next);
const moreLabel = computed(() => adding.value ? requestCopy.addAndNext : requestCopy.requestAndNext);
const submitLabel = computed(() => state.submitting ? requestCopy.sending : adding.value ? requestCopy.submitAdd : props.resubmit ? requestCopy.submitResubmit : requestCopy.submitRequest);

function next(): void {
	if (state.zipMode) importer.openTable();
	else state.next();
}

/** 表から戻る。ポータルで選んだリモートの絵文字から始めたときは、閉じる */
function backFromTable(): void {
	importer.closeTable();
	if (props.remotes && importer.origin === 'remote') emit('close');
}

/** 結果のあと、はじめから続ける */
function restartAll(): void {
	importer.closeTable();
	importer.clearZip();
	state.zipMode = false;
	state.restart();
}

const resubmitRule = computed(() => props.resubmit?.status === 'held' ? requestCopy.replacesHeld : requestCopy.resubmitOnce);
const offerUrl = computed(() => state.offer ? state.offer.draft.source === 'remote' ? state.offer.draft.remote?.url ?? null : state.offer.draft.file?.url ?? null : null);
const offerProgress = computed(() => {
	const step = state.offer?.draft.step ?? 1;
	return requestCopyX.progress({ p: HATAFEED_EMOJI_STEPS[step - 1].label, step });
});

function stepState(step: HataFeedEmojiStep): 'now' | 'done' | 'later' { return state.form.step === step ? 'now' : state.form.step > step ? 'done' : 'later'; }

function close(): void {
	// 取り込みの途中では閉じない（残りが取り込まれないまま消えるのを防ぐ）
	if (state.submitting || importer.phase === 'run') return;
	state.leave();
	emit('close');
}

function onEscape(event: KeyboardEvent): void {
	event.stopPropagation();
	close();
}

function trap(event: KeyboardEvent): void {
	const items = [...(dialog.value?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled)') ?? [])];
	if (items.length === 0) return;
	const first = items[0];
	const last = items[items.length - 1];
	const active = window.document.activeElement;
	if (event.shiftKey && (active === first || active === dialog.value)) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && active === last) {
		event.preventDefault();
		first.focus();
	}
}

function resume(): void {
	state.resumeDraft();
	void nextTick(() => dialog.value?.focus({ preventScroll: true }));
}

function dismiss(): void {
	state.dismissDraft();
	void nextTick(() => dialog.value?.focus({ preventScroll: true }));
}

watch(() => state.form.step, () => { scroller.value?.scrollTo({ top: 0 }); });

let releaseNotice: (() => void) | undefined;
let returnFocus: HTMLElement | null = null;
onMounted(async () => {
	returnFocus = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
	void state.init().then(() => {
		if (!state.form.name && !props.resubmit && props.initialName && /^[a-z0-9_]{1,128}$/i.test(props.initialName)) state.form.name = props.initialName;
		if (props.remotes?.length) importer.openRemote(props.remotes, state.categories);
		starting.value = false;
	});
	await nextTick();
	if (notice.value?.host) releaseNotice = registerHatadySurface(notice.value.host);
	dialog.value?.focus({ preventScroll: true });
});
onBeforeUnmount(() => {
	releaseNotice?.();
	state.leave();
	returnFocus?.focus({ preventScroll: true });
});

defineExpose({ close });
</script>

<style module>
.layer { position: absolute; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; padding: 32px 16px; box-sizing: border-box; pointer-events: auto; color: var(--hl-text); font-size: 14px; line-height: 1.55; word-break: auto-phrase; line-break: strict; }

.layer[data-phone='true'] { padding: 0; font-size: 15px; line-height: 1.6; }

.dim { position: absolute; inset: 0; background: rgb(0 0 0 / 50%); }

.dialog { position: relative; box-sizing: border-box; width: 100%; max-width: 960px; height: 780px; max-height: 100%; display: flex; flex-direction: column; overflow: hidden; outline: none; border: 1px solid var(--hl-line2); border-radius: 26px; background: var(--hl-panel); box-shadow: 0 30px 80px rgb(0 0 0 / 40%); }

.dialog { transition: max-width 0.65s cubic-bezier(0.2, 0.75, 0.2, 1), height 0.65s cubic-bezier(0.2, 0.75, 0.2, 1); }

.layer:not([data-phone='true']) > .dialog[data-wide='true'] { max-width: 1392px; height: 860px; }

.layer[data-phone='true'] > .dialog { max-width: none; height: 100%; padding-top: env(safe-area-inset-top); border: 0; border-radius: 0; background: var(--hl-bg-image, none), var(--hl-bg); box-shadow: none; animation: none; }

.header { flex: none; padding: 14px 14px 12px 22px; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid var(--hl-line); }

.layer[data-phone='true'] .header { padding: 10px 10px 4px; display: grid; grid-template-columns: 1fr auto 1fr; gap: 0; border: 0; }

/* お知らせ（「設定しました」など）。この札は後ろの入れ物を隠すので、札の中に出す */
.notice { margin: 0 16px; border-radius: 20px; background: var(--hl-panel); box-shadow: inset 0 0 0 1px var(--hl-line), 0 12px 30px rgb(0 0 0 / 18%); }

.notice[data-open='true'] { margin-block: 8px; }

.mark { flex: none; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; border-radius: 11px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.title { flex: 1; margin: 0; font-size: 17px; font-weight: 700; }

.header > .titleShort { flex: none; }

.origin { min-width: 0; height: 36px; margin-right: auto; padding: 0 14px 0 11px; display: flex; align-items: center; gap: 8px; box-sizing: border-box; border: 1px solid var(--hl-line); border-radius: 999px; font-size: 13px; white-space: nowrap; }

.origin > svg { flex: none; color: var(--hl-accent); }

.origin > small { font-size: 12px; color: var(--hl-muted); }

.round:disabled { opacity: 0.4; cursor: default; }

.sheetHost { position: absolute; inset: 0; z-index: 5; overflow: hidden; pointer-events: none; }

.sheetHost:empty { display: none; }

.zipThumbs { align-content: flex-start; }

.zipThumbs > span { background: var(--hl-panel); }

.direct { padding: 14px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel); font-size: 13px; font-weight: 700; }

.direct > svg { color: var(--hl-accent); }

.round { flex: none; width: 40px; height: 40px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

.layer[data-phone='true'] .round { width: 44px; height: 44px; color: var(--hl-text); }

.stepText { padding-right: 8px; display: flex; justify-content: flex-end; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 14px; color: var(--hl-muted); }

.gate, .done { flex: 1; min-height: 0; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; overflow-y: auto; text-align: center; }

.gate > h2, .done > h2 { margin: 0; max-width: 100%; font-size: 22px; font-weight: 700; overflow-wrap: anywhere; }

.gateMark { width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; border-radius: 18px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.gateCard { box-sizing: border-box; width: min(440px, 100%); padding: 14px; display: flex; align-items: center; gap: 14px; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel2); text-align: left; }

.gatePair { flex: none; width: 130px; }

.layer[data-phone='true'] .gatePair { width: 114px; }

.gateText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; font-size: 13px; color: var(--hl-sub); }

.gateText > b { font-size: 17px; color: var(--hl-text); }

.gateSaved { font-size: 12px; color: var(--hl-muted); }

.gateButtons, .doneButtons { display: flex; flex-direction: row-reverse; gap: 10px; }

.doneButtons { flex-direction: row; margin-top: 6px; }

.layer[data-phone='true'] :is(.gateButtons, .doneButtons) { width: 100%; flex-direction: column; }

.layer[data-phone='true'] .doneButtons { flex-direction: column-reverse; }

.primary, .secondary { height: 48px; padding: 0 22px 0 18px; display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 999px; font: inherit; font-size: 15px; cursor: pointer; }

.primary { border: 0; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font-weight: 700; }

.secondary { border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); font-size: 14px; }

.layer[data-phone='true'] :is(.primary, .secondary) { height: 52px; }

.doneMark { position: relative; width: 120px; height: 120px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 34px; background: var(--hl-panel2); }

.doneMark > img { max-width: 80%; height: 72px; object-fit: contain; }

.doneCheck { position: absolute; right: -8px; bottom: -8px; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); box-shadow: 0 0 0 4px var(--hl-panel); }

.done > p { margin: 0; font-size: 14px; color: var(--hl-sub); }

.doneQuota, .done > .free { box-sizing: border-box; width: min(300px, 100%); }

.layer[data-phone='true'] .done > :is(.free, .doneQuota) { width: 100%; }

.free { padding: 14px; display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel); text-align: left; }

.free > b { display: flex; align-items: center; gap: 6px; font-size: 13px; }

.free > span { font-size: 12px; color: var(--hl-muted); }

.steps { flex: none; margin: 0; padding: 14px 22px 4px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; list-style: none; }

.steps[data-three='true'], .progress[data-three='true'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }

.steps > li { min-width: 0; }

.step { width: 100%; height: 40px; padding: 0 12px 0 6px; display: flex; align-items: center; gap: 8px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }

.step:disabled { color: var(--hl-muted); cursor: default; }

.step[data-state='now'] { background: var(--hl-accent-soft); color: var(--hl-text); font-weight: 700; }

.stepNo { flex: none; box-sizing: border-box; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border-radius: 999px; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 13px; }

.step[data-state='now'] > .stepNo { background: var(--hl-accent); color: var(--hl-on-accent); }

.step[data-state='done'] > .stepNo { background: var(--hl-text); color: var(--hl-panel); }

.step[data-state='later'] > .stepNo { border: 1.5px solid var(--hl-line2); }

.stepBar { display: block; height: 3px; margin: 6px 6px 0; border-radius: 999px; background: var(--hl-line); transition: background-color 0.3s; }

.stepBar[data-on='true'] { background: var(--hl-accent); }

.progress { flex: none; padding: 4px 20px 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }

.progressItem { min-width: 0; display: flex; flex-direction: column; gap: 4px; }

.progressBar { height: 4px; border-radius: 999px; background: var(--hl-line2); transition: background-color 0.3s; }

.progressBar[data-on='true'] { background: var(--hl-accent); }

.progressLabel { overflow: hidden; text-align: center; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: var(--hl-muted); }

.progressLabel[data-on='true'] { color: var(--hl-text); font-weight: 700; }

.reason { flex: none; margin: 10px 22px 0; padding: 10px 14px; display: flex; align-items: flex-start; gap: 10px; border: 1px solid var(--hl-accent); border-radius: 14px; background: var(--hl-accent-soft); font-size: 13px; line-height: 1.6; }

.layer[data-phone='true'] .reason { margin: 10px 16px 0; }

.reason > svg { flex: none; margin-top: 2px; color: var(--hl-accent); }

.reason > span { flex: 1; min-width: 0; display: flex; flex-direction: column; }

.reasonMeta { margin-left: 8px; font-size: 12px; color: var(--hl-muted); }

.mini { flex: none; margin: 10px 16px 0; padding: 8px; display: flex; align-items: center; gap: 10px; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel); }

.miniPair { flex: none; width: 102px; border: 0; }

.main { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 300px; grid-template-rows: minmax(0, 1fr); }

.layer[data-phone='true'] .main { grid-template-columns: minmax(0, 1fr); }

.content { min-height: 0; padding: 16px 22px 20px; display: flex; flex-direction: column; gap: 16px; }

.layer[data-phone='true'] .content { padding: 16px 16px 20px; gap: 14px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.content > * { flex: none; }

.stepTitle { margin: 0; font-size: 18px; font-weight: 700; }

.layer[data-phone='true'] .stepTitle { font-size: 19px; }

.error { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: var(--hl-accent); }

.aside { --hfe-card: var(--hl-panel); min-height: 0; padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; border-left: 1px solid var(--hl-line); background: var(--hl-panel2); }

.aside > * { flex: none; }

.aside > .grow { flex: 1; }

.notePreview { padding: 12px; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel); }

.quota { border: 1px solid var(--hl-line); }

.staffNote { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--hl-muted); }

.grow { flex: 1; }

.footer { flex: none; padding: 12px 22px 16px; display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--hl-line); }

.layer[data-phone='true'] .footer { padding: 10px 16px max(18px, env(safe-area-inset-bottom)); flex-direction: column; align-items: stretch; background: var(--hl-panel); }

.footRow { display: flex; gap: 8px; }

.back, .more, .next { height: 44px; display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 999px; font: inherit; font-size: 14px; white-space: nowrap; cursor: pointer; }

.back { padding: 0 18px 0 14px; border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); }

.more { padding: 0 18px; border: 1px solid var(--hl-accent); background: transparent; color: var(--hl-accent); font-weight: 700; }

.next { padding: 0 22px; border: 0; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font-weight: 700; }

.next:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: not-allowed; }

.more:disabled { opacity: 0.5; cursor: not-allowed; }

.layer[data-phone='true'] .more { height: 46px; }

.layer[data-phone='true'] .next { height: 52px; font-size: 15px; }

.wide { flex: 1; }

.backRound { flex: none; width: 52px; height: 52px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

:is(.round, .primary, .secondary, .step, .back, .more, .next, .backRound):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

/* デッキの窓など、札が狭いとき：プレビューを外して1列に（ステップの名前も短くする） */
@container (max-width: 780px) {
	.layer:not([data-phone='true']) { padding: 12px; }

	.layer:not([data-phone='true']) .main { grid-template-columns: minmax(0, 1fr) 220px; }
}

@container (max-width: 620px) {
	.layer:not([data-phone='true']) .main { grid-template-columns: minmax(0, 1fr); }

	.layer:not([data-phone='true']) .aside { display: none; }
}

:global([data-motion='false']) :is(.stepBar, .progressBar, .dialog) { transition: none; }

@media (prefers-reduced-motion: reduce) { .stepBar, .progressBar, .dialog { transition: none; } }
</style>
