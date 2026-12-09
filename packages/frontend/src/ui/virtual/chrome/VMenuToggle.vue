<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
入り切りの行（モック ui/menu.js の toggle）。角 18px の行に、絵の丸・名前・切り替え。
-->

<template>
<label :class="c('mn-row')">
	<span v-if="icon" :class="c('mn-ic')"><i :class="`ti ti-${icon}`" aria-hidden="true"></i></span>
	<span :class="c('mn-name')">{{ text }}</span>
	<input :class="c('mn-switch')" type="checkbox" role="switch" :data-key="text" :checked="on" @change="emit('change', ($event.target as HTMLInputElement).checked)"/>
</label>
</template>

<script lang="ts" setup>
import { useCssModule } from 'vue';

defineProps<{
	text: string;
	on: boolean;
	/** 絵の丸に入れる Tabler の名前 */
	icon?: string;
}>();

const emit = defineEmits<{
	change: [on: boolean];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));
</script>

<style lang="scss" module>
@use './v-menu' as m;

@include m.row;
.mn-row:has(.mn-switch:focus-visible) { border-color: rgba(159,232,255,.5); }
.mn-switch { appearance: none; -webkit-appearance: none; width: 40px; height: 24px; margin: 0; border-radius: 999px; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.2); position: relative; cursor: pointer; transition: background .25s, border-color .25s; flex: none; }
.mn-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #f4efe8; box-shadow: 0 1px 3px rgba(0,0,0,.4); transition: transform .25s cubic-bezier(.2,.8,.2,1); }
.mn-switch:checked { background: rgba(255,170,90,.55); border-color: rgba(255,200,140,.7); }
.mn-switch:checked::after { transform: translateX(16px); }
.mn-switch:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
</style>
