<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
下の入力バー（設計 6.4。モック ui/people.js 32〜118 行の入力バー・278〜330 行の annSlot・openNote・setOnFire と、
index.html の #people・.chat・.chat-box・.chat-hide・.chat-show・.chat-ann・.composer の写し）。人の層（#v-people）に置く。
- 中身は本物の投稿欄（MkPostForm。fixed・自分ではフォーカスしない）。暗い既定のテーマの値とガラスの層（glass/index.ts）で描く。
  本物の部品の入れ物の印（.v-real）を付け、UI V の部品の土台（glass/v-base.scss）を当てない（字の大きさ・行の高さ・絵はアプリの決まりのまま）。
- 書きかけも返信の相手もない間は 1 行（.collapsed）。本文の欄だけを残し、横に ↑ を出す（書きかけがあるときだけ押せ、押すと広げて本物の送るボタンを押す）。
  触れると collapsed が外れ、ガラスの高さを中身に合わせて伸ばす。本文の欄も書いた字の高さに合わせて伸び縮みする（post-text-fit.ts）。フォーカスが外へ出て、書きかけも返信の相手もなければ 1 行に戻る（Esc も）。
  本物の投稿欄が開いたポップアップ（UI V の外の共通の層）へフォーカスが移ったときは、書いている途中なので戻さない。
- 隠すボタン（∨）で景色だけにし、出すボタン（∧）を小さく残す。押した側から押された側へフォーカスを移す。
- 焚き火のページにいる度合い（景色のコマの onFire に、お知らせのダイアログの薄暗さの分を掛けたもの）が濃さ。0.6 以下で押せなくし、0.5 未満で出すボタンも隠す。
- 上の段の口（ann。Task 21 のお知らせの帯）：annWanted で、中身があり、書いていない間だけ出す（with-ann と --ann-h。ガラスが段の分だけ伸びる）。
- 連合なしの確認は、本物のダイアログでなく投稿欄の中の小さなガラスの板（VLocalOnlyConfirm.vue）で聞く。「今後表示しない」は本物の設定に書く。
- 送ったら、送った投稿（本物の投稿欄の posted に載った投稿）と返信の相手を posted で知らせ、1 行に戻る。カプセルと知らせは virtual.vue（data/composer.ts）。
  知らせを 1 つにするため、本物の投稿欄の標準の知らせ（返信しました・引用しました）は止める（suppressPostedToast）。
- 書きかけは本物の投稿欄の下書き（相手ごと）。ほかのページの浮かぶ投稿欄（VPostForm）も同じ下書きを使うので、そちらを閉じたら
  reloadDraft で本物の投稿欄を作り直して読み直す（本物の投稿欄は作ったときにだけ下書きを読む）。
- 本物の投稿欄が送っている途中（本物の口 busy：添付の上げ・送りの待ち・送信・送れた印）は、相手が変わっても読み直しを頼まれても作り直さず、
  送り終わってから作り直す（作り直すと本物の投稿欄が送りの待ちを取り消し、投稿が黙って消える）。
- 浮かぶ投稿欄が同じ下書きの相手の投稿欄を出している間（送っている途中で見えないまま残る間も。draftHeld）は、作り直すときに下書きを戻さない
  （送っている途中の字を入力バーから 2 回送れないように）。浮かぶ投稿欄を開いたときも同じ相手なら作り直して、下書きの古い写しを捨てる（data/composer.ts）。
起動の間は virtual.vue の規則で隠し、扉の間は inert にする。
-->

