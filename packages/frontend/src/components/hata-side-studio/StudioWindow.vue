<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の確認の窓。外を押すか Esc で取り消す -->
<template>
<div class="hst-dim" @pointerdown="fromOutside = $event.target === $event.currentTarget" @click.self="fromOutside && emit('cancel')">
	<div ref="panel" class="hst-dialog" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
		<span class="hst-mark" :data-danger="danger || undefined"><i :class="icon"></i></span>
		<h2>{{ title }}</h2>
		<p>{{ text }}</p>
		<slot></slot>
		<div class="hst-actions"><slot name="actions"></slot></div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

defineProps<{ icon: string; title: string; text: string; danger?: boolean }>();
const emit = defineEmits<{ cancel: [] }>();
const panel = ref<HTMLElement | null>(null);
/** 入力欄で文字を選んだまま外で離しても閉じない */
const fromOutside = ref(false);
const opener = window.document.activeElement as HTMLElement | null;

onMounted(() => (panel.value?.querySelector<HTMLElement>('input, select') ?? panel.value)?.focus({ preventScroll: true }));
// 後ろの画面は窓の間 inert なので、戻ってから移す
onBeforeUnmount(() => void nextTick(() => { if (opener?.isConnected) opener.focus({ preventScroll: true }); }));
</script>
