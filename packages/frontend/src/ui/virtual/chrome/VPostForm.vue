<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
ほかのページ（焚き火の入力バーがないところ）で、手前にふわっと現れる投稿欄（設計 6.4。モック ui/post-form.js 215〜249 行の openPostForm と、
main.js 962〜983 行の openPost、index.html 699〜704 行の .pf-back・.post-form の写し）。手前の板の層（#v-menus。モックの #menus）に置く。
- 幕（.pf-back）と、真ん中のガラスの投稿欄（.post-form.glass、role=dialog、「ノートを書く」／返信なら「返信を書く」）。
- 中身は本物の投稿欄（MkPostForm。fixed・自分ではフォーカスしない）。暗い既定のテーマの値とガラスの層（glass/index.ts）で描く。開いて 50ms で本文へフォーカス。
  本物の部品の入れ物の印（.v-real）を付け、UI V の部品の土台（glass/v-base.scss）を当てない（字の大きさ・行の高さ・絵はアプリの決まりのまま）。
  モックの × は頭の段の右の端。本物の投稿欄の頭の段には差し込めないので、本物の投稿欄と × を 1 つの箱（.pf-main）に入れ、× を頭の段の右に重ねる
  （連合なしの確認の板が上に開いても、× は頭の段と一緒に動く）。
- ×・幕・Esc（本文・注意書きで打った Esc）で閉じる。ページを移った（pageLeave）・扉が閉まり始めた（rideStarted）ときも閉じる（モック main.js の closePopups）。
  閉じると closing（消える動き）の 260ms のあとに外す。押している指の下のものは、指が離れるまで外さない（モック ui/remove-later.js）。
  送っている途中（本物の投稿欄の busy：添付の上げ・送りの待ち・送信・送れた印）の本物の投稿欄は、送り終わるか送りの待ちが取り消されるまで外さない
  （外すと本物の投稿欄が送りの待ちを取り消し、投稿が黙って消える。送れても知らせが届かない）。閉じたときの見た目はいつもと同じで、
  消える動きのあと見えないまま（inert で）残り、送れたら posted で知らせてから外れる（閉じるのは「送るのをやめる」ではない。やめるのは本物の取り消し）。
- 書きかけは本物の投稿欄の下書き（相手ごと）に任せる（閉じても残り、同じ相手で開くと戻り、送れたら消える）。投稿欄を外したら closed で相手を知らせ、
  同じ下書きを持つ入力バーに読み直させる（data/composer.ts）。
- 開いている間にもう一度開く（openComposer・＋）と、前の投稿欄は閉じて新しく作る（モックの postForm?.close()）。
  同じ下書きの相手で送っている途中の本物の投稿欄（見えないまま残っているもの、または入力バーの draftBusyElsewhere）があるときは、
  新しい本物の投稿欄に下書きを戻させない（送っている途中の字が戻って、2 回送れてしまうので）。新しく書いた字は、送れた方が消さない（MkPostForm の draftStamp）。
- 連合なしの確認は、投稿欄の中の小さなガラスの板（VLocalOnlyConfirm.vue）で聞く。開いている間は、本物の投稿欄と × を押せなくする。
- 送ったら posted（作った投稿と返信の相手）で知らせて閉じる。カプセルと知らせは virtual.vue（data/composer.ts）。
  知らせを 1 つにするため、本物の投稿欄の標準の知らせは止める（suppressPostedToast）。
起動の間は virtual.vue の規則で層ごと隠し、扉の間は層ごと inert にする。
-->

<template>
<template v-for="f in forms" :key="f.key">
	<div v-if="f.back" :ref="el => setEl(backEls, f.key, el)" :class="c('pf-back', f.closing && 'closing')" @click="close(f.key)"></div>
	<div
		v-if="f.body"
		:ref="el => setEl(formEls, f.key, el)"
		:class="c('post-form', 'glass', f.closing && 'closing')"
		:style="{ '--v-post-frame': postForms.get(f.key)?.visibilityBorderStyle?.boxShadow }"
		role="dialog"
		:aria-label="f.reply ? T.replyTitle : T.noteTitle"
		data-swipe-ignore
		:inert="f.closing"
		@input="fit(f.key)"
	>
		<div :class="c('composer', confirming(f) && 'confirming')">
			<VLocalOnlyConfirm v-if="confirming(f)" @choose="choice => confirm.choose(choice, () => formEls.get(f.key))"/>
			<div :class="c('pf-main')" :inert="confirming(f)">
				<MkPostForm
					:ref="el => setForm(f.key, el)"
					:class="[$style.form, glassSkinClass, realContentClass]"
					:style="formVars"
					:reply="f.reply"
					:renote="f.renote"
					:fixed="true"
					:autofocus="false"
					:confirmLocalOnly="confirm.ask"
					:suppressPostedToast="true"
					:restoreDraft="f.restore"
					@posted="(note?: Note | null) => onFormPosted(f.key, note)"
					@esc="close(f.key)"
				/>
				<button type="button" :class="c('glass-btn', 'icon-btn', 'small', 'pf-close')" :aria-label="T.close" :title="T.close" @click="close(f.key)"><i class="ti ti-x" aria-hidden="true"></i></button>
			</div>
		</div>
	</div>