<template>
<div id="v-people" ref="layerEl" :class="c('layer', offFire && 'off-fire')">
	<div ref="chatEl" :class="c('chat', !expanded && 'collapsed', annShown && 'with-ann', barHidden && 'bar-hidden', inactive && 'inactive', tourAvailable && 'has-tour')" data-swipe-ignore :inert="barHidden || inactive">
		<div v-if="tourAvailable && tourTip && !barHidden && !inactive" :class="c('tour-tip', 'glass')">
			<span id="v-tour-tip" role="status">{{ T.hataria.tourTip }}</span>
			<button type="button" :class="c('glass-btn', 'icon-btn', 'small')" :aria-label="T.swipeTip.close" @click="closeTip"><i class="ti ti-x" aria-hidden="true"></i></button>
		</div>
		<div ref="boxEl" :class="c('chat-box', 'glass')" :style="{ '--v-post-frame': postFormRef?.visibilityBorderStyle?.boxShadow }">
			<div ref="annEl" :class="c('chat-ann')" :inert="!annShown"><slot name="ann"></slot></div>
			<div ref="paneEl" :class="c('chat-pane', 'note')" @focusin="setExpanded(true)" @focusout="onFocusout" @pointerdown="onPanePointerdown" @input="onInput">
				<div ref="composerEl" :class="c('composer', 'compact', confirm.shown.value && 'confirming')">
					<VLocalOnlyConfirm v-if="confirm.shown.value" @choose="choice => confirm.choose(choice, () => composerEl)"/>
					<MkPostForm
						ref="postFormRef"
						:key="formKey"
						:class="[$style.form, glassSkinClass, realContentClass]"
						:style="formVars"
						:inert="confirm.shown.value"
						:reply="shown.reply"
						:renote="shown.renote"
						:fixed="true"
						:autofocus="false"
						:confirmLocalOnly="confirm.ask"
						:suppressPostedToast="true"
						:restoreDraft="formRestore"
						@posted="onFormPosted"
						@esc="onEsc"
					/>
					<div :class="c('pf-foot')">
						<button type="button" tabindex="-1" :class="c('glass-btn', 'icon-btn', 'send-btn')" :disabled="!textFilled" :aria-label="T.postForm.send" :title="T.postForm.send" @mousedown.prevent @click="sendFromLine"><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
					</div>
				</div>
			</div>
			<button v-if="tourAvailable" ref="tourEl" type="button" :class="c('glass-btn', 'icon-btn', 'chat-tour')" :aria-label="T.hataria.viewCity" :aria-describedby="tourTip ? 'v-tour-tip' : undefined" :title="T.hataria.viewCity" @click="emit('tour')"><i class="ti ti-binoculars" aria-hidden="true"></i></button>
			<button ref="hideEl" type="button" :class="c('glass-btn', 'icon-btn', 'chat-hide')" :aria-label="T.inputBar.hide" :title="T.inputBar.hide" @click="setBarHidden(true)"><i class="ti ti-chevron-down" aria-hidden="true"></i></button>
		</div>
	</div>
	<button ref="showEl" type="button" :class="c('glass-btn', 'icon-btn', 'chat-show', barHidden && 'on')" :aria-label="T.inputBar.show" :title="T.inputBar.show" @click="setBarHidden(false)"><i class="ti ti-chevron-up" aria-hidden="true"></i></button>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, onUpdated, readonly, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { V_WORLD } from '../inject.js';
import { darkBaseVars, glassSkinClass, realContentClass } from '../glass/index.js';
import VLocalOnlyConfirm from './VLocalOnlyConfirm.vue';
import { useLocalOnlyConfirm } from './local-only-confirm.js';
import type * as Misskey from 'cherrypick-js';
import { fitPostText } from './post-text-fit.js';
import { draftTargetOf } from '../data/composer.js';
import type { VPosted } from '../data/composer.js';
import MkPostForm from '@/components/MkPostForm.vue';
import { i18n } from '@/i18n.js';

type Note = Misskey.entities.Note;

const props = withDefaults(defineProps<{
	/** 上の段（ann の口）を出したいか。中身があり、書いていない間だけ出す */
	annWanted?: boolean;
	hataria?: boolean;
	tourTip?: boolean;
	/** ほかのページの浮かぶ投稿欄が、この下書きの相手の投稿欄を出しているか（そうなら、作り直すときに下書きを戻さない） */
	draftHeld?: (t: { reply: Note | null; renote: Note | null }) => boolean;
}>(), {
	annWanted: false,
	hataria: false,
	tourTip: false,
});

