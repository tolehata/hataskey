<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
お知らせの帯（仕様 7.14。モック ui/announcements.js 70〜117 行の strip・stampedTitle・setBannerItems と update の入れ替え、
index.html 837〜852 行の .la-* の写し）。下の入力バーの上の段（VInputBar の #ann の口）に入る。出す・しまうは入力バーの annWanted。
- 拡声器の絵と、上段に日付（題より大きく）と時刻、下段に題（1 行。入りきらないと端を薄めて › を出す。announce-title.ts の markOverflow）。
- 2 件以上なら 6.5 秒ごとに、もう 1 本の行へふわっと入れ替える（流れる文字にはしない）。数えるのは景色のコマ（V_WORLD の frame）。
- 中身（items）が入れ替わったら、今出ている題が残るならそのまま（数え直す）、消えたら残りの先頭を、もう 1 本の行で出す。
  全部なくなっても字は残す（段がしまわれる間に字が消えないように）。
- 押すと、出ているお知らせを open で渡す（virtual.vue がダイアログで全文を開く）。名前は「お知らせ（日付 時刻）：題」。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<button ref="stripEl" type="button" :class="c('la-strip')" :aria-label="label" @click="onClick">
	<i class="ti ti-speakerphone" aria-hidden="true"></i>
	<span :class="c('la-lines')">
		<span v-for="(a, i) in slots" :key="i" :class="[c('la-line'), on === i ? c('on') : []]">
			<template v-if="a">
				<time :class="c('la-when')" :datetime="iso(a)"><span :class="c('la-date')">{{ parts(a).date }}</span><span :class="c('la-time')">{{ parts(a).time }}</span></time>
				<span :class="c('la-titlerow')"><span :class="c('la-ttl')">{{ a.title }}</span><i :class="['ti', 'ti-chevron-right', ...c('la-more')]" aria-hidden="true"></i></span>
			</template>
		</span>
	</span>
</button>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { announceStamp, announceStampParts } from '../logic/announce-stamp.js';
import { V_WORLD } from '../inject.js';
import { markOverflow } from './announce-title.js';
import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';

type Announcement = Misskey.entities.Announcement;

const props = defineProps<{
	/** 帯に出すお知らせ（並びのまま入れ替える。virtual.vue の useAnnouncementFlow の banners） */
	items: readonly Announcement[];
}>();

const emit = defineEmits<{
	/** 帯を押した：出ているお知らせ */
	open: [a: Announcement];
}>();

/** 入れ替えの間（モック announcements.js の BANNER_SWAP_MS） */
const BANNER_SWAP_MS = 6500;

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const world = inject(V_WORLD, null);
const stripEl = useTemplateRef<HTMLButtonElement>('stripEl');

const at = (a: Announcement) => Date.parse(a.createdAt) || 0;
const iso = (a: Announcement) => new Date(at(a)).toISOString();
const parts = (a: Announcement) => announceStampParts(at(a));

/** 2 本の行の中身（入れ替えるとき、前の行は字を残したまま薄れる） */
const slots = shallowRef<readonly [Announcement | null, Announcement | null]>([null, null]);
/** 出ている行（まだ何も出していなければ null） */
const on = ref<0 | 1 | null>(null);
/** 出ているお知らせ */
const shown = computed(() => (on.value == null ? null : slots.value[on.value]));
const label = computed(() => {
	const a = shown.value;
	return a ? i18n.tsx._hata._uiV.announcements.banner({ stamp: announceStamp(at(a)), title: a.title }) : undefined;
});

let list: readonly Announcement[] = props.items;
let index = 0;
let elapsed = 0;
let showA = true;
let disposed = false;

/** 題の行が入りきらないかを測り直す（帯の幅が変わった・字が読み込めた・中身を替えた） */
function markLines() {
	for (const row of stripEl.value?.querySelectorAll('.la-titlerow') ?? []) markOverflow(row, c('over'));
}

/** 今の番のお知らせを、出す側の行に入れて出す */
function setText() {
	const a = list[index % list.length];
	const i = showA ? 0 : 1;
	const next: [Announcement | null, Announcement | null] = [...slots.value];
	next[i] = a;
	slots.value = next;
	on.value = i;
	void nextTick(markLines);
}

if (list.length) setText();

// 中身が入れ替わった：今出ている題が残るならそのまま（数え直す）。消えたら残りの先頭へ、もう 1 本の行で
watch(() => props.items, next => {
	const cur = list.length ? list[index % list.length] : null;
	list = next;
	if (!next.length) return;
	const keep = cur ? next.findIndex(a => a.id === cur.id) : -1;
	index = keep >= 0 ? keep : 0;
	elapsed = 0;
	if (keep < 0) {
		showA = !showA;
		setText();
	}
});

const offFrame = world?.events.on('frame', f => {
	if (list.length < 2) return;
	elapsed += f.dt;
	if (elapsed > BANNER_SWAP_MS) {
		elapsed = 0;
		index++;
		showA = !showA;
		setText();
	}
});

function onClick() {
	if (shown.value) emit('open', shown.value);
}

let ro: ResizeObserver | null = null;

onMounted(() => {
	// 帯の幅が変わったら、題が入りきるかを測り直す
	if (typeof ResizeObserver !== 'undefined' && stripEl.value) {
		ro = new ResizeObserver(markLines);
		ro.observe(stripEl.value);
	}
	void window.document.fonts?.ready.then(() => {
		if (!disposed) markLines();
	});
	markLines();
});

onBeforeUnmount(() => {
	disposed = true;
	offFrame?.();
	ro?.disconnect();
});
</script>

<style lang="scss" module>
/* モック index.html 837〜852 行 */
.la-strip { display: flex; align-items: center; gap: 12px; margin: 0; padding: 0 16px 2px 17px; border: 0; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .2s; }
.la-strip:hover { background: rgba(255,255,255,.05); }
.la-strip:focus-visible { outline: 2px solid var(--cool); outline-offset: -5px; border-radius: 20px; }
.la-strip > :global(.ti) { flex: none; font-size: 18px; color: #ffc993; }
.la-lines { position: relative; flex: 1; min-width: 0; align-self: stretch; }
.la-line { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: 1px; min-width: 0; opacity: 0; transform: translateY(5px); transition: opacity .5s ease, transform .5s cubic-bezier(.2,.8,.2,1); }
.la-line.on { opacity: 1; transform: none; }
.la-when { display: flex; align-items: baseline; gap: 7px; font-variant-numeric: tabular-nums; }
.la-date { font-size: 17px; font-weight: 600; line-height: 1.25; letter-spacing: .01em; color: rgba(255, 224, 190, .96); }
.la-time { font-size: 12px; line-height: 1.25; color: var(--ink-dim); }
.la-titlerow { display: flex; align-items: center; gap: 4px; min-width: 0; }
.la-ttl { flex: 1; min-width: 0; font-size: 13px; line-height: 1.4; white-space: nowrap; overflow: hidden; }
.la-more { display: none; flex: none; font-size: 14px; color: var(--ink-dim); }
.la-titlerow.over > .la-more { display: block; }
.la-titlerow.over > .la-ttl { -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent); }
@media (prefers-reduced-motion: reduce) { .la-line { transform: none; transition: opacity .2s ease; } }

/* 人が書いた題は、今の字のまま（モック 48 行） */
.la-ttl { font-family: var(--font-content); }
</style>
