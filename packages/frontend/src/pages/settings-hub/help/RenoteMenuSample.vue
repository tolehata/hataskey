<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」の見本の、リノートのボタンで開くメニュー（本物の getRenoteMenu と MkMenu）。
	メニューの中身は、作るときに 1 度だけ設定を読む（作るのは見本を描く同期の 1 回の中）。見本は押せないので、何も送らない
-->
<template>
<div :class="$style.root">
	<MkMenu v-if="items.length > 0" :items="items" :width="300"/>
</div>
</template>

<script lang="ts" setup>
import { shallowRef } from 'vue';
import { sampleNote } from '../scenes/sample-notes.js';
import type { MenuItem } from '@/types/menu.js';
import MkMenu from '@/components/MkMenu.vue';
import { getRenoteMenu } from '@/utility/get-note-menu.js';

defineProps<{
	on: boolean;
}>();

const items = shallowRef<MenuItem[]>([]);
// メニューの中身は同期で決まり、ここで返る約束は、できた物を渡すだけ
void getRenoteMenu({ note: sampleNote('lunch', Date.now()), renoteButton: shallowRef(null), mock: true }).then(({ menu }) => {
	items.value = menu;
});
</script>

<style lang="scss" module>
.root {
	width: 360px;
	display: grid;
	justify-items: center;
	zoom: var(--help-zoom);
}
</style>
