<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 追加したテーマの一覧と削除。以前の画面と同じ部品 -->
<template>
<XManage/>
</template>

<script lang="ts" setup>
import { keepPanelTitle } from './panel-router.js';
import XManage from '@/pages/settings/theme.manage.vue';

keepPanelTitle();
</script>
