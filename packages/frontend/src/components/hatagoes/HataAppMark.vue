<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 新デザインのアプリのしるし（キャンバスの logo-hatagoes / logo-hatask / logo-hatady / logo-hatafeed）。
色は currentColor、くり抜きは cut、HataGoes の真ん中の旗は mid で塗る。既存の HataAppLogo と同じ形。
-->
<template>
<svg :width="size" :height="size" viewBox="10 10 80 80" aria-hidden="true" :style="{ display: 'block', '--mark-cut': cut, '--mark-mid': mid ?? 'currentColor' }">
	<template v-if="app === 'hatagoes'">
		<rect x="19" y="16" width="8" height="70" rx="4" fill="currentColor"/><polygon points="31,21 58.414,36 31,36" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><polygon points="31,43 71.207,43 84,50 71.207,57 31,57" fill="var(--mark-mid)" stroke="var(--mark-mid)" stroke-width="3" stroke-linejoin="round"/><polygon points="31,64 58.414,64 31,79" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
	</template>
	<template v-else-if="app === 'hatask'">
		<rect x="20" y="18" width="7" height="66" rx="3.5" fill="currentColor"/><polygon points="30,24 82,50 30,76" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><polyline points="37,50 45,58 59,42" fill="none" stroke="var(--mark-cut)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
	</template>
	<template v-else-if="app === 'hatady'">
		<rect x="20" y="18" width="7" height="66" rx="3.5" fill="currentColor"/><polygon points="30,24 80,24 66,50 80,76 30,76" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M39 37 H53 M39 49 H47" stroke="var(--mark-cut)" stroke-width="5.5" stroke-linecap="round"/><g transform="translate(46 70) rotate(-55)"><polygon points="0,0 10,-4.6 10,4.6" fill="var(--mark-cut)" stroke="var(--mark-cut)" stroke-width="1.6" stroke-linejoin="round"/><line x1="2.6" y1="0" x2="7" y2="0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><rect x="12" y="-4.6" width="18" height="9.2" rx="1.6" fill="var(--mark-cut)"/><rect x="32" y="-4.6" width="6" height="9.2" rx="3" fill="var(--mark-cut)"/></g>
	</template>
	<template v-else>
		<rect x="20" y="18" width="7" height="66" rx="3.5" fill="currentColor"/><path d="M30 26 H72 a9 9 0 0 1 9 9 V57 a9 9 0 0 1 -9 9 H46 L32 78 V66 H30 Z" fill="currentColor"/><line x1="43" y1="57" x2="60" y2="40" stroke="var(--mark-cut)" stroke-width="7" stroke-linecap="round"/><circle cx="63" cy="37" r="9" fill="var(--mark-cut)"/><circle cx="67.5" cy="32.5" r="4.6" fill="currentColor"/>
	</template>
</svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
	app: 'hatagoes' | 'hatask' | 'hatady' | 'hatafeed';
	size?: number;
	/** くり抜きの色（ふつうは下地の色） */
	cut?: string;
	/** HataGoes の真ん中の旗の色 */
	mid?: string | null;
}>(), { size: 24, cut: 'var(--hl-panel, #fff)', mid: null });
</script>
