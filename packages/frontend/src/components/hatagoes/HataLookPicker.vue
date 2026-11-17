<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 新デザインの8テーマのカード（キャンバス「テーマ選択（新規・移行時）」）。最初のテーマ選択と HataGoes 設定の両方で使う。
カードはそれぞれ自分のテーマの色で描く。選んだテーマの保存は親が行う。
-->
<template>
<div ref="rootEl" role="radiogroup" :aria-label="label" :class="$style.grid" :data-compact="compact" :data-motion="String(motion)" @keydown="onKeydown">
	<button
		v-for="(id, index) in HATA_LOOK_THEMES"
		:key="id"
		type="button"
		role="radio"
		:class="[$style.card, $style.press]"
		:aria-checked="modelValue === id"
		:tabindex="modelValue === id || (!HATA_LOOK_THEMES.includes(modelValue) && index === 0) ? 0 : -1"
		:disabled="disabled"
		:data-theme="id"
		:style="cardStyle(id, index)"
		@click="pick(id)"
	>
		<span :class="$style.preview" aria-hidden="true">
			<span :class="$style.photo" :style="photoStyle"></span>
			<span :class="$style.minis"><span :class="$style.mini"></span><span :class="$style.miniSoft"></span><span :class="$style.miniAccent"></span></span>
			<span :class="$style.miniBar"></span>
		</span>
		<span :class="$style.foot">
			<span :class="$style.name"><span :class="$style.en">{{ HATA_LOOK_NAMES[id].en }}</span><span :class="$style.ja">{{ HATA_LOOK_NAMES[id].ja }}</span></span>
			<span :class="$style.radio"><span :class="$style.dot"></span></span>
		</span>
	</button>
</div>
</template>

<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { $i } from '@/i.js';
import { HATA_LOOK_NAMES, HATA_LOOK_THEMES, HATA_LOOK_TOKENS } from '@/utility/hata-look.js';

const props = withDefaults(defineProps<{
	modelValue: HataLookTheme;
	label?: string;
	compact?: boolean;
	disabled?: boolean;
	/** アニメーションの設定。オフなら持ち上がり・切り替えの動きを止める。 */
	motion?: boolean;
}>(), { label: 'テーマ', compact: false, disabled: false, motion: true });

const emit = defineEmits<{ 'update:modelValue': [theme: HataLookTheme] }>();

const rootEl = shallowRef<HTMLElement | null>(null);

// キャンバスの見本は写真。ここでは本人のヘッダー画像（無ければ日付カードと同じ色のにじみ）を使う。
const photoStyle = computed<CSSProperties>(() => $i?.bannerUrl
	? { backgroundImage: `url("${$i.bannerUrl.replace(/"/g, '%22')}")` }
	: { backgroundImage: 'radial-gradient(circle at 30% 30%, #F3D9A8 0, transparent 55%), radial-gradient(circle at 70% 60%, #3B5A7A 0, #65513E 90%)' });

function cardStyle(id: HataLookTheme, index: number): CSSProperties {
	const t = HATA_LOOK_TOKENS[id];
	return {
		'--c-bg': t.bg, '--c-panel': t.panel, '--c-panel2': t.panel2, '--c-line': t.line, '--c-line2': t.line2,
		'--c-text': t.text, '--c-accent': t.accent, '--c-soft': t.accentSoft,
		animationDelay: `${0.06 + index * 0.04}s`,
	} as CSSProperties;
}

function pick(id: HataLookTheme): void {
	if (props.disabled || id === props.modelValue) return;
	emit('update:modelValue', id);
}

// ラジオグループの決まりどおり、矢印キーで隣のテーマに移って選ぶ。
function onKeydown(event: KeyboardEvent): void {
	const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
	if (!step || props.disabled) return;
	event.preventDefault();
	const index = Math.max(0, HATA_LOOK_THEMES.indexOf(props.modelValue));
	const next = HATA_LOOK_THEMES[(index + step + HATA_LOOK_THEMES.length) % HATA_LOOK_THEMES.length];
	pick(next);
	rootEl.value?.querySelector<HTMLButtonElement>(`[data-theme="${next}"]`)?.focus();
}
</script>