const emit = defineEmits<{
	(ev: 'posted', p: VPosted): void;
	(ev: 'tour'): void;
	(ev: 'closeTip'): void;
}>();

defineSlots<{
	/** 上の段に差し込むもの（Task 21 のお知らせの帯） */
	ann?(): unknown;
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に（false などは飛ばす） */
const c = (...names: Array<string | false | null | undefined>) => names.flatMap(n => (!n ? [] : css[n] ? [css[n], n] : [n]));

const T = computed(() => i18n.ts._hata._uiV);
const world = inject(V_WORLD, null);
const formVars = { ...darkBaseVars(), boxShadow: 'none' };
const confirm = useLocalOnlyConfirm();

const layerEl = useTemplateRef<HTMLElement>('layerEl');
const chatEl = useTemplateRef<HTMLElement>('chatEl');
const boxEl = useTemplateRef<HTMLElement>('boxEl');
const annEl = useTemplateRef<HTMLElement>('annEl');
const paneEl = useTemplateRef<HTMLElement>('paneEl');
const composerEl = useTemplateRef<HTMLElement>('composerEl');
const hideEl = useTemplateRef<HTMLButtonElement>('hideEl');
const tourEl = useTemplateRef<HTMLButtonElement>('tourEl');
const showEl = useTemplateRef<HTMLButtonElement>('showEl');

const expanded = ref(false);
// 本文を編集中のヘッダーと送信ボタンの位置を保つ。双眼鏡は入力欄を開く領域の外に置く。
const tourAvailable = computed(() => props.hataria && !expanded.value);
const barHidden = ref(false);
const inactive = ref(false);
const offFire = ref(false);
const annShown = ref(false);
/** いま出している上の段の高さ（px。出していなければ 0）。人の一覧の下の端を合わせるのに使う（Task 21） */
const annHeight = ref(0);
/** 本文の欄に書きかけがあるか（1 行のときの ↑ を押せるか） */
const textFilled = ref(false);
/** 書こうとしている返信・引用の相手（変わったら本物の投稿欄を作り直す。相手ごとの下書きは本物の投稿欄が戻す） */
const target = shallowRef<{ reply: Note | null; renote: Note | null }>({ reply: null, renote: null });
/**
 * 本物の投稿欄に渡している相手（syncForm が target から写す）。本物の投稿欄が送っている途中（busy）は作り直さないので、
 * その間は target と食い違うことがある（送り終わってから写す）
 */
const shown = shallowRef<{ reply: Note | null; renote: Note | null }>(target.value);
/** 本物の投稿欄に、作ったときに下書きを戻させるか（作り直すときに決める。浮かぶ投稿欄が同じ相手を出している間は戻させない） */
const formRestore = ref(true);
/** 下書きを読み直した回数（変わると本物の投稿欄を作り直す） */
const reloads = ref(0);
const formKey = computed(() => `${draftTargetOf(shown.value)}#${reloads.value}`);
const postFormRef = useTemplateRef<InstanceType<typeof MkPostForm>>('postFormRef');
/** 本物の投稿欄が送っている途中か（本物の口 busy：添付の上げ・送りの待ち・送信・送れた印。この間に作り直すと、送りの待ちが取り消される） */
const formBusy = () => postFormRef.value?.busy === true;
/** 送っている途中の作り直しを待つ間合い（watch で追わず、タイマーで見直す。添付を上げ終えてから送りの待ちに入るまでのような、同じ処理の続きの一瞬を拾わない） */
const BUSY_RETRY_MS = 100;
/** 読み直しを頼まれているか（送り終わるのを待っている間も覚えておく） */
let reloadWanted = false;
let syncWaiting = false;
/** 返信・引用の相手があるか（あれば、フォーカスが外へ出ても 1 行に戻らない） */
const replying = computed(() => target.value.reply != null || target.value.renote != null);

const timers = new Set<number>();

function later(fn: () => void, ms: number) {
	const id = window.setTimeout(() => {
		timers.delete(id);
		fn();
	}, ms);
	timers.add(id);
}

const textEl = () => composerEl.value?.querySelector<HTMLTextAreaElement>('textarea[data-cy-post-form-text]') ?? null;
const hasText = () => !!textEl()?.value.trim();

function syncText() {
	textFilled.value = hasText();
}

function focusText() {
	textEl()?.focus({ preventScroll: true });
}

/**
 * ガラスの高さを、いま出している中身（上の段＋入力欄）に合わせる（なめらかに伸び縮みする）。
 * typing は書いている間の行の増減：中身は下の端にそろうので、ゆっくり伸ばすと頭の段が欠けて見える。すぐ合わせる
 */
function fit(typing = false) {
	const chat = chatEl.value, box = boxEl.value, pane = paneEl.value, ann = annEl.value;
	if (!chat || !box || !pane || !ann) return;
	const text = textEl();
	// 1 行のときの高さは CSS で決める
	if (expanded.value && text) fitPostText(text, pane);
	box.style.transitionDuration = typing ? '0s' : '';
	const annH = annShown.value ? ann.offsetHeight : 0;
	chat.style.setProperty('--ann-h', `${annH}px`);
	box.style.height = `${pane.offsetHeight + annH}px`;
	annHeight.value = annH;
}

const fitLater = () => { nextTick(() => fit()); };
/** 窓・見えている高さが変わったとき */
const refit = () => fit();

/** 打った（変換の途中も）。変換の途中の字は本物の投稿欄の text にまだ載らないので、ここでも合わせる */
function onInput() {
	syncText();
	if (expanded.value) fit(true);
}

/** 上の段は、出したいときで、中身があり、書いていない（1 行の）間だけ出す */
function syncAnn() {
	const on = props.annWanted && !expanded.value && (annEl.value?.childElementCount ?? 0) > 0;
	if (on === annShown.value) return;
	annShown.value = on;
	fitLater();
}

function focusTour() {
	tourEl.value?.focus({ preventScroll: true });
}

function closeTip() {
	emit('closeTip');
	focusTour();
}

function setExpanded(on: boolean) {
	if (expanded.value === on) return;
	expanded.value = on;
	// 1 行に戻るときは、開いている確認をやめる（フォーカスは動かさない）
	if (!on) confirm.answer(null);
	syncText();
	syncAnn();
	fitLater();
}

/** 書きかけも返信の相手もなく、フォーカスが外にあれば 1 行に戻す */
function collapseIfIdle() {
	const pane = paneEl.value;
	if (!pane) return;
	const a = window.document.activeElement;
	if (a && pane.contains(a)) return;
	if (hasText() || replying.value) return;
	// 本物の投稿欄が開いたポップアップ（公開範囲・絵文字など。UI V の外の共通の層）へ移ったときは、書いている途中なので戻さない
	const root = layerEl.value?.parentElement;
	if (a && a !== window.document.body && root && !root.contains(a)) return;
	setExpanded(false);
}

function onFocusout() {
	later(collapseIfIdle, 0);
}

/** 1 行のときは、欄のどこを押しても書きはじめられる（ボタンの上は除く） */
function onPanePointerdown(ev: PointerEvent) {
	if (expanded.value) return;
	if (ev.target instanceof Element && ev.target.closest('button')) return;
	later(focusText, 0);
}

/** 本物の投稿欄の Esc：フォーカスを外し、書きかけも返信の相手もなければ 1 行に戻す */
function onEsc() {
	const a = window.document.activeElement;
	if (a instanceof HTMLElement && paneEl.value?.contains(a)) a.blur();
	collapseIfIdle();
}

/** 1 行のときの ↑：広げて、本物の送るボタンを押す */
function sendFromLine() {
	if (!hasText()) return;
	setExpanded(true);
	nextTick(() => composerEl.value?.querySelector<HTMLElement>('[data-cy-open-post-form-submit]')?.click());
}

function setBarHidden(on: boolean) {
	barHidden.value = on;
	// 押せるようになって（inert が外れて）から移す
	nextTick(() => (on ? showEl.value : hideEl.value)?.focus({ preventScroll: true }));
}

/**
 * 本物の投稿欄を、書こうとしている相手（target）と読み直しの頼み（reloadWanted）に合わせる（相手が変われば作り直す）。
 * 本物の投稿欄が送っている途中なら作り直さず、送り終わる（送れる・失敗する・送りの待ちが取り消される）まで待ってから合わせる
 */
function syncForm() {
	const rebuild = reloadWanted || draftTargetOf(shown.value) !== draftTargetOf(target.value);
	if (!rebuild) {
		shown.value = target.value;
		return;
	}
	if (formBusy()) {
		if (!syncWaiting) {
			syncWaiting = true;
			later(() => {
				syncWaiting = false;
				syncForm();
			}, BUSY_RETRY_MS);
		}
		return;
	}
	// 書いている途中（フォーカスが本物の投稿欄の中）なら、作り直したあとも本文へ戻す
	const hadFocus = composerEl.value?.contains(window.document.activeElement) === true;
	// 開いていた連合なしの確認はやめたことにする（板は作り直す本物の投稿欄のもの）
	confirm.answer(null);
	if (reloadWanted) reloads.value++;
	reloadWanted = false;
	shown.value = target.value;
	// 浮かぶ投稿欄が同じ下書きの相手を出している（送っている途中のものも）なら戻させない（戻すと同じ字を 2 回送れる。外れたら読み直す）
	formRestore.value = props.draftHeld?.(target.value) !== true;
	// 本物の投稿欄は、下書きを次の間合いで戻す（戻った書きかけで ↑ を押せるように）
	later(syncText, 0);
	if (hadFocus) later(focusText, 60);
}

/** 本物の投稿欄が送った。作った投稿が載る（下書きの保存・予約・外のアカウントの送りでは載らない） */
function onFormPosted(createdNote?: Note | null) {
	const note = createdNote ?? null;
	// 返信の相手は、送った本物の投稿欄に渡していた相手
	const reply = shown.value.reply;
	// 送りの待ちの間にほかの相手で開き直していたら（openNote）、そちらで書きはじめる（相手を外さず、1 行にも戻さない）
	const movedOn = draftTargetOf(target.value) !== draftTargetOf(shown.value);
	if (!movedOn) {
		if (replying.value) target.value = { reply: null, renote: null };
		const a = window.document.activeElement;
		if (a instanceof HTMLElement && paneEl.value?.contains(a)) a.blur();
		setExpanded(false);
	}
	// 本物の投稿欄はまだ送れた後片付けの途中（busy）。作り直しは送り終わってから
	syncForm();
	emit('posted', { note, reply });
}

/** 入力バーを広げて書きはじめる（openComposer の焚き火のページの分）。隠していたら出す */
function openNote(o: { reply?: Note | null; renote?: Note | null } = {}) {
	if (barHidden.value) setBarHidden(false);
	const reply = o.reply ?? null;
	const renote = o.renote ?? null;
	if (target.value.reply?.id !== reply?.id || target.value.renote?.id !== renote?.id) {
		target.value = { reply, renote };
		syncForm();
	}
	setExpanded(true);
	later(focusText, 60);
}

/**
 * ほかの本物の投稿欄（ほかのページの浮かぶ投稿欄）が、t の相手の下書きを書き換えたあとに呼ぶ。今の相手と同じなら、本物の投稿欄を作り直して下書きを読み直す
 * （本物の投稿欄は作ったときにだけ下書きを読む。そのままだと古い字が残り、次に打つとほかで書いた下書きを上書きしてしまう）。
 * 入力バーの本物の投稿欄が送っている途中なら、送り終わってから読み直す
 */
function reloadDraft(t: { reply?: Note | null; renote?: Note | null }) {
	if (draftTargetOf(t) !== draftTargetOf(target.value)) return;
	reloadWanted = true;
	syncForm();
}

/** 焚き火のページにいる度合い（0〜1）。ほかのページでは入力バーを薄くして隠す */
let lastOnFire = -1;

function setOnFire(k: number) {
	if (k === lastOnFire) return;
	lastOnFire = k;
	if (chatEl.value) chatEl.value.style.opacity = String(k);
	// 見えていない入力バーに Tab で入らないように
	inactive.value = k <= 0.6;
	offFire.value = k < 0.5;
}

watch(() => props.annWanted, syncAnn);
// 打つ以外で本文が変わったとき（絵文字の差し込み・下書き・送ったあとの空）
watch(() => postFormRef.value?.text, () => {
	syncText();
	if (expanded.value) fit(true);
}, { flush: 'post' });
onUpdated(syncAnn);

const offs: Array<() => void> = [];
let resizeObserver: ResizeObserver | null = null;
let annObserver: MutationObserver | null = null;

onMounted(() => {
	if (world) {
		// お知らせのダイアログを開いている間は、景色の薄暗さの分だけ焚き火から離れたことにする（モック main.js の setOnFire(onFire * (1 - dim))）
		offs.push(world.events.on('frame', f => setOnFire(f.onFire * (1 - f.dim))));
	}
	window.addEventListener('resize', refit);
	// 画面のキーボードが出た・しまった
	window.visualViewport?.addEventListener('resize', refit);
	offs.push(() => {
		window.removeEventListener('resize', refit);
		window.visualViewport?.removeEventListener('resize', refit);
	});
	// 中身の高さが変わったら（注意書き・添付・相手の投稿・上の段の帯）、ガラスの高さを合わせ直す
	if (typeof ResizeObserver !== 'undefined') {
		resizeObserver = new ResizeObserver(() => fit());
		if (paneEl.value) resizeObserver.observe(paneEl.value);
		// 欄が画面いっぱいまで伸びていると欄の高さは変わらないので、中身も見る（添付が増えたら本文の欄を縮める）
		if (composerEl.value) resizeObserver.observe(composerEl.value);
		if (annEl.value) resizeObserver.observe(annEl.value);
	}
	// 上の段の中身が入った・なくなった（帯の部品が自分で描き変えたときも）
	if (typeof MutationObserver !== 'undefined' && annEl.value) {
		annObserver = new MutationObserver(() => syncAnn());
		annObserver.observe(annEl.value, { childList: true });
	}
	syncAnn();
	fit();
	window.requestAnimationFrame(refit);
	// 本物の投稿欄は、下書きを次の間合いで戻す（戻った書きかけで ↑ を押せるように）
	later(syncText, 0);
});

onBeforeUnmount(() => {
	for (const off of offs.splice(0)) off();
	resizeObserver?.disconnect();
	annObserver?.disconnect();
	for (const id of timers) window.clearTimeout(id);
	timers.clear();
	confirm.answer(null);
});

defineExpose({
	openNote,
	focusTour,
	reloadDraft,
	/** 入力バーの本物の投稿欄が、t の下書きの相手で送っている途中か（浮かぶ投稿欄が下書きを戻さないように） */
	busyOn: (t: { reply?: Note | null; renote?: Note | null }) => formBusy() && draftTargetOf(shown.value) === draftTargetOf(t),
	/** 入力バーのノートが広がっているか */
	expanded: readonly(expanded),
	/** 入力バーを出しているか（隠すボタンで隠していないか） */
	barVisible: computed(() => !barHidden.value),
	annHeight: readonly(annHeight),
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 人の層（モック 52・53・94 行の #people.layer） */
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 12; }
.layer > * { pointer-events: auto; }

.glass { @include g.glass($post-form: true); }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* 下の入力バー（モック 96・695 行）。ガラスの外側は押せず、ガラスの中だけ押せる（1067〜1069 行） */
.chat { position: absolute; left: 50%; bottom: calc(max(14px, env(safe-area-inset-bottom)) + 30px); transform: translateX(-50%); width: min(560px, calc(100vw - 32px)); display: grid; gap: 6px; transition: opacity .35s ease; }
.layer > .chat { pointer-events: none; }
.chat-box { pointer-events: auto; }
.chat.inactive .chat-box { pointer-events: none; }

/* 中身の高さに合わせて、ガラスの高さがなめらかに変わる（1070〜1072・1074 行） */
.chat-box { position: relative; overflow: hidden; height: 48px; border-radius: 22px; transition: height .5s cubic-bezier(.2,.8,.2,1), border-radius .5s ease, opacity .45s ease, transform .5s cubic-bezier(.2,.8,.2,1); }
.chat-pane { position: absolute; left: 0; right: 0; bottom: 0; padding: 12px 12px 10px; }
.chat.collapsed .chat-box { border-radius: 26px; }
/* 広げた本物の投稿欄が画面より高くなったときは、欄の中で送る（右上・左上のまわりに届かない） */
.chat:not(.collapsed) .chat-pane { max-height: calc(100dvh - max(14px, env(safe-area-inset-bottom)) - 30px - max(16px, env(safe-area-inset-top)) - 64px); overflow-y: auto; overscroll-behavior: contain; }

/* 中身の並び（1101・1102・1111・1112 行） */
.composer { display: grid; gap: 10px; }
.composer.compact { gap: 8px; }
.composer > :not(:global(.pf-confirm)) { transition: opacity .25s ease, filter .25s ease; }
.composer.confirming > :not(:global(.pf-confirm)) { opacity: .3; filter: saturate(.5); }

/* 本物の投稿欄。人が書く欄はアプリの字でなく人の字で、選べるようにする（モック 48・712 行） */
.form :is(input, textarea) { font-family: var(--font-content); -webkit-user-select: text; user-select: text; }
/* 高さは書いた字に合わせて決める（post-text-fit.ts）。最低は 1 行分で、2 行目から伸びる */
.form textarea[data-cy-post-form-text] { min-height: 24px; resize: none; }

/* 1 行のとき（1075〜1079 行）：本文の欄だけを残し、横に ↑。本物の投稿欄が送ったあとに書く高さ（style の 140px）より 1 行の高さを優先する */
.chat.collapsed .chat-pane { padding: 6px 48px 6px 6px; }
.chat.collapsed .composer { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px; }
.chat.collapsed .form > :not(:has(> textarea[data-cy-post-form-text])) { display: none; }
.chat.collapsed .form > :has(> textarea[data-cy-post-form-text]) { padding: 0; }
.chat.collapsed .form > :has(> textarea[data-cy-post-form-text]) > :not(textarea) { display: none; }
.chat.collapsed .composer.compact .form textarea[data-cy-post-form-text] {
	height: 36px !important; min-height: 0; padding: 7px 14px; font-size: 14px; line-height: 22px;
	overflow: hidden; resize: none; background: transparent; border-color: transparent; cursor: text;
	// 公開範囲を先頭に残し、狭い画面でも次の行の上端が見えないようにする。
	white-space: nowrap; text-overflow: ellipsis;
	&::placeholder { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	@media (max-width: 440px) {
		padding-inline: 9px 4px;
		&::placeholder { font-size: 13px; }
	}
}
.chat:not(.collapsed) .composer > .pf-foot { display: none; }

/* 広げたとき（1080〜1082 行）：右上の隠すボタンの分を空け、上の段と下の段はふわっと出る */
.chat:not(.collapsed) .form > header { padding-right: 44px; }
.chat .form > :is(header, footer) { animation: chat-grow .35s ease both; }
@keyframes chat-grow { from { opacity: 0; } }

/* 1 行のときの ↑（モック 103・104・715 行） */
.pf-foot { display: flex; align-items: center; gap: 4px; }
.chat.has-tour .pf-foot { padding-left: 42px; }
.chat-tour {
	position: absolute; right: 90px; bottom: 6px; z-index: 1;
	width: 36px !important; height: 36px !important;
	color: #dbf8ff; background: rgba(139,214,242,.16); border-color: rgba(186,236,255,.36);
}
.chat-tour :global(.ti) { font-size: 20px; }
.tour-tip {
	position: absolute; bottom: calc(100% + 12px); right: 0; pointer-events: auto;
	display: flex; align-items: center; gap: 10px; box-sizing: border-box;
	max-width: 100%; padding: 9px 10px 9px 16px; border-radius: 18px;
	font-size: 14px; line-height: 1.55; text-wrap: balance; word-break: auto-phrase; line-break: strict; color: #fff;
	background-color: rgba(14,28,40,.88);
}
.tour-tip::after {
	content: ''; position: absolute; top: 100%; right: 100px; width: 16px; height: 8px;
	background: rgba(14,28,40,.9); clip-path: polygon(0 0, 100% 0, 50% 100%);
}
@media (prefers-reduced-motion: no-preference) {
	.tour-tip { animation: chat-grow .25s ease both; }
}
.send-btn { background: rgba(255,207,138,.22); border-color: rgba(255,207,138,.45); }
.send-btn:disabled { opacity: .4; cursor: default; }

/* 隠すボタン（1084・1085・1092 行） */
.chat-hide { position: absolute; right: 6px; top: calc(var(--ann-h, 0px) + 6px); z-index: 1; width: 36px !important; height: 36px !important; background: rgba(255,255,255,.06); border-color: rgba(255,255,255,.12); transition: top .5s cubic-bezier(.2,.8,.2,1), right .5s cubic-bezier(.2,.8,.2,1); }
.chat-hide :global(.ti) { font-size: 18px; }
.chat:not(.collapsed) .chat-hide { top: 10px; right: 10px; }

/* 上の段（Task 21 のお知らせの帯。1087〜1091 行） */
.chat-ann { position: absolute; left: 0; right: 0; top: 0; height: 58px; opacity: 0; transform: translateY(6px); transition: opacity .35s ease, transform .5s cubic-bezier(.2,.8,.2,1); pointer-events: none; }
.chat.with-ann .chat-ann { opacity: 1; transform: none; pointer-events: auto; transition-delay: .12s, 0s; }
.chat-ann::after { content: ''; position: absolute; left: 16px; right: 16px; bottom: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.14) 12%, rgba(255,255,255,.14) 88%, transparent); }
.chat-ann :global(.la-strip) { width: 100%; height: 100%; padding: 2px 16px 0 18px; border-radius: 26px 26px 0 0; }
.chat-ann :global(.la-strip:focus-visible) { outline-offset: -4px; border-radius: 22px 22px 6px 6px; }

/* 隠したあと（1093・1094・1096〜1098・1100 行） */
.chat.bar-hidden .chat-box { opacity: 0; transform: translateY(28px); pointer-events: none; }
.chat-show { position: absolute; left: calc(50% + min(560px, calc(100vw - 32px)) / 2 - 7px - 36px); bottom: calc(max(14px, env(safe-area-inset-bottom)) + 30px + 5px); width: 36px !important; height: 36px !important; border-radius: 50%; background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), rgba(14,18,28,.38); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); opacity: 0; transform: translateY(16px); pointer-events: none; transition: opacity .45s ease, transform .5s cubic-bezier(.2,.8,.2,1); }
.chat-show :global(.ti) { font-size: 18px; }
.chat-show.on { opacity: .9; transform: none; pointer-events: auto; }
.layer.off-fire .chat-show { opacity: 0 !important; pointer-events: none !important; }
:global(body:has(#v-chrome.idle)) .chat-show.on { opacity: 0; pointer-events: none; transition-duration: .6s; }

/* まわりを隠している間・すぐ戻すとき（954・955 行） */
:global(html.chrome-hidden) .layer > .chat,
:global(html.chrome-hidden) .layer > .chat-show { opacity: 0 !important; pointer-events: none !important; }
:global(html.chrome-quick) .layer > .chat,
:global(html.chrome-quick) .layer > .chat-show { transition-duration: .25s !important; }

/* 動きを減らす設定（1123・1142 行） */
@media (prefers-reduced-motion: reduce) {
	.composer > :not(:global(.pf-confirm)) { transition: none; }
	.chat-box, .chat-hide, .chat-show { transition-duration: .01s !important; }
	.chat .form > :is(header, footer) { animation: none; }
}
</style>