</template>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, shallowReactive, shallowRef, useCssModule, watch } from 'vue';
import { V_WORLD } from '../inject.js';
import { darkBaseVars, glassSkinClass, realContentClass } from '../glass/index.js';
import VLocalOnlyConfirm from './VLocalOnlyConfirm.vue';
import { useLocalOnlyConfirm } from './local-only-confirm.js';
import type * as Misskey from 'cherrypick-js';
import type { ComponentPublicInstance } from 'vue';
import { fitPostText } from './post-text-fit.js';
import { draftTargetOf } from '../data/composer.js';
import type { VComposerTarget, VPosted } from '../data/composer.js';
import MkPostForm from '@/components/MkPostForm.vue';
import { i18n } from '@/i18n.js';

type Note = Misskey.entities.Note;
/** 出している投稿欄。back・body は、幕と投稿欄をまだ描いているか（消える動きのあと、別々に外す。モックは幕と投稿欄をそれぞれ removeLater） */
type Form = VComposerTarget & { key: number; closing: boolean; back: boolean; body: boolean; restore: boolean };
type Part = 'back' | 'body';

const props = defineProps<{
	/** 入力バーの本物の投稿欄が、この下書きの相手で送っている途中か（そうなら、開く投稿欄に下書きを戻させない） */
	draftBusyElsewhere?: (t: VComposerTarget) => boolean;
}>();

const emit = defineEmits<{
	/** 本物の投稿欄が送った。note は作った投稿（下書きの保存・予約・外のアカウントでは null）、reply は返信の相手 */
	(ev: 'posted', p: VPosted): void;
	/** 投稿欄を外した（送った・閉じた）。相手は、その投稿欄の下書きの相手 */
	(ev: 'closed', t: VComposerTarget): void;
}>();

/** 消える動きの長さ（モックの removeLater(form, 260)） */
const CLOSE_MS = 260;
/** 開いてから本文へフォーカスするまで（モックの setTimeout(focus, 50)） */
const FOCUS_MS = 50;

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に（false などは飛ばす） */
const c = (...names: Array<string | false | null | undefined>) => names.flatMap(n => (!n ? [] : css[n] ? [css[n], n] : [n]));

const T = computed(() => i18n.ts._hata._uiV.postForm);
const world = inject(V_WORLD, null);
const formVars = { ...darkBaseVars(), boxShadow: 'none' };
const confirm = useLocalOnlyConfirm();

const forms = shallowRef<Form[]>([]);
/** いま書ける（閉じていない）投稿欄。いつも 1 つまで */
const live = computed(() => forms.value.find(f => !f.closing) ?? null);
/** 連合なしの確認の板を出している投稿欄か（板はいま書ける投稿欄にだけ出す） */
const confirming = (f: Form) => confirm.shown.value && live.value?.key === f.key;
let seq = 0;

const backEls = new Map<number, HTMLElement>();
const formEls = new Map<number, HTMLElement>();
// 閉じかけの投稿欄と次の投稿欄が同時にある間も、それぞれの公開範囲色を保つ。
type PostFormHandle = InstanceType<typeof MkPostForm>;
const postForms = shallowReactive(new Map<number, PostFormHandle>());

function setEl(map: Map<number, HTMLElement>, key: number, el: Element | ComponentPublicInstance | null) {
	if (el instanceof HTMLElement) map.set(key, el);
	else map.delete(key);
}

function setForm(key: number, el: Element | ComponentPublicInstance | null) {
	if (el != null && !(el instanceof Element)) postForms.set(key, el as PostFormHandle);
	else postForms.delete(key);
}

const timers = new Set<number>();

function later(fn: () => void, ms: number) {
	const id = window.setTimeout(() => {
		timers.delete(id);
		fn();
	}, ms);
	timers.add(id);
}

const find = (key: number) => forms.value.find(f => f.key === key) ?? null;

/** 投稿欄を書き換える（幕も投稿欄も外したものは並びから消す） */
function patch(key: number, p: Partial<Form>) {
	forms.value = forms.value.map(f => (f.key === key ? { ...f, ...p } : f)).filter(f => f.back || f.body);
}

