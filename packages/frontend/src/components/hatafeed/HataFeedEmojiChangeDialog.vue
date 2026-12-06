<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 自分の絵文字の 画像の更新・取り下げの申請・申請の取り消し（キャンバス HataFeedEmojiPC の modal）。
手順は 入力 → 確認 → 受付（取り消しは確認なし）。送る API と引数は前の HataFeedEmojiChangeWizard（2026-11-25 に撤去）と同じ。
スマホはモックが無いので、同じ札を下に付けて出す。
-->
<template>
<Teleport v-if="to" :to="to">
	<div class="hatafeed-look-scope" :class="$style.layer" :data-phone="phone || undefined" @keydown.esc.stop="close">
		<div :class="$style.dim" aria-hidden="true" @click="close"></div>
		<section ref="dialog" role="dialog" aria-modal="true" :aria-labelledby="`${uid}-title`" class="hfl-drop" :class="$style.dialog" tabindex="-1" @keydown.tab="trap">
			<header :class="$style.header"><span :class="$style.mark"><HataFeedIcon :name="view.icon" :size="18" :stroke="1.9"/></span><h2 :id="`${uid}-title`">{{ view.title }}</h2><span v-if="kind !== 'cancel' && step < 3" :class="$style.stepText">{{ step }} / 2</span><button type="button" class="hfl-press" :class="$style.close" :aria-label="changeCopy.close" @click="close"><HataFeedIcon name="x" :size="18" :stroke="2"/></button></header>

			<div v-if="step === 3" :class="$style.done"><span :class="$style.doneMark"><HataFeedIcon name="check" :size="28" :stroke="3"/></span><b>{{ view.done }}</b><span v-if="kind !== 'cancel'">{{ changeCopy.waitReview }}</span><button type="button" class="hfl-press" :class="$style.primary" @click="close"><HataFeedIcon name="check" :size="16" :stroke="2.4"/>{{ changeCopy.close }}</button></div>

			<template v-else>
				<div class="hfl-scroll" :class="$style.body">
					<div :class="$style.notice" :data-warn="view.warn || undefined"><HataFeedIcon :name="view.warn ? 'alertCircle' : 'done'" :size="18" :stroke="2"/><span><span v-for="line in view.lines" :key="line">{{ line }}</span></span></div>
					<div v-if="kind === 'updateImage'" :class="$style.images">
						<HataFeedEmojiPair :url="currentImage" :alt="`:${name}:`" :height="84" :image="48" :radius="14"/>
						<HataFeedIcon name="arrowRight" :size="20" :stroke="2"/>
						<button v-if="file" type="button" class="hfl-press" :class="$style.newImage" :aria-label="changeCopy.chooseNewImageAgain" :disabled="step === 2" @click="pick"><HataFeedEmojiPair :url="file.url" :height="80" :image="48" :radius="14" strong/></button>
						<button v-else type="button" class="hfl-press" :class="$style.pick" :aria-label="changeCopy.chooseNewImage" @click="pick"><HataFeedIcon name="upload" :size="26" :stroke="2"/></button>
					</div>
					<template v-if="step === 1">
						<label :class="$style.field"><span>{{ changeCopy.reason }}<span v-if="kind !== 'cancel'" :class="$style.required" :aria-label="changeCopy.required"> *</span></span><textarea v-model="reason" rows="3" maxlength="1024"></textarea></label>
						<label v-if="kind === 'updateImage'" :class="$style.field"><span>{{ changeCopy.licenseLabel }}<span :class="$style.required" :aria-label="changeCopy.required"> *</span></span><input v-model="license" type="text" maxlength="1024"></label>
						<label v-if="kind !== 'cancel'" :class="$style.check"><input v-model="acknowledged" type="checkbox">{{ view.ack }}</label>
						<template v-if="kind === 'updateImage'">
							<div v-if="termsError" role="alert" :class="$style.terms"><span>{{ changeCopy.termsLoadFailed }}</span><button type="button" class="hfl-press" :class="$style.termsOpen" @click="loadTerms"><HataFeedIcon name="refresh" :size="15" :stroke="2"/>{{ changeCopy.reload }}</button></div>
							<div v-else-if="termsUrl" :class="$style.terms"><a :href="termsUrl" target="_blank" rel="noopener noreferrer" class="hfl-press" :class="$style.termsOpen" @click="termsOpened = true"><HataFeedIcon name="external" :size="15" :stroke="2"/>{{ changeCopy.openTermsUse }}</a><label :class="$style.check" :data-locked="!termsOpened || undefined"><input v-model="termsAccepted" type="checkbox" :disabled="!termsOpened">{{ changeCopy.agreeTerms }}</label></div>
						</template>
					</template>
					<dl v-else :class="$style.summary"><dt>{{ changeCopy.target }}</dt><dd>:{{ name }}:</dd><dt>{{ changeCopy.reason }}</dt><dd>{{ reason.trim() || changeCopy.none }}</dd><template v-if="kind === 'updateImage'"><dt>{{ changeCopy.source }}</dt><dd>{{ license.trim() }}</dd></template></dl>
					<p v-if="error" role="alert" :class="$style.error">{{ error }}</p>
				</div>
				<footer :class="$style.footer"><button type="button" class="hfl-press" :class="$style.back" :disabled="busy" @click="back">{{ step === 2 ? changeCopy.back : changeCopy.cancel }}</button><span :class="$style.grow"></span><button type="button" class="hfl-press" :class="$style.primary" :disabled="(step === 1 && !valid) || busy" @click="next">{{ kind === 'cancel' ? changeCopy.cancelIt : step === 1 ? changeCopy.toConfirm : changeCopy.submit }}</button></footer>
			</template>
		</section>
	</div>
</Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type * as Misskey from 'cherrypick-js';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { emojiChangeError } from '@/utility/hatafeed.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const changeCopy = i18n.ts._hata._hatafeed._emojiChange;

type Kind = 'updateImage' | 'withdraw' | 'cancel';

const VIEWS: Record<Kind, { title: string; icon: HataFeedIconName; lines: string[]; warn: boolean; ack: string; done: string }> = {
	updateImage: { title: changeCopy.updateImage, icon: 'photo', lines: [changeCopy.keepsMeta, changeCopy.noQuota], warn: false, ack: changeCopy.ackUpdate, done: changeCopy.doneUpdate },
	withdraw: { title: changeCopy.requestWithdrawal, icon: 'trash', lines: [changeCopy.withdrawDeleted, changeCopy.withdrawPast, changeCopy.withdrawNoQuota], warn: true, ack: changeCopy.ackWithdraw, done: changeCopy.doneWithdraw },
	cancel: { title: changeCopy.cancelRequest, icon: 'xCircle', lines: [changeCopy.cancelRecord, changeCopy.cancelNoQuota], warn: true, ack: '', done: changeCopy.doneCancel },
};

const props = withDefaults(defineProps<{ request: HataFeedEmojiRequest; kind: Kind; phone?: boolean; to: HTMLElement | null }>(), { phone: false });
const emit = defineEmits<{ close: []; done: [] }>();

const uid = useId();
const { selectDriveFiles } = useHataGoesPickers();
const termsCopy = i18n.ts._hata._hatafeed._emojiTerms;
const dialog = ref<HTMLElement>();
const step = ref<1 | 2 | 3>(1);
const reason = ref('');
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いているあいだ変わらない（開き直すと作り直す）
const license = ref(props.request.currentEmoji?.license ?? props.request.license ?? '');
const file = ref<Misskey.entities.DriveFile | null>(null);
const acknowledged = ref(false);
const busy = ref(false);
const error = ref('');
const termsUrl = ref<string | null>(null);
const termsLoaded = ref(false);
const termsError = ref(false);
const termsOpened = ref(false);
const termsAccepted = ref(false);

const view = computed(() => VIEWS[props.kind]);
const name = computed(() => props.request.currentEmoji?.name ?? props.request.name);
const currentImage = computed(() => props.request.currentEmoji?.imageUrl ?? props.request.imageUrl);
const termsOk = computed(() => termsLoaded.value && (termsUrl.value == null || (termsOpened.value && termsAccepted.value)));
const valid = computed(() => props.kind === 'cancel' || (reason.value.trim() !== '' && acknowledged.value && (props.kind !== 'updateImage' || (file.value != null && license.value.trim() !== '' && termsOk.value))));

async function loadTerms(): Promise<void> {
	if (props.kind !== 'updateImage') return;
	termsLoaded.value = false;
	termsError.value = false;
	termsOpened.value = false;
	termsAccepted.value = false;
	try {
		termsUrl.value = (await misskeyApi('hata/feedback/emoji-quota', {})).termsUrl ?? null;
		termsLoaded.value = true;
	} catch {
		termsError.value = true;
	}
}

async function pick(): Promise<void> {
	const [chosen] = await selectDriveFiles({ multiple: false }).catch(() => []);
	if (!chosen) return;
	if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(chosen.type) || chosen.size > 5 * 1024 * 1024) {
		error.value = i18n.ts._hata._hatafeed._emojiChangeWizard.invalidImage;
		return;
	}
	file.value = chosen;
	acknowledged.value = false;
	error.value = '';
}

function close(): void { if (!busy.value) emit('close'); }

