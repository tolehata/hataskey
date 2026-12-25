<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 新デザインのテーマのカード（キャンバス「テーマ選択（新規・移行時）」）。HataGoes の設定（HataLookDialog）で使う。最初のテーマ選択は 2026-12-25 から HataLookSwatches。
カードはそれぞれ自分のテーマの色で描く。選んだテーマの保存は親が行う。
Hatask 統合の段階⑤: 18種を系統ごと（定番・和・季節・コーヒー・ポップ・ライト・アンティーク・オーロラ）に並べる（キャンバスのテーマ一覧）。
2026-11-27: 14.0 のリリースフィルムの配色を「芽吹き」（Sprout・Firefly）として足し、20種・9系統。
矢印キーは系統をまたいで、全テーマを順に移る。
2026-12-12: 季節にクリスマス・お正月を足して24種。その季節だけ「おすすめ」の札。
-->
<template>
<div ref="rootEl" role="radiogroup" :aria-label="label" :class="$style.root" :data-compact="compact" :data-motion="String(motion)" @keydown="onKeydown">
	<section v-for="family in HATA_LOOK_FAMILIES" :key="family.id" :class="$style.family" role="group" :aria-label="family.label" :data-family="family.id">
		<h3 :class="$style.familyName">{{ family.label }}</h3>
		<div :class="$style.grid">
			<button
				v-for="id in family.themes"
				:key="id"
				type="button"
				role="radio"
				:class="[$style.card, $style.press]"
				:aria-checked="modelValue === id"
				:tabindex="modelValue === id || (!HATA_LOOK_THEMES.includes(modelValue) && id === HATA_LOOK_THEMES[0]) ? 0 : -1"
				:disabled="disabled"
				:data-theme="id"
				:style="cardStyle(id, HATA_LOOK_THEMES.indexOf(id))"
				@click="pick(id)"
			>
				<span :class="$style.preview" aria-hidden="true">
					<span :class="$style.photo" :style="photoStyle"></span>
					<span :class="$style.minis"><span :class="$style.mini"></span><span :class="$style.miniSoft"></span><span :class="$style.miniAccent"></span></span>
					<span :class="$style.miniBar"></span>
				</span>
				<span :class="$style.foot">
					<span :class="$style.name"><span :class="$style.en">{{ HATA_LOOK_NAMES[id].en }}</span><span v-if="hataLookShowsLocalName(id)" :class="$style.ja">{{ hataLookLocalName(id) }}</span></span>
					<span :class="$style.radio"><span :class="$style.dot"></span></span>
				</span>
				<span v-if="hataLookSeasonPick(id, today)" :class="$style.pick" data-season-pick>{{ i18n.ts._hata._look.seasonPick }}</span>
			</button>
		</div>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { $i } from '@/i.js';
import { HATA_LOOK_BLENDS, HATA_LOOK_FAMILIES, HATA_LOOK_NAMES, HATA_LOOK_THEMES, HATA_LOOK_TOKENS, hataLookLocalName, hataLookSeasonPick, hataLookShowsLocalName } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{
	modelValue: HataLookTheme;
	label?: string;
	compact?: boolean;
	disabled?: boolean;
	/** アニメーションの設定。オフなら持ち上がり・切り替えの動きを止める。 */
	motion?: boolean;
}>(), { label: i18n.ts._hata._hatask._misc.theme, compact: false, disabled: false, motion: true });

const emit = defineEmits<{ 'update:modelValue': [theme: HataLookTheme] }>();

const rootEl = shallowRef<HTMLElement | null>(null);
// 開いたときの日付を 1 度だけ取る（札の出入りで見た目が途中で変わらないように）。
const today = new Date();

// キャンバスの見本は写真。ここでは本人のヘッダー画像（無ければ日付カードと同じ色のにじみ）を使う。
const photoStyle = computed<CSSProperties>(() => $i?.bannerUrl
	? { backgroundImage: `url("${$i.bannerUrl.replace(/"/g, '%22')}")` }
	: { backgroundImage: 'radial-gradient(circle at 30% 30%, #F3D9A8 0, transparent 55%), radial-gradient(circle at 70% 60%, #3B5A7A 0, #65513E 90%)' });

