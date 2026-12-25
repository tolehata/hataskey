<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatady のコレクションの「絞り込みと並び順」の中身。PC のナビの2段目（HatadyLookCollectionNav）とスマホの上の段（HatadyLookCollectionMobileBar）で共用する。
入れ物（開く板）は呼ぶ側が持つ。
-->
<template>
<div :class="$style.panel">
	<label :class="$style.search"><HatadyIcon name="search" :size="18"/><input type="search" :aria-label="navCopy.search" :placeholder="navCopy.searchTitlesCreators" :value="query" @input="emit('update:query', ($event.target as HTMLInputElement).value)"></label>
	<h3 :class="$style.popHead">{{ navCopy.filter }}</h3>
	<div :class="$style.switches">
		<button type="button" role="switch" :class="$style.menuRow" :aria-checked="favorites" data-switch @click="emit('update:favorites', !favorites)"><HatadyIcon name="star" :size="17" fill :class="$style.accentIcon"/><span :class="$style.grow">{{ navCopy.favorites }}</span><span aria-hidden="true" :class="$style.track" :data-on="favorites"><span></span></span></button>
		<button type="button" role="switch" :class="$style.menuRow" :aria-checked="recommended" data-switch @click="emit('update:recommended', !recommended)"><HatadyIcon name="thumbUp" :size="17" :stroke="2" :class="$style.accentIcon"/><span :class="$style.grow">{{ navCopy.recommended }}</span><span aria-hidden="true" :class="$style.track" :data-on="recommended"><span></span></span></button>
	</div>
	<h3 :class="$style.popHead">{{ navCopy.sort }}</h3>
	<div role="radiogroup" :aria-label="navCopy.sort" :class="$style.chips"><button v-for="item in sorts" :key="item.value" type="button" role="radio" :class="[$style.chip, $style.chipQuiet]" :aria-checked="item.value === sort" @click="emit('update:sort', item.value)">{{ item.label }}</button></div>
	<div role="radiogroup" :aria-label="navCopy.sortDirection" :class="$style.orders">
		<button v-for="item in ORDERS" :key="item.label" type="button" role="radio" :aria-checked="item.asc === asc" @click="emit('update:asc', item.asc)"><HatadyIcon :name="item.icon" :size="16"/>{{ item.label }}</button>
	</div>
	<template v-if="kind === 'movie' || kind === 'game'">
		<h3 :class="$style.popHead">{{ navCopy.detailedFilters }}</h3>
		<div v-if="kind === 'movie'" :class="$style.adv">
			<label>{{ navCopy.domesticForeign }}<select :class="$style.field" :value="filters.origin ?? ''" @change="setFilter('origin', ($event.target as HTMLSelectElement).value)"><option value="">{{ navCopy.all }}</option><option value="domestic">{{ navCopy.domestic }}</option><option value="foreign">{{ navCopy.foreign }}</option><option value="co_production">{{ navCopy.coProduction }}</option><option value="other">{{ navCopy.other }}</option></select></label>
			<label>{{ navCopy.howWatched }}<select :class="$style.field" :value="filters.viewingMode ?? ''" @change="setFilter('viewingMode', ($event.target as HTMLSelectElement).value)"><option value="">{{ navCopy.all }}</option><option value="original">{{ navCopy.originalAudio }}</option><option value="subtitled">{{ navCopy.subtitled }}</option><option value="dubbed">{{ navCopy.dubbed }}</option></select></label>
			<label>{{ navCopy.shownAsRecommended }}<select :class="$style.field" :value="filters.isRecommended == null ? '' : String(filters.isRecommended)" @change="setFilter('isRecommended', ($event.target as HTMLSelectElement).value === '' ? null : ($event.target as HTMLSelectElement).value === 'true')"><option value="">{{ navCopy.all }}</option><option value="true">{{ navCopy.recommendedOnly }}</option><option value="false">{{ navCopy.notRecommended }}</option></select></label>
			<label>{{ navCopy.minimumRecommendation }}<select :class="$style.field" :value="filters.minRecommendation == null ? '' : String(filters.minRecommendation)" @change="setFilter('minRecommendation', ($event.target as HTMLSelectElement).value === '' ? null : Number(($event.target as HTMLSelectElement).value))"><option value="">{{ navCopy.all }}</option><option v-for="score in 10" :key="score" :value="String(score)">{{ (score / 2).toFixed(1) }} / 5</option></select></label>
		</div>
		<div v-else :class="$style.adv">
			<label>{{ navCopy.recordType }}<select :class="$style.field" :value="filters.sessionKind ?? ''" @change="setFilter('sessionKind', ($event.target as HTMLSelectElement).value)"><option value="">{{ navCopy.all }}</option><option v-for="type in sessionKinds" :key="type.value" :value="type.value">{{ type.label }}</option></select></label>
			<label>{{ navCopy.result }}<select :class="$style.field" :value="filters.result ?? ''" @change="setFilter('result', ($event.target as HTMLSelectElement).value)"><option value="">{{ navCopy.all }}</option><option value="win">{{ navCopy.win }}</option><option value="loss">{{ navCopy.loss }}</option><option value="draw">{{ navCopy.draw }}</option><option value="cleared">{{ navCopy.cleared }}</option><option value="failed">{{ navCopy.failed }}</option><option value="retired">{{ navCopy.quit }}</option></select></label>
			<label>{{ navCopy.weaponGear }}<input maxlength="512" :class="$style.field" :value="filters.weapon ?? ''" @input="setFilter('weapon', ($event.target as HTMLInputElement).value)"></label>
			<label>{{ navCopy.rank }}<input maxlength="512" :class="$style.field" :value="filters.rank ?? ''" @input="setFilter('rank', ($event.target as HTMLInputElement).value)"></label>
			<label>{{ navCopy.route }}<input maxlength="512" :class="$style.field" :value="filters.route ?? ''" @input="setFilter('route', ($event.target as HTMLInputElement).value)"></label>
			<span></span>
			<label>{{ navCopy.recordedFrom }}<input type="date" :class="$style.field" :value="filters.since ?? ''" @input="setFilter('since', ($event.target as HTMLInputElement).value)"></label>
			<label>{{ navCopy.recordedUntil }}<input type="date" :class="$style.field" :value="filters.until ?? ''" @input="setFilter('until', ($event.target as HTMLInputElement).value)"></label>
		</div>
		<div :class="$style.advActions"><button type="button" :class="$style.ghost" @click="emit('resetFilters')">{{ navCopy.clearFilters }}</button><button type="button" :class="$style.solid" @click="emit('applyFilters')">{{ navCopy.applyFilters }}</button></div>
	</template>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import type { HatadyMediaAdvancedFilters } from '@/utility/hatady-media.js';
