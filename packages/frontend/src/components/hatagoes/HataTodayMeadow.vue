<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-27 利用者の指示): 日付カード（今日の窓）の背景の「さわやかな草原」。
14.0 のリリースフィルムの日付カード（components/hata-whats-new/film/scenes/pc.ts の dateCard）の空と丘を、SVG に描き直したもの。
季節の木と日替わりで出し、明るいテーマのときだけ使う（どちらを出すかは utility/hata-today-window.ts の hataTodayBackdrop）。
文字は左上に載るので、空は映像より少し淡くして陽だまりを広げ、丘は下半分に置く
（日付カードの曜日＝アクセント色の文字が、テーマの地だけのときとほぼ同じ濃さで読めるように測って決めた）。
-->
<template>
<svg :class="$style.root" :data-animated="animated" viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" data-today-meadow>
	<defs>
		<linearGradient :id="ids.sky" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#BCDCF8"/>
			<stop offset="0.55" stop-color="#DEF0C6"/>
			<stop offset="1" stop-color="#7DBB54"/>
		</linearGradient>
		<radialGradient :id="ids.sun" cx="0.28" cy="0.1" r="0.8">
			<stop offset="0" stop-color="#FFFFFF" stop-opacity="0.92"/>
			<stop offset="0.5" stop-color="#FFFBE6" stop-opacity="0.55"/>
			<stop offset="1" stop-color="#FFFBE6" stop-opacity="0"/>
		</radialGradient>
	</defs>
	<rect width="640" height="420" :fill="`url(#${ids.sky})`"/>
	<rect width="640" height="420" :fill="`url(#${ids.sun})`"/>
	<g :class="$style.cloudA" fill="#FFFFFF" opacity="0.78">
		<ellipse cx="446" cy="74" rx="46" ry="15"/><ellipse cx="478" cy="62" rx="30" ry="17"/><ellipse cx="420" cy="66" rx="22" ry="12"/>
	</g>
	<g :class="$style.cloudB" fill="#FFFFFF" opacity="0.62">
		<ellipse cx="572" cy="134" rx="38" ry="11"/><ellipse cx="596" cy="125" rx="22" ry="12"/>
	</g>
	<path v-for="hill in HILLS" :key="hill.d" :d="hill.d" :fill="hill.fill"/>
	<g fill="#FFFDF2" opacity="0.85">
		<circle v-for="(flower, index) in FLOWERS" :key="index" :cx="flower[0]" :cy="flower[1]" :r="flower[2]"/>
	</g>
</svg>
</template>

<script lang="ts" setup>
import { useId } from 'vue';

withDefaults(defineProps<{
	/** 雲をゆっくり流す。アニメーションの設定と「視差効果を減らす」を見て、親が決める */
	animated?: boolean;
}>(), { animated: false });

const prefix = `hata-meadow-${useId()}`;
const ids = { sky: `${prefix}-sky`, sun: `${prefix}-sun` };

/** 丘の稜線。映像と同じく、なだらかな正弦波を下まで塗る（奥から手前へ）。 */
function hillPath(base: number, amplitude: number, waves: number, phase: number): string {
	const points: string[] = [];
	for (let i = 0; i <= 32; i++) {
		const x = 640 * i / 32;
		const y = base + Math.sin(i / 32 * Math.PI * 2 * waves + phase) * amplitude;
		points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
	}
	return `M0,420 L${points.join(' L')} L640,420 Z`;
}

const HILLS = [
	{ d: hillPath(258, 9, 1.2, 0.6), fill: 'rgba(150, 205, 130, 0.55)' },
	{ d: hillPath(292, 15, 1.6, 2.1), fill: 'rgba(96, 170, 80, 0.7)' },
	{ d: hillPath(340, 13, 1.3, 4.0), fill: 'rgba(70, 140, 70, 0.75)' },
] as const;

/** 手前の丘に咲く小さな花（x, y, 半径） */
const FLOWERS: readonly (readonly [number, number, number])[] = [
	[64, 372, 2.6], [118, 390, 2.2], [176, 366, 2.8], [238, 398, 2.2], [302, 378, 2.6],
	[362, 394, 2.2], [426, 370, 2.8], [488, 392, 2.2], [548, 374, 2.6], [604, 396, 2.2],
];
</script>

<style lang="scss" module>
.root {
	display: block;
	width: 100%;
	height: 100%;
}

.root[data-animated='true'] {
	.cloudA { animation: hataMeadowDrift 46s ease-in-out infinite alternate; }
	.cloudB { animation: hataMeadowDrift 38s ease-in-out -12s infinite alternate-reverse; }

	@media (prefers-reduced-motion: reduce) {
		.cloudA, .cloudB { animation: none; }
	}
}

@keyframes hataMeadowDrift {
	from { transform: translateX(-26px); }
	to { transform: translateX(26px); }
}
</style>
