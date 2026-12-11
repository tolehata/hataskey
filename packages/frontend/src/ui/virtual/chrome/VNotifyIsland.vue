<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
右上の島に浮かぶ通知（設計 7.15。モック ui/notifications.js の sync・open と、logic/notify-stack.js の並び方の写し）。
VChrome の #float の口（島の胴の .notify-float）に置く。届いた通知（useNotifyFeed の incoming）を NotifyStack に入れ、
3 件まで新しい順に浮かべ（--i）、あふれた分は「ほか N 件」に束ね、6 秒ほどで鐘へ吸い込まれるように消す（leave）。
島の胴の高さは浮かんでいる数と「ほか N 件」を setFloats で VChrome に渡す。景色のコマ（frame）で時間を進める。
板（どの板でも）が開いている間に届いたもの・浮かべない設定（floating が false。2F とメニュー）の間は浮かべない。鐘の数は本物の未読の数（VChrome が出す）。
板を開いた・ページを離れた・扉が閉まり始めた（VChrome の onTuck）ら、浮かんでいるものを鐘へしまう。
札を押すと pick でその通知を渡し（行き先は virtual.vue が target から決める）、「ほか N 件」を押すと more（鐘の一覧）。
起動の歓迎（おかえりなさい）は greet で、通知と同じガラスの札を先頭に出す（自分の顔とあいさつ。鐘には入れない。6 秒か、押すと消える）。
DOM・class 名・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<div
	v-if="greeting"
	:key="`greet-${greeting.key}`"
	:class="[c('nf-card', 'nf-greet'), greeting.enter ? c('enter') : [], greeting.leave ? c('leave') : []]"
	:style="{ '--i': '0' }"
	@click="dismissGreeting"
>
	<div :class="c('nf-face', 'greet-face')">
		<canvas v-if="greeting.person" v-face="{ person: greeting.person, image: greetImage, size: 72 }"></canvas>
		<i v-else class="ti ti-flame" aria-hidden="true"></i>
	</div>
	<div :class="c('nf-text')">
		<div :class="c('nf-title', 'greet-title')">{{ greeting.text }}</div>
	</div>
</div>
<button type="button" :class="c('nf-more')" :hidden="overflow === 0" :style="{ '--i': String(moreIndex) }" @click="emit('more')">{{ i18n.tsx._hata._uiV.notify.more({ n: overflow }) }}</button>
<button
	v-for="card in cards"
	:key="card.key"
	:ref="el => setCardEl(card.key, el)"
	type="button"
	:class="[c('nf-card'), card.enter ? c('enter') : [], card.leave ? c('leave') : []]"
	:style="{ '--i': String(card.i) }"
	@click="press(card)"
>
	<VNotifyFace :notification="card.n"/>
	<div :class="c('nf-text')">
		<div :class="c('nf-title')">{{ card.text.title }}</div>
		<div :class="c('nf-body')">{{ card.text.body }}</div>
	</div>
</button>
</template>

<script lang="ts" setup>
import { inject, onBeforeUnmount, onMounted, ref, shallowReactive, shallowRef, useCssModule, watch } from 'vue';
import { NotifyStack } from '../logic/notify-stack.js';
import { notifyText } from '../data/notify-text.js';
import { V_CHROME, V_WORLD } from '../inject.js';
import { loadAvatarImage } from '../data/avatar.js';
import VNotifyFace from './VNotifyFace.vue';
import { vFace } from './face.js';
import type * as Misskey from 'cherrypick-js';
import type { ComponentPublicInstance } from 'vue';
import type { VNotifyFeed } from '../data/notify-feed.js';
import type { VNotifyText } from '../data/notify-text.js';
import type { VPerson } from '../world-types.js';
import { i18n } from '@/i18n.js';

type Notification = Misskey.entities.Notification;

const props = defineProps<{
	/** 届いた通知（virtual.vue で作った useNotifyFeed の incoming） */
	incoming: VNotifyFeed['incoming'];
	/** 浮かべるか（メニューの「通知を空間に浮かべる」で、1F にいる間） */
	floating: boolean;
}>();

