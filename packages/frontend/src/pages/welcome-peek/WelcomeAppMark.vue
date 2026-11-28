<!--
SPDX-FileCopyrightText: hataskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<span style="display:inline-flex;align-items:center;gap:8px;min-width:0;vertical-align:middle">
	<template v-if="v.showTile">
		<span :style="`display:inline-block;flex:none;width:${v.px};height:${v.px};border-radius:25%;overflow:hidden;background:${v.tile}`">
			<svg aria-hidden="true" viewBox="0 0 100 100" width="100%" height="100%" style="display:block">
				<template v-if="v.isTask">
					<g>
						<rect x="20" y="18" width="7" height="66" rx="3.5" fill="#2b1f2c"></rect>
						<polygon points="30,24 82,50 30,76" fill="#2b1f2c" stroke="#2b1f2c" stroke-width="4" stroke-linejoin="round"></polygon>
						<polyline points="37,50 45,58 59,42" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"></polyline>
					</g>
				</template>
				<template v-if="v.isDy">
					<g>
						<rect x="20" y="18" width="7" height="66" rx="3.5" fill="#2b1f2c"></rect>
						<polygon points="30,24 80,24 66,50 80,76 30,76" fill="#2b1f2c" stroke="#2b1f2c" stroke-width="4" stroke-linejoin="round"></polygon>
						<path d="M39 37 H53 M39 49 H47" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round"></path>
						<g transform="translate(46 70) rotate(-55)">
							<polygon points="0,0 10,-4.6 10,4.6" fill="#ffffff" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"></polygon>
							<line x1="2.6" y1="0" x2="7" y2="0" stroke="#2b1f2c" stroke-width="1.6" stroke-linecap="round"></line>
							<rect x="12" y="-4.6" width="18" height="9.2" rx="1.6" fill="#ffffff"></rect>
							<rect x="32" y="-4.6" width="6" height="9.2" rx="3" fill="#ffffff"></rect>
						</g>
					</g>
				</template>
				<template v-if="v.isFeed">
					<g>
						<rect x="20" y="18" width="7" height="66" rx="3.5" fill="#2b1f2c"></rect>
						<path d="M30 26 H72 a9 9 0 0 1 9 9 V57 a9 9 0 0 1 -9 9 H46 L32 78 V66 H30 Z" fill="#2b1f2c"></path>
						<line x1="43" y1="57" x2="60" y2="40" stroke="#ffffff" stroke-width="7" stroke-linecap="round"></line>
						<circle cx="63" cy="37" r="9" fill="#ffffff"></circle>
						<circle cx="67.5" cy="32.5" r="4.6" fill="#2b1f2c"></circle>
					</g>
				</template>
			</svg>
		</span>
	</template>
	<template v-if="v.showName">
		<span :style="`display:inline-flex;white-space:nowrap;font:400 ${v.fontPx}/1 'HkBrand',Righteous,system-ui,sans-serif;color:${v.headColor}`"><span>{{ v.head }}</span><span :style="`color:${v.tailColor}`">{{ v.tail }}</span></span>
	</template>
</span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { WelcomeAppId } from './welcome-app-page.js';

const props = withDefaults(defineProps<{
	app?: WelcomeAppId | string;
	size?: number;
	showName?: boolean;
	fontSize?: number;
	dark?: boolean;
}>(), { app: 'hatask', size: 36, showName: false, dark: false });
const names = {
	hatask: ['Ha', 'task', '#8a6200'],
	hatady: ['Ha', 'tady', '#1d7457'],
	hatafeed: ['Hata', 'Feed', '#2c64a0'],
} as const;
// 旗鯖fork(2026-11-19): HataGoes は Hatask に統合したのでマークを外した
const tiles = { hatask: '#f6cf4a', hatady: '#9fdcc4', hatafeed: '#b9d7f2' };
const v = computed(() => {
	const app = Object.hasOwn(names, props.app) ? props.app as WelcomeAppId : 'hatask';
	const name = names[app];
	return {
		px: `${props.size}px`, showTile: props.size > 0,
		fontPx: `${Math.round(props.fontSize ?? props.size * 0.62)}px`, tile: tiles[app],
		isTask: app === 'hatask', isDy: app === 'hatady', isFeed: app === 'hatafeed',
		showName: props.showName, head: name[0], tail: name[1],
		headColor: props.dark ? '#ffffff' : '#2b1f2c', tailColor: props.dark ? '#ffffff' : name[2],
	};
});
</script>
