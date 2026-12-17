<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
見本を入れる枠。飾りなので、Tab でも読み上げでも届かない。
ノートの部品は設定を作られたときに読むので、設定が変わるたびに見本ごと作り直す。新しい見本は隠したまま用意し、画像がそろってから前の見本と入れ替える
-->
<template>
<div ref="rootEl" :class="[$style.root, shown != null && $style.arrived]" :data-from="from" inert>
	<div v-for="layer in layers" :key="layer" :class="$style.layer" :data-scene-layer="layer" :data-shown="layer === shown ? '' : undefined">
		<component :is="scene.component" v-bind="scene.props"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onErrorCaptured, onMounted, provide, ref, useTemplateRef, watch } from 'vue';
import { sceneFrameKey } from './frame.js';
import type { SettingScene } from './index.js';
import { settingChangerKey } from '@/settings/change.js';

defineProps<{
	scene: SettingScene;
	/** 最初に現れる向き */
	from: 'next' | 'prev' | 'below';
}>();

const emit = defineEmits<{
	failed: [err: unknown];
}>();

/** 画像が届かなくても、これだけ待てば入れ替える */
const WAIT_MS = 400;

const rootEl = useTemplateRef('rootEl');
const revision = inject(settingChangerKey)!.revision;
/** 見せている見本と、用意している見本。どちらも、作ったときの revision */
const shown = ref<number | null>(null);
const preparing = ref<number | null>(revision.value);
const layers = computed(() => [shown.value, preparing.value].filter(layer => layer != null));

// UI S は、見えているノートの更新を必ず受け取る。見本には要らない
provide('forceNoteRealtimeCapture', false);
// 画面の外のノートを描かない工夫（MkNote の skipRender）を止める。入れ替えた直後に高さが変わって見えるため
provide('noteTimelineGlassBg', ref(true));

let showing: (() => void) | undefined;
provide(sceneFrameKey, {
	openedAt: Date.now(),
	whenShown: callback => {
		showing = callback;
	},
});

const frame = () => new Promise(resolve => window.requestAnimationFrame(resolve));

async function drawn(): Promise<void> {
	const images = rootEl.value?.lastElementChild?.querySelectorAll('img') ?? [];
	await Promise.allSettled([...images].map(async image => image.decode()));
	await frame();
	await frame();
}

async function prepare(layer: number): Promise<void> {
	preparing.value = layer;
	await nextTick();
	// 隠れているウィンドウでは、描画の合図が来ない
	await Promise.race([drawn(), new Promise(resolve => window.setTimeout(resolve, WAIT_MS))]);
	// 待っている間に、次の見本を作り始めたか、枠が無くなった
	if (preparing.value !== layer) return;
	shown.value = layer;
	preparing.value = null;
	showing?.();
}

onMounted(() => prepare(revision.value));
watch(revision, prepare);
onBeforeUnmount(() => {
	preparing.value = null;
});

onErrorCaptured(err => {
	emit('failed', err);
	return false;
});
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.root {
	position: absolute;
	inset: 0 0 0 264px;
	container: st-scene / inline-size;
	user-select: none;

	&[data-from='next'] {
		--st-from: 90px 0;
	}

	&[data-from='prev'] {
		--st-from: -90px 0;
	}
}

.arrived {
	@include hub.enter;
}

.layer {
	position: absolute;
	inset: 0;
	display: grid;
	grid-template-rows: 100%;
	justify-content: center;

	&:not([data-shown]) {
		visibility: hidden;
	}

	> * {
		--st-zoom: 1;
	}
}

@container st (width <= 1000px) {
	.root {
		left: 202px;
	}
}

@include hub.phone {
	.root {
		left: 0;
	}
}

// 見本の大きさは、置ける幅に合わせる
@container st-scene (width < 546px) {
	.layer > * {
		--st-zoom: .8;
	}
}

@container st-scene (width < 430px) {
	.layer > * {
		--st-zoom: .74;
	}
}

@container st-scene (width < 352px) {
	.layer > * {
		--st-zoom: .62;
	}
}
</style>
