<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
下のページの点（モック ui/swipe.js の createPageDots と index.html の .page-dots・.page-dot の写し）。
names は点の名前（左から。page-dots.ts の dotNames）、icons は点の番号と Tabler の絵の名前（その点は丸ではなく絵になる。焚き火のページなど）、
current は今の点の番号。押すと pick(番号)。点が 1 つ以下なら隠す。
点を 500ms 押し続けて 8px 以上動かなければ ringEdit（ページを並べる画面を開く。押した点を渡し、閉じたらそこへフォーカスを返す）。そのあとの click は 1 回だけ捨てる。
タッチの長押しで出る右クリックのメニューは、点の上では出さない。
組み直しても（名前が変わっても・点が減っても）、フォーカスのあった点は同じ番号の点（なければ最後の点）に残す。
外から（親の [#chrome] の透明・隠す規則）選べるように、モックと同じ class 名（page-dots・page-dot・icon・on）も素のまま付ける。
-->

<template>
<nav
	ref="navEl"
	:class="[$style['page-dots'], 'page-dots']"
	:aria-label="i18n.ts._hata._uiV.pageDots.label"
	:hidden="names.length < 2"
	@pointerdown="onPointerDown"
	@pointermove="onPointerMove"
	@pointerup="stop"
	@pointercancel="stop"
	@pointerleave="stop"
	@click.capture="onClickCapture"
	@contextmenu="onContextMenu"
>
	<button
		v-for="(name, i) in names"
		:key="i"
		type="button"
		:class="[$style['page-dot'], 'page-dot', { [$style.icon]: !!icons[i], icon: !!icons[i], [$style.on]: i === current, on: i === current }]"
		:aria-label="name"
		:aria-current="i === current ? 'page' : 'false'"
		:title="name"
		@click="emit('pick', i)"
	>
		<i v-if="icons[i]" :class="`ti ti-${icons[i]}`" aria-hidden="true"></i>
	</button>
</nav>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onBeforeUpdate, onUpdated, useTemplateRef } from 'vue';
import { i18n } from '@/i18n.js';

defineProps<{
	/** 点の名前（左から） */
	names: string[];
	/** 絵にする点（点の番号 → Tabler の絵の名前） */
	icons: Record<number, string>;
	/** 今の点の番号 */
	current: number;
}>();
const emit = defineEmits<{
	pick: [index: number];
	/** 点を長押しした（ページを並べる画面を開く。dot は押した点） */
	ringEdit: [dot: HTMLElement];
}>();

const navEl = useTemplateRef<HTMLElement>('navEl');

// 長押し：押した場所から 8px 動くか、離すか、500ms たつまで見る。たったら、続く click を 1 回だけ捨てる
let hold: { x: number; y: number; id: number; timer: number } | null = null;
let swallow = false;

function stop() {
	if (hold) {
		window.clearTimeout(hold.timer);
		hold = null;
	}
}

const dotOf = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('button') : null);

function onPointerDown(e: PointerEvent) {
	const dot = e.button === 0 ? dotOf(e) : null;
	if (!dot) return;
	stop();
	swallow = false;
	hold = { x: e.clientX, y: e.clientY, id: e.pointerId, timer: window.setTimeout(() => { hold = null; swallow = true; emit('ringEdit', dot); }, 500) };
}

function onPointerMove(e: PointerEvent) {
	if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) >= 8) stop();
}

// 長押しのあとの click（離したときに来る）を捨てる
function onClickCapture(e: MouseEvent) {
	if (swallow) {
		swallow = false;
		e.stopPropagation();
		e.preventDefault();
	}
}

// タッチの長押しで出る右クリックのメニューも出さない
function onContextMenu(e: MouseEvent) {
	if (dotOf(e)) e.preventDefault();
}

// 組み直したら、フォーカスのあった点は同じ番号の点へ（点が減っていれば最後の点へ）
let focused = -1;
onBeforeUpdate(() => {
	focused = [...(navEl.value?.children ?? [])].indexOf(window.document.activeElement as Element);
});
onUpdated(() => {
	if (focused < 0) return;
	const dots = navEl.value?.children;
	if (dots?.length) (dots[Math.min(focused, dots.length - 1)] as HTMLElement).focus();
	focused = -1;
});
onBeforeUnmount(stop);

</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* ページの点（モック index.html の 601〜611 行） */
.page-dots { @include g.readability-ink-dim; @include g.readability-panel-btn; }
.page-dots[hidden] { display: none; }
.page-dots { position: absolute; left: 50%; bottom: max(10px, env(safe-area-inset-bottom)); transform: translateX(-50%); display: flex; gap: 4px; padding: 4px 8px; filter: drop-shadow(0 0 calc(var(--rd-shadow, 0) * 4px) rgba(0,0,0,.6)); }
.page-dot { width: 22px; height: 22px; border: 0; background: none; padding: 0; cursor: pointer; display: grid; place-items: center; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
.page-dot::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,.4); transition: all .3s; }
.page-dot.on::before { width: 18px; border-radius: 3px; background: var(--theme-accent); box-shadow: 0 0 8px color-mix(in srgb, var(--theme-accent) 55%, transparent); }
/* 焚き火のページの点はアイコン。ほかの点と同じ薄さで、そのページにいるときは暖かい色に灯る */
.page-dot.icon { width: 26px; }
.page-dot.icon::before { display: none; }
.page-dot.icon :global(.ti) { font-size: 17px; line-height: 1; color: rgba(255,255,255,.5); transition: color .3s, text-shadow .3s, transform .3s; }
.page-dot.icon.on :global(.ti) { color: var(--theme-accent); text-shadow: 0 0 8px color-mix(in srgb, var(--theme-accent) 60%, transparent); transform: scale(1.12); }
</style>
