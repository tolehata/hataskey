<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
人の小さなカード（設計 6.6。モック ui/people.js の openCard の写し）。景色の椅子・左上の一覧の行を押すと、その点のそばに開く。
顔・名前・ハンドルと、操作は文字でなく絵だけの 1 つのカプセル（左上のカプセルと同じく、絵のボタンを細い仕切りで並べる。名前は aria-label と title）。
操作はプロフィール・ミュート（ミュートしている人は「ミュートを解除」）・通報。自分のカードはプロフィールだけ。
押したことを知らせるだけで、行うのと閉じるのはカードの層（VCardsLayer）。開いたら、はじめの操作にフォーカスを移す（モックの panelFocus）。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける
（左上の一覧（VPeople）と景色のスワイプ（world/swipe.js）が .person-card を素の名前で避ける）。
-->

<template>
<div
	ref="cardEl"
	:class="[c('person-card', 'glass'), wrapName && $style.wrapped]"
	role="dialog"
	:aria-label="i18n.tsx._hata._uiV.personCard.label({ name })"
	:style="{ position: 'absolute', left: `${left}px`, top: `${top}px` }"
	@keydown="onKeydown"
>
	<canvas v-face="{ person, image: person.image ?? avatar, size: 128 }"></canvas>
	<!-- 名前は本物の MkUserName と同じく plain の Mfm（絵文字を絵にする） -->
	<div :class="c('name')"><Mfm :text="name" :author="author" :plain="true" :nowrap="!wrapName"/></div>
	<div :class="c('handle')">{{ person.handle }}</div>
	<div :class="c('acts')" role="group" :aria-label="i18n.tsx._hata._uiV.personCard.actions({ name })">
		<template v-for="(a, i) in acts" :key="a.icon">
			<span v-if="i > 0" :class="c('acts-sep')"></span>
			<button type="button" :class="c('glass-btn', 'icon-btn')" :aria-label="a.label" :title="a.label" @click="a.run">
				<i :class="`ti ti-${a.icon}`" aria-hidden="true"></i>
			</button>
		</template>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { loadAvatarImage } from '../data/avatar.js';
import { seatName } from '../logic/hataria-labels.js';
import { vFace } from './face.js';
import type * as Misskey from 'cherrypick-js';
import type { VPerson } from '../world-types.js';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 出す人（顔の絵が読めていれば image が付いてくる） */
	person: VPerson;
	/** カードの真ん中の下（below なら真ん中の上）に来る点（画面の px） */
	x: number;
	y: number;
	/** 自分のカード（プロフィールだけ） */
	isMe: boolean;
	/** 点の下に開く（左上の一覧の行から） */
	below: boolean;
	/** ミュートしている人か（開いたときの値） */
	muted: boolean;
	/** HATARIA の名札で省略した名前を全文読めるようにする */
	wrapName?: boolean;
}>();

const emit = defineEmits<{
	/** プロフィールを押した */
	profile: [];
	/** ミュート・ミュートを解除を押した（on は次の状態） */
	mute: [on: boolean];
	/** 通報を押した */
	report: [];
	/** カードの中の Esc（開く前の所へフォーカスを戻す） */
	close: [restore: boolean];
}>();

const T = computed(() => i18n.ts._hata._uiV.personCard);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const cardEl = useTemplateRef<HTMLElement>('cardEl');

/**
 * 名前の絵文字を引くサーバー（Mfm の author）。人（VPerson）は本物の人の id・名前・ハンドルだけを持つので、
 * サーバーはハンドル（@ユーザー名@ホスト）から取る。ほかのサーバーの人の絵文字は、そのサーバーの絵文字（/emoji/名前@ホスト.webp）になる
 */
const author = computed(() => ({ host: props.person.handle.split('@')[2] ?? null }) as Misskey.entities.UserLite);
const name = computed(() => props.wrapName ? seatName(props.person) : props.person.name);

// 置き場所（モックの openCard。幅 230px の真ん中が点に来るよう 115px 左へ、画面の端から 16px は空ける）
const place = shallowRef<{ left: number; top: number } | null>(null);
const left = computed(() => place.value?.left ?? Math.min(window.innerWidth - 246, Math.max(16, props.x - 115)));
const top = computed(() => place.value?.top ?? Math.min(window.innerHeight - 260, Math.max(16, props.below ? props.y + 8 : props.y - 250)));

