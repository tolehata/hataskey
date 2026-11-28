<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-28): Hatask の案内の窓。Hatady・HataFeed と同じ HyTutorial に、Hatask のページと見本の絵を渡す。
色は今の Hatask のテーマ（シェルの中はシェルのテーマ、外は保存されている Hatask のテーマ）。
-->
<template>
<HyTutorial
	:kind="kind" :pages="pages" :theme="'look'" :style="lookScope.style" previewFit="content"
	:title="kind === 'update' ? copy.updatedTitle : copy.title"
	:finishLabel="copy.finish" :completeOnDismiss="kind === 'initial'"
	:anchorElement="anchorElement" :cancelSignal="cancelSignal"
	@done="emit('done')" @closed="emit('closed')"
>
	<template #headerAction><i class="ti ti-book" :class="$style.book" aria-hidden="true"></i></template>
	<template #example="{ page }"><HataskTutorialExample :scene="sceneOf(page.id)" :phone="phone"/></template>
</HyTutorial>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { HataskTutorialKind, HataskTutorialScene } from '@/utility/hatask-tutorial-content.js';
import HyTutorial from '@/components/HyTutorial.vue';
import HataskTutorialExample from '@/components/HataskTutorialExample.vue';
import { getHataskTutorialPages } from '@/utility/hatask-tutorial-content.js';
// HataFeed 用の名前だが、中身は「Hatask のテーマで描く」共通の仕組み（hatafeed-scope.ts の冒頭を参照）。
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._hatask._tutorial;
const { attrs: lookScope } = useHataFeedScope();
const props = withDefaults(defineProps<{ kind?: HataskTutorialKind; anchorElement?: HTMLElement | null; cancelSignal?: AbortSignal }>(), { kind: 'initial', anchorElement: null, cancelSignal: undefined });
const emit = defineEmits<{ done: []; closed: [] }>();

// 窓の幅で PC とスマホの絵・文を出し分ける。境目は HataFeed の案内と同じ（HyTutorial が縦に積む幅 700px＋左右の余白 16px×2）。
const phoneQuery = window.matchMedia('(max-width: 732px)');
const phone = ref(phoneQuery.matches);
const pages = computed(() => getHataskTutorialPages(props.kind, { phone: phone.value }));

function sceneOf(id: string): HataskTutorialScene {
	return pages.value.find(page => page.id === id)?.scene ?? 'today';
}

function updatePhone(event: MediaQueryListEvent) { phone.value = event.matches; }

onMounted(() => phoneQuery.addEventListener('change', updatePhone));
onUnmounted(() => phoneQuery.removeEventListener('change', updatePhone));
</script>

<style module>
.book { justify-self: center; font-size: 22px; }
</style>
