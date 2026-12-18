<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- テーマの種類のタブ（Hataskey・Misskey・追加）。引き継いだ人の「Misskey」は錠を付け、一覧の代わりに案内を出す -->
<template>
<div :class="$style.root" :data-setting="def.key">
	<div role="radiogroup" :aria-label="def.label" :class="$style.tabs" :style="{ '--i': selected }" @keydown="onKeydown">
		<span :class="$style.knob"></span>
		<button
			v-for="(tab, i) in tabs"
			:key="tab.value"
			type="button"
			role="radio"
			class="_button"
			:class="$style.tab"
			:aria-checked="i === selected"
			:tabindex="i === selected ? 0 : -1"
			:data-source="tab.value"
			@click="choose(i)"
		><span>{{ tab.label }}</span><i v-if="tab.locked" class="ti ti-lock" :class="$style.lockIcon" aria-hidden="true"></i></button>
	</div>
	<div v-if="themeMisskeyLocked" :class="$style.locked" data-theme-locked>
		<i class="ti ti-lock" :class="$style.lockMark" aria-hidden="true"></i>
		<b :class="$style.lockText">{{ copy.misskeyLocked }}</b>
		<button type="button" class="_button" :class="$style.install" @click="openInstall"><i class="ti ti-file-import" aria-hidden="true"></i>{{ copy.install }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import { openPanelKey } from './open-panel.js';
import type { SettingDef } from '@/settings/types.js';
import type { ThemeSource } from '@/settings/theme-source.js';
import { i18n } from '@/i18n.js';
import { settingDefs } from '@/settings/catalog.js';
import { themeMisskeyLocked, themeSource } from '@/settings/theme-source.js';
import { themeMoved } from '@/theme/theme-moved.js';

defineProps<{
	def: SettingDef;
	icon?: string;
	label?: string;
}>();

const copy = i18n.ts._hata._settingsHub._theme;
const openPanel = inject(openPanelKey, null);

const tabs = computed<{ value: ThemeSource; label: string; locked: boolean }[]>(() => [
	{ value: 'hataskey', label: 'Hataskey', locked: false },
	{ value: 'misskey', label: 'Misskey', locked: themeMoved.value },
	{ value: 'user', label: copy.added, locked: false },
]);
const selected = computed(() => tabs.value.findIndex(tab => tab.value === themeSource.value));

// 見る一覧を替えるだけで保存しないので、保存の通知を出す changer は通さない
function choose(index: number): void {
	themeSource.value = tabs.value[index].value;
}

function onKeydown(ev: KeyboardEvent): void {
	const step = ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : 0;
	if (step === 0 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	ev.preventDefault();
	const to = (selected.value + step + tabs.value.length) % tabs.value.length;
	choose(to);
	(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
}

function openInstall(): void {
	const def = settingDefs.get('themeInstall');
	if (def != null) openPanel?.(def);
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.tabs {
	position: relative;
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	padding: 3px;
	border-radius: 21px;
	background: var(--hl-panel2);
}

.knob {
	position: absolute;
	inset: 3px auto 3px 3px;
	width: calc((100% - 6px) / 3);
	border-radius: 18px;
	background: var(--hl-accent);
	transform: translateX(calc(var(--i) * 100%));
	transition: transform .38s hub.$ease;
}

.tab {
	@include hub.control;

	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 4px;
	min-height: 36px;
	padding: 0 12px;
	border-radius: 18px;
	color: var(--hl-sub);
	font-size: 12.5px;
	font-weight: 700;
	transition: color .2s;

	&[aria-checked="true"] {
		color: var(--hl-on-accent);
	}
}

.lockIcon {
	font-size: 13px;
}

.locked {
	@include hub.card;

	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 26px 18px;
	text-align: center;
	word-break: auto-phrase;
	line-break: strict;
}

.lockMark {
	font-size: 26px;
	color: var(--hl-sub);
}

.lockText {
	font-size: 14px;
	text-wrap: balance;
}

.install {
	@include hub.control;

	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 36px;
	padding: 0 16px;
	border-radius: 18px;
	background: var(--hl-panel2);
	font-size: 12.5px;
	font-weight: 700;
}
</style>
