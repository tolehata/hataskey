<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<img v-if="source && !failed" :key="source" :class="$style.root" :loading="loading" :src="source" alt="" aria-hidden="true" decoding="async" draggable="false" @error="onImageError">
<i v-else class="ti ti-photo-off" :class="$style.root" aria-hidden="true"></i>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { HataskFlowerImageIdentity } from '@/utility/hatask-flower-image.js';
import { getHataskFlowerImageSource } from '@/utility/hatask-flower-image.js';

const props = defineProps<{ flower?: HataskFlowerImageIdentity | null; size?: 'full' | 'small'; loading?: 'eager' | 'lazy' }>();
const source = computed(() => getHataskFlowerImageSource(props.flower, props.size ?? 'small'));
const failed = ref(false);
watch(source, () => { failed.value = false; });

function onImageError(event: Event) {
	if ((event.target as HTMLImageElement).getAttribute('src') === source.value) failed.value = true;
}
</script>

<style lang="scss" module>
.root {
	display: inline-block;
	width: 1em;
	height: 1em;
	object-fit: contain;
	vertical-align: -0.12em;
}
</style>
