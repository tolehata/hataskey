<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	テーマの見本の枠。同じオリジンの iframe の中に、本物の部品を見本のデータで描く（mount-in-frame.ts）。
	テーマの変数は枠の中だけに書くので、親の画面の配色は変わらない。テーマを替えても部品は作り直さず、変数だけを書き直す。
	枠は Tab で入れず読み上げもしない（見本の説明はパネルの側に置く）。
-->
<template>
<div ref="boxEl" :class="$style.root" :style="{ height: `${size.h * scale}px` }">
	<iframe
		ref="frameEl"
		:class="$style.frame"
		:style="{ width: `${size.w}px`, height: `${size.h}px`, transform: `scale(${scale})` }"
		tabindex="-1"
		aria-hidden="true"
		inert
	></iframe>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { sceneFrameKey } from '../scenes/frame.js';
import { mountInDocument } from './mount-in-frame.js';
import type { FrameApp } from './mount-in-frame.js';
import { SAMPLE_SIZES, sampleScenes } from './scenes/index.js';
import type { SampleDevice, SampleSceneId } from './scenes/index.js';
import { themeCssVars } from '@/theme.js';
import type { HataTheme } from '@/theme/hata-theme.js';
import type { EditKey } from '@/theme/theme-edit.js';

const props = defineProps<{
	scene: SampleSceneId;
	device: SampleDevice;
	theme: HataTheme;
	/** 選んでいる色（その色を使っている所を示す） */
	selected: EditKey | null;
	/** 押しても色を選ばない（見比べるだけの見本） */
	readonly?: boolean;
}>();

defineEmits<{
	pick: [key: EditKey];
}>();

const boxEl = useTemplateRef('boxEl');
const frameEl = useTemplateRef('frameEl');
const size = computed(() => SAMPLE_SIZES[props.device]);
const width = ref(0);
const scale = computed(() => (width.value > 0 ? Math.min(1, width.value / size.value.w) : 1));

const frameState = {
	openedAt: Date.now(),
	whenShown(callback: () => void) { callback(); },
};

let current: FrameApp | null = null;
let doc: Document | null = null;
let ticket = 0;

function applyVars() {
	current?.setVars(themeCssVars(props.theme, { hl: true }), props.theme.base);
	current?.setProps({ theme: props.theme });
}

async function mountScene() {
	const mine = ++ticket;
	const component = await sampleScenes[props.scene]();
	if (mine !== ticket || frameEl.value == null) return;
	current?.unmount();
	current = null;
	doc = frameEl.value.contentDocument;
	if (doc == null) return;
	current = mountInDocument(doc, component, { device: props.device, theme: props.theme }, { provides: [[sceneFrameKey, frameState]] });
	applyVars();
}

// 読み込みで文書が差し替わったら（about:blank を読み直すブラウザがある）、載せ直す
function onLoad() {
	if (frameEl.value?.contentDocument !== doc) void mountScene();
}

let observer: ResizeObserver | null = null;

onMounted(() => {
	frameEl.value?.addEventListener('load', onLoad);
	if (typeof ResizeObserver !== 'undefined' && boxEl.value != null) {
		observer = new ResizeObserver(entries => { width.value = entries[0]?.contentRect.width ?? 0; });
		observer.observe(boxEl.value);
	}
	void mountScene();
});

watch(() => [props.scene, props.device], () => { void mountScene(); });
watch(() => props.theme, applyVars);

onBeforeUnmount(() => {
	ticket++;
	observer?.disconnect();
	frameEl.value?.removeEventListener('load', onLoad);
	current?.unmount();
	current = null;
});

</script>

<style lang="scss" module>
.root {
	position: relative;
	overflow: hidden;
	border-radius: 14px;
	border: solid 1px var(--MI_THEME-divider);
}

.frame {
	display: block;
	border: none;
	transform-origin: 0 0;
}
</style>