import { i18n } from '@/i18n.js';
const navCopy = i18n.ts._hata._hatady._collectionNav;

const props = defineProps<{
	kind: string;
	favorites: boolean;
	recommended: boolean;
	sort: string;
	asc: boolean;
	query: string;
	filters: HatadyMediaAdvancedFilters;
	sessionKinds: readonly { value: string; label: string }[];
}>();
const emit = defineEmits<{
	'update:favorites': [value: boolean];
	'update:recommended': [value: boolean];
	'update:sort': [value: string];
	'update:asc': [value: boolean];
	'update:query': [value: string];
	'update:filters': [value: HatadyMediaAdvancedFilters];
	applyFilters: [];
	resetFilters: [];
}>();

const ORDERS: readonly { asc: boolean; label: string; icon: HatadyIconName }[] = [{ asc: false, label: navCopy.descending, icon: 'sortDesc' }, { asc: true, label: navCopy.ascending, icon: 'sortAsc' }];
/** 並び順の項目は今の Hatady と同じ（読了日は本、公開・発売日は映画とゲーム、おすすめ度は映画だけ） */
const sorts = computed(() => [
	{ value: 'updatedAt', label: navCopy.recentlyUpdated },
	{ value: 'title', label: navCopy.title },
	...(props.kind === 'book' ? [{ value: 'finishedAt', label: navCopy.dateFinished }] : props.kind === 'movie' ? [{ value: 'releaseDate', label: navCopy.releaseDate }, { value: 'recommendationRating', label: navCopy.recommendation }] : props.kind === 'game' ? [{ value: 'releaseDate', label: navCopy.releaseDate }] : []),
	{ value: 'status', label: navCopy.status },
]);

/** 選んだ値は今の Hatady の選択肢の値そのまま（選択欄の値は文字なので、ここで型をそろえる） */
function setFilter(key: keyof HatadyMediaAdvancedFilters, value: string | number | boolean | null): void {
	emit('update:filters', { ...props.filters, [key]: value } as HatadyMediaAdvancedFilters);
}
</script>

<style module src="./hatady-look-nav.module.css"></style>