function cardStyle(id: HataLookTheme, index: number): CSSProperties {
	const t = HATA_LOOK_TOKENS[id];
	return {
		'--c-bg': t.bg, '--c-panel': t.panel, '--c-panel2': t.panel2, '--c-line': t.line, '--c-line2': t.line2,
		'--c-text': t.text, '--c-accent': t.accent, '--c-soft': t.accentSoft,
		// オーロラ系統は見本にもにじみとグラデーションを出す
		'--c-bg-image': HATA_LOOK_BLENDS[id]?.bgImage ?? 'none', '--c-fill': HATA_LOOK_BLENDS[id]?.fill ?? t.accent,
		animationDelay: `${0.06 + Math.min(index, 8) * 0.04}s`,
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

.root {
	width: 100%;
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr));
	gap: 22px 28px;

	&[data-compact='true'] { grid-template-columns: minmax(0, 1fr); gap: 14px; }
}

.family { display: flex; flex-direction: column; gap: 10px; min-width: 0; }

.familyName {
	margin: 0;
	font-size: 14px;
	font-weight: 700;
	opacity: 0.85;

	.root[data-compact='true'] & { font-size: 13px; }
}

.grid {
	width: 100%;
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
	gap: 16px;

	.root[data-compact='true'] & { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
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

	.root[data-compact='true'] & { gap: 8px; padding: 8px 8px 10px; border-radius: 16px; }
	.root[data-compact='true'] &[aria-checked='true'] { box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2); transform: translateY(-2px); }
}

// 旗鯖fork: 設定画面の `.settings button { color: inherit }`（詳細度 0,1,1）にカードの文字色が負けて、
// 明るいテーマのカードの名前が今のテーマの文字色（暗いテーマなら白）で薄く見えていた（実機で確認 2026-11-18）。
.root .card { color: var(--c-text); }

.preview {
	display: block;
	box-sizing: border-box;
	width: 100%;
	aspect-ratio: 16 / 10;
	padding: 9px;
	border: 1px solid var(--c-line);
	border-radius: 13px;
	background-color: var(--c-bg);
	background-image: var(--c-bg-image, none);

	.root[data-compact='true'] & { padding: 6px; border-radius: 10px; }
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

	.root[data-compact='true'] & { gap: 4px; margin-top: 5px; }
}

.mini, .miniSoft, .miniAccent {
	display: block;
	height: 22px;
	border-radius: 7px;

	.root[data-compact='true'] & { height: 14px; border-radius: 5px; }
}

.mini { box-sizing: border-box; border: 1px solid var(--c-line); background: var(--c-panel2); }
.miniSoft { background: var(--c-soft); }
.miniAccent { background: var(--c-fill, var(--c-accent)); }

.miniBar {
	display: block;
	width: 60%;
	height: 7px;
	margin-top: 7px;
	border-radius: 999px;
	background: var(--c-accent);
	opacity: 0.55;

	.root[data-compact='true'] & { height: 5px; margin-top: 5px; }
}

.pick {
	position: absolute;
	top: 20px;
	right: 20px;
	height: 22px;
	padding: 0 9px;
	display: inline-flex;
	align-items: center;
	border: 1px solid var(--c-line);
	border-radius: 999px;
	background: var(--c-panel);
	color: var(--c-accent);
	font-size: 11px;
	font-weight: 700;
	line-height: 1;
	white-space: nowrap;
	pointer-events: none;

	.root[data-compact='true'] & { top: 12px; right: 12px; height: 18px; padding: 0 7px; font-size: 10px; }
}

.foot {
	width: 100%;
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8px;
}

// 2026-12-12: 狭いカード（compact）で、日本語名がラジオの丸の下に潜り込み、英字名が空白で折れていた。
// 並ばないときは日本語名を 1 かたまりのまま英字名の下の行に落とす（省略記号は日本語名を削るので使わない）。
.name { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px; row-gap: 2px; min-width: 0; }

.en {
	font-family: 'Righteous', sans-serif;
	font-size: 21px;
	letter-spacing: 0.02em;
	white-space: nowrap;

	.root[data-compact='true'] & { font-size: 16px; }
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
	.root[data-compact='true'] & { width: 18px; height: 18px; }
}

.dot {
	width: 10px;
	height: 10px;
	border-radius: 999px;
	background: var(--c-accent);
	transform: scale(0);
	transition: transform 0.35s $ease;

	.card[aria-checked='true'] & { transform: scale(1); }
	.root[data-compact='true'] & { width: 8px; height: 8px; }
}

.root[data-motion='true'] .press:active { transform: scale(0.97); }

.root[data-motion='false'] {
	.card, .radio, .dot { transition: none; }
	.card[aria-checked='true'] { transform: none; }
}

@media (prefers-reduced-motion: reduce) {
	.card, .radio, .dot { transition: none; }
	.card[aria-checked='true'] { transform: none; }
}
</style>
