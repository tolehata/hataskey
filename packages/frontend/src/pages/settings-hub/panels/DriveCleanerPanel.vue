<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ドライブクリーナー。以前の画面と同じ部品で、削除は 1 ファイルずつ、メニューの確認の中で行う -->
<template>
<XCleaner/>
</template>

<script lang="ts" setup>
import { keepPanelTitle } from './panel-router.js';
import XCleaner from '@/pages/settings/drive-cleaner.vue';

keepPanelTitle();
</script>
