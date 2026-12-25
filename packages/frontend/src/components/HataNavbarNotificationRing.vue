<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

Hataskey fork(2026-11-30 利用者の指示「動作を軽く。表現は全部そのまま」): ナビバーの通知の輪。
通知が出ている間（5秒）、経過時間は毎フレーム変わる。それを ui/simple.vue のテンプレートが直接読むと、
4千行ある simple.vue 全体が毎フレーム描き直されていた。経過時間は Ref のまま受け取り、ここ（輪だけ）で読む。

この輪は太い線を 14px ぼかして見せるので、線が動くたびに大きなぼかしを描き直す。
1 秒に 16 回だけ進めて、描き直しを減らす（1 回に進むのは 5〜6px で、ぼけの幅より小さい）。
-->
<template>
<MkNotificationToastRing :target="target" :elapsed="elapsed" :duration="source.duration.value" integrated :motion="motion"/>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { Ref } from 'vue';
import MkNotificationToastRing from '@/components/MkNotificationToastRing.vue';

const props = defineProps<{
	target: HTMLElement | null;
	motion: boolean;
	/** 経過時間と長さ。Ref のまま渡す（親のテンプレートで .value を読まない） */
	source: { elapsed: Readonly<Ref<number>>; duration: Readonly<Ref<number>> };
}>();

/** 輪を進める間隔（ミリ秒） */
const STEP = 1000 / 16;
const elapsed = computed(() => {
	const duration = props.source.duration.value;
	const value = props.source.elapsed.value;
	// 終わりだけは間引かず、ちょうどの値で閉じる
	return !props.motion || value >= duration ? duration : Math.floor(value / STEP) * STEP;
});
</script>
