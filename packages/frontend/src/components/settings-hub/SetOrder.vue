<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 並べ替え。出している物を上に並べ、外した物は下の段に置く -->
<template>
<SetRowTools ref="toolsEl" :def="def" :class="$style.root">
	<h3 :class="$style.heading">
		<i :class="icon" aria-hidden="true"></i>{{ label ?? def.label }}
		<span v-if="max != null" :class="[$style.count, full && $style.full]">{{ shown.length }}/{{ max }}</span>
	</h3>
	<Sortable
		:key="round"
		tag="ul"
		:modelValue="shown"
		itemKey="id"
		handle="[data-set-grip]"
		:ghostClass="$style.ghost"
		:animation="150"
		:disabled="disabled"
		:class="$style.list"
		:style="{ '--c': columns }"
		:aria-label="def.label"
		@end="onDropped"
	>
		<template #item="{ element, index }: { element: OrderItem, index: number }">
			<li :class="$style.card" :data-order-id="element.id">
				<button
					type="button"
					class="_button"
					:class="$style.grip"
					:aria-label="i18n.tsx._hata._settingsHub._order.grip({ name: element.label, n: String(index + 1) })"
					aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
					:title="i18n.ts.rearrange"
					:disabled="disabled"
					data-set-grip
					@keydown="onKeydown($event, index)"
				><i class="ti ti-grip-horizontal" aria-hidden="true"></i></button>
				<i :class="[$style.icon, element.icon]" aria-hidden="true"></i>
				<span :class="$style.name" aria-hidden="true">{{ element.label }}</span>
				<button
					v-if="shown.length > 1 && !fixed?.includes(element.id)"
					type="button"
					class="_button"
					:class="$style.hide"
					:aria-label="i18n.tsx._hata._settingsHub._order.hide({ name: element.label })"
					:title="i18n.tsx._hata._settingsHub._order.hide({ name: element.label })"
					:disabled="disabled"
					@click="hide(element.id, index)"
				><i class="ti ti-x" aria-hidden="true"></i></button>
			</li>
		</template>
	</Sortable>
	<div v-if="rest.length > 0" :class="$style.rest">
		<button
			v-for="item in rest"
			:key="item.id"
			type="button"
			class="_button"
			:class="$style.add"
			:aria-label="i18n.tsx._hata._settingsHub._order.add({ name: item.label })"
			:title="i18n.ts.add"
			:disabled="disabled || full"
			@click="add(item.id)"
		>
			<i :class="item.icon" aria-hidden="true"></i>{{ item.label }}<i class="ti ti-plus" aria-hidden="true"></i>
		</button>
	</div>
	<p role="status" :class="$style.status">{{ status }}</p>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, ref, useTemplateRef } from 'vue';
import Sortable from 'vuedraggable';
import SetRowTools from './SetRowTools.vue';
import type { OrderItem } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
	/** 出せる数 */
	max?: number;
	/** 外せない物の id */
	fixed?: readonly string[];
	/** 選べる物の全部 */
	items: () => OrderItem[];
}>();

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

const changer = inject(settingChangerKey)!;
const toolsEl = useTemplateRef('toolsEl');
/** 並びの DOM を作り直す合図 */
const round = ref(0);
/** 動かしたことの読み上げ */
const status = ref('');
/** 出している id。選択肢に無い物（今は使えない機能など）も含む */
const value = computed<string[]>(() => [...new Set<string>(changer.valueOf(props.def) ?? [])]);
const all = computed(() => props.items());
const shown = computed(() => value.value.flatMap(id => all.value.find(item => item.id === id) ?? []));
const rest = computed(() => all.value.filter(item => !value.value.includes(item.id)));
const full = computed(() => props.max != null && shown.value.length >= props.max);
const columns = computed(() => shown.value.length < 8 ? shown.value.length : 6);
const disabled = computed(() => props.def.enabled?.() === false);

function move(id: string, to: number): void {
	const ids = shown.value.map(item => item.id);
	const from = ids.indexOf(id);
	if (from < 0 || from === to || ids[to] == null) return;
	const { label } = shown.value[from];
	ids.splice(to, 0, ...ids.splice(from, 1));
	// 選択肢に無い id は、その場所に残す
	const known = new Set(ids);
	void changer.change(props.def, value.value.map(other => known.has(other) ? ids.shift()! : other));
	status.value = i18n.tsx._hata._settingsHub._order.moved({ name: label, n: String(to + 1) });
}

/** つかんでいる間に、ほかの画面で並びが変わることがある。change の番号はそのときの並びとずれるので、放した札の id と、見えていた場所で動かす */
function onDropped({ item, oldIndex, newIndex }: { item: HTMLElement; oldIndex: number; newIndex: number }): void {
	const id = item.dataset.orderId!;
	// vuedraggable は札の DOM をつかんだときの番号に戻すので、並びが変わっていると Vue の見ている順とずれる
	if (shown.value[oldIndex]?.id !== id) round.value++;
	move(id, Math.min(newIndex, shown.value.length - 1));
}

