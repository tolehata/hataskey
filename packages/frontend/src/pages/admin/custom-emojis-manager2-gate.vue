<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 従来のカスタム絵文字の管理（beta）の入口。先にカスタム絵文字ポータルへの移動のお知らせを出す。
-->

<template>
<HataFeedEmojiMovedGate beta><XManager/></HataFeedEmojiMovedGate>
</template>

<script lang="ts" setup>
import { defineAsyncComponent } from 'vue';
import HataFeedEmojiMovedGate from '@/components/hatafeed/HataFeedEmojiMovedGate.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';

// 従来の画面は、押されるまで読み込まない
const XManager = defineAsyncComponent(() => import('@/pages/admin/custom-emojis-manager2.vue'));

definePage(() => ({
	title: i18n.ts.customEmojis,
	icon: 'ti ti-icons',
	needWideArea: true,
}));
</script>
