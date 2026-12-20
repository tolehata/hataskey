<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- Hataskey UI V のページの輪。先頭（焚き火・書斎）は動かせない。決まりは UI V と同じ（logic/page-ring.js） -->
<template>
<div class="_gaps_m">
	<section v-for="{ floor, name, def: order } in floors" :key="floor" :class="$style.floor" :data-floor="floor">
		<h3 :class="$style.heading">{{ name }}<span :class="$style.count">{{ rings[floor].length }}/{{ RING_MAX }}</span></h3>
		<div :class="$style.anchor">
			<i :class="iconOf(rings[floor][0])" aria-hidden="true"></i>
			<span :class="$style.name">{{ labelOf(rings[floor][0]) }}</span>
			<span :class="$style.fixed"><i class="ti ti-pin" aria-hidden="true"></i>{{ i18n.ts._hata._uiV.ringEd.fixed }}</span>
		</div>
		<SetOrder :def="order" icon="ti ti-carousel-horizontal" :label="i18n.ts._hata._uiV.menu.pages" :items="() => itemsOf(floor)"/>
	</section>
	<div class="_buttonsCenter">
		<MkButton rounded :disabled="isSame(rings, initial())" data-ring-reset @click="changer.change(def, initial())"><i class="ti ti-refresh"></i> {{ i18n.ts.resetToDefaultValue }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import type { OrderItem } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';
import type { VRingFloor, VRings } from '@/settings/v-store.js';
import type { VFloor, VRingEntry } from '@/ui/virtual/world-types.js';
import MkButton from '@/components/MkButton.vue';
import SetOrder from '@/components/settings-hub/SetOrder.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { setting } from '@/settings/defs/define.js';
import { isSame } from '@/settings/same.js';
import { vRings } from '@/settings/v-store.js';
import { RING_MAX, ringAdd, ringAddable } from '@/ui/virtual/logic/page-ring.js';

/** ページの種類の絵。UI V の並べる画面（chrome/page-dots.ts）と同じ */
const ICONS: Readonly<Record<string, string>> = { fire: 'campfire', study: 'books', home: 'home', cal: 'calendar', todo: 'checkbox', mood: 'mood-smile', meal: 'tools-kitchen-2', flowers: 'plant-2', favorites: 'star', timeline: 'messages', hatady: 'book', hatafeed: 'message-circle', notifications: 'bell' };

const changer = inject(settingChangerKey)!;
const def = settingDefs.get('vRing')!;
const rings = computed<VRings>(() => changer.valueOf(def));
/** 2F は、入れるロールのときだけ出す */
const canEnterUpper = $i?.policies.canUseHatabonfireUpperFloor === true;
const { lounge, upper } = i18n.ts._hata._uiV.people.places;

const floors = [
	{ floor: 1 as const, name: lounge, def: orderDef(1, lounge) },
	...canEnterUpper ? [{ floor: 2 as const, name: upper, def: orderDef(2, upper) }] : [],
];

/** 見えていない階は、初期値に戻すときも変えない */
function initial(): VRings {
	const rest = vRings.initial();
	return canEnterUpper ? rest : { ...rest, 2: rings.value[2] };
}

/** 外しているページと、もう 1 枚出せるページ。出したときの形で返す */
function addable(ring: readonly VRingEntry[], floor: VFloor): VRingEntry[] {
	return ringAddable(ring as VRingEntry[], { floor }).map(({ kind }) => ringAdd(ring as VRingEntry[], kind, { floor }).at(-1) as VRingEntry);
}

/** 1 つの階の並べ替え。値は、先頭を除いた uid の並び */
function orderDef(floor: VRingFloor, name: string): SettingDef {
	const write = (ring: VRingEntry[]) => vRings.set({ ...vRings.get(), [floor]: ring });
	return setting<string[]>({
		key: `vRing${floor}`, page: def.page, label: `${def.label}: ${name}`, kind: 'order', resettable: false,
		store: {
			get: () => vRings.get()[floor].slice(1).map(entry => entry.uid),
			set: uids => {
				const [anchor, ...shown] = vRings.get()[floor];
				const known = new Map([...addable([anchor, ...shown], floor), ...shown].map(entry => [entry.uid, entry]));
				return write([anchor, ...uids.flatMap(uid => known.get(uid) ?? [])]);
			},
			reset: async () => {},
			initial: () => vRings.initial()[floor].slice(1).map(entry => entry.uid),
			snapshot: () => {
				// uid だけでは、お気に入りのカードなどが戻らない
				const before = vRings.get()[floor];
				return () => write(before);
			},
			showSaved: () => vRings.showSaved?.(),
			prefKeys: [],
		},
	});
}

function itemsOf(floor: VRingFloor): OrderItem[] {
	const [anchor, ...shown] = rings.value[floor];
	return [...shown, ...addable([anchor, ...shown], floor)].map(entry => ({ id: entry.uid, label: labelOf(entry), icon: iconOf(entry) }));
}

/** 名前の組み方も、UI V と同じ（chrome/page-names.ts） */
function labelOf({ uid, kind, tl }: VRingEntry): string {
	const name = (i18n.ts._hata._uiV.kinds as Record<string, string>)[kind] ?? kind;
	if (kind === 'timeline') return i18n.tsx._hata._uiV.pageName.timeline({ name, tl: (i18n.ts._timelines as unknown as Record<string, string | undefined>)[tl ?? 'local'] ?? '' });
	const n = /-(\d)$/.exec(uid)?.[1];
	return n == null ? name : i18n.tsx._hata._uiV.pageName.numbered({ name, n });
}

function iconOf({ kind }: VRingEntry): string {
	return `ti ti-${ICONS[kind] ?? 'file'}`;
}
</script>

<style lang="scss" module>
.floor {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 10px;
}

.heading {
	display: flex;
	align-items: baseline;
	gap: 8px;
	margin: 0;
	font-size: 15px;
	line-height: 1.5;
}

.count {
	color: var(--MI_THEME-fgMuted);
	font-size: 12px;
	font-weight: 600;
}

.anchor {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 46px;
	padding: 0 14px;
	border-radius: 14px;
	background: var(--MI_THEME-panel);

	> i {
		font-size: 20px;
	}
}

.name {
	flex: 1;
	min-width: 0;
	font-weight: 700;
	overflow-wrap: anywhere;
}

.fixed {
	display: flex;
	align-items: center;
	gap: 4px;
	color: var(--MI_THEME-fgMuted);
	font-size: 12px;
}
</style>
