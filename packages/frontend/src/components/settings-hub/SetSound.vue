<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 音の行。名前・種類のメニュー・音量のつまみ・試聴。種類は選んだらすぐ、音量は離したときに 1 回保存する -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<i :class="[$style.icon, icon]" aria-hidden="true"></i>
	<span :class="$style.name">{{ label ?? def.label }}</span>
	<span :class="$style.controls">
		<button
			ref="typeEl"
			type="button"
			class="_button"
			:class="$style.select"
			aria-haspopup="menu"
			:aria-expanded="opened"
			:aria-label="`${def.label}: ${typeName(sound.type)}`"
			:disabled="disabled"
			@click="openType"
		>
			<span>{{ typeName(sound.type) }}</span>
			<i :class="opened ? 'ti ti-chevron-up' : 'ti ti-selector'" aria-hidden="true"></i>
		</button>
		<span :class="$style.volume" :data-setting="volumeDef?.key">
		<input
			ref="inputEl"
			type="range"
			:class="$style.input"
			min="0"
			max="1"
			step="0.05"
			:value="volume"
			:style="{ '--p': `${volume * 100}%` }"
			:aria-label="i18n.tsx._hata._settingsHub._notify._sound.volumeOf({ name: def.label })"
			:aria-valuetext="percent(volume)"
			:disabled="volumeDisabled"
			@input="onInput"
			@change="onChange"
			@keydown="onKeydown"
			@keyup="release"
			@pointerup="onPointerup"
			@pointercancel="discard"
			@blur="onBlur"
		>
		<span :class="$style.percent" aria-hidden="true">{{ percent(volume) }}</span>
		</span>
		<!-- 鳴らない理由があるときは、押せないことを読み上げにも伝えるため、disabled にせず aria-disabled にして理由の文につなぐ -->
		<button
			type="button"
			class="_button"
			:class="$style.listen"
			:aria-label="i18n.ts.listen"
			:title="i18n.ts.listen"
			:aria-disabled="silent != null ? 'true' : undefined"
			:aria-describedby="silent != null ? reasonId : undefined"
			:disabled="disabled || sound.type == null"
			@click="listen"
		>
			<i class="ti ti-player-play" aria-hidden="true"></i>
		</button>
	</span>
	<small v-if="driveNote != null" :class="[$style.reason, driveFailed && $style.failed]">{{ driveNote }}</small>
	<small v-if="silent != null" :id="reasonId" :class="$style.reason">{{ silent }}</small>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { MenuItem } from '@/types/menu.js';
import type { SoundStore } from '@/preferences/def.js';
import type { SettingDef } from '@/settings/types.js';
import type { SoundType } from '@/utility/sound.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { settingChangerKey } from '@/settings/change.js';
import { selectFile } from '@/utility/drive.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { getSoundDuration, playMisskeySfxFile, soundsTypes } from '@/utility/sound.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
	/** 音量の項目。あれば、音量はこの項目で読み書きする（種類の項目は、音量を変えない） */
	volumeDef?: SettingDef;
}>();

/** つまみを動かすキー */
const MOVES: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
/** これより長い音は、使う前に確かめる（以前の画面と同じ） */
const LONG_SOUND_MS = 2000;

const changer = inject(settingChangerKey)!;
const typeEl = useTemplateRef('typeEl');
const inputEl = useTemplateRef('inputEl');
const opened = ref(false);
const reasonId = useId();
const sound = computed(() => changer.valueOf(props.def) as SoundStore);
/** 動かしている間の音量。離したら null */
const draft = ref<number | null>(null);
/** 保存されている音量 */
const savedVolume = computed(() => props.volumeDef == null ? sound.value.volume : changer.valueOf(props.volumeDef) as number);
const volume = computed(() => draft.value ?? clamp(savedVolume.value));
const disabled = computed(() => props.def.enabled?.() === false);
const volumeDisabled = computed(() => disabled.value || props.volumeDef?.enabled?.() === false);
// #region ドライブの音声のファイル名。引けなければ、読み込めないと知らせる
const driveFileId = computed(() => sound.value.type === '_driveFile_' ? sound.value.fileId : null);
const driveName = ref<string | null>(null);
const driveFailed = ref(false);
const driveNote = computed(() => driveFileId.value == null ? null : driveFailed.value ? i18n.ts._soundSettings.driveFileError : driveName.value);

