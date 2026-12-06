<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-12-02): ハタキュテーマの土台。シェル（pages/hatagoes.vue）がハタキュテーマの間だけ置く。
手描きの線のゆらぎ（SVG フィルター #hata-kyu-wobble）と、data-kyu で効く見た目（hata-kyu-look.scss）を持ち込む。
-->
<template>
<svg :class="$style.defs" width="0" height="0" aria-hidden="true" focusable="false">
	<filter id="hata-kyu-wobble" x="-4%" y="-4%" width="108%" height="108%">
		<feTurbulence type="fractalNoise" baseFrequency="0.008" numOctaves="1" seed="11" result="noise"/>
		<feDisplacementMap in="SourceGraphic" in2="noise" scale="2" xChannelSelector="R" yChannelSelector="G"/>
	</filter>
</svg>
</template>

<script lang="ts" setup>
import './hata-kyu-look.scss';
</script>

<style lang="scss" module>
.defs {
	position: absolute;
	width: 0;
	height: 0;
	overflow: hidden;
	pointer-events: none;
}
</style>
