<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ライトかダークで使うテーマを、縮図で 1 つ選ぶ。並べるのは、テーマの種類のタブ（SetThemeSource）で選んでいる物 -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<h3 :class="$style.heading">
		<i v-if="icon" :class="icon" aria-hidden="true"></i>
		<span>{{ label ?? def.label }}</span>
		<em :class="$style.now">{{ current.name }}</em>
	</h3>
	<div v-if="themes.length > 0" role="radiogroup" :aria-label="def.label" :class="$style.list" @keydown="onKeydown">
		<button
			v-for="(theme, i) in themes"
			:key="theme.id"
			type="button"
			role="radio"
			class="_button"
			:class="$style.item"
			:aria-checked="i === selected"
			:tabindex="i === tabStop ? 0 : -1"
			:disabled="disabled"
			:data-theme-id="theme.id"
			@click="choose(i)"
		>
			<MkThemePreview :theme="theme" :class="$style.preview"/>
			<span :class="$style.name">{{ theme.name }}</span>
		</button>
	</div>
	<p v-else :class="$style.empty">{{ copy.noAdded }}</p>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { SettingDef } from '@/settings/types.js';
import type { Theme } from '@/theme.js';
import MkThemePreview from '@/components/MkThemePreview.vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { settingChangerKey } from '@/settings/change.js';
import { themeSource, themesOf } from '@/settings/theme-source.js';
import { getBuiltinThemesRef } from '@/theme.js';
import { effectiveTheme } from '@/theme/theme-defaults.js';
import { themeMoved } from '@/theme/theme-moved.js';

const props = defineProps<{
	def: SettingDef;
	icon?: string;
	label?: string;
}>();

const copy = i18n.ts._hata._settingsHub._theme;
const changer = inject(settingChangerKey)!;
const misskey = getBuiltinThemesRef();
const scheme = computed(() => props.def.key === 'themeDark' ? 'dark' as const : 'light' as const);

const themes = computed(() => themesOf(themeSource.value, scheme.value, misskey.value));
/** 選んでいなければ既定のテーマ。引き継いだ人には、変換したあとの物 */
const current = computed(() => effectiveTheme(scheme.value, { safeMode: false, moved: themeMoved.value, own: changer.valueOf(props.def) as Theme | null, fix: prefer.s.themeReadableFix }));
const selected = computed(() => themes.value.findIndex(theme => theme.id === current.value.id));
const tabStop = computed(() => Math.max(0, selected.value));
const disabled = computed(() => props.def.enabled?.() === false);

function choose(index: number): void {
	void changer.change(props.def, themes.value[index]);
}

function onKeydown(ev: KeyboardEvent): void {
	const step = ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : 0;
	if (step === 0 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	const radios = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')];
	const from = radios.indexOf(ev.target as HTMLElement);
	if (from < 0) return;
	ev.preventDefault();
	const to = (from + step + radios.length) % radios.length;
	choose(to);
	radios[to].focus();
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 10px 10px auto auto;
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
	padding: 14px;
}

.heading {
	display: flex;
	align-items: baseline;
	gap: 6px;
	margin: 0;
	font-size: 13.5px;
	font-weight: 700;
}

.now {
	min-width: 0;
	overflow: hidden;
	color: var(--hl-sub);
	font-size: 12px;
	font-style: normal;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.list {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
	gap: 10px;
	max-height: 360px;
	overflow-y: auto;
	padding: 3px;
}

.item {
	@include hub.control;

	display: flex;
	flex-direction: column;
	gap: 5px;
	min-width: 0;
	padding: 4px;
	border-radius: 12px;
	text-align: center;

	&[aria-checked="true"] {
		box-shadow: 0 0 0 2px var(--hl-accent);
	}
}

.preview {
	display: block;
	width: 100%;
	height: auto;
	border-radius: 8px;
}

.name {
	overflow: hidden;
	font-size: 11.5px;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.empty {
	margin: 0;
	padding: 18px 0;
	color: var(--hl-sub);
	font-size: 12.5px;
	text-align: center;
}

@include hub.hover {
	.heading {
		padding-right: 36px;
	}
}
</style>
