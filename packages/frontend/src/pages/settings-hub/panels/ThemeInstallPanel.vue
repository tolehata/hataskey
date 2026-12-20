<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- テーマのコードを貼って追加する。以前の画面と同じ部品で、引き継いだ人には変換してから入る（theme-entry.ts） -->
<template>
<XInstall :key="installed"/>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { keepPanelTitle, providePanelRoutes } from './panel-router.js';
import XInstall from '@/pages/settings/theme.install.vue';

const installed = ref(0);

// 追加したあとの「テーマ」へ戻る移動は、このパネルの中で受けて、欄を空にする
keepPanelTitle();
providePanelRoutes({
	'/settings/theme': () => { installed.value++; },
});
</script>
