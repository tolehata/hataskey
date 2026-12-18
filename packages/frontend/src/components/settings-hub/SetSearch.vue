<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 設定の検索の欄と結果。ホームでは本文に、ほかのページでは板の中に置く -->
<template>
<div ref="rootEl" role="search" :class="$style.root" @keydown="onKeydown">
	<div :class="$style.field">
		<i class="ti ti-search" aria-hidden="true"></i>
		<input
			ref="inputEl"
			type="text"
			:class="$style.input"
			:value="text"
			:placeholder="copy.title"
			:aria-label="copy.title"
			maxlength="100"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="search"
			@input="onInput"
			@compositionend="read(null)"
		>
	</div>
	<!-- 読み上げの場所は先に置いておく。件数は「すべての結果」にも出るので、読み上げだけ -->
	<p role="status" :class="[$style.status, hits.length > 0 ? $style.unseen : !missing && $style.empty]">{{ hits.length > 0 ? i18n.tsx._hata._settingsHub._search.count({ n: String(hits.length) }) : missing ? copy.none : '' }}</p>
	<div v-if="hits.length > 0" :class="[$style.results, inPanel && $style.scroll]">
		<ul :class="$style.list">
			<li v-for="{ def, category, page, ui } in shown" :key="def.key" :class="$style.row" :style="{ '--st-hue': category.hue }" :data-hit="def.key">
				<button type="button" class="_button" :class="$style.link" data-hit-stop @click="emit('select', def)">
					<span :class="$style.icon"><i :class="page.icon" aria-hidden="true"></i></span>
					<span :class="$style.text">
						<span :id="`${id}-${def.key}-name`" :class="$style.name">{{ def.label }}</span>
						<span :id="`${id}-${def.key}-place`" :class="$style.place">{{ category.label }} › {{ page.label }}{{ ui == null ? '' : ` › ${uiName(ui)}` }}</span>
					</span>
					<span v-if="valueName(def) != null" :class="$style.value">{{ valueName(def) }}</span>
				</button>
				<button
					v-if="def.kind === 'switch'"
					type="button"
					role="switch"
					class="_button"
					:class="$style.toggle"
					:aria-checked="changer.valueOf(def) === true"
					:aria-labelledby="`${id}-${def.key}-name ${id}-${def.key}-place`"
					:disabled="!canChangeSetting(def)"
					@click="changer.change(def, changer.valueOf(def) !== true)"
				><span :class="$style.switch"></span></button>
			</li>
		</ul>
		<button v-if="shown.length < hits.length" type="button" class="_button" :class="$style.more" data-hit-stop @click="showAll">
			{{ i18n.tsx._hata._settingsHub._search.all({ n: String(hits.length) }) }}<i class="ti ti-chevron-down" aria-hidden="true"></i>
		</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, ref, shallowRef, useId, useTemplateRef } from 'vue';
import type { SettingHit } from '@/settings/search.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { canChangeSetting, uiName } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { prepareSettingSearch, searchSettings } from '@/settings/search.js';
import { loadUiC } from '@/settings/v-store.js';

/** 入力中に出す候補の数 */
const LIMIT = 5;

defineProps<{
	/** 高さに限りのある板の中。結果だけをスクロールさせる */
	inPanel?: boolean;
}>();

const emit = defineEmits<{
	/** 項目へ移る */
	select: [def: SettingDef];
}>();

const copy = i18n.ts._hata._settingsHub._search;
const changer = inject(settingChangerKey)!;
const id = useId();
const rootEl = useTemplateRef('rootEl');
const inputEl = useTemplateRef('inputEl');
/** 欄の字 */
const text = ref('');
/** 探している字 */
const query = ref('');
/** 変換の途中 */
const composing = ref(false);
const all = ref(false);
// 打ったときにだけ探す。切り替えた項目が条件から外れても、候補から消えたり、並びが飛んだりしない
const hits = shallowRef<readonly SettingHit[]>([]);
const shown = computed(() => all.value ? hits.value : hits.value.slice(0, LIMIT));
/** 無いと伝えるか。変換の途中は、読みのままで当たらないだけのことが多いので、決まるまで待つ */
const missing = computed(() => query.value !== '' && hits.value.length === 0 && !composing.value);

function search(next: string): void {
	query.value = next;
	all.value = false;
	hits.value = searchSettings(next);
}

