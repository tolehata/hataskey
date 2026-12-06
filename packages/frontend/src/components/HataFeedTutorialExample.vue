<!--
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内「HataFeed v3 の使い方」「新しくなった HataFeed v3」の見本の絵（キャンバス HataFeedGuide* の4枚）。
PC の絵は 640×600、スマホの絵は 300×560（全体のデザインだけ 320×560）で作り、案内の窓（HyTutorial）が枠に合わせて縮める。
画面の文字は、実際の HataFeed の画面と同じ（日本語だけ）。絵はすべて見本で、通信・保存はしない。
-->
<template>
<div :key="`${scene}-${phone}`" class="hfg-root" :data-motion="motion" :data-scene="scene" :data-phone="phone" aria-hidden="true">
	<div v-if="scene === 'design'" class="hfg-hero hfg-cyc" :class="{ 'hfg-herosp': phone }" :style="lookStyle">
		<span class="hfg-word" lang="en"><span class="hfg-wl"><HataAppMark app="hatafeed" :size="46" cut="var(--cut)"/></span>HataFeed<span class="hfg-v3">v3</span></span>
		<div class="hfg-stage"><div v-if="!phone" class="hfg-hpc"><HataFeedGuideDesk scene="home" :canManage="canManage" :lookStyle="lookStyle" :lookName="lookName"/></div><div class="hfg-hsp"><HataFeedGuidePhone scene="home" :canManage="canManage" :lookStyle="lookStyle" :lookName="lookName"/></div></div>
		<span class="hfg-dots"><HataFeedIcon name="palette" :size="14" :stroke="2"/>{{ lookName }}</span>
	</div>
	<HataFeedGuidePhone v-else-if="phone" :scene="scene" :canManage="canManage" :lookStyle="lookStyle" :lookName="lookName"/>
	<HataFeedGuideDesk v-else :scene="scene" :canManage="canManage" :lookStyle="lookStyle" :lookName="lookName"/>
</div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import '@/components/hatafeed/guide/hatafeed-guide.css';
import type { CSSProperties } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import type { HataFeedGuideScene } from '@/utility/hatafeed-guide-samples.js';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedGuideDesk from '@/components/hatafeed/guide/HataFeedGuideDesk.vue';
import HataFeedGuidePhone from '@/components/hatafeed/guide/HataFeedGuidePhone.vue';
import { HATA_LOOK_TOKENS, hataLookLocalName, hataLookVars } from '@/utility/hata-look.js';
import { prefer } from '@/preferences.js';

/** テーマが移り変わる絵（全体のデザイン・設定）の、テーマの順と間（キャンバスの CYCLE） */
const CYCLE: readonly HataLookTheme[] = ['sakura', 'night', 'soda', 'koke', 'latte', 'neon', 'hinata'];
const CYCLE_MS = 2600;

const props = withDefaults(defineProps<{
	scene: HataFeedGuideScene;
	phone?: boolean;
	/** 絵文字を直接追加できる（カスタム絵文字の管理の権限） */
	canManage?: boolean;
}>(), { phone: false, canManage: false });

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = ref(reducedMotionQuery.matches);
const motion = computed(() => prefer.r.animation.value && !reducedMotion.value);
const cycle = ref(0);
const look = computed(() => CYCLE[cycle.value]);
const lookName = computed(() => hataLookLocalName(look.value));
const lookStyle = computed<CSSProperties>(() => ({ ...hataLookVars(look.value), background: HATA_LOOK_TOKENS[look.value].bg, color: HATA_LOOK_TOKENS[look.value].text }));

watch([() => props.scene, motion], ([scene, animate], _, onCleanup) => {
	cycle.value = 0;
	if (!animate || scene !== 'design' && scene !== 'settings') return;
	const timer = window.setInterval(() => { cycle.value = (cycle.value + 1) % CYCLE.length; }, CYCLE_MS);
	onCleanup(() => window.clearInterval(timer));
}, { immediate: true });

function updateMotion(event: MediaQueryListEvent) { reducedMotion.value = event.matches; }

onMounted(() => reducedMotionQuery.addEventListener('change', updateMotion));
onUnmounted(() => reducedMotionQuery.removeEventListener('change', updateMotion));
</script>
