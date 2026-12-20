<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
簡易トグル（設計書 7）。押すだけで切り替わる丸いボタンを 4 列に並べる。
編集のボタンは、編集している間 × に変わり、同じ場所で並びを変えられる。short はスマホの形で 4 個だけを出す（ホーム）
-->
<template>
<section :class="[$style.root, { [$style.short]: short, [$style.wide]: wide }]" :aria-labelledby="headingId" data-hub-quick>
	<h2 :class="$style.heading">
		<span :id="headingId">{{ copy.title }}</span>
		<button
			ref="editEl"
			type="button"
			class="_button"
			:class="$style.edit"
			:aria-label="editing ? copy.editDone : copy.edit"
			:title="editing ? copy.editDone : copy.edit"
			:aria-expanded="editing"
			:aria-controls="bodyId"
			data-quick-edit
			@click="toggleEdit"
		>
			<i :class="editing ? 'ti ti-x' : 'ti ti-pencil'" aria-hidden="true"></i>
		</button>
	</h2>
	<div :id="bodyId">
		<HubQuickEdit v-if="editing"/>
		<div v-else :class="$style.grid">
			<button
				v-for="def in tiles"
				:key="def.key"
				type="button"
				role="switch"
				class="_button"
				:class="$style.tile"
				:aria-checked="quickValue(def)"
				:disabled="!canChangeSetting(def)"
				:data-quick="def.key"
				@click="press(def)"
			>
				<span :class="$style.round"><i :class="QUICK_TILES[def.key].icon" aria-hidden="true"></i></span>
				<b :class="$style.name">{{ QUICK_TILES[def.key].name() }}</b>
			</button>
		</div>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, inject, ref, useId, useTemplateRef } from 'vue';
import HubQuickEdit from './HubQuickEdit.vue';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { canChangeSetting, settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { QUICK_TILES, quickNext, quickValue } from '@/settings/quick.js';
import { quickKeys } from '@/settings/quick-store.js';

defineProps<{
	/** スマホの形で、初めの 4 個だけを出す */
	short?: boolean;
	/** 広い形で、左右いっぱいに 1 行（8 列）で並べる */
	wide?: boolean;
}>();

const copy = i18n.ts._hata._settingsHub._quick;
const headingId = useId();
const bodyId = useId();
const editEl = useTemplateRef('editEl');
const changer = inject(settingChangerKey, null);

const editing = ref(false);
const tiles = computed(() => quickKeys().map(key => settingDefs.get(key)!));

function press(def: SettingDef): void {
	if (!canChangeSetting(def)) return;
	void changer?.change(def, quickNext(def));
}

function toggleEdit(): void {
	editing.value = !editing.value;
	editEl.value?.focus();
}
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	@include hub.card;

	min-width: 0;
	padding: 14px 16px 16px;
}

.heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	min-height: 24px;
	margin: 0 0 12px;
	font-size: 13px;
	font-weight: 700;
}

.edit {
	@include hub.round-button;

	margin: -10px -8px -10px 0;
	font-size: 18px;
}

.grid {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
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

	&:active > .round {
		scale: .9;
	}

	&[aria-checked="true"] > .round {
		background: var(--hl-accent);
		color: var(--hl-on-accent);
	}
}

.round {
	position: relative;
	display: grid;
	place-items: center;
	width: 52px;
	height: 52px;
	border-radius: 50%;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	font-size: 23px;
	transition: background .25s, color .25s, scale .3s hub.$spring;
}

.name {
	// 「アニメーション」などは 1 行では入らないので、選択肢の名前と同じく決まった所で折る
	@include hub.option-name;

	color: inherit;
}

@include hub.wide {
	.wide .grid {
		grid-template-columns: repeat(8, minmax(0, 1fr));
	}
}

@include hub.phone {
	.root {
		padding: 12px 12px 14px;
	}

	.round {
		width: 48px;
		height: 48px;
	}

	.name {
		font-size: 10.5px;
	}

	.short .tile:nth-child(n + 5) {
		display: none;
	}
}
</style>
