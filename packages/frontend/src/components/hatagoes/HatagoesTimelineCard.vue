<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: HataGoes 新ホームの Timeline。ホーム／ローカル／ソーシャル／グローバルを切り替える。
ノートの表示・続きの読み込み・リアルタイムの新着は UI S のデッキ用タイムライン（Hk3DeckTimeline）を、
PC の投稿欄は UI S の投稿欄（Hk3Composer）をそのまま使う。色は親が渡す UI S の変数（utility/hata-hk3-bridge.ts）。
-->
<template>
<div :class="$style.root" :data-layout="layout">
	<div :class="$style.head">
		<h2 v-if="layout === 'desktop'" :class="$style.title">Timeline</h2>
		<button type="button" :class="[$style.iconButton, $style.press]" aria-label="タイムラインを更新" title="更新" :disabled="reloading" @click="reload"><svg :class="$style.spin" :data-spinning="reloading" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg></button>
		<div role="group" aria-label="タイムラインの種類" :class="$style.kinds">
			<span :class="$style.kindPill" :style="{ transform: `translateX(${HATA_TIMELINES.findIndex(item => item.id === src) * 34}px)` }" aria-hidden="true"></span>
			<button v-for="item in HATA_TIMELINES" :key="item.id" type="button" :class="$style.kind" :aria-label="item.label" :title="item.label" :aria-pressed="src === item.id" @click="src = item.id"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="item.icon"/></svg></button>
		</div>
		<button v-if="layout === 'desktop'" type="button" :class="[$style.compose, $style.press]" :data-open="composeOpen" aria-label="投稿する" title="投稿する" :aria-expanded="composeOpen" @click="toggleCompose"><svg :class="$style.plus" :data-open="composeOpen" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
	</div>
	<div v-if="layout === 'desktop'" :class="$style.collapse" :data-open="composeOpen" :inert="!composeOpen">
		<div>
			<div :class="$style.composer"><Hk3Composer ref="composerRef" compact deck menuPlacement="down" draftId="hatagoes:composer:desktop" @posted="composeOpen = false"/></div>
		</div>
	</div>
	<div :class="$style.body">
		<Hk3DeckTimeline ref="timelineRef" :key="src" :src="src"/>
	</div>
	<button v-if="layout === 'desktop'" type="button" :class="[$style.open, $style.press]" @click="emit('navigate', '/')">Open Timeline</button>
</div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue';
import type { PostFormProps } from '@/types/post-form.js';
import type { HataTodayWindowLayout } from '@/utility/hata-look.js';
import Hk3Composer from '@/components/hataskey3/Hk3Composer.vue';
import Hk3DeckTimeline from '@/components/hataskey3/Hk3DeckTimeline.vue';

export type HataTimelineSrc = 'home' | 'local' | 'social' | 'global';

withDefaults(defineProps<{ layout?: HataTodayWindowLayout }>(), { layout: 'desktop' });
const emit = defineEmits<{ navigate: [path: string] }>();

