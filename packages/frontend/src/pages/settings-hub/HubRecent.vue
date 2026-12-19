<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
最近使用した設定（設計書 7）。値を変えて保存できた項目を新しい順に出す。
並びは開いたときのまま変えない（ここで変えても行が飛ばない）。home はホームで、広い形では 4 件、スマホの形では 6 件を横に流す
-->
<template>
<section v-if="hits.length > 0" :class="[$style.root, { [$style.home]: home }]" :aria-labelledby="headingId" data-hub-recent>
	<h2 :class="$style.heading">
		<span :id="headingId">{{ copy.title }}</span>
		<button type="button" class="_button" :class="$style.clear" :aria-label="copy.clear" :title="copy.clearShort" data-recent-clear @click="clear">
			<i class="ti ti-trash" aria-hidden="true"></i>
		</button>
	</h2>
	<ul :class="$style.list">
		<SetHitRow v-for="hit in hits" :key="hit.def.key" :hit="hit" :chip="home" @select="def => emit('select', def)"/>
	</ul>
</section>
</template>

<script lang="ts" setup>
import { computed, ref, useId } from 'vue';
import type { SettingHit } from '@/settings/search.js';
import type { SettingDef } from '@/settings/types.js';
import SetHitRow from '@/components/settings-hub/SetHitRow.vue';
import { i18n } from '@/i18n.js';
import { settingDefs, settingPlaces } from '@/settings/catalog.js';
import { clearRecent, recentKeys } from '@/settings/recent.js';

const props = defineProps<{
	/** ホームに置く。スマホの形では 6 件を横に流す */
	home?: boolean;
}>();

const emit = defineEmits<{
	/** 項目へ移る */
	select: [def: SettingDef];
}>();

const copy = i18n.ts._hata._settingsHub._recent;
const headingId = useId();

/** 開いたときの並び。ここで変えても入れ替えない */
const keys = ref(recentKeys());

const hits = computed<SettingHit[]>(() => keys.value.slice(0, props.home ? 6 : 4).flatMap(key => {
	const def = settingDefs.get(key);
	const place = settingPlaces.get(key);
	return def == null || place == null ? [] : [{ def, category: place.category, page: place.page, ui: place.ui }];
}));

/** 端末の中の履歴だけなので、確かめずに消す */
function clear(): void {
	clearRecent();
	keys.value = [];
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
	margin: 0 0 8px;
	font-size: 13px;
	font-weight: 700;
}

.clear {
	@include hub.round-button;

	margin: -10px -8px -10px 0;
	font-size: 18px;
}

.list {
	margin: 0 -8px -8px;
	padding: 0;
	list-style: none;
}

@include hub.wide {
	// ホームの広い形では 4 件まで
	.home .list > :nth-child(n + 5) {
		display: none;
	}
}

@include hub.phone {
	.home {
		padding: 0;
		background: none;

		.heading {
			margin: 2px 4px 8px;
		}

		.list {
			display: flex;
			gap: 8px;
			margin: 0 -14px;
			padding: 0 14px;
			overflow-x: auto;
			scrollbar-width: none;
		}
	}
}
</style>
