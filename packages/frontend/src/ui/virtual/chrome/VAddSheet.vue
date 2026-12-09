<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
＋の追加メニューの板（設計 4.6。モック ui/add-sheet.js 全部と、index.html 935〜949 行の写し）。
#v-chrome の直下（VChrome の既定の口のいちばん最後。＋ のすぐ前）に、モックの host.insertBefore(scrim / sheet, button) と同じく 幕・板 の順で置く。
＋ は幕より上（z-index 4）にあるので、開いている間も押して閉じられる。板に別の × は置かず、45° 回って × になった ＋（VChrome の addOpen）・幕・Esc で閉じる。
開いているか・項目・閉じたあとに ＋ へフォーカスを返すかは親（virtual.vue と data/add-flow.ts）が持ち、ここは props で受けて描く。
行を押すと pick、幕と板の中の Esc で close を出す。
- 開くと #v-chrome に add-open を付け（モックの host.classList.toggle）、先頭の行へフォーカスを移す。
- 閉じたら、focusBack か、フォーカスが板の中にあったときは ＋ へ返す（モックの setOpen）。
モックとの違い：字は言語ファイル（_hata._uiV.add）。＋ の名前・aria-expanded・aria-controls は VChrome が持つ（addOpen）。
-->

<template>
<button
	ref="scrimEl"
	type="button"
	:class="c('add-scrim')"
	:tabindex="open ? 0 : -1"
	:aria-label="T.close"
	:aria-hidden="!open"
	@click="emit('close')"
></button>
<div id="add-sheet" ref="sheetEl" :class="c('add-sheet', 'glass')" role="group" :aria-label="T.title" :inert="!open" data-swipe-ignore @keydown="onKeydown">
	<div :class="c('add-head')">
		<span :class="c('add-title')">{{ T.title }}</span>
	</div>
	<div :class="c('add-list')">
		<button v-for="item in items" :key="item.id" type="button" :class="c('add-row')" :data-add="item.id" @click="emit('pick', item.id)">
			<i :class="['ti', `ti-${item.icon}`]" aria-hidden="true"></i>
			<span :class="c('add-copy')"><strong>{{ item.label }}</strong><small>{{ item.desc }}</small></span>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, useCssModule, useTemplateRef, watch } from 'vue';
import type { VAddItem } from '../data/add-flow.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 開いているか */
	open: boolean;
	/** 並べる項目（data/add-flow.ts の addItems） */
	items: readonly VAddItem[];
	/** 閉じたときに ＋ へフォーカスを返すか（×・幕・Esc） */
	focusBack: boolean;
	/** ＋（VChrome の postButton） */
	button: HTMLElement | null;
}>();

const emit = defineEmits<{
	/** 行を押した */
	pick: [id: string];
	/** 幕を押した・板の中で Esc を押した */
	close: [];
}>();

const T = computed(() => i18n.ts._hata._uiV.add);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const sheetEl = useTemplateRef<HTMLElement>('sheetEl');

/** #v-chrome（板の親）の add-open を付け外す */
function setHostOpen(on: boolean) {
	sheetEl.value?.parentElement?.classList.toggle('add-open', on);
}

// 閉じたあとのフォーカスは、板が inert になる前（DOM を書きかえる前）に、板の中にあったかを見る
watch(() => props.open, on => {
	if (on) return;
	const box = sheetEl.value;
	if (props.focusBack || (box != null && box.contains(window.document.activeElement))) props.button?.focus({ preventScroll: true });
}, { flush: 'pre' });

watch(() => props.open, on => {
	setHostOpen(on);
	if (on) sheetEl.value?.querySelector<HTMLElement>('.add-list button')?.focus({ preventScroll: true });
}, { flush: 'post' });

function onKeydown(e: KeyboardEvent) {
	if (e.key !== 'Escape') return;
	e.stopPropagation();
	emit('close');
}

onBeforeUnmount(() => setHostOpen(false));
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

.glass { @include g.glass; }

/* 幕と板（モック index.html 935〜937 行）。どちらも #v-chrome の直下 */
:global(#v-chrome) > .add-scrim { position: absolute; inset: 0; z-index: 3; padding: 0; border: 0; background: rgba(4,6,12,.42); opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .2s, visibility .2s; }
:global(#v-chrome) > .add-sheet { position: absolute; z-index: 3; right: max(14px, env(safe-area-inset-right)); bottom: calc(max(14px, env(safe-area-inset-bottom)) + 30px + 54px + 12px); width: min(440px, calc(100% - 28px)); max-height: calc(100% - 150px - env(safe-area-inset-bottom, 0px)); overflow: auto; overscroll-behavior: contain; border-radius: 28px; padding: 0; opacity: 0; visibility: hidden; pointer-events: none; transform: translateY(14px); transition: opacity .2s, transform .24s cubic-bezier(.2,0,0,1), visibility .24s; scrollbar-width: none; }
:global(#v-chrome.add-open) > .add-scrim, :global(#v-chrome.add-open) > .add-sheet { opacity: 1; visibility: visible; pointer-events: auto; transform: none; }

/* PC：＋ が板のすぐ右にあるとき（VChrome が #v-chrome に data-post-placed と --post-left・--post-bottom を書く）は、板も ＋ の上に開く。
   右の縁を ＋ の右の縁（--post-left + 54px）にそろえ、左右は窓の中（14px の余白）に収める。下は ＋ の上 12px。高さは ＋ の上から窓の上の余白まで */
:global(#v-chrome[data-post-placed]) > .add-sheet { right: auto; left: clamp(14px, calc(var(--post-left) + 54px - min(440px, 100% - 28px)), calc(100% - min(440px, 100% - 28px) - 14px)); bottom: calc(var(--post-bottom) + 54px + 12px); max-height: calc(100% - var(--post-bottom) - 54px - 12px - 14px); }

/* 頭と行（938〜948 行） */
.add-head { padding: 14px 18px 10px; border-bottom: 1px solid rgba(255,255,255,.12); }
.add-title { font-size: 11.5px; font-weight: 800; letter-spacing: .08em; color: var(--ink-dim); }
.add-row { width: 100%; min-height: 56px; display: flex; align-items: center; gap: 13px; padding: 12px 18px; border: 0; border-bottom: 1px solid rgba(255,255,255,.07); background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .15s; }
.add-row:last-child { border-bottom: 0; }
.add-row:hover { background: rgba(255,190,120,.14); }
.add-row:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
.add-row > :global(.ti):first-child { min-width: 24px; font-size: 21px; color: #ffc993; }
.add-row > :global(.ti):last-child { font-size: 16px; color: var(--ink-dim); }
.add-copy { flex: 1; min-width: 0; }
.add-copy strong { display: block; font-size: 14px; font-weight: 800; }
.add-copy small { display: block; margin-top: 2px; font-size: 11px; color: var(--ink-dim); }

/* 動きを減らす設定（949 行の板の分。＋ の絵の分は VChrome） */
@media (prefers-reduced-motion: reduce) { :global(#v-chrome) > .add-sheet { transform: none; } }
</style>
