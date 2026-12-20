<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 「以前のテーマを引き継ぐ」。今のライトとダークの縮図から、引き継ぎのウィザード（ThemeMovePanel）を開く。引き継いだら出さない -->
<template>
<div :class="$style.root" :data-setting="def.key">
	<button type="button" class="_button" :class="$style.button" @click="open">
		<span :class="$style.pair" aria-hidden="true">
			<MkThemePreview :theme="themeOf('light')" :class="$style.preview"/>
			<MkThemePreview :theme="themeOf('dark')" :class="$style.preview"/>
		</span>
		<i class="ti ti-arrow-right" :class="$style.arrow" aria-hidden="true"></i>
		<span :class="$style.text">
			<b>{{ i18n.ts._hata._settingsHub._theme._move.card }}</b>
			<small v-if="subtitle">{{ subtitle }}</small>
		</span>
		<i class="ti ti-chevron-right" :class="$style.chevron" aria-hidden="true"></i>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import { openPanelKey } from './open-panel.js';
import type { SettingDef } from '@/settings/types.js';
import MkThemePreview from '@/components/MkThemePreview.vue';
import { i18n } from '@/i18n.js';
import { THEME_AUTO_MOVE_VERSION, themeMoveCandidates } from '@/theme/theme-move.js';
import { THEME_AUTO_MOVE_ENABLED } from '@/theme/theme-move-version.js';
import { themeAutoMoveFailed } from '@/theme/theme-auto-move.js';

const subtitle = computed(() => {
	const moveCopy = i18n.ts._hata._settingsHub._theme._move;
	if (!THEME_AUTO_MOVE_ENABLED) return moveCopy.cardAuto.replace('{version}', THEME_AUTO_MOVE_VERSION);
	return themeAutoMoveFailed.value ? moveCopy.autoFailedCard : '';
});

const props = defineProps<{
	def: SettingDef;
	icon?: string;
	label?: string;
}>();

const openPanel = inject(openPanelKey, null);

function themeOf(scheme: 'light' | 'dark') {
	return themeMoveCandidates(scheme, null).current;
}

function open(): void {
	openPanel?.(props.def);
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.button {
	@include hub.card;
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 14px;
	width: 100%;
	padding: 14px 16px;
	border: 1.5px solid var(--hl-accent-soft);
	text-align: start;
}

.pair {
	flex: none;
	display: flex;
	gap: 6px;
}

.preview {
	display: block;
	width: 64px;
	height: auto;
	border-radius: 7px;
}

.arrow {
	flex: none;
	color: var(--hl-sub);
	font-size: 18px;
}

.text {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	word-break: auto-phrase;
	line-break: strict;

	b {
		font-size: 14px;
		font-weight: 800;
	}

	small {
		color: var(--hl-sub);
		font-size: 12px;
		font-weight: 600;
	}
}

.chevron {
	flex: none;
	color: var(--hl-muted);
	font-size: 17px;
}

@include hub.phone {
	.arrow {
		display: none;
	}

	.preview {
		width: 48px;
	}
}
</style>
