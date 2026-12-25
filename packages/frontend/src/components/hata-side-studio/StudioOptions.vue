<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の設定で、いくつかから 1 つを選ぶボタンの列 -->
<template>
<div class="hst-options" role="group" :aria-label="label" :data-tall="tall || undefined">
	<button v-for="option in options" :key="option.value" type="button" class="_button" :aria-pressed="option.value === modelValue" :disabled="option.disabled" @click="emit('update:modelValue', option.value)"><span v-if="option.shape" class="hst-shape" :data-shape="option.shape"></span><i v-if="option.icon" :class="option.icon"></i>{{ option.label }}</button>
</div>
</template>

<script lang="ts" setup generic="T extends string | number">
defineProps<{
	label: string;
	options: readonly { value: T; label: string; icon?: string; shape?: string; disabled?: boolean }[];
	modelValue: T;
	tall?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
</script>
