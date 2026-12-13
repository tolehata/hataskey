<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: CTL を開いている間の、上部ナビバーの 2 段目（設計書 6.2）。
左はホームとピン留めしたリストのタブ（入りきらないときは左だけ横にスクロールし、続きのある側の端を薄くする）。
右はスクロールの外に置いた絵だけのボタンのカプセル（探す・絵文字パック・リストを編集・送信履歴。デッキの狭い列は narrow で絵文字パックと送信履歴だけ）。開いたボタンは × に変わる。
板そのものは親（simple.vue）が開く。ここは選ぶ・開く知らせを出すだけ。
-->

<template>
<div :class="$style.root" :data-more-left="moreLeft" :data-more-right="moreRight">
	<div ref="scroller" :class="$style.lists" role="tablist" :aria-label="rowCopy.lists" @scroll.passive="markEdges" @keydown="moveFocus">
		<button
			v-for="tab in tabs" :key="tab.key" type="button" role="tab" class="_button" :class="$style.tab"
			:aria-selected="tab.selected" :data-temporary="tab.temporary || undefined"
			:aria-label="tab.iconOnly ? tab.name : undefined" :title="tab.iconOnly ? tab.name : tab.community ? rowCopy.temporaryCommunity : tab.temporary ? rowCopy.temporary : undefined"
			@click="emit('select', tab.uri)"
		>
			<img v-if="tab.iconUrl" :class="$style.tabImage" :src="tab.iconUrl" alt="" aria-hidden="true" decoding="async" referrerpolicy="no-referrer">
			<i v-else :class="tab.icon" aria-hidden="true"></i>
			<span v-if="!tab.iconOnly" :class="$style.tabName">{{ tab.name }}</span>
			<span v-if="tab.fresh" :class="$style.fresh" role="img" :aria-label="rowCopy.fresh" data-concrnt-fresh></span>
		</button>
	</div>
	<span :class="$style.tools" data-concrnt-panel-opener>
		<template v-for="(tool, index) in tools" :key="tool.panel">
			<span v-if="index" :class="$style.toolDivider" aria-hidden="true"></span>
			<button
				type="button" class="_button" :class="$style.tool" :data-panel="tool.panel"
				:aria-label="tool.label" :title="tool.label" :aria-expanded="openPanel === tool.panel"
				@click="emit('toggle', tool.panel)"
			>
				<i :class="['ti', openPanel === tool.panel ? 'ti-x' : tool.icon]" aria-hidden="true"></i>
				<span v-if="tool.badge" :class="$style.badge" aria-hidden="true" data-concrnt-badge>{{ tool.badge }}</span>
			</button>
		</template>
	</span>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { ConcrntCtlPanel, ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';
import { concrntVisiblePins } from '@/utility/concrnt/composer.js';
import { safeConcrntMediaUrl } from '@/utility/concrnt/content.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';
const rowCopy = i18n.ts._hata._concrnt._ctlRow;
const rowCopyX = i18n.tsx._hata._concrnt._ctlRow;

const props = defineProps<{
	lists: ConcrntList[];
	pins: ConcrntPinnedList[];
	/** 開いているリスト。null はホーム。 */
	selected: string | null;
	/** 開いていないリストのうち、新着のあるもの（socket で聞いている間だけ）。 */
	fresh: string[];
	/** 確かめられていない送信の数。 */
	pendingCount: number;
	openPanel: ConcrntCtlPanel | null;
	/** デッキの狭い列：右のカプセルを絵文字パックと送信履歴だけにする（探す・リストを編集は出さない）。 */
	narrow?: boolean;
	/** 旗鯖fork: 探すから開いたコミュニティ（設計書 6.10）。開いている間だけ末尾に仮のタブを出し、選んだものとする。 */
	community?: { uri: string; name: string; iconUrl?: string } | null;
}>();

const emit = defineEmits<{
	select: [uri: string | null];
	toggle: [panel: ConcrntCtlPanel];
}>();

type Tab = { key: string; uri: string | null; name: string; icon: string; iconUrl?: string; iconOnly: boolean; selected: boolean; fresh: boolean; temporary: boolean; community?: boolean };

function iconOf(list: ConcrntList): string | undefined {
	const url = list.iconUrl ? safeConcrntMediaUrl(list.iconUrl) : null;
	return url ? getProxiedImageUrl(url, 'emoji') : undefined;
}

const tabs = computed<Tab[]>(() => {
	// 探すを開いている間は、どのタブも選ばない。コミュニティを開いている間は、リストのタブを選ばない。
	const current = props.openPanel === 'explore' || props.community ? undefined : props.selected;
	const listTab = (list: ConcrntList, pin: ConcrntPinnedList | null): Tab => {
		const iconUrl = iconOf(list);
		return {
			key: list.uri, uri: list.uri, name: list.name, icon: 'ti ti-list', iconUrl,
			// アイコンだけのタブは、アイコンがあるときだけ。
			iconOnly: pin?.isIconTab === true && iconUrl != null,
			selected: current === list.uri,
			fresh: props.fresh.includes(list.uri) && props.selected !== list.uri,
			temporary: pin == null,
		};
	};
	const result: Tab[] = [{ key: 'home', uri: null, name: rowCopy.home, icon: 'ti ti-home', iconOnly: false, selected: current === null, fresh: false, temporary: false }];
	const byUri = new Map(props.lists.map(list => [list.uri, list]));
	const visible = concrntVisiblePins(props.pins, props.lists);
	for (const pin of visible) result.push(listTab(byUri.get(pin.uri)!, pin));
	// ピン留めしていないリストは、開いている間だけ末尾に仮のタブを出す。
	const selectedList = props.selected && !props.community ? byUri.get(props.selected) : undefined;
	if (selectedList && !visible.some(pin => pin.uri === selectedList.uri)) result.push(listTab(selectedList, null));
	// 探すから開いたコミュニティも、開いている間だけ末尾に仮のタブ（絵はメディアプロキシを通す）。
	if (props.community) {
		const safe = props.community.iconUrl ? safeConcrntMediaUrl(props.community.iconUrl) : null;
		result.push({
			key: `community:${props.community.uri}`, uri: props.community.uri, name: props.community.name, icon: 'ti ti-users-group',
			iconUrl: safe ? getProxiedImageUrl(safe, 'emoji') : undefined, iconOnly: false,
			selected: props.openPanel !== 'explore', fresh: false, temporary: true, community: true,
		});
	}
	return result;
});

const numberFormatter = new Intl.NumberFormat(versatileLang);
const allTools = computed(() => [
	{ panel: 'explore' as const, icon: 'ti-search', label: rowCopy.explore, badge: '' },
	{ panel: 'emoji' as const, icon: 'ti-mood-smile', label: rowCopy.emojiPacks, badge: '' },
	{ panel: 'lists' as const, icon: 'ti-adjustments-horizontal', label: rowCopy.editLists, badge: '' },
	{
		panel: 'history' as const, icon: 'ti-history',
		label: props.pendingCount > 0 ? rowCopyX.historyPending({ n: numberFormatter.format(props.pendingCount) }) : i18n.ts._hata._concrnt._timeline.history,
		badge: props.pendingCount > 0 && props.openPanel !== 'history' ? numberFormatter.format(props.pendingCount) : '',
	},
]);
const tools = computed(() => props.narrow ? allTools.value.filter(tool => tool.panel === 'emoji' || tool.panel === 'history') : allTools.value);

// ===== 横のスクロールと端の薄め =====
const scroller = ref<HTMLElement | null>(null);
const moreLeft = ref(false);
const moreRight = ref(false);

function markEdges(): void {
	const el = scroller.value;
	if (!el) return;
	moreLeft.value = el.scrollLeft > 2;
	moreRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
}

/** 開いたタブ（仮のタブを含む）が見える所まで送る。 */
function revealSelected(): void {
	const el = scroller.value?.querySelector<HTMLElement>('[aria-selected="true"]');
	el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
	markEdges();
}

/** タブの並びの中は、左右の矢印・Home・End で選びを動かす（押すまで切り替えない）。 */
function moveFocus(event: KeyboardEvent): void {
	if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
	const items = [...(scroller.value?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
	const index = items.indexOf(window.document.activeElement as HTMLElement);
	if (index < 0) return;
	event.preventDefault();
	const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
	items[next]?.focus();
}

let observer: ResizeObserver | null = null;
onMounted(() => {
	if (typeof ResizeObserver !== 'undefined' && scroller.value) {
		observer = new ResizeObserver(markEdges);
		observer.observe(scroller.value);
	}
	revealSelected();
});
onBeforeUnmount(() => { observer?.disconnect(); });
watch(() => tabs.value.map(tab => `${tab.key}:${tab.selected}`).join('|'), () => { void nextTick(revealSelected); });
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	word-break: auto-phrase;
	line-break: strict;
}

.lists {
	display: flex;
	flex: 1;
	gap: 2px;
	min-width: 0;
	overflow-x: auto;
	scrollbar-width: none;

	&::-webkit-scrollbar { display: none; }
}

/* 続きのある側の端を薄くする。 */
.root[data-more-right='true'] .lists { mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); }
.root[data-more-left='true'] .lists { mask-image: linear-gradient(to right, transparent, #000 28px); }
.root[data-more-left='true'][data-more-right='true'] .lists { mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent); }

.tab {
	position: relative;
	display: inline-flex;
	flex: none;
	align-items: center;
	gap: 5px;
	height: 32px;
	padding: 0 12px;
	border-radius: 999px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 55%, transparent);
	font-size: 13px;
	font-weight: 600;
	white-space: nowrap;
	transition: background .15s ease, color .15s ease;

	> i { font-size: 15px; }

	&:hover { background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }

	&[aria-selected='true'] {
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
	}

	/* ピン留めしていないリスト・探すから開いたコミュニティ（開いている間だけ）は点線の枠。 */
	&[data-temporary] { outline: 1px dashed color-mix(in srgb, var(--MI_THEME-accent) 55%, transparent); outline-offset: -1px; }
}

.tabImage {
	width: 16px;
	height: 16px;
	object-fit: contain;
}

.tabName {
	max-width: 10em;
	overflow: hidden;
	text-overflow: ellipsis;
}

.fresh {
	position: absolute;
	top: 6px;
	right: 6px;
	width: 6px;
	height: 6px;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
}

.tools {
	display: inline-flex;
	flex: none;
	align-items: center;
	height: 32px;
	border-radius: 999px;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
}

.tool {
	position: relative;
	display: grid;
	place-items: center;
	width: 34px;
	height: 32px;
	border-radius: 999px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 60%, transparent);

	&:hover { color: var(--MI_THEME-fg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	&[aria-expanded='true'] { color: var(--MI_THEME-accent); }
}

.toolDivider {
	width: 1px;
	height: 16px;
	background: var(--MI_THEME-divider);
}

.badge {
	position: absolute;
	top: 1px;
	right: 1px;
	min-width: 14px;
	height: 14px;
	padding: 0 3px;
	box-sizing: border-box;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-size: 9px;
	font-weight: 700;
	line-height: 14px;
	text-align: center;
}
</style>
