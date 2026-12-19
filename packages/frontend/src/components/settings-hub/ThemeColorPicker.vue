<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	テーマのカスタマイズの色の選び手。色の面（鮮やかさ × 明るさ）・色相・カラーコード・スポイト・自動に戻す・見本の色。
	動かしている間は input を出し続け、指を離した・Enter・見本の色を押したときに commit を 1 回出す（元に戻す単位）。
-->
<template>
<div :class="$style.root" :style="{ '--hue': hsv.h, '--cur': value }">
	<div
		ref="padEl"
		:class="$style.pad"
		tabindex="0"
		role="slider"
		:aria-label="copyX.pad({ name: label })"
		:aria-valuetext="copyX.padValue({ s: Math.round(hsv.s * 100), v: Math.round(hsv.v * 100) })"
		:aria-valuenow="Math.round(hsv.v * 100)"
		aria-valuemin="0"
		aria-valuemax="100"
		@pointerdown="onPadDown"
		@pointermove="onPadMove"
		@pointerup="onPadUp"
		@pointercancel="onPadUp"
		@keydown="onPadKey"
	>
		<span :style="{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }"></span>
	</div>
	<input type="range" :class="$style.hue" min="0" max="359" :value="Math.round(hsv.h)" :aria-label="copyX.hue({ name: label })" @input="onHue" @change="emit('commit')">
	<div :class="$style.row">
		<label :class="$style.code">
			<i aria-hidden="true"></i>
			<input type="text" :value="code" maxlength="7" spellcheck="false" autocomplete="off" :aria-label="copyX.code({ name: label })" @input="onCode" @blur="onCodeBlur" @keydown.enter="onCodeEnter">
		</label>
		<button v-if="canEyedrop" type="button" class="_button" :class="$style.tool" :aria-label="copy.eyedropper" :title="copy.eyedropper" @click="eyedrop"><i class="ti ti-color-picker" aria-hidden="true"></i></button>
		<button v-if="auto" type="button" class="_button" :class="$style.tool" :aria-label="copy.auto" :title="copy.auto" @click="emit('auto')"><i class="ti ti-wand" aria-hidden="true"></i></button>
	</div>
	<div role="group" :aria-label="copy.swatches" :class="$style.swatches">
		<button v-for="c in swatches" :key="c" type="button" class="_button" :aria-label="c" :aria-pressed="c === value.toLowerCase()" :style="{ '--c1': c }" @click="pickSwatch(c)"></button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import { i18n } from '@/i18n.js';
import { parseColor, toHex } from '@/theme/hata-color.js';

const props = defineProps<{
	label: string;
	value: string;
	swatches: string[];
	auto: boolean;
}>();

const emit = defineEmits<{
	input: [color: string];
	commit: [];
	auto: [];
}>();

const copy = i18n.ts._hata._settingsHub._theme._make._picker;
const copyX = i18n.tsx._hata._settingsHub._theme._make._picker;
const canEyedrop = typeof window !== 'undefined' && 'EyeDropper' in window;

type Hsv = { h: number; s: number; v: number };

function toHsv(hex: string, keepHue: number): Hsv {
	const c = parseColor(hex) ?? [0, 0, 0, 1];
	const [r, g, b] = [c[0] / 255, c[1] / 255, c[2] / 255];
	const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
	let h = keepHue;
	if (d > 0) {
		h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		h = (h * 60 + 360) % 360;
	}
	return { h, s: max === 0 ? 0 : d / max, v: max };
}

function fromHsv({ h, s, v }: Hsv): string {
	const f = (n: number) => {
		const k = (n + h / 60) % 6;
		return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
	};
	return toHex([f(5), f(3), f(1), 1]);
}

/** 色の面と色相の位置。外から value が替わったときだけ作り直す（灰色でも色相を保つため） */
const hsv = ref<Hsv>(toHsv(props.value, 0));
let lastSent: string | null = null;
watch(() => props.value, v => {
	if (v.toLowerCase() !== lastSent) hsv.value = toHsv(v, hsv.value.h);
	codeDraft.value = null;
});

function send(next: Hsv) {
	const clamp = (x: number) => Math.min(1, Math.max(0, x));
	hsv.value = { h: next.h, s: clamp(next.s), v: clamp(next.v) };
	lastSent = fromHsv(hsv.value);
	emit('input', lastSent);
}

const padEl = ref<HTMLElement | null>(null);
let dragging = false;

function padAt(ev: PointerEvent) {
	const r = padEl.value!.getBoundingClientRect();
	if (r.width === 0 || r.height === 0) return;
	send({ h: hsv.value.h, s: (ev.clientX - r.left) / r.width, v: 1 - (ev.clientY - r.top) / r.height });
}

function onPadDown(ev: PointerEvent) {
	dragging = true;
	padEl.value?.setPointerCapture?.(ev.pointerId);
	padAt(ev);
}

function onPadMove(ev: PointerEvent) {
	if (dragging) padAt(ev);
}

function onPadUp() {
	if (!dragging) return;
	dragging = false;
	emit('commit');
}

const KEY_MOVES: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] };

