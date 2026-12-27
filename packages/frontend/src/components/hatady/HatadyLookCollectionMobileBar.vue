<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-27 段階8g): スマホのコレクションの上の段（キャンバス HatadyMobile の isCollection）。
作品の種類（すべて・本・映画・ゲーム・作業）と＋。種類を選ぶと状態のチップ（すべて＋状態、件数つき）が出る（すべてのときは出さない）。
旗鯖fork: その下に、左＝コレクションの範囲（選んだものだけ名前）、右＝状態（すべてのときだけ。種類ごとに並ぶ）・絞り込みと並び順（検索も入る）。
押すと下に開く（片方ずつ。開いている間は × になる）。値と動きは PC と同じくページが持つ（HatadyLookCollectionNav と同じ出入り）。
-->
<template>
<div :class="$style.root">
	<div :class="$style.kindRow">
		<div role="radiogroup" :aria-label="cBarCopy.titleType" :class="$style.kinds">
			<button v-for="item in kinds" :key="item.value" type="button" role="radio" class="hfl-press" :class="$style.kind" :aria-checked="item.value === kind" @click="open = null; emit('update:kind', item.value)">{{ item.label }}</button>
		</div>
		<button type="button" class="hfl-press" :class="$style.add" :aria-label="addLabel" :title="addLabel" @click="emit('add', $event)"><HatadyIcon name="plus" :size="20" :stroke="2.2"/></button>
	</div>
	<div :class="$style.row" data-cl-row>
		<div role="radiogroup" :aria-label="navCopy.collectionScope" :class="$style.scopes">
			<button v-for="option in scopes" :key="option.value" type="button" role="radio" class="hfl-press" :class="$style.scope" :aria-checked="option.value === scope" :aria-label="option.label" :title="option.label" @click="emit('update:scope', option.value)"><HatadyIcon :name="option.icon" :size="20" :stroke="1.9"/><HataTabLabel :on="option.value === scope" :gap="5">{{ option.label }}</HataTabLabel></button>
		</div>
		<button v-if="kind === 'all'" type="button" class="hfl-press" :class="$style.filter" :data-on="open === 'status'" :aria-label="navCopy.status" :title="navCopy.status" :aria-expanded="open === 'status'" @click="toggle('status')"><HatadyIcon :name="open === 'status' ? 'close' : 'progress'" :size="20" :stroke="1.9"/></button>
		<button type="button" class="hfl-press" :class="$style.filter" :data-on="open === 'filter' || filtering" :aria-label="navCopy.filterSort" :title="navCopy.filterSort" :aria-expanded="open === 'filter'" @click="toggle('filter')"><HatadyIcon :name="open === 'filter' ? 'close' : 'adjust'" :size="20" :stroke="1.9"/></button>
	</div>
	<section v-if="open === 'status'" :aria-label="navCopy.status" class="hfl-drop" :class="$style.drop">
		<HatadyLookCollectionStatus :kind="kind" :status="status" @pick="(pickedKind, pickedStatus) => { open = null; emit('pickStatus', pickedKind, pickedStatus); }"/>
	</section>
	<section v-if="open === 'filter'" :aria-label="navCopy.filterSort" class="hfl-drop" :class="$style.drop">
		<HatadyLookCollectionFilter
			:kind="kind" :favorites="favorites" :recommended="recommended" :sort="sort" :asc="asc" :query="query" :filters="filters" :sessionKinds="sessionKinds"
			@update:favorites="emit('update:favorites', $event)" @update:recommended="emit('update:recommended', $event)" @update:sort="emit('update:sort', $event)" @update:asc="emit('update:asc', $event)" @update:query="emit('update:query', $event)" @update:filters="emit('update:filters', $event)" @applyFilters="open = null; emit('applyFilters')" @resetFilters="emit('resetFilters')"
		/>
	</section>
	<div v-if="statuses.length" role="radiogroup" :aria-label="cBarCopyX.statusOf({ kindLabel })" :class="$style.statuses" data-status-chips>
		<button type="button" role="radio" class="hfl-press" :class="$style.status" :aria-checked="!status" :aria-label="allCount == null ? cBarCopy.all : cBarCopyX.allWithCount({ allCount })" @click="emit('pickStatus', kind, '')">{{ cBarCopy.all }}<span v-if="allCount != null" :class="$style.count">{{ allCount }}</span></button>
		<button v-for="item in statuses" :key="item.value" type="button" role="radio" class="hfl-press" :class="$style.status" :aria-checked="item.value === status" :aria-label="item.n == null ? item.label : cBarCopyX.labelWithCount({ label: item.label, n: item.n })" @click="emit('pickStatus', kind, item.value)">{{ item.label }}<span v-if="item.n != null" :class="$style.count">{{ item.n }}</span></button>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HatadyLookCollectionFilter from '@/components/hatady/HatadyLookCollectionFilter.vue';
