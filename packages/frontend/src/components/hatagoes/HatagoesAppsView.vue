<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="$style.root" :data-layout="layout" :data-motion="motion" aria-label="Apps">
	<!-- 段階④: PC ではアプリ紹介のカルーセルを画面の先頭に出す（スマホはシェルが見出しの下に出す） -->
	<HatagoesAppsCarousel v-if="slides.length" :class="$style.carousel" :slides="slides" :desktop="layout === 'desktop'" @open="id => emit('open', id)"/>
	<div v-if="!externalCase" role="group" :aria-label="miscCopy.appType" :class="$style.kinds" :data-kind="kind">
		<span :class="$style.kindPill" aria-hidden="true"></span>
		<button type="button" :aria-pressed="kind === 'hatask'" @click="kind = 'hatask'">Hatask App</button>
		<button type="button" :aria-pressed="kind === 'hataskey'" @click="kind = 'hataskey'">Hataskey App</button>
	</div>
	<div :class="$style.gridStage" :data-kind="kind">
		<Transition :css="motion" :enterActiveClass="$style.gridEnter" :enterFromClass="$style.gridEnterFrom" :leaveActiveClass="$style.gridLeave" :leaveToClass="$style.gridLeaveTo" @beforeLeave="el => el.setAttribute('inert', '')">
			<p v-if="shown.length === 0" :key="`empty-${kind}`" :class="$style.empty">{{ miscCopy.noApps }}</p>
			<div v-else :key="kind" :class="$style.grid" :aria-label="kind === 'hatask' ? 'Hatask App' : 'Hataskey App'" role="group">
				<button v-for="app in shown" :key="app.id" type="button" :class="$style.tile" :title="app.label" :aria-label="app.badge === 'new' ? `${app.label} ${recapCopy.tileNew}` : undefined" @click="emit('open', app.id)">
					<span :class="$style.icon"><HataFeatureIcon v-if="hataFeatureForScreen(app.id)" :feature="hataFeatureForScreen(app.id)!" :size="layout === 'desktop' ? 44 : 48" mode="theme"/><i v-else :class="app.icon" aria-hidden="true"></i><span v-if="app.badge === 'new'" :class="$style.newBadge" data-badge="new" aria-hidden="true">{{ recapCopy.tileNew }}</span></span>
					<span :class="$style.label">{{ app.label }}</span>
				</button>
			</div>
		</Transition>
	</div>
</section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import type { HataShellAppsKind } from '@/utility/hata-shell.js';
import type { HataAppsSlide } from '@/utility/hata-apps-carousel.js';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import HatagoesAppsCarousel from '@/components/hatagoes/HatagoesAppsCarousel.vue';
import { hataFeatureForScreen } from '@/utility/hata-feature-icon.js';
import { i18n } from '@/i18n.js';
const miscCopy = i18n.ts._hata._hatask._misc;
const recapCopy = i18n.ts._hata._hatask._recap;

const props = withDefaults(defineProps<{
	hataskApps: readonly HatagoesCatalogEntry[];
	hataskeyApps: readonly HatagoesCatalogEntry[];
	layout?: 'desktop' | 'mobile';
	motion?: boolean;
	/** スマホでは種類の切り替えを見出しの下の入れ物に出す */
	externalCase?: boolean;
	/** 段階④: アプリ紹介のカルーセル（PC だけ。スマホはシェルが出す） */
	slides?: readonly HataAppsSlide[];
}>(), { layout: 'desktop', motion: true, externalCase: false, slides: () => [] });

const kind = defineModel<HataShellAppsKind>('kind', { default: 'hatask' });

const emit = defineEmits<{
	open: [screenId: string];
}>();

const shown = computed(() => kind.value === 'hatask' ? props.hataskApps : props.hataskeyApps);
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding: 16px 16px 120px;
	color: var(--hl-text);

	&[data-layout='desktop'] {
		container-type: inline-size;
		width: 100%;
		max-width: 868px;
		margin-inline: auto;
		gap: 19px;
		padding: 21px clamp(12px, 3.5%, 32px) 35px;
	}
}

