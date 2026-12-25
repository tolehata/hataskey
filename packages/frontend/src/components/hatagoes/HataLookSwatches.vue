<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-12-25): 最初のテーマ選択の窓（HataLookWelcome）の色見本。テーマの地・文字・アクセントで塗った札を系統ごとに並べる。
PC は 4 列で全テーマを一度に、スマホ（幅 639px まで）は 2 段の横スクロール。設定のカード（HataLookPicker）とは別の部品。
-->
<template>
<div ref="rootEl" role="radiogroup" :aria-labelledby="labelledby" :class="$style.root" :data-motion="String(motion)" @keydown="onKeydown">
	<section v-for="family in families" :key="family.id" :class="$style.family" role="group" :aria-label="family.label" :data-family="family.id" :data-wide="family.themes.length > 2 || undefined">
		<h2 :class="$style.familyName">{{ family.label }}</h2>
		<div :class="$style.chips">
			<button
				v-for="id in family.themes"
				:key="id"
				type="button"
				role="radio"
				:class="$style.chip"
				:aria-checked="modelValue === id"
				:tabindex="modelValue === id ? 0 : -1"
				:disabled="disabled"
				:data-theme="id"
				:style="chipStyle(id)"
				@click="pick(id)"
			>
				<span :class="$style.name"><b :class="$style.en">{{ HATA_LOOK_NAMES[id].en }}</b><small v-if="hataLookShowsLocalName(id)" :class="$style.local">{{ hataLookLocalName(id) }}</small></span>
				<span :class="$style.dot" aria-hidden="true"><i class="ti ti-check"></i></span>
				<span v-if="hataLookSeasonPick(id, today)" :class="$style.pick" data-season-pick>{{ i18n.ts._hata._look.seasonPick }}</span>
			</button>
		</div>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { HATA_LOOK_BLENDS, HATA_LOOK_FAMILIES, HATA_LOOK_NAMES, HATA_LOOK_TOKENS, hataLookLocalName, hataLookSeasonPick, hataLookShowsLocalName } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{
	modelValue: HataLookTheme;
	/** 見出しの id（窓の見出しを、この一覧の名前にも使う） */
	labelledby: string;
	disabled?: boolean;
	motion?: boolean;
}>(), { disabled: false, motion: true });

const emit = defineEmits<{ 'update:modelValue': [theme: HataLookTheme] }>();

const rootEl = shallowRef<HTMLElement | null>(null);
// 開いたときの日付を 1 度だけ取る（札の出入りで見た目が途中で変わらないように）
const today = new Date();

// 4 種の系統のあいだに 2 種の系統を 2 つずつ組にして、PC の 4 列に隙間なく収める並び。ここに無い系統は末尾に置く
const FAMILY_ORDER = ['basic', 'coffee', 'season', 'wa', 'pop', 'light', 'antique', 'aurora', 'sprout', 'hatakyu'];
// 季節は「おすすめ」の札が付くテーマを先に置く
const THEME_FIRST: readonly HataLookTheme[] = ['holly', 'shogatsu'];
const rank = (id: string) => { const index = FAMILY_ORDER.indexOf(id); return index < 0 ? FAMILY_ORDER.length : index; };
const families = computed(() => [...HATA_LOOK_FAMILIES]
	.sort((a, b) => rank(a.id) - rank(b.id))
	.map(family => ({ id: family.id, label: family.label, themes: [...family.themes].sort((a, b) => Number(THEME_FIRST.includes(b)) - Number(THEME_FIRST.includes(a))) })));
const order = computed(() => families.value.flatMap(family => family.themes));

function chipStyle(id: HataLookTheme): CSSProperties {
	const t = HATA_LOOK_TOKENS[id];
	return {
		'--c-bg': t.bg, '--c-line': t.line2, '--c-text': t.text, '--c-muted': t.muted, '--c-on': t.onAccent,
		'--c-bg-image': HATA_LOOK_BLENDS[id]?.bgImage ?? 'none', '--c-fill': HATA_LOOK_BLENDS[id]?.fill ?? t.accent,
	} as CSSProperties;
}

const chip = (id: HataLookTheme) => rootEl.value?.querySelector<HTMLButtonElement>(`[data-theme="${id}"]`);

/** 選んだ札を一覧の中に出す。横は中央へ、縦は隠れているときだけ動かす（外側の画面はスクロールさせない）。 */
function reveal(id: HataLookTheme, smooth: boolean): void {
	const list = rootEl.value, target = chip(id);
	if (!list || !target) return;
	const outer = list.getBoundingClientRect(), box = target.getBoundingClientRect();
	const margin = 28; // 系統の見出しの分
	const top = box.top < outer.top + margin ? box.top - outer.top - margin : box.bottom > outer.bottom - 8 ? box.bottom - outer.bottom + 8 : 0;
	const left = box.left + box.width / 2 - outer.left - outer.width / 2;
	list.scrollTo({ left: list.scrollLeft + left, top: list.scrollTop + top, behavior: smooth && props.motion ? 'smooth' : 'auto' });
}

