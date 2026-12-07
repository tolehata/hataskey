<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
お知らせのダイアログ（仕様 7.14・小さなUI 仕様 5.6。モック ui/announcements.js 118〜330 行の openDialog・updateDialog・burst と、
index.html 444〜465 行の .glass3d・.ann-* の写し）。1 件ごとに作り直す（virtual.vue が開くたびの番号を key にする）。
- 手すりの向こう、海の上に、題だけのガラスの帯が降りてきて（1.4 秒）、少し止まり（0.3 秒）、下へ伸びて本文を見せる（0.7 秒）。
  時間の流れは移した logic/announce-phases.js。毎コマ（景色の frame）進め、降りる度合い・本文の開き具合・板の大きさを景色に渡す（setAnnouncementPose）。
  3D の置き場（見ている向きの正面、火の向こうと同じ距離）・画面に収める縮め方（logic/dialog-fit.js）は景色がする。景色の薄暗さ（dim）もここから渡す。
- 中身は景色の CSS3D の入れ物（announcementHost）へ Teleport で描く。文字は HTML のままなので、くっきり読め、読み上げにも乗る。
  本文は本物の Mfm（Task 22 と同じ。DOM と class はモックのまま）。題はモックと同じく素の字（欠片の絵 world/ann-texture.js も題の字を描く）。
- 右下の丸いチェック（名前は、既読の確認が要るものは「読みました」、ほかは「わかった」）で confirm（既読にする。virtual.vue の useAnnouncementFlow）。
  通ったら丸の中が満ち、本文が題にしまわれ、チェックは題の右端に収まる。そのあと景色が粒にして霧散させる（shatter）。消え終わったら done。
  通らなければ（既読にできなかった）閉じない（もう一度押せる）。動きを減らす設定では、本文は最初から出ていて、チェックのあとは 0.3 秒で薄れて消える。
- 伸びきったらチェックにフォーカスを移す（文字を打っている人のフォーカスは奪わない）。閉じ始めたら、開く前にいた所へフォーカスを戻す。
- 板の大きさ（板の中の px）は、変わったときだけ受け取る（ResizeObserver。毎コマ offsetHeight を読まない）。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける
（景色の読みやすさの調整 world/readability.js は .glass3d、欠片の絵は .ann-head・.ann-when・.ann-title・.ann-check の素の名前で探す）。
-->

<template>
<Teleport v-if="host" :to="host">
	<div ref="boxEl" :class="c('ann-dialog', 'glass3d')" role="dialog" aria-modal="true" :aria-label="announcement.title" :inert="checked">
		<div ref="headEl" :class="c('ann-head')">
			<i class="ti ti-speakerphone" aria-hidden="true"></i>
			<!-- 上段に日付と時刻、下段に題（板では題を折り返して全部見せる） -->
			<div :class="c('ann-head-text')">
				<time :class="c('ann-when')" :datetime="iso">{{ stamp }}</time>
				<h3 :class="c('ann-title')">{{ announcement.title }}</h3>
			</div>
		</div>
		<div ref="bodyEl" :class="c('ann-body')">
			<div ref="bodyInEl" :class="c('ann-body-in')">
				<div v-if="announcement.imageUrl" ref="imageEl" :class="c('ann-image')"><img :src="announcement.imageUrl" alt=""></div>
				<p ref="textEl" :class="c('ann-text')"><Mfm :text="announcement.text"/></p>
			</div>
		</div>
		<button ref="checkEl" type="button" :class="[c('ann-check'), checked ? c('filled') : []]" :tabindex="checked ? -1 : undefined" :aria-label="checkName" :title="checkName" @click="onCheck">
			<i class="ti ti-check" aria-hidden="true"></i>
		</button>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, useCssModule, useTemplateRef } from 'vue';
import { createAnnounceTimeline } from '../logic/announce-phases.js';
import { announceStamp } from '../logic/announce-stamp.js';
import { V_WORLD } from '../inject.js';
import type * as Misskey from 'cherrypick-js';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';

type Announcement = Misskey.entities.Announcement;

const props = defineProps<{
	announcement: Announcement;
	/** 動きを減らす設定（本文は最初から出ていて、チェックのあとは薄れて消える） */
	calm?: boolean;
	/** 丸いチェックを押した：既読にして知らせる。閉じてよければ true（virtual.vue の useAnnouncementFlow） */
	confirm: (a: Announcement) => Promise<boolean>;
}>();

