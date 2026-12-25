<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 無印の UI は TL を自分で描くので、トップの route には題名だけを持つこの部品を置く。
     pages/timeline.vue を置くと、見えない場所でもう 1 枚の TL が動き、取得も描画も二重になる -->
<template>
<div></div>
</template>

<script lang="ts" setup>
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';

definePage(() => ({
	title: i18n.ts.timeline,
	icon: 'ti ti-home',
}));
</script>