/** 札の中だけでフォーカスを回す */
function trap(event: KeyboardEvent): void {
	const items = [...(dialog.value?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled)') ?? [])];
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

function back(): void {
	if (step.value === 2) step.value = 1;
	else close();
}

async function next(): Promise<void> {
	if (busy.value || !valid.value) return;
	if (props.kind !== 'cancel' && step.value === 1) { step.value = 2; return; }
	busy.value = true;
	error.value = '';
	try {
		if (props.kind === 'cancel') await misskeyApi('hata/feedback/emoji-requests/cancel', { requestId: props.request.id, reason: reason.value.trim() || null });
		else await misskeyApi('hata/feedback/emoji-change-requests/create', { originalRequestId: props.request.id, kind: props.kind, reason: reason.value.trim(), ...(props.kind === 'updateImage' ? { fileId: file.value!.id, license: license.value.trim(), termsAccepted: termsUrl.value != null && termsAccepted.value, termsUrl: termsUrl.value } : {}) });
		step.value = 3;
		emit('done');
	} catch (failure) {
		if ((failure as { code?: string } | null)?.code === 'EMOJI_REQUEST_TERMS_REQUIRED') {
			step.value = 1;
			await loadTerms();
			error.value = termsCopy.changed;
		} else {
			error.value = emojiChangeError(failure);
		}
	} finally {
		busy.value = false;
	}
}

let returnFocus: HTMLElement | null = null;
onMounted(() => {
	returnFocus = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
	void loadTerms();
	dialog.value?.focus({ preventScroll: true });
});
onBeforeUnmount(() => { returnFocus?.focus({ preventScroll: true }); });
</script>

<style module>
.layer { position: absolute; inset: 0; z-index: 50; box-sizing: border-box; padding: 24px; display: flex; align-items: center; justify-content: center; pointer-events: auto; color: var(--hl-text); font-size: 14px; line-height: 1.5; word-break: auto-phrase; line-break: strict; }

.layer[data-phone='true'] { padding: 0; align-items: flex-end; font-size: 15px; }

.dim { position: absolute; inset: 0; background: rgb(0 0 0 / 50%); }

.dialog { position: relative; box-sizing: border-box; width: 100%; max-width: 600px; max-height: 100%; display: flex; flex-direction: column; overflow: hidden; outline: none; border: 1px solid var(--hl-line2); border-radius: 24px; background: var(--hl-panel); box-shadow: 0 30px 80px rgb(0 0 0 / 40%); }

.layer[data-phone='true'] > .dialog { max-width: none; max-height: 92%; padding-bottom: env(safe-area-inset-bottom); border: 0; border-radius: 26px 26px 0 0; }

.header { flex: none; padding: 14px 14px 12px 20px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid var(--hl-line); }

.header > h2 { flex: 1; min-width: 0; margin: 0; font-size: 17px; font-weight: 700; }

.mark { flex: none; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.stepText { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 13px; color: var(--hl-muted); }

.close { flex: none; width: 38px; height: 38px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

.done { padding: 32px 24px; display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; font-size: 13px; color: var(--hl-muted); }

.done > b { font-size: 18px; color: var(--hl-text); }

.doneMark { width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); }

.body { flex: 1; min-height: 0; padding: 16px 20px; display: flex; flex-direction: column; gap: 14px; }

.body > * { flex: none; }

.notice { padding: 12px 14px; display: flex; gap: 10px; border: 1px solid transparent; border-radius: 14px; background: var(--hl-panel2); color: var(--hl-sub); font-size: 13px; line-height: 1.7; }

.notice[data-warn='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-text); }

.notice > svg { flex: none; margin-top: 2px; color: var(--hl-accent); }

.notice > span > span { display: block; }

.images { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 10px; }

.images > svg { color: var(--hl-muted); }

.newImage { min-width: 0; padding: 0; border: 0; border-radius: 14px; background: transparent; cursor: pointer; }

.newImage:disabled { cursor: default; }

.pick { height: 84px; padding: 0; display: flex; align-items: center; justify-content: center; border: 2px dashed var(--hl-line2); border-radius: 14px; background: transparent; color: var(--hl-accent); cursor: pointer; }

.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 700; }

.field > :is(textarea, input) { box-sizing: border-box; width: 100%; border: 1px solid var(--hl-line2); border-radius: 12px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 400; }

.layer[data-phone='true'] .field > :is(textarea, input) { font-size: 15px; }

.field > textarea { padding: 10px 12px; line-height: 1.6; resize: none; }

.field > input { height: 42px; padding: 0 12px; }

.field > :is(textarea, input):focus { border-color: var(--hl-accent); }

.required { color: var(--hl-accent); }

.check { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }

.check[data-locked='true'] { color: var(--hl-muted); cursor: default; }

.check > input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--hl-accent); }

.layer[data-phone='true'] .check > input { width: 22px; height: 22px; }

.terms { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 13px; }

.termsOpen { height: 38px; padding: 0 14px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 700; text-decoration: none; cursor: pointer; }

.summary { margin: 0; padding: 12px 14px; display: grid; grid-template-columns: 80px minmax(0, 1fr); gap: 8px 10px; border: 1px solid var(--hl-line); border-radius: 14px; font-size: 13px; }

.summary > dt { color: var(--hl-muted); }

.summary > dd { margin: 0; overflow-wrap: anywhere; }

.error { margin: 0; font-size: 13px; font-weight: 700; color: var(--hl-accent); }

.footer { flex: none; padding: 12px 20px 16px; display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--hl-line); }

.grow { flex: 1; }

.back, .primary { height: 44px; padding: 0 22px; display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 999px; font: inherit; font-size: 14px; cursor: pointer; }

.back { padding: 0 18px; border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); }

.primary { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-weight: 700; }

.primary:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: not-allowed; }

.back:disabled { opacity: 0.6; cursor: default; }

.done > .primary { margin-top: 6px; }

:is(.close, .newImage, .pick, .check > input, .termsOpen, .back, .primary):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
