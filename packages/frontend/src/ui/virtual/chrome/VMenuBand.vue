<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
選ぶものの帯（モック ui/menu.js の band・namedBand。hf-band）。細い線で区切った横並び、角 18px。選んでいるものだけ灯る。
named なら、帯の上に小さな名前（.mn-field > .mn-label）を付ける。名前は aria-label と同じ字。
-->

<template>
<div v-if="named" :class="c('mn-field')">
	<span :class="c('mn-label')">{{ label }}</span>
	<div :class="c('mn-band')" role="group" :aria-label="label" :data-n="options.length">
		<button v-for="[value, text, icon] in options" :key="String(value)" type="button" :data-key="`${label}:${value}`" :aria-pressed="value === current" @click="emit('pick', value)">
			<i :class="`ti ti-${icon}`" aria-hidden="true"></i><span>{{ text }}</span>
		</button>
	</div>
</div>
<div v-else :class="c('mn-band')" role="group" :aria-label="label" :data-n="options.length">
	<button v-for="[value, text, icon] in options" :key="String(value)" type="button" :data-key="`${label}:${value}`" :aria-pressed="value === current" @click="emit('pick', value)">
		<i :class="`ti ti-${icon}`" aria-hidden="true"></i><span>{{ text }}</span>
	</button>
</div>
</template>

<script lang="ts" setup>
import { useCssModule } from 'vue';

export type MenuBandValue = string | number | null;
/** 値・短い名前・絵（Tabler の名前） */
export type MenuBandOption = readonly [value: MenuBandValue, text: string, icon: string];

defineProps<{
	options: readonly MenuBandOption[];
	current: MenuBandValue;
	/** 帯の名前（aria-label。named なら帯の上の字にもなる） */
	label: string;
	named?: boolean;
}>();

const emit = defineEmits<{
	pick: [value: MenuBandValue];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));
</script>

<style lang="scss" module>
.mn-field { display: grid; gap: 7px; }
.mn-label { font-size: 12.5px; color: var(--ink-dim); }
/* 選ぶものの帯（hf-band）：細い線で区切った横並び、角 18px。狭いときは絵の下に名前、広いときは絵と名前を横に */
.mn-band { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); border: 1px solid rgba(255,255,255,.14); border-radius: 18px; overflow: hidden; }
.mn-band > button { min-width: 0; min-height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; padding: 8px 4px; border: 0; border-left: 1px solid rgba(255,255,255,.1); background: transparent; color: var(--ink-dim); font: inherit; font-size: 12.5px; line-height: 1.2; cursor: pointer; transition: background .2s, color .2s; }
.mn-band > button:first-child { border-left: 0; }
.mn-band > button :global(.ti) { font-size: 19px; }
.mn-band > button span { overflow-wrap: anywhere; }
.mn-band > button:hover { background: rgba(255,255,255,.06); color: var(--ink); }
.mn-band > button[aria-pressed="true"] { background: rgba(255,190,120,.16); color: #ffd9a8; }
.mn-band > button:focus-visible { outline: 2px solid var(--cool); outline-offset: -3px; border-radius: 16px; }
/* 板の幅 460px から横並び（中身の幅は内側 24px ずつを引いた 412px） */
@container (min-width: 412px) {
	.mn-band:not([data-n="6"]) > button { min-height: 50px; flex-direction: row; gap: 7px; }
	.mn-band:not([data-n="6"]) > button :global(.ti) { font-size: 17px; }
}
/* 狭い板では名前を少し詰めて、4 つの帯（ソーシャル・グローバル）でも 1 行に収める */
@container (max-width: 300px) { .mn-band > button { padding: 8px 2px; font-size: 12px; letter-spacing: -.01em; } }
/* 6 つの帯（天気）は狭いと 3 つずつ 2 段に折る */
@container (max-width: 400px) {
	.mn-band[data-n="6"] { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); }
	.mn-band[data-n="6"] > button:nth-child(3n + 1) { border-left: 0; }
	.mn-band[data-n="6"] > button:nth-child(n + 4) { border-top: 1px solid rgba(255,255,255,.1); }
}
</style>