watch(driveFileId, async fileId => {
	driveName.value = null;
	driveFailed.value = false;
	if (fileId == null) return;
	try {
		const file = await misskeyApi('drive/files/show', { fileId });
		if (driveFileId.value === fileId) driveName.value = file.name;
	} catch {
		if (driveFileId.value === fileId) driveFailed.value = true;
	}
}, { immediate: true });
// #endregion
/** 試聴しても鳴らない理由 */
const silent = computed(() => {
	if (prefer.r['sound.notUseSound'].value) return i18n.ts._hata._settingsHub._notify._sound.off;
	if (prefer.r['sound.masterVolume'].value === 0) return i18n.ts._hata._settingsHub._notify._sound.muted;
	return null;
});
/** 動かすキーを押している。押し続けると change が何度も届くので、離すまで保存しない */
let held = false;

function typeName(type: SoundType): string {
	if (type == null) return i18n.ts.none;
	if (type === '_driveFile_') return i18n.ts._soundSettings.driveFile;
	if (type.startsWith('hataskey-sound/')) {
		const names: Partial<Record<string, string>> = i18n.ts._hata._settingsHub._notify._sounds;
		return names[type.slice('hataskey-sound/'.length)] ?? type;
	}
	return type;
}

function percent(value: number): string {
	return `${Math.floor(value * 100)}%`;
}

function clamp(value: unknown): number {
	return typeof value === 'number' && !Number.isNaN(value) ? Math.min(1, Math.max(0, value)) : 1;
}

function save(next: SoundStore): void {
	void changer.change(props.def, next);
}

/** ドライブの音声を選ぶ。選ぶのをやめたとき・音声でないとき・長い音を確かめてやめたときは、何も変えない */
async function chooseDriveFile(): Promise<void> {
	let file;
	try {
		file = await selectFile({ anchorElement: typeEl.value, multiple: false, label: i18n.ts._soundSettings.driveFile });
	} catch {
		return;
	}
	if (!file.type.startsWith('audio')) {
		await os.alert({
			type: 'warning',
			title: i18n.ts._soundSettings.driveFileTypeWarn,
			text: i18n.ts._soundSettings.driveFileTypeWarnDescription,
		});
		return;
	}
	if (await getSoundDuration(file.url) >= LONG_SOUND_MS) {
		const { canceled } = await os.confirm({
			type: 'warning',
			title: i18n.ts._soundSettings.driveFileDurationWarn,
			text: i18n.ts._soundSettings.driveFileDurationWarnDescription,
			okText: i18n.ts.continue,
			cancelText: i18n.ts.cancel,
		});
		if (canceled) return;
	}
	save({ type: '_driveFile_', fileId: file.id, fileUrl: file.url, volume: savedVolume.value });
}

async function openType(): Promise<void> {
	const now = sound.value;
	opened.value = true;
	try {
		await os.popupMenu(soundsTypes.map((type): MenuItem => ({
			text: typeName(type),
			active: type === now.type,
			action: () => {
				if (type === '_driveFile_') void chooseDriveFile();
				else if (type !== now.type) save({ type, volume: savedVolume.value });
			},
		})), typeEl.value);
	} finally {
		opened.value = false;
	}
}

function listen(): void {
	if (silent.value != null) return;
	void playMisskeySfxFile({ ...sound.value, volume: volume.value });
}

// #region 音量のつまみ（SetRange と同じ動き）
function onInput(ev: Event): void {
	draft.value = clamp(Number.parseFloat((ev.target as HTMLInputElement).value));
}

function commit(): void {
	if (draft.value == null) return;
	const next = draft.value;
	draft.value = null;
	if (next === savedVolume.value) return;
	if (props.volumeDef != null) void changer.change(props.volumeDef, next);
	else save({ ...sound.value, volume: next });
}

