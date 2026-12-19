<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 簡易トグルの編集。表示するトグル（8 個まで、1 個は残す）と、追加できるトグル -->
<template>
<div :class="$style.root">
	<section :class="$style.group" :aria-labelledby="shownId">
		<h3 :class="$style.title"><span :id="shownId">{{ copy.shown }}</span><small>{{ i18n.tsx._hata._settingsHub._quick.count({ n: String(shown.length), max: String(QUICK_MAX) }) }}</small></h3>
		<div ref="shownEl" :class="$style.grid">
			<button
				v-for="key in shown"
				:key="key"
				type="button"
				class="_button"
				:class="$style.tile"
				:disabled="shown.length <= 1"
				:aria-label="i18n.tsx._hata._settingsHub._quick.remove({ name: QUICK_TILES[key].name() })"
				:data-quick-remove="key"
				@click="remove(key)"
			>
				<span :class="$style.round"><i :class="QUICK_TILES[key].icon" aria-hidden="true"></i><em :class="$style.mark"><i class="ti ti-x" aria-hidden="true"></i></em></span>
				<b :class="$style.name">{{ QUICK_TILES[key].name() }}</b>
			</button>
		</div>
	</section>
	<section :class="$style.group" :aria-labelledby="availableId">
		<h3 :id="availableId" :class="$style.title">{{ copy.available }}</h3>
		<div v-if="choices.length > 0" ref="choicesEl" :class="$style.grid">
			<button
				v-for="key in choices"
				:key="key"
				type="button"
				class="_button"
				:class="$style.tile"
				:disabled="shown.length >= QUICK_MAX"
				:aria-label="i18n.tsx._hata._settingsHub._quick.add({ name: QUICK_TILES[key].name() })"
				:data-quick-add="key"
				@click="add(key)"
			>
				<span :class="$style.round"><i :class="QUICK_TILES[key].icon" aria-hidden="true"></i><em :class="$style.mark"><i class="ti ti-plus" aria-hidden="true"></i></em></span>
				<b :class="$style.name">{{ QUICK_TILES[key].name() }}</b>
			</button>
		</div>
		<p v-else :class="$style.none">{{ copy.noMore }}</p>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, useId, useTemplateRef } from 'vue';
import { i18n } from '@/i18n.js';
import { QUICK_TILES } from '@/settings/quick.js';
import { QUICK_MAX, addQuick, quickChoices, quickKeys, removeQuick } from '@/settings/quick-store.js';

const copy = i18n.ts._hata._settingsHub._quick;
const shownId = useId();
const availableId = useId();
const shownEl = useTemplateRef('shownEl');
const choicesEl = useTemplateRef('choicesEl');

const shown = computed(() => quickKeys());
const choices = computed(() => quickChoices());

/** 押したボタンは消えるので、同じ組の同じ位置（無ければ最後）に移る */
async function keepFocus(list: HTMLElement | null, index: number): Promise<void> {
	await nextTick();
	const buttons = [...list?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []];
	(buttons[Math.min(index, buttons.length - 1)] ?? list?.querySelector('button'))?.focus();
}

function remove(key: string): void {
	const index = shown.value.indexOf(key);
	removeQuick(key);
	void keepFocus(shownEl.value, index);
}

function add(key: string): void {
	const index = choices.value.indexOf(key);
	addQuick(key);
	void keepFocus(choicesEl.value, index);
}
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.group + .group {
	margin-top: 14px;
}

.title {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin: 0 0 10px;
	font-size: 12.5px;
	font-weight: 700;
	color: var(--hl-sub);

	> small {
		font-size: 12px;
		font-weight: 600;
	}
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
	gap: 12px 6px;
}

.tile {
	@include hub.control;

	display: grid;
	justify-items: center;
	align-content: start;
	gap: 6px;
	min-width: 0;
	text-align: center;
	word-break: auto-phrase;
	line-break: strict;

	// 押せない間も、何があるかは読めるようにする
	&:disabled {
		opacity: .4;
	}
}

.round {
	position: relative;
	display: grid;
	place-items: center;
	width: 48px;
	height: 48px;
	border-radius: 50%;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	font-size: 22px;
}

.mark {
	position: absolute;
	top: -4px;
	right: -6px;
	display: grid;
	place-items: center;
	width: 22px;
	height: 22px;
	border-radius: 50%;
	background: var(--hl-text);
	color: var(--hl-panel);
	font-size: 13px;
	font-style: normal;
}

.name {
	max-width: 100%;
	font-size: 11px;
	font-weight: 600;
	line-height: 1.35;
	text-wrap: balance;
}

.none {
	margin: 0;
	color: var(--hl-muted);
	font-size: 12.5px;
	text-wrap: pretty;
}
</style>
