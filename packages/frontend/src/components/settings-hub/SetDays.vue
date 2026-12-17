<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 自動で削除するまでの日数。削除したノートは戻せないので、打っている途中では保存せず、離れるか Enter で決める -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<label :class="$style.line">
		<i :class="[$style.icon, icon]" aria-hidden="true"></i>
		<span :class="$style.name">{{ label ?? def.label }}</span>
		<span :class="$style.field">
			<input
				ref="inputEl"
				type="text"
				inputmode="numeric"
				autocomplete="off"
				:class="$style.input"
				:value="text"
				:aria-label="def.label"
				:aria-invalid="invalid"
				:aria-describedby="errorId"
				:placeholder="autoDeleteReady ? i18n.ts.disabled : undefined"
				:disabled="def.enabled?.() === false"
				@input="onInput"
				@keydown.enter="onEnter"
				@blur="finish"
			>
			<span aria-hidden="true">{{ i18n.ts._time.day }}</span>
		</span>
	</label>
	<p :id="errorId" role="alert" :class="$style.error">{{ invalid ? i18n.tsx._hata._settingsHub._privacy._autoDelete.invalid({ max: String(MAX_AUTO_DELETE_DAYS) }) : '' }}</p>
	<div v-if="autoDeleteFailed" role="alert" :class="$style.failed">
		<span>{{ i18n.ts._hata._settingsHub._panel.loadFailed }}</span>
		<button type="button" class="_button" :class="$style.retry" @click="loadAutoDelete">
			<i class="ti ti-refresh" aria-hidden="true"></i>{{ i18n.ts.retry }}
		</button>
	</div>
	<p v-if="warned" :class="$style.warning"><i class="ti ti-alert-triangle" aria-hidden="true"></i>{{ i18n.ts._hata._settingsHub._privacy._autoDelete.warning }}</p>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onDeactivated, ref, useId, useTemplateRef, watch } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { autoDeleteFailed, autoDeleteReady, loadAutoDelete, MAX_AUTO_DELETE_DAYS, parseAutoDeleteDays } from '@/settings/auto-delete.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
}>();

const changer = inject(settingChangerKey)!;
const inputEl = useTemplateRef('inputEl');
const errorId = useId();
/** 打っている途中の字 */
const draft = ref<string | null>(null);
const invalid = ref(false);
const value = computed<number | null>(() => changer.valueOf(props.def) ?? null);
const text = computed(() => draft.value ?? (value.value == null ? '' : String(value.value)));
/** 打っている間も、決める前から知らせる */
const warned = computed(() => value.value != null || (draft.value != null && parseAutoDeleteDays(draft.value) != null));

function onInput(ev: Event): void {
	draft.value = (ev.target as HTMLInputElement).value;
	invalid.value = false;
}

function finish(): void {
	if (draft.value == null) return;
	const next = parseAutoDeleteDays(draft.value);
	if (next === undefined) {
		invalid.value = true;
		return;
	}
	draft.value = null;
	// 全角や前後の空白は、:value が変わらないと残る
	if (inputEl.value != null) inputEl.value.value = next == null ? '' : String(next);
	void changer.change(props.def, next);
}

function onEnter(ev: KeyboardEvent): void {
	// Safari は、変換を決める Enter を、変換が終わったあとに keyCode 229 で届ける
	if (!ev.isComposing && ev.keyCode !== 229) finish();
}

// 「元に戻す」で変わったとき
watch(value, () => {
	draft.value = null;
	invalid.value = false;
});

onDeactivated(finish);
onBeforeUnmount(finish);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	display: grid;
	gap: 10px;
	padding: 10px 14px;
}

.line {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 40px;
	cursor: text;
}

.icon {
	flex: none;
	color: var(--hl-muted);
	font-size: 20px;
	line-height: 1;
}

.name {
	flex: 1;
	min-width: 0;
	font-size: 13.5px;
	font-weight: 700;
	text-wrap: balance;
}

.field {
	flex: none;
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 40px;
	padding-inline: 16px;
	border-radius: 20px;
	background: var(--hl-panel2);
	box-shadow: inset 0 0 0 2px transparent;
	font-size: 13px;
	font-weight: 700;
	transition: box-shadow .18s;

	&:has(.input:focus) {
		box-shadow: inset 0 0 0 2px var(--hl-accent);
	}

	&:has(.input[aria-invalid="true"]) {
		box-shadow: inset 0 0 0 2px var(--st-error);
	}
}

.input {
	box-sizing: border-box;
	width: 76px;
	height: 40px;
	margin: 0;
	padding: 0;
	border: 0;
	outline: none;
	background: none;
	color: var(--hl-text);
	font: inherit;
	text-align: end;
	user-select: text;
	-webkit-user-select: text;

	&::placeholder {
		color: var(--hl-muted);
		opacity: 1;
	}

	// 「無効」に単位は付けない
	&:placeholder-shown + span {
		display: none;
	}

	&:disabled {
		opacity: .45;
	}
}

.error {
	margin: 0;
	color: var(--st-error);
	font-size: 12px;
	font-weight: 700;
	text-align: end;

	&:empty {
		display: none;
	}
}

.failed {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: flex-end;
	gap: 4px 12px;
	color: var(--st-error);
	font-size: 12.5px;
	font-weight: 700;
}

.retry {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 40px;
	padding-inline: 16px;
	border-radius: 20px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font-weight: 700;
}

.warning {
	display: flex;
	align-items: center;
	gap: 7px;
	margin: 0;
	font-size: 12.5px;
	line-height: 1.6;

	> i {
		flex: none;
		color: var(--st-error);
		font-size: 17px;
	}
}

// 16px より小さいと、iOS は欄に触れたときに画面を拡大する
@include hub.phone {
	.input {
		font-size: 16px;
	}
}
</style>
