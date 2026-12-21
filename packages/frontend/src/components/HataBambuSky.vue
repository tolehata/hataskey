<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 竹と光は全て SVG。実画面と設定の見本で同じ絵を使う。 -->
<template>
<svg :class="$style.sky" :data-bambu-sky="time" viewBox="0 0 1300 820" preserveAspectRatio="none" aria-hidden="true" focusable="false">
	<defs>
		<linearGradient :id="skyId" x2="0" y2="1">
			<stop :stop-color="colors.sky"/>
			<stop offset=".67" :stop-color="colors.mist"/>
			<stop offset="1" :stop-color="colors.hill"/>
		</linearGradient>
		<g :id="twigId">
			<path d="M0 0Q91 -43 196 -24M52 -18L110 -63M100 -26L152 12M151 -27L200 -61" stroke="currentColor" stroke-width="2" fill="none"/>
			<path v-for="(leaf, i) in leaves" :key="i" :transform="leaf" fill="currentColor" d="M0 0Q42 -14 89 10Q25 9 0 0"/>
		</g>
		<g :id="stemId">
			<g v-for="i in 7" :key="i" :transform="`translate(0 ${(i - 1) * 186})`">
				<path fill="currentColor" d="M-17 0Q-12 90 -16 182L-19 185H18L16 181Q12 94 17 0Z"/>
				<path d="M-13 4L-8 7L-11 181H-14Z" fill="#ffffb8" opacity=".18"/>
				<path d="M-18 180Q0 174 18 180" :stroke="colors.mist" fill="none" opacity=".4" stroke-width="2"/>
				<use v-if="i % 2 === 0" :href="`#${twigId}`" :transform="`translate(11 0) scale(.78) rotate(${i === 2 ? 24 : -12})`"/>
			</g>
		</g>
	</defs>
	<path :fill="`url(#${skyId})`" d="M0 0H1300V820H0Z"/>
	<circle cx="870" cy="302" r="97" :fill="colors.sun" opacity=".88"/>
	<circle cx="870" cy="302" r="114" fill="none" :stroke="colors.sun" opacity=".6"/>
	<path v-for="(_, i) in 4" :key="i" :transform="`translate(0 ${i * 76})`" :fill="i < 2 ? colors.hill : colors.far" :opacity=".3 + i * .13" :d="`M0 354Q122 ${275 + i * 65} 283 417T649 469T913 430T1300 ${260 + i * 49}V820H0Z`"/>
	<path v-for="(_, i) in 15" :key="i" :stroke="colors.mist" opacity=".38" stroke-linecap="round" :stroke-width="2 + i % 4" :d="`M${(i * 343) % 1270} ${415 + (i * 49) % 235}h${75 + i * 11}`"/>
	<use v-for="(stem, i) in stems" :key="i" :href="`#${stemId}`" :transform="stem.transform" :color="colors[stem.tone]" :opacity="stem.opacity"/>
</svg>
</template>

<script lang="ts" setup>
import { computed, useId } from 'vue';
import type { BambuSky } from '@/utility/bambu-glass.js';

const props = defineProps<{ time: BambuSky }>();
const skyId = `bambu-sky-${useId()}`;
const stemId = `bambu-stem-${useId()}`;
const twigId = `bambu-twig-${useId()}`;

const palettes = {
	morning: { sky: '#82c8b1', mist: '#fff7ce', sun: '#fff4b1', hill: '#7cb8a0', far: '#44937e', stalk: '#226c59', ink: '#0d473e' },
	dusk: { sky: '#182d62', mist: '#fa9679', sun: '#ffd58e', hill: '#775579', far: '#483665', stalk: '#293068', ink: '#101d40' },
	night: { sky: '#0d2944', mist: '#249997', sun: '#cffff4', hill: '#135361', far: '#0d3744', stalk: '#061e30', ink: '#041727' },
};
const colors = computed(() => palettes[props.time]);

const leaves = [
	[26, -9, 24, 1], [45, -15, -59, .72], [65, -28, -90, .65], [78, -38, -35, 1], [99, -54, -11, .73],
	[105, -23, 60, .92], [129, -5, 34, 1.25], [143, 4, 72, .8], [147, -27, -66, .95], [171, -39, -22, 1.06],
	[182, -25, 18, 1.1], [187, -25, 45, .88], [193, -25, -9, 1.16],
].map(([x, y, angle, scale]) => `translate(${x} ${y}) rotate(${angle}) scale(${scale})`);

function stem(x: number, y: number, width: number, angle: number, tone: 'ink' | 'far' | 'stalk', opacity = 1) {
	return { transform: `translate(${x} ${y}) rotate(${angle}) scale(${width / 30} 1)`, tone, opacity };
}

const stems = [
	...Array.from({ length: 14 }, (_, i) => stem(i % 2 ? 1280 - i * 19 : 20 + i * 23, -210 + (i * 93) % 220, (10 + i % 5) * (i % 2 ? -1 : 1), i % 2 ? i - 8 : 6 - i, 'far', .22)),
	stem(205, -161, 23, 8, 'stalk', .72), stem(1064, -124, -24, -7, 'stalk', .68),
	stem(52, -76, 42, -4, 'ink'), stem(1260, -182, -48, 5, 'ink'),
	stem(-79, -270, 39, -10, 'ink'), stem(1325, -20, -30, 8, 'stalk'),
];
</script>

<style lang="scss" module>
.sky {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;

	@media (prefers-reduced-motion: no-preference) {
		stop { transition: stop-color .65s; }
		path, circle { transition: fill .65s, stroke .65s; }
		use { transition: color .65s; }
	}
}
</style>