function onPadKey(ev: KeyboardEvent) {
	const move = KEY_MOVES[ev.key];
	if (move == null) return;
	ev.preventDefault();
	const step = ev.shiftKey ? 0.1 : 0.02;
	send({ h: hsv.value.h, s: hsv.value.s + move[0] * step, v: hsv.value.v + move[1] * step });
	emit('commit');
}

function onHue(ev: Event) {
	send({ ...hsv.value, h: Number((ev.target as HTMLInputElement).value) });
}

/** 打っている途中のカラーコード。読める色になったら input を出す */
const codeDraft = ref<string | null>(null);
const code = computed(() => codeDraft.value ?? props.value);

function readCode(text: string): string | null {
	const t = text.trim().toLowerCase();
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t);
	if (m == null) return null;
	const hex = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
	return `#${hex}`;
}

function onCode(ev: Event) {
	const text = (ev.target as HTMLInputElement).value;
	codeDraft.value = text;
	const hex = readCode(text);
	if (hex == null) return;
	hsv.value = toHsv(hex, hsv.value.h);
	lastSent = hex;
	emit('input', hex);
}

function onCodeBlur(ev: Event) {
	const input = ev.target as HTMLInputElement;
	const hex = readCode(input.value);
	codeDraft.value = null;
	// 読めない字は、離れたときに今の色へ戻す
	input.value = props.value;
	if (hex != null) emit('commit');
}

function onCodeEnter(ev: KeyboardEvent) {
	if (readCode((ev.target as HTMLInputElement).value) != null) emit('commit');
}

function pickSwatch(c: string) {
	hsv.value = toHsv(c, hsv.value.h);
	lastSent = c;
	emit('input', c);
	emit('commit');
}

async function eyedrop() {
	const Dropper = (window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
	if (Dropper == null) return;
	try {
		const { sRGBHex } = await new Dropper().open();
		const hex = readCode(sRGBHex);
		if (hex == null) return;
		pickSwatch(hex);
	} catch {
		// 取るのをやめた（Esc など）ときは何もしない
	}
}
</script>

<style lang="scss" module>
.root {
	display: grid;
	gap: 12px;
}

.pad {
	position: relative;
	height: 150px;
	border-radius: 14px;
	background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(var(--hue) 100% 50%);
	cursor: crosshair;
	touch-action: none;

	&:focus-visible {
		outline: 2px solid var(--hl-accent);
		outline-offset: 2px;
	}

	> span {
		position: absolute;
		width: 22px;
		height: 22px;
		margin: -11px;
		border-radius: 50%;
		border: 3px solid #fff;
		box-sizing: border-box;
		background: var(--cur);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
		pointer-events: none;
	}
}

.hue {
	appearance: none;
	width: 100%;
	height: 26px;
	margin: 0;
	background: none;
	cursor: pointer;

	&::-webkit-slider-runnable-track {
		height: 14px;
		border-radius: 7px;
		background: linear-gradient(to right, red, #ff0, lime, cyan, blue, #f0f, red);
	}

	&::-webkit-slider-thumb {
		appearance: none;
		width: 24px;
		height: 24px;
		margin-top: -5px;
		border-radius: 50%;
		border: 3px solid #fff;
		background: hsl(var(--hue) 100% 50%);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
	}

	&::-moz-range-track {
		height: 14px;
		border-radius: 7px;
		background: linear-gradient(to right, red, #ff0, lime, cyan, blue, #f0f, red);
	}

	&::-moz-range-thumb {
		width: 18px;
		height: 18px;
		border: 3px solid #fff;
		background: hsl(var(--hue) 100% 50%);
	}

	&:focus-visible {
		outline: 2px solid var(--hl-accent);
		outline-offset: 2px;
	}
}

.row {
	display: flex;
	align-items: center;
	gap: 4px;
}

.code {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	height: 42px;
	padding: 0 12px;
	border-radius: 14px;
	background: var(--hl-panel2);

	> i {
		flex: none;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--cur);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hl-text) 22%, transparent);
	}

	> input {
		width: 100%;
		min-width: 0;
		border: 0;
		background: none;
		color: var(--hl-text);
		font: 600 13.5px ui-monospace, monospace;
		outline: none;
	}

	&:focus-within {
		box-shadow: inset 0 0 0 2px var(--hl-accent);
	}
}

.tool {
	display: grid;
	place-items: center;
	width: 42px;
	height: 42px;
	border-radius: 14px;
	color: var(--hl-sub);
	font-size: 18px;

	&:hover {
		background: var(--hl-panel2);
	}

	&:focus-visible {
		outline: 2px solid var(--hl-accent);
		outline-offset: -2px;
	}
}

.swatches {
	display: grid;
	grid-template-columns: repeat(8, minmax(0, 1fr));
	gap: 4px;

	> button {
		display: grid;
		place-items: center;
		height: 34px;

		&::before {
			content: '';
			width: 26px;
			height: 26px;
			border-radius: 50%;
			background: var(--c1);
			box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hl-text) 22%, transparent);
		}

		&[aria-pressed="true"]::before,
		&:focus-visible::before {
			outline: 2px solid var(--hl-accent);
			outline-offset: 2px;
		}
	}
}
</style>
