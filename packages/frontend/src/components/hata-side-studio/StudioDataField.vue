<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の設定の、ウィジェットが持つ値 1 つ。値の型に合う欄を出す -->
<template>
<label v-if="typeof value === 'boolean'" class="hst-field"><span>{{ name }}</span><input type="checkbox" role="switch" class="hst-switch" :checked="value" @change="emit('change', ($event.target as HTMLInputElement).checked)"></label>
<label v-else-if="typeof value === 'number'" class="hst-field"><span>{{ name }}</span><input type="number" class="hst-text" data-number="true" :value="value" @change="setNumber($event.target as HTMLInputElement)"></label>
<label v-else class="hst-field" data-stack="true"><span>{{ name }}</span><textarea v-if="multiline" class="hst-text" rows="5" :value="String(value ?? '')" @input="emit('change', ($event.target as HTMLTextAreaElement).value)"></textarea><input v-else class="hst-text" :value="String(value ?? '')" @input="emit('change', ($event.target as HTMLInputElement).value)"></label>
</template>

<script lang="ts" setup>
const props = defineProps<{ name: string; value: unknown; multiline?: boolean }>();
const emit = defineEmits<{ change: [value: unknown] }>();

function setNumber(input: HTMLInputElement) {
	// 空にしたときに 0 を入れない
	if (input.value === '' || !Number.isFinite(input.valueAsNumber)) input.value = String(props.value);
	else emit('change', input.valueAsNumber);
}
</script>
