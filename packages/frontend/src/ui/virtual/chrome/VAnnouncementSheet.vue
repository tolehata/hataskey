<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
お知らせの一覧の板（仕様 7.14・R25。モック main.js 586〜606 行の openAnnouncementSheet と、index.html 319〜334 行の .ann-sheet・.as-* の写し）。
右上の「お知らせ」（全部読んだら鐘の左に出る。VChrome の annButton）と、左メニューの「お知らせ」から開く。右上の島の胴を板にする（VChrome の openSheet。
閉じるは「お知らせ」のボタンそのものが ×）。
- 一覧は本物の有効なお知らせ（load。virtual.vue が useAnnouncements の all を渡す）。読み終えてから、行の数の高さ（5 行まで。多いと中で送る）で開く。
  読んでいる間にもう一度押されたら、読み終えても開かない。読めなければ開かず「お知らせを読み込めませんでした」と知らせる。
  1 件もなければ 1 行の板に「お知らせはありません」（モックは作り物のお知らせがいつもあるので、この文はない）。
- 行：拡声器の絵と、上段に日付（題より大きく）と時刻、下段に題（1 行。入りきらないと端を薄めて ›。announce-title.ts の markOverflow を、板に描けてから測る）。
- 行を押すと、板を閉じて（フォーカスは戻さない）、pick でそのお知らせを渡す（virtual.vue がダイアログで開く）。
DOM・class 名・aria・CSS の値はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<Teleport v-if="bodyEl && chrome?.shownKey.value === KEY" :to="bodyEl">
	<div ref="listEl" :class="c('ann-sheet')">
		<p v-if="items.length === 0" :class="c('as-empty')">{{ T.empty }}</p>
		<button v-for="a in items" :key="a.id" type="button" :class="c('as-row')" :data-ann="a.id" @click="onRow(a)">
			<i class="ti ti-speakerphone" aria-hidden="true"></i>
			<span :class="c('as-text')">
				<time :class="c('as-when')" :datetime="iso(a)"><span :class="c('as-date')">{{ parts(a).date }}</span><span :class="c('as-time')">{{ parts(a).time }}</span></time>
				<span :class="c('as-titlerow')"><span :class="c('as-ttl')">{{ a.title }}</span><i :class="['ti', 'ti-chevron-right', ...c('as-more')]" aria-hidden="true"></i></span>
			</span>
		</button>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { announceStampParts } from '../logic/announce-stamp.js';
import { V_ACTIONS, V_CHROME } from '../inject.js';
import { markOverflow } from './announce-title.js';
import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';

type Announcement = Misskey.entities.Announcement;

const props = defineProps<{
	/** 有効なお知らせの一覧を読む（virtual.vue の useAnnouncements の all） */
	load: () => Promise<Announcement[]>;
}>();

const emit = defineEmits<{
	/** 行を押した（板は閉じてある） */
	pick: [a: Announcement];
}>();

const KEY = 'announcements';
const T = computed(() => i18n.ts._hata._uiV.announcements);

const chrome = inject(V_CHROME, null);
const actions = inject(V_ACTIONS, null);
const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const bodyEl = computed(() => chrome?.sheetBody.value ?? null);
const listEl = useTemplateRef<HTMLElement>('listEl');

const at = (a: Announcement) => Date.parse(a.createdAt) || 0;
const iso = (a: Announcement) => new Date(at(a)).toISOString();
const parts = (a: Announcement) => announceStampParts(at(a));

/** 板に出す一覧（読んだ順のまま） */
const items = shallowRef<Announcement[]>([]);
/** 読むたびに増える（読んでいる間に閉じた・押し直したら、前の読みは捨てる） */
let seq = 0;
let loading = false;
let disposed = false;

/** 開いている（か、前の板が縮み終わるのを待っている） */
const isOpen = computed(() => {
	const opener = chrome?.sheetOpener.value ?? null;
	return opener != null && opener === chrome?.annButton.value;
});

function open() {
	if (!chrome || isOpen.value || loading) return;
	const mine = ++seq;
	loading = true;
	props.load().then(list => {
		if (disposed || mine !== seq) return;
		loading = false;
		const opener = chrome.annButton.value;
		if (!opener) return;
		items.value = list;
		chrome.openSheet({ key: KEY, label: T.value.label, opener, rows: Math.max(1, list.length) });
	}, () => {
		if (disposed || mine !== seq) return;
		loading = false;
		actions?.toast(T.value.loadFailed);
	});
}

/** focusBack: 「お知らせ」・Esc で閉じたら、「お知らせ」にフォーカスを戻す */
function close(focusBack = true) {
	// 読んでいる途中なら、読み終えても開かない
	seq++;
	loading = false;
	if (isOpen.value) chrome?.closeSheet(focusBack);
}

function toggle() {
	if (isOpen.value || loading) close();
	else open();
}

function onRow(a: Announcement) {
	chrome?.closeSheet(false);
	emit('pick', a);
}

/** 題の行が入りきらないかを測る（板の幅が決まってから） */
function markRows() {
	for (const row of listEl.value?.querySelectorAll('.as-titlerow') ?? []) markOverflow(row, c('over'));
}

let ro: ResizeObserver | null = null;

// 板に描けたら測り、幅が変わったら測り直す
watch(listEl, el => {
	ro?.disconnect();
	ro = null;
	if (!el) return;
	void nextTick(markRows);
	if (typeof ResizeObserver !== 'undefined') {
		ro = new ResizeObserver(markRows);
		ro.observe(el);
	}
});
watch(items, () => { void nextTick(markRows); });

onBeforeUnmount(() => {
	disposed = true;
	ro?.disconnect();
});

defineExpose({ open, close, toggle, isOpen });
</script>

<style lang="scss" module>
/* モック index.html 319〜334 行 */
.ann-sheet { display: grid; grid-template-columns: minmax(0, 1fr); }
.as-row { display: flex; align-items: center; gap: 11px; min-width: 0; height: 52px; padding: 0 12px; border: 0; border-radius: 15px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background .2s; }
.as-row:hover { background: rgba(255,255,255,.08); }
.as-row:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
.as-row :global(.ti) { flex: none; font-size: 18px; color: #ffc993; }
.as-text { flex: 1; min-width: 0; display: grid; gap: 1px; }
/* 上段に日付と時刻、下段に題（1 行。入りきらないと端を薄めて ›） */
/* 日付は題より大きく（2026/12/04 の形。2026-12-05 利用者の指示）、時刻は小さく */
.as-when { display: flex; align-items: baseline; gap: 6px; font-family: var(--font); font-variant-numeric: tabular-nums; }
.as-date { font-size: 14.5px; font-weight: 600; line-height: 1.25; color: rgba(255, 224, 190, .94); }
.as-time { font-size: 11px; line-height: 1.25; color: var(--ink-dim); }
.as-titlerow { display: flex; align-items: center; gap: 4px; min-width: 0; }
.as-ttl { flex: 1; min-width: 0; font-size: 13px; line-height: 1.35; white-space: nowrap; overflow: hidden; }
.as-row .as-more { display: none; flex: none; font-size: 15px; color: var(--ink-dim); }
.as-titlerow.over > .as-more { display: block; }
.as-titlerow.over > .as-ttl { -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent); }

/* 人が書いた題は、今の字のまま（モック 48 行） */
.as-ttl { font-family: var(--font-content); }

/* 1 件もないとき（モックにはない。1 行の高さの真ん中に、通知の一覧の空の文と同じ字で） */
.as-empty { display: flex; align-items: center; justify-content: center; height: 52px; margin: 0; font-size: 13px; color: var(--ink-dim); }
</style>