const textOf = (key: number) => formEls.get(key)?.querySelector<HTMLTextAreaElement>('textarea[data-cy-post-form-text]') ?? null;

/** 本文の欄を、書いた字の高さに合わせる（投稿欄は画面のまん中にあるので、上下に伸び縮みする） */
function fit(key: number) {
	const el = formEls.get(key), text = textOf(key);
	if (el && text) fitPostText(text, el);
}

const refit = () => { if (live.value) fit(live.value.key); };
// 開いたとき・打つ以外で本文が変わったとき（絵文字の差し込み・下書き）
watch(() => live.value && [live.value.key, postForms.get(live.value.key)?.text], refit, { flush: 'post' });

let resizeObserver: ResizeObserver | null = null;
// 添付・注意書き・相手の投稿で中身の高さが変わったら、画面に収まるよう本文の欄を合わせ直す
watch(() => live.value?.key, key => {
	resizeObserver?.disconnect();
	const main = key == null ? null : textOf(key)?.closest('[data-htk-weather-postform]');
	if (!main || typeof ResizeObserver === 'undefined') return;
	resizeObserver ??= new ResizeObserver(refit);
	resizeObserver.observe(main);
}, { flush: 'post' });

/**
 * 本物の投稿欄が送っている途中か（本物の口 busy。送りの待ちの間は本文の欄を押せるので、本文の欄では見分けられない）。
 * watch で追わず、消える動きのタイマーの中で見る（添付を上げ終えてから送りの待ちに入るまでのような、同じ処理の続きの一瞬を拾わない）
 */
const sending = (key: number) => postForms.get(key)?.busy === true;

// 閉じたものは消える動きのあとで外す。ただし押している指の下のものは、指が離れるまで外さない
// （モック ui/remove-later.js。幕の上からなぞってページを移ったとき、iOS の Safari でなぞりの続きが止まらないように）
let pressed: EventTarget | null = null;
const waiting = new Set<() => void>();

function drop(key: number, part: Part) {
	const f = find(key);
	if (!f?.[part]) return;
	patch(key, part === 'back' ? { back: false } : { body: false });
	// 投稿欄を外したら、閉じた相手を知らせる（同じ下書きを持つ入力バーが読み直す。送ったときは本物の投稿欄が下書きを消し終えている）
	if (part === 'body') emit('closed', { reply: f.reply, renote: f.renote });
}

function removeLater(key: number, part: Part) {
	later(() => {
		// 送っている途中なら、終わる（送れる・失敗する・送りの待ちが取り消される）まで同じ間合いで待ち直す
		if (part === 'body' && sending(key)) return removeLater(key, part);
		const el = (part === 'back' ? backEls : formEls).get(key);
		if (pressed instanceof Node && el?.contains(pressed)) waiting.add(() => drop(key, part));
		else drop(key, part);
	}, CLOSE_MS);
}

function onPointerDown(ev: Event) {
	pressed = ev.target;
}

function lifted() {
	pressed = null;
	for (const fn of [...waiting]) fn();
	waiting.clear();
}

/** 閉じる（書きかけは本物の投稿欄の下書きに残る。送っている途中なら、見えないまま送り終わるのを待ってから外す） */
function close(key: number) {
	const f = find(key);
	if (!f || f.closing) return;
	// 開いていた連合なしの確認はやめたことにする（板は投稿欄と一緒に消える）
	if (live.value?.key === key) confirm.answer(null);
	patch(key, { closing: true });
	removeLater(key, 'back');
	removeLater(key, 'body');
}

/** いま書ける投稿欄を閉じる */
function closeLive() {
	const f = live.value;
	if (f) close(f.key);
}

/** 浮かぶ投稿欄を開く（openComposer のほかのページの分）。開いていれば、それは閉じて新しく作る */
function open(o: { reply?: Note | null; renote?: Note | null } = {}) {
	closeLive();
	const key = ++seq;
	const t: VComposerTarget = { reply: o.reply ?? null, renote: o.renote ?? null };
	// 同じ下書きの相手で送っている途中の本物の投稿欄があれば、下書きを戻させない（下書きは送れるまで消えないので、戻すと同じ字を 2 回送れる）
	const pending = forms.value.some(f => f.body && draftTargetOf(f) === draftTargetOf(t) && sending(f.key)) || props.draftBusyElsewhere?.(t) === true;
	forms.value = [...forms.value, { key, ...t, closing: false, back: true, body: true, restore: !pending }];
	later(() => {
		if (live.value?.key === key) textOf(key)?.focus({ preventScroll: true });
	}, FOCUS_MS);
}

