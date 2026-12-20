<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	追加したテーマの一覧。テーマごとに縮図・名前・作者・説明と、使用・カスタマイズ・コピー・ファイルに保存・削除のカプセル。
	右クリックでコピーと削除のメニュー。テーマのファイルをパネルへ落とすと追加する。
-->
<template>
<div :class="$style.root" :data-dropping="dropping" data-theme-manage @dragover="onDragOver" @dragleave="dropping = false" @drop="onDrop">
	<div v-if="themes.length > 0" :class="$style.list">
		<div v-for="t in themes" :key="t.id" :class="$style.row" :data-theme-row="t.id" @contextmenu="onMenu($event, t)">
			<MkThemePreview :theme="t" :class="$style.preview"/>
			<div :class="$style.text">
				<b :class="$style.name">{{ t.name }}</b>
				<small v-if="isServer(t)" :class="$style.by"><i class="ti ti-server" aria-hidden="true"></i>{{ copy.server }}</small>
				<small v-else-if="t.author" :class="$style.by">{{ t.author }}</small>
				<span v-if="t.desc" :class="$style.desc">{{ t.desc }}</span>
			</div>
			<div :class="$style.capsule">
				<button type="button" class="_button" data-manage="use" :disabled="inUse(t)" :aria-label="copyX.useX({ name: t.name })" :title="inUse(t) ? copy.inUse : copy.use" @click="use(t)"><i class="ti ti-check" aria-hidden="true"></i></button>
				<button type="button" class="_button" data-manage="edit" :aria-label="copyX.editX({ name: t.name })" :title="themeCopy.make" @click="customize(t)"><i class="ti ti-pencil" aria-hidden="true"></i></button>
				<button type="button" class="_button" data-manage="copy" :aria-label="copyX.copyX({ name: t.name })" :title="copy.copyCode" @click="copyCode(t)"><i class="ti ti-copy" aria-hidden="true"></i></button>
				<button type="button" class="_button" data-manage="download" :aria-label="copyX.downloadX({ name: t.name })" :title="copy.download" @click="download(t)"><i class="ti ti-download" aria-hidden="true"></i></button>
				<button type="button" class="_button" data-manage="delete" :disabled="isServer(t)" :aria-label="copyX.deleteX({ name: t.name })" :title="i18n.ts.delete" @click="remove(t)"><i class="ti ti-trash" aria-hidden="true"></i></button>
			</div>
		</div>
	</div>
	<div v-else :class="$style.empty">
		<i class="ti ti-palette" aria-hidden="true"></i>
		<b>{{ themeCopy.noAdded }}</b>
	</div>
	<div :class="$style.go">
		<button type="button" class="_button" :class="$style.secondary" data-manage-go="themeInstall" @click="go('themeInstall')"><i class="ti ti-file-import" aria-hidden="true"></i>{{ themeCopy.install }}</button>
		<button type="button" class="_button" :class="$style.secondary" data-manage-go="themeMake" @click="go('themeMake')"><i class="ti ti-brush" aria-hidden="true"></i>{{ themeCopy.make }}</button>
	</div>
	<p :class="$style.hint">{{ copy.dropHint }}</p>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, ref } from 'vue';
import JSON5 from 'json5';
import type { Theme } from '@/theme.js';
import MkThemePreview from '@/components/MkThemePreview.vue';
import { openPanelKey } from '@/components/settings-hub/open-panel.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { removeTheme } from '@/theme.js';
import { builtinDefaultTheme } from '@/theme/theme-defaults.js';
import { commitSchemeTheme, installThemeCode, listedThemes } from '@/theme/theme-entry.js';
import { themeMoved } from '@/theme/theme-moved.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';

type Scheme = 'light' | 'dark';

const copy = i18n.ts._hata._settingsHub._theme._manage;
const copyX = i18n.tsx._hata._settingsHub._theme._manage;
const themeCopy = i18n.ts._hata._settingsHub._theme;

const openPanel = inject(openPanelKey, null);
const themes = computed(() => listedThemes(prefer.r.themes.value));
const dropping = ref(false);

/** サーバーの既定のテーマの id。サーバーのテーマは、ここから削除しない */
const serverIds = computed(() => {
	const ids = new Set<string>();
	for (const code of [instance.defaultLightTheme, instance.defaultDarkTheme]) {
		if (typeof code !== 'string' || code === '') continue;
		try {
			const id = (JSON5.parse(code) as { id?: unknown }).id;
			if (typeof id === 'string') ids.add(id);
		} catch {
			// 読めない既定は、どのテーマとも同じにならない
		}
	}
	return ids;
});

const isServer = (t: Theme) => serverIds.value.has(t.id);
const sideOf = (t: Theme): Scheme => (t.base === 'dark' ? 'dark' : 'light');
const inUse = (t: Theme) => prefer.r.lightTheme.value?.id === t.id || prefer.r.darkTheme.value?.id === t.id;
const codeOf = (t: Theme) => JSON5.stringify(t, null, '\t');

function use(t: Theme): void {
	if (!inUse(t)) commitSchemeTheme(sideOf(t), t);
}

/** 同じテーマのページのパネルを開く。設定の一覧は、押したときに読む（このパネルを軽く読むため） */
async function go(key: 'themeInstall' | 'themeMake', query?: Record<string, string>): Promise<void> {
	const def = (await import('@/settings/catalog.js')).settingDefs.get(key);
	if (def != null) openPanel?.(def, query);
}

