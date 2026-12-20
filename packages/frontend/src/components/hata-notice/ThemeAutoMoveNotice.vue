<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 14.3 のテーマ自動統合が完了したあとの最初の起動で 1 回だけ出すお知らせ -->
<template>
<HataNoticeFrame ref="frame" :layout="layout" :label="copy.doneTitle" :theme="lookTheme" @dismiss="close('close')" @closed="emit('closed')">
	<div :class="$style.body" data-theme-auto-move-notice>
		<span :class="$style.badge" aria-hidden="true"><i class="ti ti-check"></i></span>
		<h2 :class="$style.title">{{ copy.doneTitle }}</h2>
		<p :class="$style.text">{{ copy.autoDoneText }}</p>
		<div :class="$style.previews">
			<figure :class="$style.previewCard">
				<MkThemePreview :theme="lightTheme" :class="$style.preview"/>
				<figcaption>{{ i18n.ts.light }}</figcaption>
			</figure>
			<figure :class="$style.previewCard">
				<MkThemePreview :theme="darkTheme" :class="$style.preview"/>
				<figcaption>{{ i18n.ts.dark }}</figcaption>
			</figure>
		</div>
		<div :class="$style.actions">
			<button type="button" class="hn-press" :class="$style.secondary" data-auto-move-install @click="close('install')">
				<i class="ti ti-file-import" aria-hidden="true"></i>{{ copy.addTheme }}
			</button>
			<button type="button" class="hn-press" :class="$style.secondary" data-auto-move-customize @click="close('customize')">
				<i class="ti ti-brush" aria-hidden="true"></i>{{ copy.keptCustomize }}
			</button>
			<button type="button" class="hn-press" :class="$style.primary" data-auto-move-ok @click="close('ok')">
				{{ copy.autoDoneOk }}
			</button>
		</div>
	</div>
</HataNoticeFrame>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import HataNoticeFrame from './HataNoticeFrame.vue';
import MkThemePreview from '@/components/MkThemePreview.vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { effectiveTheme } from '@/theme/theme-defaults.js';
import { isHataTheme } from '@/theme/hata-theme.js';
import { hataLookFromTheme } from '@/utility/hata-look.js';
import type { HataLookInput } from '@/utility/hata-look.js';

export type ThemeAutoMoveNoticeAction = 'install' | 'customize' | 'ok' | 'close';

defineProps<{
	layout: 'dialog' | 'sheet';
}>();

const emit = defineEmits<{
	(ev: 'done', action: ThemeAutoMoveNoticeAction): void;
	(ev: 'closed'): void;
}>();

const frame = ref<InstanceType<typeof HataNoticeFrame> | null>(null);
const copy = i18n.ts._hata._settingsHub._theme._move;

const lightTheme = computed(() => effectiveTheme('light', {
	safeMode: false,
	moved: true,
	own: prefer.s.lightTheme ?? null,
	fix: prefer.s.themeReadableFix,
}));

const darkTheme = computed(() => effectiveTheme('dark', {
	safeMode: false,
	moved: true,
	own: prefer.s.darkTheme ?? null,
	fix: prefer.s.themeReadableFix,
}));

const lookTheme = computed<HataLookInput>(() => {
	const current = store.s.darkMode ? darkTheme.value : lightTheme.value;
	return isHataTheme(current) ? hataLookFromTheme(current) : (store.s.darkMode ? 'night' : 'day');
});

let closing = false;

function close(action: ThemeAutoMoveNoticeAction): void {
	if (closing) return;
	closing = true;
	emit('done', action);
	void frame.value?.leave();
}
</script>

<style lang="scss" module>
.body {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14px;
	padding: 8px 4px 2px;
	text-align: center;
}

.badge {
	display: grid;
	place-items: center;
	width: 52px;
	height: 52px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font-size: 26px;
}

.title {
	margin: 0;
	font-size: 19px;
	font-weight: 800;
	text-wrap: balance;
}

.text {
	margin: 0;
	color: var(--hl-sub);
	font-size: 13.5px;
	line-height: 1.6;
	text-wrap: pretty;
}

.previews {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;
	width: 100%;
	max-width: 340px;
}

.previewCard {
	margin: 0;
	display: flex;
	flex-direction: column;
	gap: 6px;
	align-items: center;
	font-size: 12px;
	font-weight: 700;
	color: var(--hl-sub);
}

.preview {
	display: block;
	width: 100%;
	height: auto;
	border-radius: 10px;
	border: 1px solid var(--hl-line2);
}

.actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
	width: 100%;
	margin-top: 4px;
}

.primary,
.secondary {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	min-height: 40px;
	padding: 0 16px;
	border-radius: 999px;
	font-size: 13.5px;
	font-weight: 700;
	cursor: pointer;
}

.secondary {
	border: 1px solid var(--hl-line2);
	background: var(--hl-panel2);
	color: var(--hl-text);
}

.primary {
	border: 0;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
}
</style>
