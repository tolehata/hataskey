<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" :class="[$style.root, preview && $style.preview]">
	<component :is="preview ? 'div' : 'button'" :type="preview ? undefined : 'button'" :class="['_button', $style.link]" @click="emit('open')">
		<Sparkles v-if="title === 'HATabo'" :size="17" aria-hidden="true"/>
		<i v-else-if="icon" :class="icon" aria-hidden="true"></i>
		<Gift v-else :size="17" aria-hidden="true"/>
		<span :class="['_ellipsis', title === 'HATabo' && $style.brand]">{{ title }}</span>
	</component>
	<span v-if="preview" :class="$style.close" aria-hidden="true"><X :size="14"/></span>
	<button v-else type="button" class="_button" :class="$style.close" :aria-label="i18n.ts.close" @click="emit('dismiss')"><X :size="14"/></button>
	<span :class="$style.text" dir="auto">{{ text }}</span>
</div>
</template>

<script lang="ts" setup>
import { Gift, Sparkles, X } from '@lucide/vue';
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{ title: string; icon?: string; text: string; preview?: boolean }>();
const emit = defineEmits<{ open: []; dismiss: []; shown: [] }>();
const root = useTemplateRef('root');
let observer: IntersectionObserver | undefined;
let inView = false;

function stopObserving() {
	observer?.disconnect();
	window.document.removeEventListener('visibilitychange', reportShown);
}

function reportShown() {
	if (!inView || window.document.hidden || !root.value?.isConnected) return;
	stopObserving();
	emit('shown');
}

onMounted(() => {
	if (props.preview || !root.value) return;
	window.document.addEventListener('visibilitychange', reportShown);
	observer = new IntersectionObserver(([entry]) => {
		inView = entry.isIntersecting && entry.intersectionRatio >= 0.01;
		reportShown();
	}, { threshold: 0.01 });
	observer.observe(root.value);
});
onBeforeUnmount(stopObserving);
</script>

<style module lang="scss">
.root {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	margin: 4px 0;
	color: var(--hl-accent, var(--MI_THEME-accent));
}
.link {
	display: flex;
	align-items: center;
	min-height: 37px;
	gap: 10px;
	padding: 0 12px;
	min-width: 0;
	text-align: start;
	font-weight: 500;
	i, svg { flex: none; width: 17px; font-size: 17px; text-align: center; }
}
.brand { font-family: 'Righteous', system-ui, sans-serif; font-size: 15px; }
.close { display: grid; place-items: center; width: 34px; height: 34px; color: var(--hl-sub, var(--MI_THEME-fg)); }
.text {
	grid-column: 1 / -1;
	margin: 1px 8px 5px;
	background: var(--hl-accent-soft, var(--MI_THEME-accentedBg));
	color: var(--hl-text, var(--MI_THEME-fg));
	padding: 8px 10px;
	font-size: 12px;
	line-height: 1.55;
	border-radius: 3px 11px 11px 11px;
	white-space: pre-line;
	overflow-wrap: anywhere;
}
.preview {
	box-sizing: border-box;
	width: min(100%, 264px);
	background: var(--MI_THEME-bg);
	border-radius: 14px;
	font-size: 14px;
	padding: 8px;
	pointer-events: none;
}
</style>