const emit = defineEmits<{
	/** 札を押した */
	pick: [n: Notification];
	/** 「ほか N 件」を押した（鐘の一覧を開く） */
	more: [];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** 消える動き（.nf-card.leave）の長さ */
const LEAVE_MS = 400;

/** 浮かべている札（消える動きの間も残る）。key は札ごとの番号（同じ通知が抜けてまた入っても、別の札にする） */
type Card = { key: number; id: string; n: Notification; text: VNotifyText; i: number; enter: boolean; leave: boolean };

const chrome = inject(V_CHROME, null);
const world = inject(V_WORLD, null);

/** 起動の歓迎の札（1 枚だけ。消える動きの間も残る）。age は景色のコマで進める */
type Greeting = { key: number; text: string; person: VPerson | null; age: number; enter: boolean; leave: boolean };
/** 歓迎の札が出ている長さ（通知の札と同じ） */
const GREET_LIFE_MS = 6000;
const greeting = ref<Greeting | null>(null);
/** 自分の絵（読めなければ作った顔のまま） */
const greetImage = shallowRef<HTMLImageElement | null>(null);

const stack = new NotifyStack({ max: 3, lifeMs: 6000 });
const cards = shallowReactive<Card[]>([]);
const overflow = ref(0);
const moreIndex = ref(0);
let keySeq = 0;
/** 札の要素（指の下にあるかを見る） */
const cardEls = new Map<number, HTMLElement>();
const timers = new Set<number>();
const frameIds = new Set<number>();

function setCardEl(key: number, el: Element | ComponentPublicInstance | null) {
	if (el instanceof HTMLElement) cardEls.set(key, el);
	else cardEls.delete(key);
}

// 閉じた札は消える動きのあとで外す。ただし押している指の下の札は、指が離れるまで外さない
// （モック ui/remove-later.js。通知の上からなぞってページを移ったとき、iOS の Safari でなぞりの続きが止まらないように）
let pressed: EventTarget | null = null;
const waiting = new Set<Card>();

function drop(card: Card) {
	const k = cards.indexOf(card);
	if (k >= 0) cards.splice(k, 1);
}

function removeLater(card: Card) {
	const timer = window.setTimeout(() => {
		timers.delete(timer);
		const el = cardEls.get(card.key);
		if (pressed instanceof Node && el?.contains(pressed)) waiting.add(card);
		else drop(card);
	}, LEAVE_MS);
	timers.add(timer);
}

function onPointerDown(ev: Event) {
	pressed = ev.target;
}

function lifted() {
	pressed = null;
	for (const card of waiting) drop(card);
	waiting.clear();
}

/** 浮かべているものを、並びの今の形にそろえる（モックの sync の札の分。鐘の数と名前は VChrome） */
function sync() {
	const list = stack.floating as Notification[];
	const ids = new Set(list.map(n => n.id));
	// 消えるものは鐘へ吸い込まれるように
	for (const card of cards) {
		if (card.leave || ids.has(card.id)) continue;
		card.leave = true;
		removeLater(card);
	}
	// 歓迎の札が出ている間は、通知の札を 1 つ下から並べる
	const offset = greeting.value && !greeting.value.leave ? 1 : 0;
	list.forEach((n, i) => {
		let card = cards.find(x => !x.leave && x.id === n.id);
		if (!card) {
			const fresh: Card = shallowReactive({ key: ++keySeq, id: n.id, n, text: notifyText(n), i, enter: true, leave: false });
			cards.push(fresh);
			afterTwoFrames(() => {
				fresh.enter = false;
			});
			card = fresh;
		}
		card.i = i + offset;
	});
	overflow.value = stack.overflow;
	moreIndex.value = list.length + offset;
	chrome?.setFloats({ count: list.length + offset, overflow: stack.overflow });
}

/** 描いてから 2 コマ待って fn（入りの動き） */
function afterTwoFrames(fn: () => void) {
	const outer = window.requestAnimationFrame(() => {
		frameIds.delete(outer);
		const inner = window.requestAnimationFrame(() => {
			frameIds.delete(inner);
			fn();
		});
		frameIds.add(inner);
	});
	frameIds.add(outer);
}

/**
 * 起動の歓迎（おかえりなさい）を、浮かぶ札の先頭に出す。浮かべない間（2F・メニューで切った）と、板が開いている間は出さずに false
 * （呼んだ側が操作の知らせで出す）。person は自分（ログインしていなければ null で火の絵）
 */
function greet(text: string, person: VPerson | null): boolean {
	if (!props.floating || chrome?.sheetOpen.value) return false;
	const key = ++keySeq;
	greeting.value = { key, text, person, age: 0, enter: true, leave: false };
	greetImage.value = null;
	if (person) {
		loadAvatarImage(person).then(img => {
			// 読んでいる間に札が替わった・消えたなら使わない
			if (img == null || greeting.value?.key !== key) return;
			greetImage.value = img;
		}).catch(() => {});
	}
	afterTwoFrames(() => {
		if (greeting.value?.key === key) greeting.value.enter = false;
	});
	sync();
	return true;
}

/** 歓迎の札を消す（鐘へ吸い込まれる動きのあとで外す） */
function dismissGreeting() {
	const g = greeting.value;
	if (!g || g.leave) return;
	g.leave = true;
	const key = g.key;
	const timer = window.setTimeout(() => {
		timers.delete(timer);
		if (greeting.value?.key === key) greeting.value = null;
	}, LEAVE_MS);
	timers.add(timer);
	sync();
}

function push(n: Notification) {
	stack.push(n);
	// 板が開いている間は、浮かべずに鐘へ
	if (chrome?.sheetOpen.value) stack.tuck();
	sync();
}

function press(card: Card) {
	stack.dismiss(card.id);
	emit('pick', card.n);
	sync();
}

// 浮かべない間（2F・メニューで切った）は、浮かんでいるものもしまう（モックの setFloating）
watch(() => props.floating, on => {
	stack.floatingEnabled = on;
	if (!on) {
		stack.live = [];
		dismissGreeting();
		sync();
	}
}, { immediate: true });

const offs: Array<() => void> = [];
watch(() => props.incoming, (incoming, _old, onCleanup) => {
	onCleanup(incoming.on('notification', ({ notification }) => push(notification)));
}, { immediate: true });
// 板を開いた・ページを離れた・扉が閉まり始めた：浮かんでいるものを、読んだことにせずに鐘へしまう
if (chrome) offs.push(chrome.onTuck(() => {
	stack.tuck();
	dismissGreeting();
	sync();
}));

onMounted(() => {
	window.addEventListener('pointerdown', onPointerDown, true);
	window.addEventListener('pointerup', lifted, true);
	window.addEventListener('pointercancel', lifted, true);
	// 景色のコマで時間を進める（VChrome より先に聞くので、同じコマの島の胴に数が間に合う）
	if (world) {
		offs.push(world.events.on('frame', f => {
			const before = stack.floating.length + stack.overflow;
			stack.update(f.dt);
			if (stack.floating.length + stack.overflow !== before) sync();
			const g = greeting.value;
			if (g && !g.leave) {
				g.age += f.dt;
				if (g.age >= GREET_LIFE_MS) dismissGreeting();
			}
		}));
	}
});

onBeforeUnmount(() => {
	for (const off of offs.splice(0)) off();
	for (const timer of timers) window.clearTimeout(timer);
	timers.clear();
	for (const id of frameIds) window.cancelAnimationFrame(id);
	frameIds.clear();
	waiting.clear();
	window.removeEventListener('pointerdown', onPointerDown, true);
	window.removeEventListener('pointerup', lifted, true);
	window.removeEventListener('pointercancel', lifted, true);
	chrome?.setFloats({ count: 0, overflow: 0 });
});

defineExpose({ greet });
</script>

<style lang="scss" module>
/* 浮かぶ札と「ほか N 件」（モック index.html 221〜228 行）。入れ物（.notify-float）は VChrome */
.nf-card, .nf-more { position: absolute; right: 0; top: 0; width: 100%; pointer-events: auto; color: inherit; transform: translate3d(0, calc(var(--i, 0) * 72px), 0); transition: transform .55s cubic-bezier(.2,.8,.2,1), opacity .35s ease .06s, background .2s; }
.nf-card { display: flex; gap: 10px; align-items: center; text-align: left; padding: 9px 12px; border-radius: 17px; font: inherit; cursor: pointer; height: 64px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.08); }
.nf-card:hover { background: rgba(255,255,255,.1); }
.nf-card:focus-visible, .nf-more:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
.nf-card.enter { opacity: 0; transform: translate3d(0, calc(var(--i, 0) * 72px - 12px), 0) scale(.97); }
.nf-card.leave { opacity: 0; transform: translate3d(0, calc(var(--i, 0) * 72px - 8px), 0) scale(.97); transition-duration: .3s; transition-delay: 0s; pointer-events: none; }
.nf-more { height: 30px; width: auto; padding: 0 14px; border-radius: 999px; font: inherit; font-size: 12px; cursor: pointer; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.1); }
.nf-more:hover { background: rgba(255,255,255,.12); }
/* 動きを減らす設定（モック 335〜338 行） */
@media (prefers-reduced-motion: reduce) {
	.nf-card, .nf-more { transition: opacity .2s ease; }
	.nf-card.enter, .nf-card.leave { transform: translate3d(0, calc(var(--i, 0) * 72px), 0); }
}
/* 札の字（モック 344〜346 行。顔は VNotifyFace） */
.nf-text { min-width: 0; flex: 1; }
.nf-title { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nf-body { font-size: 12px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* 人が書いた文は、今の字のまま（モック 48 行の .nf-text の分） */
.nf-text { font-family: var(--font-content); }
/* モック 466 行の札の分 */
@media (prefers-reduced-motion: reduce) { .nf-card, .nf-more { transition: none; animation: none; } }
/* 起動の歓迎の札（おかえりなさい）：通知の札と同じガラスに、自分の顔と 2 行までのあいさつ。
   顔のまわりに、起動の画面の進みの線と同じ暖かい細い輪を 1 本だけ回す（光らせない） */
.greet-face { position: relative; width: 38px; height: 38px; flex: none; border-radius: 50%; outline: 1.5px solid rgba(233,164,102,.78); outline-offset: 2px; }
.greet-face canvas { display: block; width: 38px; height: 38px; border-radius: 50%; }
.greet-face > i { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 50%; background: rgba(255,255,255,.06); font-size: 19px; color: var(--warm); }
.nf-greet { gap: 12px; padding-left: 14px; }
.greet-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; white-space: normal; font-size: 13px; line-height: 1.4; word-break: auto-phrase; text-wrap: pretty; }
</style>