import HatadyLookCollectionStatus from '@/components/hatady/HatadyLookCollectionStatus.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import type { HatadyMediaAdvancedFilters } from '@/utility/hatady-media.js';
import { i18n } from '@/i18n.js';
const cBarCopy = i18n.ts._hata._hatady._collectionMobileBar;
const cBarCopyX = i18n.tsx._hata._hatady._collectionMobileBar;
const navCopy = i18n.ts._hata._hatady._collectionNav;

const props = defineProps<{
	kinds: readonly { value: string; label: string }[];
	kind: string;
	/** 選んでいる状態（'' はすべて） */
	status: string;
	/** 種類の状態と件数（すべてのときは空。件数がまだ分からないときは null） */
	statuses: readonly { value: string; label: string; n: number | null }[];
	/** 種類の作品の数（状態の「すべて」の件数） */
	allCount: number | null;
	addLabel: string;
	scope: string;
	scopeOptions: readonly { value: string; label: string }[];
	favorites: boolean;
	recommended: boolean;
	sort: string;
	asc: boolean;
	query: string;
	filters: HatadyMediaAdvancedFilters;
	sessionKinds: readonly { value: string; label: string }[];
}>();
const emit = defineEmits<{
	'update:kind': [value: string];
	'update:scope': [value: string];
	pickStatus: [kind: string, status: string];
	add: [source: MouseEvent];
	'update:favorites': [value: boolean];
	'update:recommended': [value: boolean];
	'update:sort': [value: string];
	'update:asc': [value: boolean];
	'update:query': [value: string];
	'update:filters': [value: HatadyMediaAdvancedFilters];
	applyFilters: [];
	resetFilters: [];
}>();

const open = ref<'status' | 'filter' | null>(null);
// 範囲の絵は PC のナビの2段目（HatadyLookCollectionNav）と同じ
const SCOPE_ICONS: Record<string, HatadyIconName> = { mine: 'profile', recent: 'users', following: 'userCheck', all: 'shield' };
const scopes = computed(() => props.scopeOptions.map(option => ({ ...option, icon: SCOPE_ICONS[option.value] ?? 'records' })));
/** 検索・絞り込みが効いている間は、閉じていてもボタンの色で知らせる */
const filtering = computed(() => props.favorites || props.recommended || !!props.query.trim() || Object.values(props.filters).some(value => value != null && value !== ''));
const kindLabel = computed(() => props.kinds.find(item => item.value === props.kind)?.label ?? '');

function toggle(which: 'status' | 'filter'): void {
	open.value = open.value === which ? null : which;
}
</script>

<style module>
.root { flex: none; display: flex; flex-direction: column; gap: 12px; }
.kindRow { display: flex; align-items: center; gap: 8px; }
.kinds { flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }
.kind { min-width: 0; height: 38px; padding: 0 2px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; transition: background-color .3s, color .3s; }
.kind[aria-checked='true'] { background: var(--hl-accent); color: var(--hl-on-accent); font-weight: 700; }
.add { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); cursor: pointer; }
/* 範囲・状態・絞り込みの段（記録のタブの上の段 HatadyLookTimelineMobileBar と同じ形） */
.row { display: flex; align-items: center; gap: 6px; }
.filter { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; box-sizing: border-box; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-sub); cursor: pointer; transition: background-color .3s, color .3s, border-color .3s; }
.filter[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }
.scopes { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }
.scope { flex: 0 0 44px; display: flex; align-items: center; justify-content: center; min-width: 44px; height: 44px; padding: 0; box-sizing: border-box; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: flex-grow .46s cubic-bezier(.3, .7, .2, 1) .1s, background-color .4s cubic-bezier(.2, .75, .2, 1), color .4s, padding .45s cubic-bezier(.2, .75, .2, 1); }
.scope[aria-checked='true'] { flex: 1 1 0; padding: 0 12px 0 9px; background: var(--hl-accent); color: var(--hl-on-accent); transition-delay: 0s; }
.drop { display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--hl-line2); border-radius: 18px; background: var(--hl-panel); }
/* 16px より小さいと、iOS で欄を押したときに画面が拡大する */
.drop :is(input, select) { font-size: 16px; }
.statuses { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.statuses::-webkit-scrollbar { display: none; }
.status { flex: none; display: flex; align-items: center; gap: 5px; height: 36px; padding: 0 12px; box-sizing: border-box; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-sub); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
.status[aria-checked='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }
.count { font-family: Righteous, sans-serif; font-size: 12px; font-weight: 400; opacity: .8; }
:is(.kind, .add, .status, .scope, .filter):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
:global([data-motion='false']) :is(.kind, .scope, .filter) { transition: none; }
@media (prefers-reduced-motion: reduce) { .kind, .scope, .filter { transition: none; } }
</style>
