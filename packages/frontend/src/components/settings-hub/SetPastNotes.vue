<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 過去のノートの公開範囲を変える時期。月数と日付は、決まったときだけ受け渡す（打ちかけの値をためると、思わぬノートまで対象になる） -->
<template>
<SetRowTools :def="def" :class="$style.root">
	<div :class="$style.line">
		<i :class="[$style.icon, icon]" aria-hidden="true"></i>
		<span :class="$style.name">{{ label ?? def.label }}</span>
		<button
			ref="buttonEl"
			type="button"
			class="_button"
			:class="$style.select"
			aria-haspopup="menu"
			:aria-expanded="opened"
			:aria-label="`${def.label}: ${names[choice]}`"
			@click="open"
		>
			<span>{{ names[choice] }}</span>
			<i :class="opened ? 'ti ti-chevron-up' : 'ti ti-selector'" aria-hidden="true"></i>
		</button>
	</div>
	<label v-if="choice === 'months' || choice === 'date'" :class="$style.field">
		<input
			:key="choice"
			ref="inputEl"
			:type="choice === 'date' ? 'date' : 'text'"
			:inputmode="choice === 'date' ? undefined : 'numeric'"
			:class="$style.input"
			:value="text"
			:aria-label="`${def.label}: ${names[choice]}`"
			:aria-invalid="invalid"
			:aria-describedby="errorId"
			autocomplete="off"
			@input="onInput"
			@keydown.enter="onEnter"
			@blur="finish"
		>
		<span v-if="choice === 'months'" aria-hidden="true">{{ i18n.ts._time.month }}</span>
	</label>
	<p :id="errorId" role="alert" :class="$style.error">{{ invalid ? i18n.ts.invalidValue : '' }}</p>
	<div v-if="choice !== 'none'" :class="$style.notes">
		<p>{{ def.key === 'pastPrivate' ? copy.makeNotesHiddenBeforeDescription : copy.makeNotesFollowersOnlyBeforeDescription }}</p>
		<p>{{ copy.mayNotEffectSomeSituations }}</p>
	</div>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onDeactivated, ref, useId, useTemplateRef, watch } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { PastNotesChoice } from '@/settings/past-notes.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { settingChangerKey } from '@/settings/change.js';
import { dateOf, fromChoice, monthsOf, toChoice } from '@/settings/past-notes.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
}>();

const copy = i18n.ts._accountSettings;
const names: Readonly<Record<PastNotesChoice, string>> = {
	'none': i18n.ts.none,
	'1h': i18n.ts.oneHour,
	'1d': i18n.ts.oneDay,
	'3d': i18n.ts.threeDays,
	'1w': i18n.ts.oneWeek,
	'1m': i18n.ts.oneMonth,
	'3m': i18n.ts.threeMonths,
	'1y': i18n.ts.oneYear,
	'months': i18n.ts._hata._settingsHub._privacy._options.months,
	'date': i18n.ts._hata._settingsHub._privacy._options.date,
};

const changer = inject(settingChangerKey)!;
const buttonEl = useTemplateRef('buttonEl');
const inputEl = useTemplateRef('inputEl');
const errorId = useId();
const opened = ref(false);
const invalid = ref(false);
const value = computed<number | null>(() => changer.valueOf(props.def) ?? null);
/** 「月数を指定」か「日付を指定」を選んだあとの、まだ決まっていない字 */
const draft = ref<{ choice: 'months' | 'date'; text: string } | null>(null);
const choice = computed<PastNotesChoice>(() => draft.value?.choice ?? toChoice(value.value));
const text = computed(() => draft.value?.text ?? (value.value == null ? '' : value.value < 0 ? String(monthsOf(value.value)) : dateOf(value.value)));

async function open(): Promise<void> {
	const current = choice.value;
	let typing = false;
	opened.value = true;
	try {
		// radioOption は、選んでもメニューが閉じないので、下の欄へ移れない
		await os.popupMenu((Object.keys(names) as PastNotesChoice[]).map(key => ({
			text: names[key],
			active: key === current,
			action: () => {
				typing = key === 'months' || key === 'date';
				pick(key);
			},
		})), buttonEl.value);
	} finally {
		opened.value = false;
	}
	if (!typing) return;
	await nextTick();
	inputEl.value?.focus();
}

function pick(next: PastNotesChoice): void {
	if (next === choice.value) return;
	invalid.value = false;
	if (next === 'months' || next === 'date') {
		draft.value = { choice: next, text: '' };
		return;
	}
	draft.value = null;
	void changer.change(props.def, fromChoice(next));
}

function onInput(ev: Event): void {
	if (choice.value !== 'months' && choice.value !== 'date') return;
	draft.value = { choice: choice.value, text: (ev.target as HTMLInputElement).value };
	invalid.value = false;
}

/** 欄を離れるか Enter で決める。空のまま離れたら、選ぶ前の値に戻す */
function finish(): void {
	const el = inputEl.value;
	if (draft.value == null) {
		// 一部だけを消した日付では、input が届かない
		invalid.value = el?.validity.badInput === true;
		return;
	}
	const next = fromChoice(draft.value.choice, draft.value.text);
	if (next !== undefined) {
		draft.value = null;
		// 全角で打った字は、:value が変わらないと残る
		if (el != null && choice.value === 'months') el.value = text.value;
		void changer.change(props.def, next);
	} else if (draft.value.text === '' && el?.validity.badInput !== true) {
		draft.value = null;
	} else {
		invalid.value = true;
	}
}

function onEnter(ev: KeyboardEvent): void {
	// Safari は、変換を決める Enter を、変換が終わったあとに keyCode 229 で届ける
	if (!ev.isComposing && ev.keyCode !== 229) finish();
}

// 帯で取り消したときと、ほかの端末で変えたとき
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

.select {
	@include hub.control;

	flex: 0 1 auto;
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	max-width: 220px;
	min-height: 40px;
	padding: 4px 12px 4px 16px;
	border-radius: 20px;
	background: var(--hl-panel2);
	font-size: 13px;
	font-weight: 700;
	text-align: start;

	> i {
		flex: none;
		color: var(--hl-muted);
		font-size: 16px;
	}
}

.field {
	display: flex;
	align-items: center;
	justify-self: end;
	gap: 8px;
	box-sizing: border-box;
	max-width: 100%;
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
	width: 140px;
	min-width: 0;
	height: 40px;
	margin: 0;
	padding: 0;
	border: 0;
	outline: none;
	background: none;
	color: var(--hl-text);
	font: inherit;
	user-select: text;
	-webkit-user-select: text;

	&[inputmode="numeric"] {
		width: 64px;
		text-align: end;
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

.notes {
	display: grid;
	gap: 4px;
	color: var(--hl-muted);
	font-size: 12px;
	line-height: 1.6;
	text-wrap: pretty;

	> p {
		margin: 0;
	}
}

// 16px より小さいと、iOS は欄に触れたときに画面を拡大する
@include hub.phone {
	.select {
		max-width: 170px;
	}

	.input {
		font-size: 16px;
	}
}
</style>