function customize(t: Theme): void {
	void go('themeMake', { edit: t.id });
}

function copyCode(t: Theme): void {
	copyToClipboard(codeOf(t));
}

function download(t: Theme): void {
	const a = window.document.createElement('a');
	a.href = URL.createObjectURL(new Blob([codeOf(t)], { type: 'application/json5' }));
	a.download = `${t.name.replace(/[\\/:*?"<>|]/g, '_')}.json5`;
	a.click();
	window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** 削除する。使っていたテーマなら、その明暗の側は既定のテーマに戻す */
async function remove(t: Theme): Promise<void> {
	if (isServer(t)) return;
	const { canceled } = await os.confirm({ type: 'warning', text: copyX.deleteConfirm({ name: t.name }) });
	if (canceled) return;
	for (const scheme of ['light', 'dark'] as const) {
		if (prefer.s[scheme === 'light' ? 'lightTheme' : 'darkTheme']?.id === t.id) commitSchemeTheme(scheme, builtinDefaultTheme(scheme, themeMoved.value));
	}
	await removeTheme(t);
}

function onMenu(ev: MouseEvent, t: Theme): void {
	ev.preventDefault();
	const items = [{ text: copy.copyCode, icon: 'ti ti-copy', action: () => copyCode(t) }];
	if (!isServer(t)) items.push({ text: i18n.ts.delete, icon: 'ti ti-trash', danger: true, action: () => { void remove(t); } } as typeof items[number]);
	void os.popupMenu(items, ev.currentTarget ?? ev.target);
}

// #region テーマのファイルを落として追加する
const hasFile = (ev: DragEvent) => ev.dataTransfer?.types.includes('Files') ?? false;

function onDragOver(ev: DragEvent): void {
	if (!hasFile(ev)) return;
	ev.preventDefault();
	dropping.value = true;
}

async function onDrop(ev: DragEvent): Promise<void> {
	if (!hasFile(ev)) return;
	ev.preventDefault();
	dropping.value = false;
	for (const file of [...ev.dataTransfer?.files ?? []]) await install(await file.text());
}

async function install(code: string): Promise<void> {
	try {
		const theme = await installThemeCode(code);
		await os.alert({ type: 'success', text: i18n.tsx._theme.installed({ name: theme.name }) });
	} catch (err) {
		const reason = err instanceof Error ? err.message.toLowerCase() : '';
		const known = reason === 'builtin theme' || reason === 'already exists';
		await os.alert(known ? { type: 'info', text: i18n.ts._theme.alreadyInstalled } : { type: 'error', text: i18n.ts._theme.invalid });
	}
}
// #endregion
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.root {
	display: grid;
	gap: 12px;
	border-radius: 22px;
	outline: 2px dashed transparent;
	outline-offset: 4px;
	word-break: auto-phrase;
	line-break: strict;
	transition: outline-color 0.15s;

	&[data-dropping="true"] {
		outline-color: var(--hl-accent);
	}
}

.list {
	display: grid;
	gap: 8px;
}

.row {
	@include hub.card;

	display: flex;
	align-items: center;
	gap: 14px;
	padding: 12px 14px;

	@include hub.phone {
		flex-wrap: wrap;
	}
}

.preview {
	flex: none;
	display: block;
	width: 84px;
	height: 54px;
	border: 1px solid var(--hl-line2);
	border-radius: 11px;
	overflow: hidden;

	@include hub.phone {
		width: 66px;
		height: 44px;
	}
}

.text {
	flex: 1;
	min-width: 0;
	display: grid;
	gap: 2px;
}

.name {
	overflow: hidden;
	font-size: 14px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.by {
	display: flex;
	align-items: center;
	gap: 5px;
	color: var(--hl-sub);
	font-size: 12px;
}

.desc {
	color: var(--hl-muted);
	font-size: 12px;
	text-wrap: pretty;
}

.capsule {
	flex: none;
	display: flex;
	overflow: clip;
	border: 1px solid var(--hl-line2);
	border-radius: 20px;
	background: var(--hl-panel);

	> button {
		@include hub.control;

		display: grid;
		place-items: center;
		width: 40px;
		height: 38px;
		color: var(--hl-sub);
		font-size: 17px;

		&:focus-visible {
			outline-offset: -2.5px;
		}

		&:disabled {
			opacity: 0.4;
			cursor: default;
		}

		@include hub.hover {
			&:not(:disabled):hover {
				background: var(--hl-panel2);
				color: var(--hl-text);
			}
		}
	}

	> button + button {
		border-left: 1px solid var(--hl-line);
	}

	@include hub.phone {
		width: 100%;

		> button {
			flex: 1;
		}
	}
}

.empty {
	@include hub.card;

	display: grid;
	justify-items: center;
	gap: 8px;
	padding: 32px 16px;
	color: var(--hl-sub);
	text-align: center;

	> i {
		font-size: 28px;
	}

	> b {
		font-size: 14px;
		text-wrap: balance;
	}
}

.go {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.secondary {
	@include hub.control;

	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	min-height: 40px;
	padding: 0 18px;
	border-radius: 20px;
	background: var(--hl-panel2);
	font-size: 13px;
	font-weight: 700;

	@include hub.phone {
		flex: 1;
		padding: 0 10px;
	}
}

.hint {
	margin: 0;
	color: var(--hl-muted);
	font-size: 12px;
	text-wrap: pretty;
}
</style>
