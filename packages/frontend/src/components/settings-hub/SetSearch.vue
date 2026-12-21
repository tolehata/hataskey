<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 設定の検索の欄と結果。ホームでは本文に、ほかのページでは板の中に置く。hatabo では、欄で Enter を押すと HATabo に送る -->
<template>
<div ref="rootEl" role="search" :class="[$style.root, hatabo && $style.hatabo, hatabo && !inPanel && $style.card]" @keydown="onKeydown">
	<div :class="$style.field">
		<!-- HATabo に送れるときは、HATabo の顔と欄と送るボタンを並べる。注記は「i」のボタンにしまう -->
		<span v-if="hatabo" :class="$style.face" data-hub-face><HataAppLogo app="hatabo" :size="52"/></span>
		<i v-else class="ti ti-search" aria-hidden="true"></i>
		<span :class="$style.pill" data-hub-pill>
			<input
				ref="inputEl"
				type="text"
				:class="$style.input"
				:value="text"
				:placeholder="hatabo ? (phone ? copy.title + '…' : copy.ask) : copy.title"
				:aria-label="hatabo ? copy.askLabel : copy.title"
				:maxlength="hatabo ? 200 : 100"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				:enterkeyhint="hatabo ? 'send' : 'search'"
				@input="onInput"
				@compositionend="read(null)"
			>
			<button
				v-if="hatabo"
				ref="aboutEl"
				type="button"
				class="_button"
				:class="$style.about"
				:aria-expanded="aboutOpen"
				:aria-controls="aboutOpen ? aboutId : undefined"
				:aria-label="copy.about"
				:title="aboutOpen ? i18n.ts.close : copy.about"
				@click="aboutOpen = !aboutOpen"
			><i :class="aboutOpen ? 'ti ti-x' : 'ti ti-info-circle'" aria-hidden="true"></i></button>
		</span>
		<button v-if="hatabo" type="button" class="_button" :class="$style.send" :disabled="text.trim() === ''" :aria-label="i18n.ts.send" :title="i18n.ts.send" @click="submit"><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
	</div>
	<p v-if="hatabo && aboutOpen" :id="aboutId" ref="aboutNoteEl" :class="$style.aboutNote">{{ hataboCopy.notAI }}{{ hataboCopy.limitedScope }}</p>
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
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, useTemplateRef, watch } from 'vue';
import SetHitRow from './SetHitRow.vue';
import HataAppLogo from '@/components/HataAppLogo.vue';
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

const phoneWidth = window.matchMedia?.('(max-width: 699px)');
const phone = ref(phoneWidth?.matches ?? false);

function updatePhone() {
	phone.value = phoneWidth?.matches ?? false;
}

phoneWidth?.addEventListener('change', updatePhone);
onBeforeUnmount(() => phoneWidth?.removeEventListener('change', updatePhone));

const hataboCopy = i18n.ts._hata._hatabo;
const rootEl = useTemplateRef('rootEl');
const inputEl = useTemplateRef('inputEl');
const aboutEl = useTemplateRef('aboutEl');
const aboutNoteEl = useTemplateRef('aboutNoteEl');
/** 「AIではありません」の注記を開いているか */
const aboutOpen = ref(false);
const aboutId = useId();

// 注記は、外を押すと閉じる
function onOutside(ev: PointerEvent): void {
	const target = ev.target as Node | null;
	if (target != null && (aboutEl.value?.contains(target) || aboutNoteEl.value?.contains(target))) return;
	aboutOpen.value = false;
}

// 注記を開いているときの Esc は、注記だけを閉じる。設定画面は document の capture で Esc を受けて板を閉じるので、
// それより先の window の capture で受ける（焦点が欄の外に移っていても効く）
function onAboutKeydown(ev: KeyboardEvent): void {
	if (ev.key !== 'Escape' || ev.isComposing || ev.keyCode === 229) return;
	aboutOpen.value = false;
	ev.preventDefault();
	ev.stopImmediatePropagation();
}

function unlistenAbout(): void {
	window.document.removeEventListener('pointerdown', onOutside, true);
	window.removeEventListener('keydown', onAboutKeydown, true);
}

watch(aboutOpen, open => {
	if (!open) return unlistenAbout();
	window.document.addEventListener('pointerdown', onOutside, true);
	window.addEventListener('keydown', onAboutKeydown, true);
});
onBeforeUnmount(unlistenAbout);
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

// HATabo に送れる欄。顔の幅（--hf）だけ、会話と注記を右へ寄せる
.hatabo {
	--hf: 52px;

	@include hub.phone {
		--hf: 44px;
	}
}

// ホームの本文では 1 枚のカードにする。板の中では、板がカード
.card {
	padding: 16px;
	border-radius: 22px;
	background: var(--hl-panel);

	@include hub.phone {
		padding: 12px;
	}
}

.field {
	position: relative;
	flex: none;
	display: flex;
	align-items: center;
	gap: 12px;

	@container st (width < 350px) {
		gap: 6px;
	}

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

.face {
	flex: none;
	width: var(--hf);
	height: var(--hf);

	> :global([data-hata-app-logo]) {
		width: 100% !important;
		height: 100% !important;
		border-radius: 27%;
	}
}

.pill {
	position: relative;
	flex: 1;
	display: flex;
	min-width: 0;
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

.hatabo .input {
	padding: 0 48px 0 18px;
}

// 「i」のボタン。開いている間は × になる
.about {
	@include hub.control;

	position: absolute;
	top: 6px;
	right: 6px;
	display: grid;
	place-items: center;
	width: 36px;
	height: 36px;
	border-radius: 18px;
	color: var(--hl-muted);
	font-size: 19px;

	&:hover,
	&[aria-expanded='true'] {
		background: var(--hl-panel2);
		color: var(--hl-text);
	}
}

.send {
	@include hub.control;

	flex: none;
	display: grid;
	place-items: center;
	width: 48px;
	height: 48px;
	border-radius: 50%;
	background: var(--hl-accent-fill);
	color: var(--hl-on-accent);
	font-size: 21px;

	&:disabled {
		background: var(--hl-panel2);
		color: var(--hl-muted);
	}
}

.aboutNote {
	flex: none;
	margin: 10px 0 0 calc(var(--hf) + 12px);
	color: var(--hl-sub);
	font-size: 12px;
	line-height: 1.6;
	word-break: auto-phrase;
	line-break: strict;
	text-wrap: pretty;
}

.idle {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 18px;
	min-height: 0;

	&:not(:empty) {
		margin-top: 14px;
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
