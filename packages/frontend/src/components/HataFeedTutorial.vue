<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<HyTutorial
	:kind="kind" :pages="pages" :theme="'look'" :style="feedScope.style" previewFit="content"
	:title="title"
	:finishLabel="kind === 'update' ? copy.updatedFinish : copy.finish" :anchorElement="anchorElement" :cancelSignal="cancelSignal"
	@done="emit('done')" @closed="emit('closed')"
>
	<template #headerAction><i class="ti ti-book" :class="$style.book" aria-hidden="true"></i></template>
	<template #title><HataFeedGuideTitle :text="title"/></template>
	<template #pageTitle="{ page }"><HataFeedGuideTitle :text="page.title"/></template>
	<template #example="{ page }"><HataFeedTutorialExample :scene="sceneOf(page.id)" :phone="phone" :canManage="canManage"/></template>
</HyTutorial>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { HataFeedTutorialKind } from '@/utility/hatafeed-tutorial-content.js';
import type { HataFeedGuideScene } from '@/utility/hatafeed-guide-samples.js';
import HyTutorial from '@/components/HyTutorial.vue';
import HataFeedTutorialExample from '@/components/HataFeedTutorialExample.vue';
import HataFeedGuideTitle from '@/components/hatafeed/guide/HataFeedGuideTitle.vue';
import { getHataFeedTutorialPages } from '@/utility/hatafeed-tutorial-content.js';
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._hatafeed._tutorial;
const { attrs: feedScope } = useHataFeedScope();
const props = withDefaults(defineProps<{ kind?: HataFeedTutorialKind; isStaff?: boolean; canManage?: boolean; anchorElement?: HTMLElement | null; cancelSignal?: AbortSignal }>(), { kind: 'initial', isStaff: false, canManage: false, anchorElement: null });
const emit = defineEmits<{ done: []; closed: [] }>();

// 旗鯖fork(2026-11-25): 窓の幅で、PC の絵・文とスマホの絵・文を出し分ける。境目は HyTutorial が縦に積む幅（窓 700px）に、窓の左右の余白（16px×2）を足したもの
const phoneQuery = window.matchMedia('(max-width: 732px)');
const phone = ref(phoneQuery.matches);
const title = computed(() => props.kind === 'update' ? copy.updatedTitle : copy.title);
const pages = computed(() => getHataFeedTutorialPages(props.kind, { isStaff: props.isStaff, canManage: props.canManage, phone: phone.value }));

function sceneOf(id: string): HataFeedGuideScene {
	return pages.value.find(page => page.id === id)?.scene ?? 'home';
}

function updatePhone(event: MediaQueryListEvent) { phone.value = event.matches; }

onMounted(() => phoneQuery.addEventListener('change', updatePhone));
onUnmounted(() => phoneQuery.removeEventListener('change', updatePhone));
</script>

<style module>
.book { justify-self: center; font-size: 22px; }
</style>
