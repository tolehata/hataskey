<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	テーマの見本の枠。同じオリジンの iframe の中に、本物の部品を見本のデータで描く（mount-in-frame.ts）。
	テーマの変数は枠の中だけに書くので、親の画面の配色は変わらない。テーマを替えても部品は作り直さず、変数だけを書き直す。
	枠は Tab で入れず読み上げもしない（見本の説明はパネルの側に置く）。押すと、押した所の色を選ぶ（上に重ねた透明な面で受け、
	その瞬間だけ枠の inert を外して、押した所の要素を調べる）。選んだ色を使っている所は、1 回だけ枠で示す。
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
	<div v-if="!readonly" :class="$style.pad" data-sample-pick @pointerdown="onPress"></div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { sceneFrameKey } from '../scenes/frame.js';
import { mountInDocument } from './mount-in-frame.js';
import type { FrameApp } from './mount-in-frame.js';
import { SAMPLE_SIZES, sampleScenes } from './scenes/index.js';
import type { SampleDevice, SampleSceneId } from './scenes/index.js';
import { tokenAt } from './token-at.js';
import { themeCssVars } from '@/theme.js';
import { parseColor } from '@/theme/hata-color.js';
import { hataExtraColors } from '@/theme/hata-misskey.js';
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

const emit = defineEmits<{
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
	const hitStyle = doc.createElement('style');
	hitStyle.textContent = '[data-theme-sample-hit] { outline: 2px dashed var(--MI_THEME-fg) !important; outline-offset: -1px; }';
	doc.head.appendChild(hitStyle);
	applyVars();
}

const isText = (el: Element) => [...el.childNodes].some(n => n.nodeType === 3 && (n.textContent ?? '').trim() !== '') || el.closest('i, svg') != null;
const opaque = (v: string) => (parseColor(v)?.[3] ?? 0) > 0;

/** その要素の色が、テーマのどの色か。字なら字の色、そうでなければ最初に地の色を持つ親の地 */
function keyOf(el: Element, view: Window): EditKey | null {
	const tokens = props.theme.hataLook.tokens;
	const extra = hataExtraColors(props.theme);
	if (isText(el)) {
		const k = tokenAt({ color: view.getComputedStyle(el).color, backgroundColor: '', borderColor: '' }, tokens, extra, 'text');
		if (k != null) return k;
	}
	for (let e: Element | null = el; e != null; e = e.parentElement) {
		const style = view.getComputedStyle(e);
		if (opaque(style.backgroundColor)) return tokenAt({ color: '', backgroundColor: style.backgroundColor, borderColor: style.borderColor }, tokens, extra, 'fill');
	}
	return 'bg';
}

function onPress(ev: PointerEvent) {
	const frame = frameEl.value;
	if (frame == null || doc == null) return;
	const rect = frame.getBoundingClientRect();
	let el: Element | null = null;
	frame.removeAttribute('inert');
	try {
		el = doc.elementFromPoint((ev.clientX - rect.left) / scale.value, (ev.clientY - rect.top) / scale.value);
	} finally {
		frame.setAttribute('inert', '');
	}
	if (el == null) return;
	const key = keyOf(el, doc.defaultView ?? window);
	if (key != null) emit('pick', key);
}

let hitTimer: number | null = null;
const HIT_LIMIT = 40;

/** 選んだ色を使っている所を、1 回だけ（0.9 秒）枠で示す */
function showUses(key: EditKey | null) {
	if (doc == null || key == null) return;
	const view = doc.defaultView ?? window;
	for (const el of doc.querySelectorAll('[data-theme-sample-hit]')) el.removeAttribute('data-theme-sample-hit');
	const hits: Element[] = [];
	for (const el of doc.body.querySelectorAll('*')) {
		if (hits.length >= HIT_LIMIT) break;
		if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
		if (keyOf(el, view) === key && (isText(el) || opaque(view.getComputedStyle(el).backgroundColor))) hits.push(el);
	}
	for (const el of hits) el.setAttribute('data-theme-sample-hit', '');
	if (hitTimer != null) window.clearTimeout(hitTimer);
	hitTimer = window.setTimeout(() => {
		hitTimer = null;
		for (const el of hits) el.removeAttribute('data-theme-sample-hit');
	}, 900);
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
watch(() => props.selected, key => { showUses(key); });

onBeforeUnmount(() => {
	ticket++;
	if (hitTimer != null) window.clearTimeout(hitTimer);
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

.pad {
	position: absolute;
	inset: 0;
	cursor: crosshair;
}

.frame {
	display: block;
	border: none;
	transform-origin: 0 0;
}
</style>
