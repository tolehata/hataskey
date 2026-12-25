<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

Hataskey UI のナビバーの読み込みの輪。API の待ちの有無は、ここだけで読む。
ui/simple.vue のテンプレートで読むと、通信のたびに画面の枠全体が描き直される。
-->
<template>
<MkNavbarLoadingRing :target="target" :active="busy" :motion="motion" @visibleChange="emit('visibleChange', $event)"/>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, watch } from 'vue';
import MkNavbarLoadingRing from '@/components/MkNavbarLoadingRing.vue';
import { pendingApiRequestsCount } from '@/utility/misskey-api.js';

const props = defineProps<{
	target: HTMLElement | null;
	motion: boolean;
}>();
const emit = defineEmits<{
	(ev: 'visibleChange', visible: boolean): void;
}>();

const busy = computed(() => pendingApiRequestsCount.value > 0);

function setBusy(element: HTMLElement | null | undefined, value: boolean) {
	element?.setAttribute('aria-busy', String(value));
}

// 読み上げ向けの aria-busy も、枠を描き直さずに枠の要素へじかに付ける
watch([() => props.target, busy], ([target, value], [previous]) => {
	if (previous !== target) setBusy(previous, false);
	setBusy(target, value);
}, { immediate: true, flush: 'post' });
onBeforeUnmount(() => setBusy(props.target, false));
</script>
