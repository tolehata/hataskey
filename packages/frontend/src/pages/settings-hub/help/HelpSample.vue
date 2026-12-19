<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」の見本の枠。見本を、設定画面と別の Vue アプリとして、この枠の中に 1 度だけ描く。
	描く間だけ設定の値を差し替えるので（with-preference-override.ts）、本物の部品がオフとオンを描き分ける。
	別のアプリにするのは、差し替えた値で描く間に、ほかの部品が割り込まないようにするため（描くのは同期の 1 回）。
	飾りなので、Tab でも読み上げでも届かない。幅は見本の型（DESIGN_WIDTH）に合わせて縮める
-->
<template>
<div ref="boxEl" :class="$style.root" :data-help-sample="id" :data-ready="ready ? '' : undefined" inert></div>
</template>

<script lang="ts">
/** 見本の部品を描く幅。枠の幅に合わせて縮める */
export const DESIGN_WIDTH = 360;
</script>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { helpSamples } from './samples.js';
import { withPreferenceOverride } from './with-preference-override.js';
import type { App } from 'vue';

const props = defineProps<{
	id: string;
	on: boolean;
}>();

const boxEl = useTemplateRef('boxEl');
const ready = ref(false);
let app: App | null = null;
let observer: ResizeObserver | null = null;
let alive = true;

function fit(box: HTMLElement): void {
	if (box.clientWidth > 0) box.style.setProperty('--help-zoom', String(Math.min(1, box.clientWidth / DESIGN_WIDTH)));
}

onMounted(async () => {
	const source = helpSamples[props.id] as typeof helpSamples[string] | undefined;
	if (source == null) return;
	// 部品の登録（mount-in-frame.ts）は重いので、見本を描くときに読み込む
	const [{ default: component }, { createSampleApp }] = await Promise.all([source.load(), import('../sample-frame/mount-in-frame.js')]);
	if (!alive || boxEl.value == null) return;
	const box = boxEl.value;
	const container = window.document.createElement('div');
	box.append(container);
	const created = createSampleApp(component, { on: props.on, ...source.props?.(props.on) }, [
		// UI S は、見えているノートの更新を必ず受け取る。見本には要らない
		['forceNoteRealtimeCapture', false],
		// 画面の外のノートを描かない工夫（MkNote の skipRender）を止める
		['noteTimelineGlassBg', ref(true)],
	]).app;
	// 見本が落ちても、説明の板はそのまま使える
	created.config.errorHandler = () => {
		box.dataset.failed = '';
	};
	app = created;
	withPreferenceOverride(source.prefs?.(props.on) ?? {}, () => created.mount(container));
	fit(box);
	if (typeof ResizeObserver === 'function') {
		observer = new ResizeObserver(() => fit(box));
		observer.observe(box);
	}
	ready.value = true;
});

onBeforeUnmount(() => {
	alive = false;
	observer?.disconnect();
	app?.unmount();
});
</script>

<style lang="scss" module>
.root {
	--help-zoom: .66;

	display: grid;
	place-items: center;
	width: 100%;
	height: 100%;
	overflow: hidden;
	user-select: none;

	&[data-failed] {
		visibility: hidden;
	}
}
</style>
