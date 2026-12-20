<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 連携アプリ。以前の画面と同じ部品で、取り消しも中で行う -->
<template>
<XApps/>
</template>

<script lang="ts" setup>
import { onBeforeUnmount } from 'vue';
import { keepPanelTitle } from './panel-router.js';
import XApps from '@/pages/settings/apps.vue';
import { loadLinkCounts } from '@/settings/defs/link.js';

keepPanelTitle();

// 中で取り消していれば、件数が変わる
onBeforeUnmount(() => { void loadLinkCounts(); });
</script>
