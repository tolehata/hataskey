<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホの下のシート（キャンバス HataFeedMobile の sheetBase / sheetPos / dim）。
下から .45 秒で滑り出し、後ろは .35 秒で暗くなる。閉じるときは滑り終わってから見えなくする。シェルの重ねる面（見出しと下のナビも覆う）に差し込む。
-->
<template>
<Teleport v-if="to" :to="to">
	<div class="hatafeed-look-scope" :class="$style.layer" :data-open="open" @keydown.esc.stop="emit('close')">
		<div :class="$style.dim" aria-hidden="true" @click="emit('close')"></div>
		<section ref="sheet" role="dialog" aria-modal="true" :aria-label="label" :aria-hidden="!open" :inert="!open" :class="$style.sheet">
			<button type="button" :class="$style.grip" data-sheet-grip :aria-label="i18n.ts.close" @click="emit('close')"><span aria-hidden="true"></span></button>
			<slot></slot>
		</section>
	</div>
</Teleport>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	open: boolean;
	label: string;
	/** 差し込む先（シェルの重ねる面） */
	to: HTMLElement | null;
}>();
const emit = defineEmits<{ close: [] }>();

const sheet = ref<HTMLElement>();
let returnFocus: HTMLElement | null = null;

watch(() => props.open, async shown => {
	if (shown) {
		returnFocus = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
		await nextTick();
		sheet.value?.querySelector<HTMLElement>('[aria-checked="true"], [aria-pressed="true"], button:not([data-sheet-grip])')?.focus({ preventScroll: true });
	} else {
		returnFocus?.focus({ preventScroll: true });
		returnFocus = null;
	}
});
</script>

<style module>
.layer {
	position: absolute;
	inset: 0;
	overflow: hidden;
	pointer-events: none;
	color: var(--hl-text);
	font-size: 15px;
	line-height: 1.6;
}

.dim {
	position: absolute;
	inset: 0;
	z-index: 20;
	background: rgb(0 0 0 / 45%);
	opacity: 0;
	transition: opacity 0.35s;
}

.layer[data-open='true'] > .dim { opacity: 1; pointer-events: auto; }

.sheet {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 21;
	box-sizing: border-box;
	max-height: 86%;
	margin: 0;
	padding: 10px 16px max(24px, env(safe-area-inset-bottom));
	display: flex;
	flex-direction: column;
	gap: 12px;
	overflow-y: auto;
	overscroll-behavior: contain;
	border-top: 1px solid var(--hl-line);
	border-radius: 26px 26px 0 0;
	background: var(--hl-panel);
	box-shadow: 0 -16px 40px rgb(0 0 0 / 30%);
	transform: translateY(110%);
	visibility: hidden;
	transition: transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0.45s;
}

.layer[data-open='true'] > .sheet {
	transform: translateY(0);
	visibility: visible;
	pointer-events: auto;
	transition: transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0s;
}

.sheet > * { flex: none; }

.grip {
	align-self: center;
	width: 64px;
	height: 18px;
	margin: -4px 0 -2px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	background: transparent;
	cursor: pointer;
}

.grip > span { width: 40px; height: 4px; border-radius: 999px; background: var(--hl-line2); }

.grip:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; border-radius: 999px; }

:global([data-motion='false']) :is(.dim, .sheet) { transition: none !important; }

@media (prefers-reduced-motion: reduce) {
	.dim, .sheet { transition: none !important; }
}
</style>