// 折り返し・絵文字読み込み・画面の回転で高さが変わっても、操作ボタンを画面内に置く。
watch([cardEl, () => props.wrapName], ([card, wrap], _, cleanup) => {
	if (!wrap || !card) {
		place.value = null;
		return;
	}
	const fit = () => {
		const w = card.offsetWidth;
		const h = card.offsetHeight;
		place.value = {
			left: Math.max(16, Math.min(window.innerWidth - w - 16, props.x - w / 2)),
			top: Math.max(16, Math.min(window.innerHeight - h - 16, props.below ? props.y + 8 : props.y - h - 8)),
		};
	};
	const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
	observer?.observe(card);
	window.addEventListener('resize', fit);
	fit();
	cleanup(() => {
		observer?.disconnect();
		window.removeEventListener('resize', fit);
	});
}, { flush: 'post' });

const acts = computed(() => [
	{ icon: 'user', label: T.value.profile, run: () => emit('profile') },
	...(props.isMe ? [] : [
		{ icon: props.muted ? 'eye' : 'eye-off', label: props.muted ? T.value.unmute : T.value.mute, run: () => emit('mute', !props.muted) },
		{ icon: 'exclamation-circle', label: T.value.report, run: () => emit('report') },
	]),
]);

// 顔の絵（付いてこなければ読む。読めなければ作った顔のまま）
const avatar = shallowRef<HTMLImageElement | null>(null);
let disposed = false;

/** カードの中の Esc：窓まで届けずに閉じ、開く前の所へフォーカスを戻す */
function onKeydown(e: KeyboardEvent) {
	if (e.key !== 'Escape') return;
	e.stopPropagation();
	emit('close', true);
}

onMounted(() => {
	// はじめの操作（プロフィール）にフォーカスを移す
	cardEl.value?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
	if (props.person.image) return;
	loadAvatarImage(props.person).then(img => {
		if (!disposed && img != null) avatar.value = img;
	}).catch(() => {});
});

onBeforeUnmount(() => {
	disposed = true;
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* ガラスの板と、絵だけのボタン（共有の mixin） */
.glass { @include g.glass; }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* 名前・ハンドルは人が書いた文の字（モック 48 行の .person-card .name・.person-card .handle の分） */
.person-card .name, .person-card .handle { font-family: var(--font-content); }

/* 人の小さなカード（モック 176〜186 行） */
.person-card { width: 230px; padding: 14px; border-radius: 20px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; justify-items: center; text-align: center; animation: rise .35s ease; }
.person-card canvas { width: 64px; height: 64px; border-radius: 50%; }
.person-card .name { font-size: 15px; font-weight: 600; }
.person-card .handle { font-size: 12px; color: var(--ink-dim); margin-top: -8px; }
/* 長い名前・ハンドルは 1 行で「…」で切る（列は minmax(0, 1fr)。名前の箱は block にして、はみ出しを自分で切る） */
.person-card .name, .person-card .handle { display: block; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.person-card.wrapped { box-sizing: border-box; max-width: calc(100vw - 32px); max-height: calc(100dvh - 32px); overflow-y: auto; grid-auto-rows: max-content; }
.person-card.wrapped .name { white-space: normal; overflow-wrap: anywhere; text-overflow: clip; overflow: visible; }
/* 操作は 1 つのカプセル（左上のカプセルと同じ線と仕切り）。中の絵のボタンは地を持たず、触れた所だけ丸く明るくなる */
.person-card .acts { display: flex; align-items: center; padding: 3px; border: 1px solid rgba(255,255,255,.16); border-radius: 999px; background: rgba(255,255,255,calc(.05 * var(--rd-sheen,1))); }
.person-card .acts .icon-btn { width: 44px; height: 40px; font-size: 19px; background: transparent; border-color: transparent; }
.person-card .acts .icon-btn:hover { background: rgba(255,255,255,calc(.12 * var(--rd-sheen,1))); }
.person-card .acts-sep { flex: none; width: 1px; height: 18px; margin: 0 2px; border-radius: 1px; background: rgba(255,255,255,.14); }
@include g.keyframes-rise;
/* モック 196 行の人のカードの分 */
@media (prefers-reduced-motion: reduce) { .person-card { transition: none; animation: none; } }
</style>
