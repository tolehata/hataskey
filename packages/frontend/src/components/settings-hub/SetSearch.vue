<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 設定の検索の欄と結果。ホームでは本文に、ほかのページでは板の中に置く。hatabo では、欄で Enter を押すと HATabo に送る -->
<template>
<div ref="rootEl" role="search" :class="$style.root" @keydown="onKeydown">
	<div :class="$style.field">
		<i class="ti ti-search" aria-hidden="true"></i>
		<input
			ref="inputEl"
			type="text"
			:class="$style.input"
			:value="text"
			:placeholder="hatabo ? copy.ask : copy.title"
			:aria-label="hatabo ? copy.askLabel : copy.title"
			:maxlength="hatabo ? 200 : 100"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			:enterkeyhint="hatabo ? 'send' : 'search'"
			@input="onInput"
			@compositionend="read(null)"
		>
		<button v-if="hatabo" type="button" class="_button" :class="$style.send" :disabled="text.trim() === ''" :aria-label="i18n.ts.send" :title="i18n.ts.send" @click="submit"><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
	</div>
	<!-- 読み上げの場所は先に置いておく。件数は「すべての結果」にも出るので、読み上げだけ -->
	<p role="status" :class="[$style.status, hits.length > 0 ? $style.unseen : !missing && $style.empty]">{{ hits.length > 0 ? i18n.tsx._hata._settingsHub._search.count({ n: String(hits.length) }) : missing ? hatabo ? copy.sendHint : copy.none : '' }}</p>
	<div v-if="hits.length > 0" :class="[$style.results, inPanel && $style.scroll]">
		<ul :class="$style.list">
			<SetHitRow v-for="hit in shown" :key="hit.def.key" :hit="hit" @select="def => emit('select', def)"/>
		</ul>
		<button v-if="shown.length < hits.length" type="button" class="_button" :class="$style.more" data-hit-stop @click="showAll">
			{{ i18n.tsx._hata._settingsHub._search.all({ n: String(hits.length) }) }}<i class="ti ti-chevron-down" aria-hidden="true"></i>
		</button>
	</div>
	<!-- 欄が空の間に出す物（簡易トグル・最近使用した設定・HATabo の会話）。会話は消さずに残すので、隠すだけにする -->
	<div v-if="$slots.default" v-show="text.trim() === ''" :class="[$style.idle, inPanel && $style.scroll]" data-search-idle>
		<slot/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, shallowRef, useTemplateRef } from 'vue';
import SetHitRow from './SetHitRow.vue';
import type { SettingHit } from '@/settings/search.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { prepareSettingSearch, searchSettings } from '@/settings/search.js';
import { loadUiC } from '@/settings/v-store.js';

/** 入力中に出す候補の数 */
const LIMIT = 5;

const props = defineProps<{
	/** 高さに限りのある板の中。結果だけをスクロールさせる */
	inPanel?: boolean;
	/** HATabo に送れる。欄で Enter を押すと send を出す。使えない人には渡さない */
	hatabo?: boolean;
}>();

const emit = defineEmits<{
	/** 項目へ移る */
	select: [def: SettingDef];
	/** HATabo に送る。欄を空にするのは、受け付けた親 */
	send: [text: string];
}>();

const copy = i18n.ts._hata._settingsHub._search;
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

async function showAll(): Promise<void> {
	all.value = true;
	await nextTick();
	// 押したボタンは消えるので、続きの先頭へ移す
	rootEl.value?.querySelectorAll<HTMLElement>('[data-hit-stop]')[LIMIT]?.focus();
}

/** 欄の字を HATabo に送る。空なら送らない */
function submit(): boolean {
	const message = text.value.trim();
	if (message === '') return false;
	emit('send', message);
	return true;
}

/** 欄を空にする */
function clear(): void {
	text.value = '';
	if (inputEl.value != null) inputEl.value.value = '';
	search('');
}

/** 欄に字を入れて、続きを打てるようにする（HATabo の会話の「編集」） */
function fill(message: string): void {
	text.value = message;
	if (inputEl.value != null) inputEl.value.value = message;
	search(message.trim());
	inputEl.value?.focus();
}

defineExpose({
	clear,
	fill,
	focus: () => inputEl.value?.focus(),
	isEmpty: () => text.value.trim() === '',
});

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
		if (props.hatabo) {
			if (!submit()) return;
		} else {
			if (hits.value.length === 0) return;
			emit('select', hits.value[0].def);
		}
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

.send {
	position: absolute;
	top: 6px;
	right: 6px;
	display: grid;
	place-items: center;
	width: 36px;
	height: 36px;
	border-radius: 18px;
	background: var(--hl-accent-fill);
	color: var(--hl-on-accent);
	font-size: 18px;

	&:disabled {
		background: var(--hl-panel2);
		color: var(--hl-muted);
	}
}

.field:has(.send) .input {
	padding-right: 50px;
}

.idle {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 18px;
	min-height: 0;
	margin-top: 14px;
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

// Enter で移る先
.field:has(.input:focus) ~ .results [data-hit]:first-child {
	background: var(--hl-panel2);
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