function pick(id: HataLookTheme): void {
	if (props.disabled || id === props.modelValue) return;
	emit('update:modelValue', id);
	reveal(id, true);
}

// ラジオグループの決まりどおり、矢印キーで隣のテーマに移って選ぶ（系統をまたいで、見えている並びの順）
function onKeydown(event: KeyboardEvent): void {
	const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
	if (!step || props.disabled) return;
	event.preventDefault();
	const all = order.value;
	const next = all[(all.indexOf(props.modelValue) + step + all.length) % all.length];
	pick(next);
	chip(next)?.focus({ preventScroll: true });
}

onMounted(() => reveal(props.modelValue, false));
</script>

<style lang="scss" module>
.root {
	flex: 1 1 auto;
	min-height: 0;
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	align-content: space-between;
	gap: 10px;
	margin: 16px -6px;
	padding: 8px 6px 6px;
	overflow: auto;
	overscroll-behavior: contain;
	scrollbar-width: thin;
	scrollbar-color: var(--hl-line2) transparent;
}

.family {
	grid-column: span 2;
	min-width: 0;

	&[data-wide] { grid-column: span 4; }
}

.familyName {
	margin: 0 0 7px;
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-weight: 500;
	font-size: 11px;
	line-height: 1;
	color: var(--hl-muted);
}

.chips {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 10px;

	.family[data-wide] & { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}

.chip {
	position: relative;
	box-sizing: border-box;
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	width: 100%;
	height: 52px;
	margin: 0;
	padding: 0 11px 0 13px;
	border: 0;
	border-radius: 12px;
	background-color: var(--c-bg);
	background-image: var(--c-bg-image, none);
	box-shadow: inset 0 0 0 1px var(--c-line);
	color: var(--c-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
	transition: transform 0.16s;

	&:hover:not(:disabled) { transform: translateY(-1px); }
	&:active:not(:disabled) { transform: scale(0.98); }
	&[aria-checked='true'] { box-shadow: 0 0 0 2px var(--hl-panel), 0 0 0 4px var(--hl-accent); }
	&:focus-visible { outline: 2px solid var(--hl-text); outline-offset: 4px; }
	&:disabled { cursor: default; }
}

.name { min-width: 0; }

.en {
	display: block;
	font-family: 'Righteous', 'Zen Kaku Gothic New', sans-serif;
	font-weight: 400;
	font-size: 15px;
	line-height: 1.15;
	white-space: nowrap;
}

.local {
	display: block;
	margin-top: 3px;
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-weight: 500;
	font-size: 11px;
	line-height: 1.15;
	white-space: nowrap;
	color: var(--c-muted);
}

.dot {
	display: grid;
	place-items: center;
	width: 20px;
	height: 20px;
	border-radius: 50%;
	background: var(--c-fill);
	color: var(--c-on);
	font-size: 13px;

	> i {
		opacity: 0;
		transform: scale(0.5);
		transition: opacity 0.18s, transform 0.18s;
	}

	.chip[aria-checked='true'] & > i { opacity: 1; transform: none; }
}

.pick {
	position: absolute;
	top: -7px;
	right: 9px;
	padding: 3px 7px;
	border-radius: 999px;
	background: var(--c-fill);
	color: var(--c-on);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-weight: 700;
	font-size: 10px;
	line-height: 1;
	white-space: nowrap;
	pointer-events: none;
}

@media (max-width: 639px) {
	.root {
		flex: 0 1 auto;
		display: flex;
		gap: 18px;
		margin: 0;
		padding: 10px 18px 14px;
	}

	.family { flex: none; }

	// 系統の名前は、その系統を送っているあいだ左端に残す
	.familyName { position: sticky; left: 0; width: fit-content; }

	.chips, .family[data-wide] .chips {
		grid-template-columns: none;
		grid-template-rows: repeat(2, 52px);
		grid-auto-flow: column;
		grid-auto-columns: 132px;
		gap: 8px;
	}
}

// 指で送る端末では、横のスクロールバーを出さない（マウスだけの狭い窓では残す）
@media (max-width: 639px) and (pointer: coarse) {
	.root { scrollbar-width: none; }
}

@media (max-height: 480px) and (min-width: 640px) {
	.root { margin-block: 8px; }
}

.root[data-motion='false'] :is(.chip, .dot > i) { transition: none; }
.root[data-motion='false'] .chip:is(:hover, :active) { transform: none; }

@media (prefers-reduced-motion: reduce) {
	.chip, .dot > i { transition: none; }
	.root .chip:is(:hover, :active) { transform: none; }
}
</style>