/** 本物の投稿欄が送った（閉じている途中に送り終えたときも知らせる） */
function onFormPosted(key: number, createdNote?: Note | null) {
	const f = find(key);
	if (!f) return;
	emit('posted', { note: createdNote ?? null, reply: f.reply });
	close(key);
}

const offs: Array<() => void> = [];

onMounted(() => {
	window.addEventListener('pointerdown', onPointerDown, true);
	window.addEventListener('pointerup', lifted, true);
	window.addEventListener('pointercancel', lifted, true);
	offs.push(() => {
		window.removeEventListener('pointerdown', onPointerDown, true);
		window.removeEventListener('pointerup', lifted, true);
		window.removeEventListener('pointercancel', lifted, true);
	});
	window.addEventListener('resize', refit);
	// 画面のキーボードが出た・しまった
	window.visualViewport?.addEventListener('resize', refit);
	offs.push(() => {
		window.removeEventListener('resize', refit);
		window.visualViewport?.removeEventListener('resize', refit);
	});
	if (world) {
		// ページを移った・扉が閉まり始めたら閉じる（書きかけは残る。モック main.js の closePopups・hideForRide）
		offs.push(
			world.events.on('pageLeave', () => closeLive()),
			world.events.on('rideStarted', () => closeLive()),
		);
	}
});

onBeforeUnmount(() => {
	for (const off of offs.splice(0)) off();
	resizeObserver?.disconnect();
	for (const id of timers) window.clearTimeout(id);
	timers.clear();
	waiting.clear();
	confirm.answer(null);
});

defineExpose({
	open,
	close: closeLive,
	/** 浮かぶ投稿欄を開いているか（閉じている途中は数えない） */
	isOpen: computed(() => live.value != null),
	/** t の下書きの相手の投稿欄を出しているか（閉じている途中・送っている途中で見えないまま残っているものも。外れたら false） */
	holds: (t: { reply?: Note | null; renote?: Note | null }) => forms.value.some(f => f.body && draftTargetOf(f) === draftTargetOf(t)),
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

.glass { @include g.glass($post-form: true); }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* ガラスの投稿欄（モック 699〜704 行） */
.pf-back { position: absolute; inset: 0; background: rgba(4,6,12,.25); animation: fade-in .3s ease; }
.pf-back.closing { animation: fade-out .26s ease forwards; }
@keyframes fade-in { from { opacity: 0; } }
@keyframes fade-out { to { opacity: 0; } }
.post-form { position: absolute; left: 50%; top: 50%; width: min(520px, calc(100vw - 24px)); transform: translate(-50%, -50%); border-radius: 26px; padding: 16px; display: grid; gap: 10px; animation: pf-in .5s cubic-bezier(.2,.8,.2,1); }
.post-form.closing { animation: pf-out .26s ease forwards; }
@keyframes pf-in { from { opacity: 0; transform: translate(-50%, -40%) scale(.92); filter: blur(8px); } }
@keyframes pf-out { to { opacity: 0; transform: translate(-50%, -48%) scale(.97); filter: blur(4px); } }
/* 本物の投稿欄（返信の相手・添付・投票など）が画面より高くなったときは、欄の中で送る（上下が画面の外へ出ない。モックの小さな投稿欄にはない守り） */
.post-form { max-height: calc(100dvh - max(24px, env(safe-area-inset-top)) - max(24px, env(safe-area-inset-bottom))); overflow-y: auto; overscroll-behavior: contain; }

/* 中身の並び（モック 1101・1111・1112 行） */
.composer { display: grid; gap: 10px; }
.composer > :not(:global(.pf-confirm)) { transition: opacity .25s ease, filter .25s ease; }
.composer.confirming > :not(:global(.pf-confirm)) { opacity: .3; filter: saturate(.5); }

/* 本物の投稿欄。人が書く欄はアプリの字でなく人の字で、選べるようにする（モック 48・712 行） */
.form :is(input, textarea) { font-family: var(--font-content); -webkit-user-select: text; user-select: text; }
/* 高さは書いた字に合わせて決める（post-text-fit.ts）。最低は 1 行分で、2 行目から伸びる */
.form textarea[data-cy-post-form-text] { min-height: 24px; resize: none; }

/* 閉じる ×（モックの iconButton('x', '閉じる', 'small')。頭の段の右の端）。本物の投稿欄の頭の段（高さ 50px・上下 8px・左右 12px の余白）の右に重ね、
   頭の段の右を × と間（4px）の分だけ空ける */
.pf-main { position: relative; }
.form > header { padding-right: 44px; }
.pf-close { position: absolute; top: 11px; right: 12px; }

/* 動きを減らす設定（モック 1123 行） */
@media (prefers-reduced-motion: reduce) {
	.composer > :not(:global(.pf-confirm)) { transition: none; }
}
</style>
