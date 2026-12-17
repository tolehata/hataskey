<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- /settings/<カテゴリー> と /settings/<カテゴリー>/<ページ> の子。新しい設定画面は子を描かないので、ここが描かれるのは今の設定画面で開いたときだけ。今の設定画面の先頭へ移す -->
<template>
<div></div>
</template>

<script lang="ts" setup>
import { onMounted } from 'vue';
import { useRouter } from '@/router.js';

const router = useRouter();

onMounted(() => {
	// 読み込んでいる間に、ほかの所へ移っていることがある
	if (['/:category', '/:category/:page'].includes(router.current.child?.route.path ?? '')) router.replaceByPath('/settings');
});
</script>