<style lang="scss" module>
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.grid {
	width: 100%;
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
	gap: 16px;

	&[data-compact='true'] { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
}

.card {
	position: relative;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
	padding: 12px 12px 14px;
	border: 2px solid var(--c-line);
	border-radius: 20px;
	background: var(--c-panel);
	color: var(--c-text);
	font-family: inherit;
	text-align: left;
	cursor: pointer;
	transition: transform 0.4s $ease, box-shadow 0.4s $ease, border-color 0.3s;

	&[aria-checked='true'] { border-color: var(--c-accent); box-shadow: 0 14px 36px rgba(0, 0, 0, 0.28); transform: translateY(-4px); }
	&:focus-visible { outline: 2px solid var(--c-accent); outline-offset: 3px; }
	&:disabled { cursor: default; }

	.grid[data-compact='true'] & { gap: 8px; padding: 8px 8px 10px; border-radius: 16px; }
	.grid[data-compact='true'] &[aria-checked='true'] { box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2); transform: translateY(-2px); }
}

.preview {
	display: block;
	box-sizing: border-box;
	width: 100%;
	aspect-ratio: 16 / 10;
	padding: 9px;
	border: 1px solid var(--c-line);
	border-radius: 13px;
	background: var(--c-bg);

	.grid[data-compact='true'] & { padding: 6px; border-radius: 10px; }
}

.photo {
	display: block;
	height: 52%;
	border-radius: 10px;
	background: #65513E center / cover no-repeat;
}

.minis {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 6px;
	margin-top: 8px;

	.grid[data-compact='true'] & { gap: 4px; margin-top: 5px; }
}

.mini, .miniSoft, .miniAccent {
	display: block;
	height: 22px;
	border-radius: 7px;

	.grid[data-compact='true'] & { height: 14px; border-radius: 5px; }
}

.mini { box-sizing: border-box; border: 1px solid var(--c-line); background: var(--c-panel2); }
.miniSoft { background: var(--c-soft); }
.miniAccent { background: var(--c-accent); }

.miniBar {
	display: block;
	width: 60%;
	height: 7px;
	margin-top: 7px;
	border-radius: 999px;
	background: var(--c-accent);
	opacity: 0.55;

	.grid[data-compact='true'] & { height: 5px; margin-top: 5px; }
}

.foot {
	width: 100%;
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8px;
}

.name { display: flex; align-items: baseline; gap: 8px; min-width: 0; }

.en {
	font-family: 'Righteous', sans-serif;
	font-size: 21px;
	letter-spacing: 0.02em;

	.grid[data-compact='true'] & { font-size: 16px; }
}

.ja { font-size: 13px; opacity: 0.8; white-space: nowrap; }

.radio {
	flex: none;
	box-sizing: border-box;
	width: 22px;
	height: 22px;
	border: 2px solid var(--c-line2);
	border-radius: 999px;
	display: flex;
	align-items: center;
	justify-content: center;
	align-self: center;
	transition: border-color 0.3s;

	.card[aria-checked='true'] & { border-color: var(--c-accent); }
	.grid[data-compact='true'] & { width: 18px; height: 18px; }
}

.dot {
	width: 10px;
	height: 10px;
	border-radius: 999px;
	background: var(--c-accent);
	transform: scale(0);
	transition: transform 0.35s $ease;

	.card[aria-checked='true'] & { transform: scale(1); }
	.grid[data-compact='true'] & { width: 8px; height: 8px; }
}

.grid[data-motion='true'] .press:active { transform: scale(0.97); }

.grid[data-motion='false'] {
	.card, .radio, .dot { transition: none; }
	.card[aria-checked='true'] { transform: none; }
}

@media (prefers-reduced-motion: reduce) {
	.card, .radio, .dot { transition: none; }
	.card[aria-checked='true'] { transform: none; }
}
</style>
