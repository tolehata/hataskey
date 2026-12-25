<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8d): Hatady の PC のコレクションのタブの、ナビの2段目（キャンバス HatadyPC の isCollection の hd-ctx）。
左＝コレクションの範囲（メニュー）、まんなか＝作品の種類、右＝状態（種類ごとのチップ。すべてのときは選ぶと種類も切り替わる）・絞り込みと並び順。
状態の名前・並び順の項目・詳細な絞り込みは今の Hatady と同じ（値はページが持つ）。状態と絞り込みの中身は、スマホの上の段と共用する。
-->
<template>
<div :class="$style.ctx">
	<div :class="$style.side">
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'scope' || scope !== 'mine'" :aria-label="navCopyX.scopeWith({ label: scopeDef.label })" :title="navCopy.collectionScope" aria-haspopup="menu" :aria-expanded="pop.open.value === 'scope'" @click="pop.toggle('scope')"><HatadyIcon :name="scopeDef.icon" :size="20"/><span v-if="scope !== 'mine'" :class="$style.dot" aria-hidden="true"></span></button>
	</div>
	<div role="radiogroup" :aria-label="navCopy.titleType" :class="$style.group">
		<button v-for="item in KINDS" :key="item.id" type="button" role="radio" :class="$style.seg" :aria-checked="item.id === kind" :aria-label="item.label" :title="item.label" @click="pop.close(); emit('update:kind', item.id)"><HatadyIcon :name="item.icon" :size="19"/><HataTabLabel :on="item.id === kind" :gap="6">{{ item.label }}</HataTabLabel></button>
	</div>
	<div :class="[$style.side, $style.sideRight]">
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'status' || !!status" :aria-label="navCopyX.statusWith({ p: status ? `${kindDef.label} · ${statusName(kind, status)}` : navCopy.all })" :title="navCopy.status" aria-haspopup="dialog" :aria-expanded="pop.open.value === 'status'" @click="pop.toggle('status')"><HatadyIcon name="progress" :size="20"/><span v-if="status" :class="$style.dot" aria-hidden="true"></span></button>
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'filter' || favorites || recommended" :aria-label="navCopy.filterSort" :title="navCopy.filterSort" aria-haspopup="dialog" :aria-expanded="pop.open.value === 'filter'" @click="pop.toggle('filter')"><HatadyIcon name="adjust" :size="20"/><span v-if="favorites || recommended" :class="$style.dot" aria-hidden="true"></span></button>
	</div>
</div>
<Teleport v-if="popTarget" :to="popTarget">
	<div v-if="pop.open.value === 'scope'" data-hdl-pop role="menu" :aria-label="navCopy.collectionScope" :class="[$style.pop, $style.popLeft]" style="width: 220px">
		<button v-for="option in scopes" :key="option.value" type="button" role="menuitemradio" :class="$style.menuRow" :aria-checked="option.value === scope" @click="pop.close(); emit('update:scope', option.value)"><HatadyIcon :name="option.icon" :size="17"/>{{ option.label }}<svg :class="$style.check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg></button>
	</div>
	<section v-if="pop.open.value === 'status'" data-hdl-pop role="dialog" :aria-label="navCopy.status" :class="[$style.pop, $style.popRight]" style="width: 320px; padding: 14px; gap: 10px">
		<HatadyLookCollectionStatus :kind="kind" :status="status" @pick="(pickedKind, pickedStatus) => { pop.close(); emit('pickStatus', pickedKind, pickedStatus); }"/>
	</section>
	<section v-if="pop.open.value === 'filter'" data-hdl-pop role="dialog" :aria-label="navCopy.filterSort" :class="[$style.pop, $style.popRight]" style="width: 380px; padding: 14px; gap: 10px">
		<HatadyLookCollectionFilter
			:kind="kind" :favorites="favorites" :recommended="recommended" :sort="sort" :asc="asc" :query="query" :filters="filters" :sessionKinds="sessionKinds"
			@update:favorites="emit('update:favorites', $event)" @update:recommended="emit('update:recommended', $event)" @update:sort="emit('update:sort', $event)" @update:asc="emit('update:asc', $event)" @update:query="emit('update:query', $event)" @update:filters="emit('update:filters', $event)" @applyFilters="pop.close(); emit('applyFilters')" @resetFilters="emit('resetFilters')"
		/>
	</section>
</Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HatadyLookCollectionFilter from '@/components/hatady/HatadyLookCollectionFilter.vue';
import HatadyLookCollectionStatus from '@/components/hatady/HatadyLookCollectionStatus.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import type { HatadyMediaAdvancedFilters } from '@/utility/hatady-media.js';
import { HATADY_LOOK_COLLECTION_KINDS as KINDS, hatadyLookStatusName } from '@/utility/hatady-look.js';
import { useHatadyLookPop } from '@/utility/hatady-look-pop.js';
import { i18n } from '@/i18n.js';
const navCopy = i18n.ts._hata._hatady._collectionNav;
const navCopyX = i18n.tsx._hata._hatady._collectionNav;

const props = defineProps<{
	scope: string;
	scopeOptions: readonly { value: string; label: string }[];
	kind: string;
	status: string;
	favorites: boolean;
	recommended: boolean;
	sort: string;
	asc: boolean;
	query: string;
	filters: HatadyMediaAdvancedFilters;
	sessionKinds: readonly { value: string; label: string }[];
	popTarget: HTMLElement | null;
}>();
const emit = defineEmits<{
	'update:scope': [value: string];
	'update:kind': [value: string];
	pickStatus: [kind: string, status: string];
	'update:favorites': [value: boolean];
	'update:recommended': [value: boolean];
	'update:sort': [value: string];
	'update:asc': [value: boolean];
	'update:query': [value: string];
	'update:filters': [value: HatadyMediaAdvancedFilters];
	applyFilters: [];
	resetFilters: [];
}>();

const pop = useHatadyLookPop<'scope' | 'status' | 'filter'>();
const SCOPE_ICONS: Record<string, HatadyIconName> = { mine: 'profile', recent: 'users', following: 'userCheck', all: 'shield' };
const scopes = computed(() => props.scopeOptions.map(option => ({ ...option, icon: SCOPE_ICONS[option.value] ?? 'records' })));
const scopeDef = computed(() => scopes.value.find(option => option.value === props.scope) ?? scopes.value[0]);
const kindDef = computed(() => KINDS.find(item => item.id === props.kind) ?? KINDS[0]);
const statusName = hatadyLookStatusName;
</script>

<style module src="./hatady-look-nav.module.css"></style>
