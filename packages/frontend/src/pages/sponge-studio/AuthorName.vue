<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 作者の名前と @ユーザー名。名前は MkUserName と同じ plain の Mfm で描き、カスタム絵文字を絵にする（作品を出せるのはこのサーバーの人だけなので、絵文字もこのサーバーの物）。 -->

<template>
<bdi class="exhibitCredit"><template v-if="user.name"><Mfm class="exhibitAuthor" :text="user.name" :plain="true" :nowrap="nowrap"/>{{ ' ' }}</template>@{{ user.username }}</bdi>
</template>

<script lang="ts" setup>
import Mfm from '@/components/global/MkMfm.js';

defineProps<{
	user: { name: string | null; username: string };
	/** 一覧の札のように 1 行で省略する所 */
	nowrap?: boolean;
}>();
</script>
