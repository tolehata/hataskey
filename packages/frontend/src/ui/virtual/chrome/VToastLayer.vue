<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
画面の上の真ん中の知らせの層（設計 6.4。モック index.html の #toast の層と、ui/people.js の toast の写し）。
操作の知らせはふだん VChrome が右上の島に出す（VActions.toast）。島がまだ測れていない（起動の直後など）ときだけ、
VChrome の toast の知らせが virtual.vue の onToast に来て、ここへ出す（モックの setToastSink で受け取れなかったときと同じ）。
前の知らせは、新しいものと重ならないように先に上へ抜ける（leaving）。起動の間は virtual.vue の規則で隠す。
-->

<template>
<div id="v-toast" :class="$style.layer" aria-live="polite">
	<div v-for="t in toasts" :key="t.id" :class="[...c('toast', 'glass'), ...(t.leaving ? c('leaving') : [])]" :style="t.faded ? { opacity: '0' } : undefined">{{ t.text }}</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, useCssModule } from 'vue';

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

type Toast = { id: number; text: string; leaving: boolean; faded: boolean };
const toasts = ref<Toast[]>([]);
let nextId = 0;
const timers = new Set<number>();

function later(fn: () => void, ms: number) {
	const id = window.setTimeout(() => {
		timers.delete(id);
		fn();
	}, ms);
	timers.add(id);
}

function drop(id: number) {
	toasts.value = toasts.value.filter(t => t.id !== id);
}

/** 知らせを出す（2.2 秒で薄れ、2.8 秒で消える） */
function show(text: string) {
	// 前の知らせは、新しいものと重ならないように先に抜ける
	for (const old of toasts.value) {
		if (old.leaving) continue;
		old.leaving = true;
		later(() => drop(old.id), 200);
	}
	const id = nextId++;
	toasts.value.push({ id, text, leaving: false, faded: false });
	later(() => {
		const t = toasts.value.find(x => x.id === id);
		if (t) t.faded = true;
	}, 2200);
	later(() => drop(id), 2800);
}

onBeforeUnmount(() => {
	for (const id of timers) window.clearTimeout(id);
	timers.clear();
});

defineExpose({ show, busy: computed(() => toasts.value.length > 0) });
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 層（モック 52・53・195 行の #toast.layer） */
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 30; }
.layer > * { pointer-events: auto; }

/* 知らせの札はガラスの丸い札（モック people.js の 'toast glass'） */
.glass { @include g.glass; }

/* 上の真ん中の知らせ（モック 188〜196 行）。--toast-top は、狭い画面で右上の島の胴が出ている間に VChrome が html に書く */
.toast { position: absolute; left: 50%; top: max(calc(max(16px, env(safe-area-inset-top)) + 8px), var(--toast-top, 0px)); transform: translateX(-50%); padding: 8px 14px; border-radius: 999px; font-size: 12.5px; animation: toast-rise .35s ease; transition: opacity .5s, transform .2s, top .25s cubic-bezier(.22,1,.36,1); }
/* 次のトーストが来たら、前のものは上へ抜けて消える（重ならない） */
.toast.leaving { opacity: 0; transform: translate(-50%, -8px) scale(.98); transition: opacity .18s ease, transform .18s ease; }
/* 狭い画面では、上の段（戻る・右上のボタン 4 つ）の間に入りきらないので、その下に出す */
@media (max-width: 640px) { .toast { top: max(calc(max(16px, env(safe-area-inset-top)) + 52px), var(--toast-top, 0px)); max-width: calc(100vw - 32px); width: max-content; text-align: center; } }
/* rise は transform: none で終わるので、真ん中寄せ（translateX(-50%)）が入場中に外れてしまう。トーストは専用の動き */
@keyframes toast-rise { from { opacity: 0; transform: translate(-50%, 8px) scale(.98); } to { opacity: 1; transform: translateX(-50%); } }
@media (prefers-reduced-motion: reduce) { .toast, .toast.leaving { transition: none; animation: none; } }
</style>
