<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- コンカレントの連携（接続先とサブキーの手順・解除・接続情報の保存方法）と、利用するプロフィール。以前の画面と同じ部品を 2 枚並べる -->
<template>
<div ref="rootEl" class="_gaps_m">
	<ConcrntSettings section="account"/>
	<ConcrntSettings v-if="linked" section="display" @openAccount="focusAccount"/>
</div>
</template>

<script lang="ts" setup>
import { computed, useTemplateRef } from 'vue';
import ConcrntSettings from '@/components/concrnt/ConcrntSettings.vue';
import { concrntState } from '@/utility/concrnt/runtime.js';

const rootEl = useTemplateRef('rootEl');
const linked = computed(() => concrntState.connection != null);

/** 上のカード（連携）が、そのまま「アカウント」の操作の場所 */
function focusAccount(): void {
	rootEl.value?.querySelector<HTMLElement>('[data-connection-settings] button:not(:disabled)')?.focus();
}
</script>