/** 変換の途中の「りのーt」から、まだかなになっていない字を除く。英字だけの字や、先に決めた英字は残す */
function withoutUnconverted(value: string, converting: string): string {
	const tail = value.match(/[a-zａ-ｚ']+$/i)?.[0] ?? '';
	const rest = value.slice(0, value.length - tail.length);
	return tail.length <= converting.length && /[\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Han}]$/u.test(rest) ? rest : value;
}

/** converting は、変換している字。変換していなければ null */
function read(converting: string | null): void {
	text.value = inputEl.value?.value ?? '';
	composing.value = converting != null;
	search((converting == null ? text.value : withoutUnconverted(text.value, converting)).trim());
}

function onInput(ev: Event): void {
	const { isComposing, data } = ev as InputEvent;
	read(isComposing ? data ?? (ev.target as HTMLInputElement).value : null);
}

// UI C の項目も探せるので、読み込む前の既定値で見せないよう、サーバーの値を先に読む（失敗しても投げない）
void loadUiC();

prepareSettingSearch().then(async () => {
	const focused = window.document.activeElement;
	const inside = focused instanceof HTMLElement && rootEl.value?.contains(focused) === true;
	// 出している数はそのまま、結果だけを入れ直す
	hits.value = searchSettings(query.value);
	await nextTick();
	// 行が並び替わると、フォーカスが外れることがある。行ごと無くなったら、入力欄へ移す
	if (inside && window.document.activeElement !== focused) (focused.isConnected ? focused : inputEl.value)?.focus();
}, err => console.error(err));

/** 選択肢から選ぶ項目の、今の値の名前 */
function valueName(def: SettingDef): string | undefined {
	return def.options?.find(option => option.value === changer.valueOf(def))?.label;
}

async function showAll(): Promise<void> {
	all.value = true;
	await nextTick();
	// 押したボタンは消えるので、続きの先頭へ移す
	rootEl.value?.querySelectorAll<HTMLElement>('[data-hit-stop]')[LIMIT]?.focus();
}

function onKeydown(ev: KeyboardEvent): void {
	// 変換中のキーは、変換のもの（Safari は、決めた Enter の isComposing が false で、keyCode が 229）
	if (ev.isComposing || ev.keyCode === 229 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	const input = inputEl.value;
	if (input == null) return;
	const target = ev.target as HTMLElement;
	const stops = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-hit-stop]')];
	// 切り替えのボタンにいるときは、その行。入力欄は -1
	const at = stops.findIndex(stop => stop === target || (stop.parentElement?.matches('[data-hit]') === true && stop.parentElement.contains(target)));
	if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
		const to = at + (ev.key === 'ArrowDown' ? 1 : -1);
		if (to < -1 || stops.length === 0) return;
		(to === -1 ? input : stops[Math.min(to, stops.length - 1)]).focus();
	} else if (ev.key === 'Enter' && target === input) {
		if (hits.value.length === 0) return;
		emit('select', hits.value[0].def);
	} else if (ev.key === 'Escape' && text.value !== '') {
		text.value = '';
		search('');
		input.focus();
	} else {
		// 候補にいても、続けて打てる
		if (ev.key.length === 1 && ev.key !== ' ' && target !== input) input.focus();
		return;
	}
	ev.preventDefault();
	ev.stopPropagation();
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	display: flex;
	flex-direction: column;
	min-height: 0;
}

.field {
	position: relative;
	flex: none;
	display: flex;

	> i {
		position: absolute;
		top: 0;
		left: 16px;
		height: 100%;
		display: grid;
		place-items: center;
		color: var(--hl-muted);
		font-size: 19px;
		pointer-events: none;
	}
}

.input {
	flex: 1;
	box-sizing: border-box;
	min-width: 0;
	height: 48px;
	padding: 0 18px 0 45px;
	border: 1px solid var(--hl-line2);
	border-radius: 24px;
	outline: none;
	background: var(--hl-panel);
	color: inherit;
	font: inherit;
	font-size: 16px; // これより小さいと、iOS が欄を拡大する

	&::placeholder {
		color: var(--hl-muted);
		opacity: 1;
	}

	&:focus {
		border-color: var(--hl-accent);
		box-shadow: inset 0 0 0 1px var(--hl-accent);
	}
}

.status {
	flex: none;
	margin: 0;
	padding: 22px 12px 18px;
	color: var(--hl-sub);
	font-size: 13.5px;
	font-weight: 600;
	text-align: center;
	text-wrap: balance;
}

.empty {
	padding: 0;
}

.unseen {
	@include hub.unseen;
}

.results {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	justify-items: center;
	min-height: 0;
	margin-top: 10px;
}

.scroll {
	overflow-y: auto;
	overscroll-behavior: contain;
	scrollbar-width: thin;
}

.list {
	justify-self: stretch;
	margin: 0;
	padding: 0;
	list-style: none;
}

.row {
	@include hub.category;

	position: relative;
	display: flex;
	align-items: center;
	border-radius: 14px;

	& + &::before {
		content: '';
		position: absolute;
		top: 0;
		right: 8px;
		left: 8px;
		height: 1px;
		background: var(--hl-line);
	}
}

.link {
	@include hub.control;

	flex: 1;
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
	min-height: 60px;
	padding: 8px;
	border-radius: 14px;
	text-align: start;
	transition: background .18s;

	&:focus-visible {
		outline-offset: -3px;
	}
}

// Enter で移る先
.field:has(.input:focus) ~ .results .row:first-child {
	background: var(--hl-panel2);
}

@include hub.hover {
	.link:hover {
		background: var(--hl-panel2);
	}
}

.icon {
	@include hub.icon;

	width: 32px;
	height: 32px;
	border-radius: 10px;
	background: var(--st-soft);
	color: var(--st-color);
	font-size: 19px;
}

.text {
	flex: 1;
	display: grid;
	gap: 1px;
	min-width: 0;
}

.name {
	font-size: 13.5px;
	font-weight: 700;
	line-height: 1.4;
	overflow-wrap: anywhere;
}

.place {
	color: var(--hl-muted);
	font-size: 11.5px;
	line-height: 1.45;
}

.value {
	flex: none;
	max-width: 40%;
	color: var(--hl-sub);
	font-size: 12.5px;
	font-weight: 700;
	text-align: end;
	text-wrap: balance;
}

.toggle {
	@include hub.control;

	flex: none;
	display: grid;
	place-items: center;
	width: 56px;
	height: 44px;
	border-radius: 14px;

	&:focus-visible {
		outline-offset: -3px;
	}
}

.switch {
	@include hub.switch;
}

.more {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 42px;
	margin: 10px 0 2px;
	padding: 0 20px;
	border: 1px solid var(--hl-line2);
	border-radius: 21px;
	font-size: 13px;
	font-weight: 700;

	> i {
		font-size: 17px;
	}
}
</style>
