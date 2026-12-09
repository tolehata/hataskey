<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
つまみの行（モック ui/menu.js の slider）。動かしている間は update を送り、離したときに release を送る
（解像度のように、変えるたびに描き先を作り直すものは release だけを聞く）。動かしている間は字だけを替え、つまみを作り直さない。
-->

<template>
<label :class="c('mn-row', 'mn-range')">
	<span :class="c('mn-name')">{{ text }}</span>
	<input type="range" :min="min" :max="max" :step="step" :value="shown" :aria-label="text" :data-key="text" @input="onInput" @change="emit('release', Number(($event.target as HTMLInputElement).value))"/>
	<output>{{ format(shown) }}</output>
</label>
</template>

<script lang="ts" setup>
import { ref, useCssModule, watch } from 'vue';

const props = defineProps<{
	text: string;
	min: number;
	max: number;
	step: number;
	value: number;
	format: (v: number) => string;
}>();

const emit = defineEmits<{
	/** 動かしている間 */
	update: [value: number];
	/** 離した */
	release: [value: number];
}>();

/** 動かしている間の値（字に出す。親が値を替えたら合わせる） */
const shown = ref(props.value);
watch(() => props.value, v => { shown.value = v; });

function onInput(ev: Event) {
	const v = Number((ev.target as HTMLInputElement).value);
	shown.value = v;
	emit('update', v);
}

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));
</script>

<style lang="scss" module>
@use './v-menu' as m;

@include m.row;
.mn-range { cursor: default; padding-left: 16px; }
.mn-range .mn-name { flex: none; }
.mn-range input[type=range] { flex: 1; min-width: 0; accent-color: #ffb878; }
.mn-range output { flex: none; min-width: 3.4em; text-align: right; font-size: 12.5px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.mn-range input:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
</style>
