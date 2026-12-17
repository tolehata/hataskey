<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
投稿フォームの見本。本物の部品を mock で置くので、投稿・下書き・通信はしない。
公開範囲は、端末に覚えた値をフォームに読み書きさせないように、ここで決めて渡す
-->
<template>
<div ref="rootEl" :class="$style.root" inert>
	<MkPostForm :mock="true" :autofocus="false" :restoreDraft="false" :initialVisibility="visibility" :initialLocalOnly="localOnly"/>
</div>
</template>

<script lang="ts" setup>
import { onMounted, useTemplateRef } from 'vue';
import MkPostForm from '@/components/MkPostForm.vue';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';

// 設定が変わるたびに作り直されるので、作ったときに 1 度だけ読む。
// 「前回と同じ」なら、フォームが開いたときと同じく前回の公開範囲を見せる（読むだけで、書かない）
const remember = prefer.s.rememberNoteVisibility;
const visibility = remember ? store.s.visibility : prefer.s.defaultNoteVisibility;
const localOnly = remember ? store.s.localOnly : prefer.s.defaultNoteLocalOnly;

const rootEl = useTemplateRef('rootEl');

// 見本は読み上げない。投稿ボタンの状態を知らせる所（MkHataPostSubmitVisual）も、知らせない印にする。
// 見本は押せないので、状態は変わらず、付け直されることもない
onMounted(() => {
	for (const el of rootEl.value?.querySelectorAll('[aria-live], [role="status"], [role="alert"]') ?? []) {
		el.removeAttribute('aria-live');
		el.removeAttribute('role');
	}
});
</script>

<style lang="scss" module>
// 投稿フォームは地の色を持たないので、テーマの板の色の上に置く
.root {
	align-self: center;
	width: 440px;
	border-radius: 20px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	overflow: clip;
	zoom: calc(.9 * var(--st-zoom, 1));
}
</style>
