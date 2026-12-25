<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の設定の、つまみと値 -->
<template>
<label class="hst-field"><span>{{ label }}</span><input type="range" class="hst-range" :min="min" :max="max" :step="step" :value="modelValue" :style="{ '--p': `${(modelValue - min) / (max - min) * 100}%` }" @input="emit('update:modelValue', Number(($event.target as HTMLInputElement).value))"><output>{{ modelValue }}{{ unit }}</output></label>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{ label: string; min: number; max: number; step?: number; unit: string; modelValue: number }>(), { step: 1 });
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();
</script>