.carousel { width: 100%; max-width: 720px; align-self: center; }

.kinds {
	position: relative;
	isolation: isolate;
	align-self: center;
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	padding: 4px;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel);

	> button {
		height: 40px;
		padding: 0 20px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--hl-sub);
		font-family: Righteous, sans-serif !important;
		font-weight: 400 !important;
		font-synthesis: none;
		font-size: 15px;
		letter-spacing: 0.02em;
		cursor: pointer;
		transition: color .18s ease;
	}

	> button[aria-pressed='true'] { color: var(--hl-on-accent); }
}

.kindPill {
	position: absolute;
	z-index: -1;
	inset: 4px auto 4px 4px;
	width: calc((100% - 8px) / 2);
	border-radius: 999px;
	background: var(--hl-accent-fill, var(--hl-accent));
	pointer-events: none;
	transition: transform .28s cubic-bezier(.22, 1, .36, 1);
}
.kinds[data-kind='hataskey'] .kindPill { transform: translateX(100%); }

.gridStage { position: relative; --apps-enter-x: -14px; }
.gridStage[data-kind='hataskey'] { --apps-enter-x: 14px; }
.gridEnter { transition: transform .26s cubic-bezier(.22, 1, .36, 1), opacity .26s ease; }
.gridLeave { position: absolute; inset: 0 0 auto; pointer-events: none; transition: transform .16s ease, opacity .16s ease; }
.gridEnterFrom { opacity: 0; transform: translateX(var(--apps-enter-x)); }
.gridLeaveTo { opacity: 0; transform: translateX(calc(-1 * var(--apps-enter-x))); }

.grid {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 14px 4px;
	padding: 18px 10px;
	border: 1px solid var(--hl-line);
	border-radius: 24px;
	background: var(--hl-panel);

	.root[data-layout='desktop'] & { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px 7px; padding: 20px 17px; }
}

.tile {
	min-width: 0;
	padding: 3px 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6px;
	cursor: pointer;
	transition: transform 0.3s cubic-bezier(0.2, 0.75, 0.2, 1);

	&:active { transform: scale(0.95); }
}

.root[data-layout='desktop'] {
	.tile { gap: 7px; padding: 7px 3px; border-radius: 12px; }
	.tile:hover { background: var(--hl-accent-soft); }
	.label { font-size: 13px; }
	.icon { width: 44px; height: 44px; }
}

@container (max-width: 740px) {
	.root[data-layout='desktop'] .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container (max-width: 395px) {
	.root[data-layout='desktop'] .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 12px 6px; }
}

.kinds > button:focus-visible, .tile:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

.icon {
	position: relative;
	width: 48px;
	height: 48px;
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--hl-accent);
	font-size: 24px;
}

// NEW の札。Hatask のホームの NEW（HataskNewHome の .newBadge）と同じ形で、塗りだけ。光らせない
.newBadge {
	position: absolute;
	top: -6px;
	right: -12px;
	box-sizing: border-box;
	min-width: 18px;
	height: 18px;
	padding: 0 5px;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-family: Righteous, sans-serif;
	font-weight: 400;
	font-synthesis: none;
	font-size: 9px;
	line-height: 18px;
	letter-spacing: 0.02em;
	pointer-events: none;
}

.label {
	max-width: 100%;
	font-size: 11px;
	line-height: 1.3;
	text-align: center;
	overflow-wrap: anywhere;
}

.empty {
	margin: 32px 0;
	text-align: center;
	color: var(--hl-muted);
}

.root[data-motion='false'] :is(.tile, .kinds > button, .kindPill, .gridEnter, .gridLeave) { transition: none; }
@media (prefers-reduced-motion: reduce) {
	.tile, .kinds > button, .kindPill, .gridEnter, .gridLeave { transition: none; }
}
</style>
