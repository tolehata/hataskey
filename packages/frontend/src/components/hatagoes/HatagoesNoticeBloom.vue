<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

旗鯖fork: HataGoes の外枠（pages/hatagoes.vue）のお知らせのにじみ。
お知らせが出ている間（5秒）、進み具合は毎フレーム変わる。それを外枠のテンプレートが直接読むと、
外枠全体が毎フレーム描き直されるので、Ref のまま受け取り、ここ（線だけ）で読む（HataNavbarNotificationRing と同じ形）。
見た目（class・data-leaving・aria-hidden）は親から渡す。根の要素は親の CSS の「直下の子」に当たるので div のまま変えない。
-->
<template>
<div><svg :viewBox="viewBox" :style="svgStyle"><path v-for="path in paths" :key="path" :d="path" pathLength="100" :style="{ strokeDashoffset: source.progress.value }"/></svg></div>
</template>

<script lang="ts" setup>
import type { CSSProperties, Ref } from 'vue';

defineProps<{
	viewBox: string;
	svgStyle: CSSProperties;
	paths: string[];
	/** 進み具合。Ref のまま渡す（親のテンプレートで .value を読まない） */
	source: { progress: Readonly<Ref<number>> };
}>();
</script>