/** 動かした分を捨てて、保存先の値に戻す。遅れて change が来ても保存しないように、つまみの値もその場で戻す */
function discard(): void {
	if (draft.value == null) return;
	draft.value = null;
	if (inputEl.value != null) inputEl.value.value = String(volume.value);
}

function onChange(ev: Event): void {
	onInput(ev);
	if (!held) commit();
}

function onKeydown(ev: KeyboardEvent): void {
	if (MOVES.has(ev.key)) held = true;
}

function release(): void {
	if (!held) return;
	held = false;
	commit();
}

/** 初めと同じ値で離すと、change が来ないことがある。来るときは pointerup の直後なので、それを待ってから捨てる */
function onPointerup(): void {
	window.setTimeout(() => {
		if (!held) discard();
	});
}

function onBlur(): void {
	release();
	discard();
}

onBeforeUnmount(release);
// #endregion
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: calc(50% - 13px) 14px auto auto;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px 12px;
	min-height: 60px;
	padding: 8px 14px;
}

.icon {
	flex: none;
	color: var(--hl-muted);
	font-size: 20px;
	line-height: 1;
}

.name {
	flex: 1 0 8em;
	min-width: 0;
	font-size: 13.5px;
	font-weight: 700;
	word-break: auto-phrase;
	line-break: strict;
	text-wrap: balance;
}

.volume {
	flex: none;
	display: flex;
	align-items: center;
	gap: 10px;
}

.controls {
	flex: 0 1 auto;
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
	margin-left: auto;
}

.select {
	@include hub.control;

	flex: 0 1 auto;
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	max-width: 200px;
	min-height: 40px;
	padding: 4px 12px 4px 16px;
	border-radius: 20px;
	background: var(--hl-panel2);
	font-size: 13px;
	font-weight: 700;
	text-align: start;

	> span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	> i {
		flex: none;
		color: var(--hl-muted);
		font-size: 16px;
	}
}

@mixin track {
	height: 6px;
	border-radius: 3px;
	background: linear-gradient(90deg, var(--hl-accent) var(--p), var(--hl-line2) var(--p));
}

@mixin thumb {
	box-sizing: border-box;
	width: 20px;
	height: 20px;
	border: 1px solid var(--hl-line2);
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 1px 4px rgba(0, 0, 0, .2);
	transition: scale .2s hub.$spring;
}

.input {
	@include hub.control;

	appearance: none;
	flex: none;
	width: 96px;
	height: 28px;
	margin: 0;
	border-radius: 14px;
	background: none;
	cursor: pointer;
	touch-action: pan-y; // 上をなぞって本文を流せるようにする

	&::-webkit-slider-runnable-track {
		@include track;
	}

	&::-webkit-slider-thumb {
		@include thumb;

		appearance: none;
		margin-top: -7px;
	}

	&:active::-webkit-slider-thumb {
		scale: 1.18;
	}

	&::-moz-range-track {
		@include track;
	}

	&::-moz-range-thumb {
		@include thumb;
	}

	&:active::-moz-range-thumb {
		scale: 1.18;
	}
}

.percent {
	flex: none;
	min-width: 38px;
	font-size: 13px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	text-align: end;
}

.listen {
	@include hub.control;

	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 20px;
	background: var(--hl-panel2);
	font-size: 18px;

	&:disabled {
		color: var(--hl-muted);
	}

	// 押せないが、フォーカスは残す（理由を読み上げるため）
	&[aria-disabled="true"] {
		color: var(--hl-muted);
		opacity: .45;
		cursor: default;
	}
}

// 試聴しても鳴らない理由と、ドライブの音声のファイル名。行の下に小さく出す
.reason {
	@include hub.lock;

	flex: 1 1 100%;
	text-align: end;
	overflow-wrap: anywhere;
}

.failed {
	color: var(--st-error);
}

@include hub.hover {
	.root[data-tools] {
		padding-right: 52px;
	}
}

@include hub.phone {
	.controls {
		flex: 1 1 100%;
	}

	.input {
		flex: 1;
		width: auto;
	}
}
</style>
