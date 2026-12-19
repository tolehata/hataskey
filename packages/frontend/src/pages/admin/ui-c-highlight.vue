<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: コントロールパネル「カルーセルとハイライト」の「UI C ハイライト」タブ（carousel-highlight.vue が置く）。
-->

<template>
<div class="_spacer" style="--MI_SPACER-w: 700px; --MI_SPACER-min: 16px; --MI_SPACER-max: 32px;">
	<MkLoading v-if="loading"/>
	<div v-else-if="!meta" class="_gaps_m">
		<p role="alert">{{ carouselCopy.loadFailed }}</p>
		<MkButton @click="load">{{ carouselCopy.retry }}</MkButton>
	</div>
	<UiCHighlightSettings v-else defaultOpen :initial="meta.uiCHighlight" :targets="meta.uiCHighlightTargets" @update:dirty="emit('update:dirty', $event)"/>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import UiCHighlightSettings from './settings.ui-c-highlight.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const carouselCopy = i18n.ts._hata._admin._carousel;
const emit = defineEmits<{ 'update:dirty': [dirty: boolean] }>();
const loading = ref(true);
const meta = ref<Misskey.entities.AdminMetaResponse | null>(null);

async function load(): Promise<void> {
	loading.value = true;
	try {
		meta.value = await misskeyApi('admin/meta');
	} catch {
		meta.value = null;
	} finally {
		loading.value = false;
	}
}

onMounted(load);
</script>