const emit = defineEmits<{
	/** チェックが通って、閉じ始めた（もうほかの案内を止めない） */
	closing: [];
	/** 消え終わった（景色の形と薄暗さは戻してある） */
	done: [];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const world = inject(V_WORLD, null);
/** 景色の CSS3D の入れ物（景色を始める前から同じ要素） */
const host = world?.announcementHost() ?? null;

const at = computed(() => Date.parse(props.announcement.createdAt) || 0);
const iso = computed(() => new Date(at.value).toISOString());
const stamp = computed(() => announceStamp(at.value));
const checkName = computed(() => (props.announcement.needConfirmationToRead ? i18n.ts._hata._uiV.announcements.read : i18n.ts._hata._uiV.announcements.ok));

const boxEl = useTemplateRef<HTMLElement>('boxEl');
const headEl = useTemplateRef<HTMLElement>('headEl');
const bodyEl = useTemplateRef<HTMLElement>('bodyEl');
const bodyInEl = useTemplateRef<HTMLElement>('bodyInEl');
const imageEl = useTemplateRef<HTMLElement>('imageEl');
const textEl = useTemplateRef<HTMLElement>('textEl');
const checkEl = useTemplateRef<HTMLButtonElement>('checkEl');

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
/** チェックを押せる段（開く途中と開いた）。この間はほかの案内を止める */
const OPENING: readonly string[] = ['descend', 'pause', 'expand', 'open'];

// 動きを減らす設定は開いたときのまま（1 件ごとに作り直すので、途中で替わることはない）
// eslint-disable-next-line vue/no-setup-props-reactivity-loss
const tl = createAnnounceTimeline({ reduceMotion: props.calm });
/** 板の大きさ（板の中の px）。fullH は本文を伸ばしきった高さ */
let size: { boxW: number; padT: number; headH: number; bodyH: number; checkH: number; fullH: number } | null = null;
/** 伸びきってチェックにフォーカスを移したか */
let focused = false;
/** 欠片に入れ替えを頼んだ（1）・景色が帯を消した（2） */
let burst = 0;
let finished = false;
let disposed = false;
/** confirm の返事を待っている */
let pending = false;
/** チェックが通った（丸が満ち、板はもう押せない） */
const checked = ref(false);
/** 板の要素に最後に書いた値（変わったときだけ書く） */
const written = new Map<string, string>();
// 閉じたら、開く前にいた場所へフォーカスを戻す
const active = window.document.activeElement;
const back = active instanceof HTMLElement && active !== window.document.body ? active : null;

/** 値が変わったときだけ、板の要素の style に書く */
function put(key: string, el: HTMLElement | null, prop: string, v: string) {
	if (!el || written.get(key) === v) return;
	written.set(key, v);
	el.style.setProperty(prop, v);
}

/** openness の a〜b の間で、下から 12px 浮かび上がる */
function reveal(key: string, el: HTMLElement | null, openness: number, a: number, b: number) {
	if (!el) return;
	const p = easeOut((openness - a) / (b - a));
	put(`${key}o`, el, 'opacity', p.toFixed(3));
	put(`${key}t`, el, 'transform', p >= 1 ? 'none' : `translateY(${((1 - p) * 12).toFixed(2)}px)`);
}

function measure() {
	const box = boxEl.value, head = headEl.value, bodyIn = bodyInEl.value, check = checkEl.value;
	if (!box || !head || !bodyIn || !check) return;
	const cs = window.getComputedStyle(box);
	const px = (v: string) => parseFloat(v) || 0;
	const edge = px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
	const headH = head.offsetHeight;
	const bodyH = bodyIn.offsetHeight;
	size = { boxW: box.offsetWidth, padT: px(cs.paddingTop), headH, bodyH, checkH: check.offsetHeight, fullH: edge + headH + bodyH };
}

/** 散り始め：景色が、消える直前の帯を絵にして粒に入れ替える。ほどけ始める所は、題の右端に収まったチェックの中心 */
function startShatter() {
	const box = boxEl.value, check = checkEl.value;
	if (!world || !box || !check) return;
	burst = 1;
	const border = parseFloat(window.getComputedStyle(box).borderTopWidth) || 0;
	const origin = { x: border + check.offsetLeft + check.offsetWidth / 2, y: border + (size?.padT ?? 0) + (size?.headH ?? 0) / 2 };
	void world.shatter(box, origin).then(() => {
		// 景色が帯を消した（粒が描かれ始めた）
		if (burst === 1) burst = 2;
	});
}

/** 景色の形と薄暗さを戻す */
function release() {
	world?.setAnnouncementPose(null);
	world?.dim(0);
}

function finish() {
	if (finished) return;
	finished = true;
	offFrame?.();
	release();
	emit('done');
}

/** 毎コマ：時間の流れから、本文の高さ・チェックの位置・薄暗さを決め、降りる度合いと板の大きさを景色に渡す */
function step(dt: number) {
	if (!world) return;
	tl.update(dt);
	if (tl.phase === 'done') {
		finish();
		return;
	}
	// 動きを減らす設定では粒にしない（散る段に入らず、薄れて消える）
	if (!props.calm && tl.phase === 'shatter' && burst === 0) startShatter();
	// 粒に入れ替わったら、帯は景色が隠している。薄暗さだけ戻していく
	if (burst === 2) {
		world.dim(easeOut(tl.descend) * (1 - tl.shatter));
		return;
	}
	// 伸びきったら、チェックにフォーカスを移す。文字を打っている人のフォーカスは奪わない（次の Enter で、読まずに閉じてしまうので）
	if (tl.phase === 'open' && !focused) {
		focused = true;
		const f = window.document.activeElement;
		const typing = f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement;
		if (!typing) checkEl.value?.focus({ preventScroll: true });
	}

	const arrive = easeOut(tl.descend);
	let k = arrive; // 板の見え方と、景色の薄暗さ
	let shown = arrive;
	if (tl.phase === 'shatter') {
		k = arrive * (1 - tl.shatter);
	} else if (tl.phase === 'fade') {
		k = arrive * (1 - tl.fade);
		shown = k;
	}

	// 本文の高さ・中身の浮かび上がり・チェックの位置
	const shownBody = tl.body; // 本文の見えている割合（伸びる・しまう曲線は時間の流れの側で決める）
	const sz = size;
	const check = checkEl.value;
	if (sz) {
		put('bodyH', bodyEl.value, 'height', `${(shownBody * sz.bodyH).toFixed(2)}px`);
		// チェック：本文の右下（開いたとき）から、題の右端・縦は題の中央（しまったとき）へ。本文の縁と一緒に動かす
		const yClosed = sz.padT + sz.headH / 2 - sz.checkH / 2;
		const yOpen = sz.padT + sz.headH + sz.bodyH - sz.checkH;
		const appear = OPENING.includes(tl.phase) ? easeOut((tl.openness - 0.4) / 0.6) : 1;
		const y = yClosed + (yOpen - yClosed) * shownBody + (1 - appear) * 12;
		put('checkT', check, 'transform', `translateY(${y.toFixed(2)}px)`);
		put('checkO', check, 'opacity', appear.toFixed(3));
	}
	// 中身の浮かび上がり。開くときは時間どおり（openness）、しまうときは見えている高さに合わせて薄れる。
	// 開く間は openness ≦ body、しまう間は body のほうが先に小さくなるので、小さいほうを使えば押した瞬間も続けて動く
	const shownBy = Math.min(tl.openness, shownBody);
	reveal('img', imageEl.value, shownBy, 0, 0.6);
	reveal('txt', textEl.value, shownBy, 0.2, 0.8);
	// 押したら、丸の中が満ち、チェックが描かれる（0.25 秒）
	put('fill', check, '--ann-fill', easeOut(tl.fill).toFixed(3));
	put('draw', check, '--ann-draw', easeOut((tl.fill - 0.15) / 0.85).toFixed(3));
	put('op', boxEl.value, 'opacity', shown.toFixed(3));
	put('blur', boxEl.value, 'filter', arrive >= 1 ? 'none' : `blur(${((1 - arrive) * 6).toFixed(2)}px)`);

	world.setAnnouncementPose({ arrive, body: shownBody, size: sz ? { boxW: sz.boxW, fullH: sz.fullH, bodyH: sz.bodyH } : null });
	world.dim(k);
}

/** 丸いチェック：既読にできたら、満ちて閉じ始める。できなければ閉じない */
async function onCheck() {
	if (pending || checked.value || !OPENING.includes(tl.phase)) return;
	pending = true;
	let ok = false;
	try {
		ok = await props.confirm(props.announcement);
	} finally {
		pending = false;
	}
	if (!ok || disposed || !tl.check()) return;
	checked.value = true;
	if (back?.isConnected && !back.closest('[inert]')) back.focus({ preventScroll: true });
	emit('closing');
}

let offFrame: (() => void) | null = null;
let ro: ResizeObserver | null = null;

onMounted(() => {
	measure();
	if (typeof ResizeObserver !== 'undefined') {
		ro = new ResizeObserver(measure);
		for (const el of [headEl.value, bodyInEl.value, checkEl.value]) if (el) ro.observe(el);
	}
	if (world) offFrame = world.events.on('frame', f => step(f.dt));
});

onBeforeUnmount(() => {
	disposed = true;
	ro?.disconnect();
	// 途中で外れた（ほかのお知らせに替わった・画面を閉じた）ら、景色の形と薄暗さを戻す
	if (!finished) {
		finished = true;
		offFrame?.();
		release();
	}
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 空間のお知らせ（CSS3D。モック index.html 446 行の .glass3d と、読みやすさの 87・88 行、:root.no-blur の 476・477 行） */
.glass3d {
	background: linear-gradient(170deg, rgba(255,255,255,calc(.16 * var(--rd-sheen,1))), rgba(255,255,255,calc(.05 * var(--rd-sheen,1))) 45%, rgba(255,210,160,calc(.06 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0)));
	-webkit-backdrop-filter: blur(22px) saturate(1.5);
	backdrop-filter: blur(22px) saturate(1.5);
	border: 2px solid rgba(255,255,255,.22);
	box-shadow: inset 0 2px 0 rgba(255,255,255,.25), 0 30px 80px rgba(0,0,0,.35);
	color: var(--ink);
	font-family: var(--font);

	@include g.readability-ink-dim;
	@include g.readability-text-shadow;

	:global(html.no-blur) & {
		-webkit-backdrop-filter: none !important;
		backdrop-filter: none !important;
		background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), linear-gradient(160deg, rgba(40,46,60,.86), rgba(18,22,32,.84));
	}
}

/* モック 447〜465 行 */
.ann-when { font-family: var(--font); font-size: 36px; line-height: 1.2; letter-spacing: .04em; color: rgba(255, 228, 196, .74); text-shadow: 0 0 10px rgba(255, 190, 120, .3); font-variant-numeric: tabular-nums; }
.ann-dialog { width: 1000px; border-radius: 44px; padding: 34px 48px 38px 56px; position: relative; --ann-check: 92px; }
.ann-head { display: flex; align-items: center; gap: 20px; min-height: var(--ann-check); padding-right: calc(var(--ann-check) + 22px); }
.ann-head > :global(.ti) { flex: none; font-size: 46px; color: var(--warm); text-shadow: 0 0 18px rgba(255,180,100,.8); }
.ann-head-text { flex: 1; min-width: 0; display: grid; gap: 6px; }
.ann-head .ann-when { font-size: 28px; }
.ann-title { margin: 0; font-size: 50px; font-weight: 650; letter-spacing: .02em; line-height: 1.35; }
.ann-body { height: 0; overflow: hidden; }
.ann-body-in { display: grid; gap: 24px; padding: 22px 0 calc(var(--ann-check) + 6px); }
.ann-image { height: 300px; border-radius: 26px; background: radial-gradient(circle at 70% 30%, rgba(255,214,150,.9), rgba(255,140,80,.4) 30%, transparent 60%), linear-gradient(160deg, #1d2b48, #4b3a52 55%, #c07a4a); }
.ann-text { margin: 0; font-size: 32px; line-height: 1.8; color: rgba(244,239,232,.86); }
.ann-image, .ann-text { opacity: 0; will-change: opacity, transform; }
/* 丸いチェック。押すと丸の中が満ち（--ann-fill）、チェックが左から描かれる（--ann-draw） */
.ann-check { position: absolute; top: 0; right: 48px; width: var(--ann-check); height: var(--ann-check); padding: 0; border-radius: 50%; display: grid; place-items: center; cursor: pointer; font: inherit; color: #ffe6c4; background: radial-gradient(circle at 50% 30%, rgba(255,226,180,.22), rgba(255,170,90,.08) 70%); border: 3px solid rgba(255,212,160,.85); box-shadow: 0 0 30px rgba(255,170,90,.35), inset 0 2px 0 rgba(255,255,255,.28); opacity: 0; transition: background-color .2s ease, box-shadow .2s ease; }
.ann-check::before { content: ''; position: absolute; inset: -3px; border-radius: 50%; background: radial-gradient(circle at 50% 28%, #ffe3b4, #ffb465 62%, #f39445); box-shadow: 0 0 44px rgba(255,170,90,.7), inset 0 2px 0 rgba(255,255,255,.55); transform: scale(var(--ann-fill, 0)); opacity: min(1, calc(var(--ann-fill, 0) * 4)); }
.ann-check :global(.ti) { position: relative; font-size: 50px; text-shadow: 0 0 14px rgba(255,190,120,.7); }
.ann-check.filled :global(.ti) { color: #2a1206; text-shadow: none; clip-path: inset(-10% calc((1 - var(--ann-draw, 0)) * 100%) -10% -10%); }
.ann-check:hover:not(.filled) { box-shadow: 0 0 44px rgba(255,170,90,.6), inset 0 2px 0 rgba(255,255,255,.35); }
.ann-check:focus-visible { outline: 4px solid var(--cool); outline-offset: 6px; }

/* 人が書いた文（題・本文）は、今の字のまま（モック 48 行） */
.ann-title, .ann-text { font-family: var(--font-content); }

/* 本物のお知らせの絵（モックの .ann-image は作り物の絵の地。絵は同じ枠いっぱいに敷き、読み込むまでは地が見える） */
.ann-image > img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: inherit; }
</style>