const HATA_TIMELINES: readonly { id: HataTimelineSrc; label: string; icon: string }[] = [
	{ id: 'home', label: 'ホーム', icon: 'M4 11l8-6.5 8 6.5M6 9.5V19h12V9.5M10 19v-5h4v5' },
	{ id: 'local', label: 'ローカル', icon: 'M12 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M4.5 15.5c-2 2.4-2.4 4.2-1.5 4.9 1.5 1.2 6.6-1.3 11.4-5.5S21.7 6.1 20.3 4.9c-.8-.7-2.6-.2-4.9 1.4' },
	{ id: 'social', label: 'ソーシャル', icon: 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M4 12a8 3.5 0 1 0 16 0a8 3.5 0 1 0-16 0M8 5.5a8 3.5 60 1 0 8 13a8 3.5 60 1 0-8-13' },
	{ id: 'global', label: 'グローバル', icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9M12 3C9.5 5.6 8.2 8.6 8.2 12s1.3 6.4 3.8 9' },
];

const src = ref<HataTimelineSrc>('home');
const composeOpen = ref(false);
const reloading = ref(false);
const composerRef = ref<InstanceType<typeof Hk3Composer> | null>(null);
const timelineRef = ref<InstanceType<typeof Hk3DeckTimeline> | null>(null);

function toggleCompose(): void {
	composeOpen.value = !composeOpen.value;
	if (composeOpen.value) void nextTick(() => composerRef.value?.focus());
}

async function reload(): Promise<void> {
	if (reloading.value) return;
	reloading.value = true;
	try { await timelineRef.value?.reload(); } finally { reloading.value = false; }
}

/** ノートの返信・引用を PC の投稿欄で受け取る。受け取れないときは false（通常の投稿フォームへ）。 */
function adopt(request: PostFormProps): boolean {
	const composer = composerRef.value;
	if (!composer) return false;
	const adopted = composer.adopt(request);
	if (adopted) {
		composeOpen.value = true;
		void nextTick(() => composer.focus());
	}
	return adopted;
}

/** シェルの見出しの「投稿する」から呼ばれる（旗鯖fork: 段階6.5）。 */
function openCompose(): void {
	composeOpen.value = true;
	void nextTick(() => composerRef.value?.focus());
}

defineExpose({ reload, adopt, src, openCompose });
</script>

<style lang="scss" module>
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.head {
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 8px 12px 6px 18px;

	.root[data-layout='mobile'] & {
		justify-content: center;
		gap: 12px;
		padding: 8px 10px;
	}
}

.title {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	margin: 0;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 17px;
	letter-spacing: 0.02em;
}

.iconButton, .compose {
	flex: none;
	width: 40px;
	height: 40px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.compose {
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	transition: background-color 0.3s, color 0.3s;

	&[data-open='true'] { background: var(--hl-accent); color: var(--hl-on-accent); }
}

.plus { transition: transform 0.45s $ease; }
.plus[data-open='true'] { transform: rotate(45deg); }

.kinds {
	position: relative;
	flex: none;
	display: flex;
	padding: 3px;
	border-radius: 999px;
	background: var(--hl-bg);
}

.kindPill {
	position: absolute;
	top: 3px;
	left: 3px;
	box-sizing: border-box;
	width: 34px;
	height: 32px;
	border: 1px solid var(--hl-accent);
	border-radius: 999px;
	background: var(--hl-accent-soft);
	transition: transform 0.5s $ease;
}

.kind {
	position: relative;
	z-index: 1;
	width: 34px;
	height: 32px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	transition: color 0.4s;

	&[aria-pressed='true'] { color: var(--hl-accent); }
}

.collapse {
	display: grid;
	grid-template-rows: 0fr;
	opacity: 0;
	transition: grid-template-rows 0.48s $ease, opacity 0.32s $ease;

	> div { min-height: 0; overflow: hidden; }

	&[data-open='true'] { grid-template-rows: 1fr; opacity: 1; }
}

.composer {
	margin: 2px 14px 10px;
	overflow: hidden;
	border: 1px solid var(--hl-line2);
	border-radius: 14px;
}

.body {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
	border-top: 1px solid var(--hl-line);
	scrollbar-width: none;

	&::-webkit-scrollbar { display: none; }

	// スマホはホーム全体のスクロールに任せる（Hk3DeckTimeline は一番近いスクロールする祖先で続きを読む）。
	.root[data-layout='mobile'] & { overflow: visible; }
}

.open {
	display: block;
	width: 100%;
	padding: 11px 18px;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-sub);
	font-family: 'Righteous', sans-serif !important;
	font-size: 14px;
	letter-spacing: 0.03em;
	text-align: center;
	cursor: pointer;
}

.press {
	transition: transform 0.18s $ease, background-color 0.25s, color 0.25s, opacity 0.25s;

	&:hover { opacity: 0.92; }
	&:disabled { opacity: 0.5; cursor: default; }
}

.spin[data-spinning='true'] { animation: hgSpin 0.9s linear infinite; }

@keyframes hgSpin { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
	.spin, .plus, .kindPill, .collapse, .press, .kind, .compose { animation: none !important; transition: none !important; }
}
</style>
