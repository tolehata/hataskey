<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 外部アカウント（Misskey）の接続先と連携。以前の画面と同じ部品で、連携を始めると相手のサーバーへ画面ごと移り、このページへ戻ってくる -->
<template>
<MisskeyConnection section="account" callbackPath="/settings/link/external" :beforeLeave="beforeLeave"/>
</template>

<script lang="ts" setup>
import MisskeyConnection from '@/components/external-account/MisskeyConnection.vue';
import { settleBeforeReload } from '@/settings/settle-staged.js';

/** 画面ごと移るので、反映を待つ変更を先に片付ける。キャンセルなら移らない */
const beforeLeave = (): Promise<boolean> => settleBeforeReload();
</script>