async function focusGrip(id: string | undefined): Promise<void> {
	await nextTick();
	if (id != null) (toolsEl.value?.$el as HTMLElement | undefined)?.querySelector<HTMLElement>(`[data-order-id="${CSS.escape(id)}"] [data-set-grip]`)?.focus();
}

function onKeydown(ev: KeyboardEvent, index: number): void {
	const step = STEPS[ev.key];
	if (step == null || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	ev.preventDefault();
	const { id } = shown.value[index];
	move(id, index + step);
	// 並べ直すと、フォーカスが外れることがある
	void focusGrip(id);
}

function hide(id: string, index: number): void {
	void changer.change(props.def, value.value.filter(other => other !== id));
	// 押したボタンは消えるので、次の物（無ければ前の物）へ移す
	void focusGrip(shown.value[Math.min(index, shown.value.length - 1)]?.id);
}

function add(id: string): void {
	const next = [...value.value, id];
	// 見えない id（今は使えない機能など）で上限を超えるときは、前の見えない物から外す。保存のときに上限で切られて、足した物が消えないように
	if (props.max != null) {
		const known = new Set(all.value.map(item => item.id));
		while (next.length > props.max) {
			const hidden = next.findIndex(other => !known.has(other));
			if (hidden < 0) break;
			next.splice(hidden, 1);
		}
	}
	void changer.change(props.def, next);
	void focusGrip(id);
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 12px 12px auto auto;
	padding: 14px;
}

.heading {
	@include hub.heading;
}

@include hub.hover {
	.heading {
		padding-right: 34px;
	}
}

.count {
	margin-left: auto;
	color: var(--hl-muted);
	font-size: 12px;
	font-variant-numeric: tabular-nums;
}

.full {
	color: color-mix(in oklab, var(--hl-accent) 70%, var(--hl-text));
}

.list {
	display: grid;
	grid-template-columns: repeat(var(--c), minmax(0, 1fr));
	gap: 8px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.card {
	position: relative;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	justify-items: center;
	align-content: start;
	gap: 5px;
	min-width: 0;
	padding-bottom: 10px;
	border-radius: 14px;
	background: var(--hl-panel2);
	font-size: 11.5px;
	line-height: 1.35;
	font-weight: 700;
	text-align: center;
}

.ghost {
	opacity: .45;
}

// 札のほかの所をなぞれば本文が流れるように、つかむのはここだけにする
.grip {
	@include hub.control;

	position: relative;
	display: grid;
	place-items: center;
	width: 100%;
	height: 32px;
	border-radius: 14px;
	color: var(--hl-muted);
	font-size: 17px;
	line-height: 1;
	cursor: grab;
	touch-action: none;

	&::after {
		content: '';
		position: absolute;
		inset: -4px 0 -8px;
	}

	&:active {
		cursor: grabbing;
	}

	// × の当たり（右の 38px）に重ねない
	.card:has(> .hide) > & {
		justify-self: start;
		width: calc(100% - 38px);
	}
}

.icon {
	color: var(--hl-accent);
	font-size: 23px;
	line-height: 1;
}

.name {
	max-width: 100%;
	// スマートフォンの幅の札（約 74px）に「コレクション」が 1 行で入るよう、左右の余白は細くする
	padding-inline: 1px;
	box-sizing: border-box;
	// 語の途中では折らない（「コレクショ／ン」にしない）。枠に入らない長い語だけは、はみ出さずに折る
	word-break: auto-phrase;
	overflow-wrap: anywhere;
	text-wrap: balance;

	@supports not (word-break: auto-phrase) {
		word-break: keep-all;
	}
}

.hide {
	@include hub.control;

	position: absolute;
	top: 2px;
	right: 2px;
	display: grid;
	place-items: center;
	width: 28px;
	height: 28px;
	border-radius: 50%;
	background: var(--hl-panel2);
	color: var(--hl-muted);
	font-size: 13px;
	line-height: 1;

	// 当たりを 44px にする。右は、札のすき間の半分まで
	&::after {
		content: '';
		position: absolute;
		inset: -4px -6px -12px -10px;
	}

	&:hover {
		background: var(--hl-line);
		color: var(--hl-text);
	}
}

.rest {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 12px;
}

.add {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 7px;
	min-height: 40px;
	padding: 4px 12px;
	border: 1.5px dashed var(--hl-line2);
	border-radius: 20px;
	color: var(--hl-sub);
	font-size: 12px;
	font-weight: 700;
	transition: opacity .2s;

	> i {
		font-size: 17px;

		&:last-child {
			color: var(--hl-accent);
			font-size: 14px;
		}
	}
}

.status {
	@include hub.unseen;

	margin: 0;
}

@include hub.phone {
	.list {
		grid-template-columns: repeat(min(var(--c), 4), minmax(0, 1fr));
	}
}
</style>
