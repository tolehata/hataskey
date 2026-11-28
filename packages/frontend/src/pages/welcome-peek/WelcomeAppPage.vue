<!--
SPDX-FileCopyrightText: hataskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" class="welcomeAppPreview" :data-motion="motion" :inert="!active">
	<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
		<button type="button" style="display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:6px 18px 6px 14px;border:0;border-radius:999px;background:var(--hk-tabActiveBg);color:var(--hk-fgStrong);font:inherit;font-weight:700;cursor:pointer" class="preview-state-0" @click="v.back"><i class="ti ti-arrow-left" style="font-size:18px"></i>{{ v.L.back }}</button>
		<WelcomeAppMark :app="v.brandApp" :size="32" :showName="true" :dark="v.dark"></WelcomeAppMark>
		<template v-if="v.hasVer"><span style="padding:2px 10px;border-radius:999px;background:var(--hk-accentBg);color:var(--hk-accentInk);font-size:.76rem;font-weight:700">{{ v.c.ver }}</span></template>
	</div>
	<div style="display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 24px">
		<h2 ref="heading" class="previewTitle" :data-title-motion="v.titleMotion" :aria-label="v.title" style="flex:1 1 300px;margin:0;font-family:'HkHead',sans-serif;font-size:clamp(1.3rem,6.4cqw,1.8rem);line-height:1.35;color:var(--hk-fgStrong);word-break:auto-phrase;line-break:strict"><template v-for="(sg, sgIndex) in v.titleSegs" :key="sgIndex"><span class="previewTitleSegment" aria-hidden="true"><span v-for="(character, characterIndex) in Array.from(sg)" :key="characterIndex" class="previewTitleChar" data-title-char>{{ character }}</span></span></template></h2>
		<p style="flex:1.3 1 300px;margin:0;font-size:.93rem;line-height:1.6;word-break:auto-phrase;line-break:strict"><template v-for="(sg, sgIndex) in v.leadSegs" :key="sgIndex"><span style="display:inline-block;max-width:100%">{{ sg }}</span></template></p>
	</div>

	<div ref="mockWrap" class="previewStage">
		<small style="flex:none;display:flex;align-items:center;gap:6px;color:var(--hk-muted)"><i class="ti ti-hand-click" style="font-size:16px"></i>{{ v.L.hint }}</small>
		<!-- 旗鯖fork(2026-11-28): 見本は今の Hatask を本物の部品で描く（WelcomeLookMock.vue） -->
		<div class="previewPalette">
			<WelcomeLookMock :app="app" :lang="lang" :dark="dark" :motion="motion" @back="v.back" @view="v.setView"/>
		</div>
	</div>

	<ul class="previewFeatures">
		<template v-for="(f, fIndex) in v.c.feats" :key="fIndex">
			<li>
				<i :class="f.icon" class="previewFeatureIcon"></i>
				<span class="previewFeatureCopy"><strong>{{ f.title }}</strong><span>{{ f.body }}</span></span>
			</li>
		</template>
	</ul>
</div>
</template>

<script lang="ts" setup>
import WelcomeAppMark from './WelcomeAppMark.vue';
import WelcomeLookMock from './WelcomeLookMock.vue';
import { useWelcomeAppPreview } from './welcome-app-page.js';
import type { WelcomeAppId } from './welcome-app-page.js';

const props = withDefaults(defineProps<{
	app: WelcomeAppId;
	lang: 'ja' | 'en';
	dark: boolean;
	active: boolean;
	motion?: boolean;
}>(), { motion: true });
const emit = defineEmits<{
	back: [];
	app: [app: WelcomeAppId];
}>();
const { model: v, root, heading, mockWrap } = useWelcomeAppPreview(props, () => emit('back'));
</script>

<style lang="scss" src="../../components/hatask/hatask-themes.scss"></style>

<style scoped>
.previewPalette {
	flex: 1;
	min-height: 0;
	overflow: hidden;
	border-radius: 20px;
	box-shadow: 0 0 0 1px var(--hk-divider), 0 30px 60px -36px var(--hk-shadow);
}
.preview-state-0:hover{background:var(--hk-accentBg) !important;}
.welcomeAppPreview {
	container: welcome-app-preview / inline-size;
	display: grid;
	grid-template-rows: auto auto minmax(16rem, 1fr) auto;
	gap: 10px;
	width: 100%;
	height: 100%;
	min-height: 0;
	min-width: 0;
	max-width: 1180px;
	margin: 0 auto;
	color: var(--hk-fg);
}
/* 旗鯖fork(2026-11-19 利用者の指摘): iPhone の Safari（ツールバーで画面が低い）では見本が 256px まで縮んで、ほぼ操作できなかった。
   スマホの幅では見本に見える高さの 76%（480〜720px）を取り、ページを縦にスクロールする */
@media (max-width: 700px) {
	.welcomeAppPreview { height: auto; min-height: 100%; grid-template-rows: auto auto minmax(clamp(480px, 76svh, 720px), 1fr) auto; }
}
.previewStage {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	min-height: 0;
}
.previewFeatures {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 0 20px;
	margin: 0;
	padding: 0;
	list-style: none;
}
.previewFeatures > li {
	display: grid;
	grid-template-columns: 32px minmax(0, 1fr);
	align-content: start;
	align-items: start;
	gap: 6px 8px;
	padding: 6px 0;
	border-top: 1px solid var(--hk-divider);
}
.previewFeatureIcon {
	display: grid;
	place-items: center;
	width: 32px;
	height: 32px;
	border-radius: 10px;
	background: var(--hk-accentBg);
	color: var(--hk-accentInk);
	font-size: 20px;
}
.previewFeatureCopy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.previewFeatureCopy > strong { color: var(--hk-fgStrong); }
.previewFeatureCopy > span { font-size: .86rem; line-height: 1.5; word-break: auto-phrase; line-break: strict; }
@container welcome-app-preview (max-width: 850px) {
	.previewFeatures { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; }
	.previewFeatures > li { align-items: center; }
	.previewFeatureCopy { display: contents; }
	.previewFeatureCopy > span { grid-column: 1 / -1; }
}
.previewTitle[data-title-motion="wipe"] {
	overflow: hidden;
	padding-bottom: .12em;
}
.previewTitleSegment {
	display: inline-block;
	max-width: 100%;
}
.previewTitleChar {
	display: inline-block;
	white-space: pre;
	transform-origin: center bottom;
}
.welcomeAppPreview :deep(*) {
	box-sizing: border-box;
}
.welcomeAppPreview button:focus-visible {
	outline: 2px solid var(--hk-accentInk);
	outline-offset: 3px;
}
.welcomeAppPreview[data-motion="false"] :deep(*) {
	animation: none !important;
	transition: none !important;
}
</style>
