<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="stageEl" :class="$style.stage">
	<div :class="$style.inner">
		<HubHero :icon="category.icon" :label="category.label" :page="page" :from="from"/>
		<nav v-if="pages.length > 1" ref="pagesEl" :class="$style.pages" :aria-label="category.label" data-hub-pages :data-more-before="more.before ? '' : undefined" :data-more-after="more.after ? '' : undefined" @scroll.passive="measureMore">
			<div ref="trackEl" :class="$style.track">
				<span :class="$style.knob" :style="knob"></span>
				<button
					v-for="(item, i) in pages"
					:key="item.path"
					type="button"
					class="_button"
					:class="[$style.page, item.origin != null && pages[i - 1]?.origin == null && $style.apart]"
					:aria-current="item === page ? 'page' : undefined"
					@click="emit('go', hubPath(category.id, item.path.split('/')[1]))"
				>
					<HataAppLogo v-if="item.app === 'hataskey'" app="hataskey" :size="22" :class="$style.logo"/><i v-else :class="item.icon" aria-hidden="true"></i><span><HubAppName v-if="item.app != null" :app="item.app"/><template v-else>{{ item.label }}</template></span>
				</button>
			</div>
		</nav>
	</div>
</div>
<div :key="`${page.path}?${panel?.key ?? ''}`" :class="$style.body" :style="{ '--st-stage': `${stageHeight}px` }" :data-from="from">
	<HubPanel v-if="panel != null" :def="panel" :theme="theme" @close="emit('closePanel')"/>
	<template v-else>
		<div v-if="hasUis" :class="$style.uis">
			<SetUiCards :label="i18n.ts._hata._settingsHub._ui.target" mode="tab" :controls="panelId" :options="uiTabs" :selected="[viewedUi]" :art="UiArt" @select="ui => emit('viewUi', ui)"/>
		</div>
		<HubTabs v-if="page.tabs != null" :tabs="page.tabs" :label="page.label" :selected="viewedTab" :controls="panelId" @select="selectTab"/>
		<!-- 「設定する UI」とページの中の切り替えを替えたら、操作の途中の状態を持ち越さないように作り直す -->
		<div :id="panelTab != null ? panelId : undefined" :key="`${viewedUi}:${viewedTab}`" :class="[$style.groups, tabFrom != null && $style.switched]" :data-from="tabFrom" :role="panelTab != null ? 'tabpanel' : undefined" :aria-labelledby="panelTab != null ? `${panelId}-tab-${panelTab}` : undefined">
			<template v-for="(group, i) in groupsFor(page, viewedUi, viewedTab)" :key="i">
				<section v-if="hasShownRows(group.rows, group.ui != null)" :class="$style.group" data-hub-group>
					<h2 v-if="group.title" :class="$style.groupTitle">{{ group.title }}</h2>
					<SetRows :rows="group.rows" :anyUi="group.ui != null"/>
				</section>
			</template>
		</div>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue';
import HubHero from './HubHero.vue';
import HubPanel from './HubPanel.vue';
import HubTabs from './HubTabs.vue';
import UiArt from './UiArt.vue';
import { hubPath } from './hub-route.js';
import type { SettingCategory, SettingPage } from '@/settings/catalog.js';
import type { SettingDef, UiId } from '@/settings/types.js';
import type { HataLookInput } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 組み込みの id のほか、当てているテーマの配色も受け取る
import SetRows from '@/components/settings-hub/SetRows.vue';
import SetUiCards from '@/components/settings-hub/SetUiCards.vue';
import HubAppName from '@/components/settings-hub/HubAppName.vue';
import HataAppLogo from '@/components/HataAppLogo.vue';
import { i18n } from '@/i18n.js';
import { allUis, currentUiId, groupsFor, hasShownRows, isPageShown, isUiAvailable, uiName } from '@/settings/catalog.js';
import { loadUiC } from '@/settings/v-store.js';

const props = defineProps<{
	category: SettingCategory;
	page: SettingPage;
	/** ページの中身の代わりに開く項目 */
	panel: SettingDef | null;
	theme: HataLookInput;
	/** 「設定する UI」で選んでいる UI */
	viewedUi: UiId;
	/** ページの中の切り替え（SettingPage の tabs）で選んでいる物 */
	viewedTab?: string;
	/** 中身が現れる向き。となりのページへ移ったときは、その側から */
	from: 'next' | 'prev' | 'below';
}>();

const emit = defineEmits<{
	go: [path: string];
	closePanel: [];
	viewUi: [ui: UiId];
	viewTab: [tab: string];
}>();

const pages = computed(() => props.category.pages.filter(isPageShown));
/** UI ごとの項目があるページか */
const hasUis = computed(() => props.page.groups.some(group => group.ui != null));
/** 「設定する UI」かページの中の切り替えで替わる中身の id */
const panelId = useId();
/** その中身を出しているタブ。どちらも無いページでは null */
const panelTab = computed(() => hasUis.value ? props.viewedUi : props.page.tabs != null ? props.viewedTab : null);
/** ページの中の切り替えを押したとき、中身が現れる向き。押すまでは、ページの動きに任せる */
const tabFrom = ref<'next' | 'prev'>();

function selectTab(tab: string): void {
	const values = props.page.tabs!.map(({ value }) => value);
	if (tab === props.viewedTab) return;
	tabFrom.value = values.indexOf(tab) > values.indexOf(props.viewedTab!) ? 'next' : 'prev';
	emit('viewTab', tab);
}

const uiTabs = computed(() => allUis.map(value => ({
	value,
	label: uiName(value),
	badge: value === currentUiId() ? i18n.ts.inUse : undefined,
	lock: isUiAvailable(value) ? null : i18n.ts.unavailable,
})));
const stageEl = useTemplateRef('stageEl');
const pagesEl = useTemplateRef('pagesEl');
const trackEl = useTemplateRef('trackEl');
/** 本文の上に残る見出しとタブの高さ */
const stageHeight = ref(0);
const knob = ref<{ width: string; translate: string }>();

/** 選んでいるページの下の色を、そのタブの場所に合わせる */
function placeKnob(): void {
	const tab = trackEl.value?.querySelector<HTMLElement>('[aria-current]');
	if (tab != null) knob.value = { width: `${tab.offsetWidth}px`, translate: `${tab.offsetLeft}px` };
}

/** 選んでいるタブを、横に流れる列の中央に出す */
function showTab(behavior: ScrollBehavior): void {
	const list = pagesEl.value;
	const tab = list?.querySelector<HTMLElement>('[aria-current]');
	if (list != null && tab != null) list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior });
}

/** タブの列に、表示しきれていない続きがある側 */
const more = ref({ before: false, after: false });

function measureMore(): void {
	const list = pagesEl.value;
	if (list == null) return;
	// 拡大していると、端まで送っても 1px に満たない端数が残る
	more.value = { before: list.scrollLeft >= 1, after: list.scrollWidth - list.clientWidth - list.scrollLeft >= 1 };
}

// 字の幅は、フォントが届くと変わる
const observer = new ResizeObserver(measure);

function measure(): void {
	placeKnob();
	measureMore();
	stageHeight.value = stageEl.value?.offsetHeight ?? 0;
}

onMounted(() => {
	if (trackEl.value != null) observer.observe(trackEl.value);
	if (stageEl.value != null) observer.observe(stageEl.value);
	// 開いてすぐ項目を示すとき（index.vue の arrive）は、observer が呼ばれるより先に高さが要る
	measure();
	showTab('instant');
});
onBeforeUnmount(() => observer.disconnect());
watch(() => props.page, page => { void page.onShown?.(props.viewedUi); }, { immediate: true });
// 「設定する UI」を替えたときは、ページの問い合わせはやり直さず、サーバーにある UI C の値だけを読む
watch(() => props.viewedUi, viewed => {
	if (viewed === 'c' && props.page.groups.some(group => group.ui === 'c')) void loadUiC();
});
watch(() => props.page, () => {
	tabFrom.value = undefined;
	placeKnob();
	showTab('smooth');
}, { flush: 'post' });
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.stage {
	position: sticky;
	z-index: 6;
	top: 0;
	overflow: clip;

	// 下を通る中身を隠す地。枠と同じ大きさの地を、枠と同じ場所に置いて切り抜くので、模様のあるテーマでも継ぎ目が出ない
	&::before {
		content: '';
		position: absolute;
		top: 0;
		left: -#{hub.$side};
		width: 100cqw;
		height: var(--st-height);
		background: var(--hl-bg-image), var(--bambu-toolbar, var(--hl-bg));
		-webkit-backdrop-filter: var(--bambu-blur, none);
		backdrop-filter: var(--bambu-blur, none);
	}
}

.inner {
	@include hub.column;

	position: relative;
}

// フェードの幅。長さとして登録すると、出るときと消えるときも滑らかに変わる
@property --st-fade-before {
	syntax: '<length>';
	inherits: false;
	initial-value: 0px;
}

@property --st-fade-after {
	syntax: '<length>';
	inherits: false;
	initial-value: 0px;
}

.pages {
	overflow-x: auto;
	scrollbar-width: none;
	transition: --st-fade-before .2s, --st-fade-after .2s;

	// 続きがある側の端を薄くする。地に模様のあるテーマがあるので、色は重ねずに列を切り抜く
	&:is([data-more-before], [data-more-after]) {
		mask-image: linear-gradient(to right, transparent, #000 var(--st-fade-before), #000 calc(100% - var(--st-fade-after)), transparent);
	}

	&[data-more-before] {
		--st-fade-before: 56px;
	}

	&[data-more-after] {
		--st-fade-after: 56px;
	}
}

.track {
	position: relative;
	display: flex;
	gap: 2px;
	width: max-content;
	padding: 10px 0;
}

.knob {
	position: absolute;
	top: 10px;
	left: 0;
	height: 42px;
	border-radius: 21px;
	background: var(--st-color);
	transition: translate .4s hub.$ease, width .4s hub.$ease, background .45s;
}

.page {
	@include hub.control;

	position: relative;
	flex: none;
	display: flex;
	align-items: center;
	gap: 7px;
	height: 42px;
	padding: 0 13px;
	border-radius: 21px;
	color: var(--hl-sub);
	font-size: 13px;
	font-weight: 700;
	transition: color .25s;

	&:focus-visible {
		outline-offset: -4px;
	}

	&:hover {
		color: var(--hl-text);
	}

	&[aria-current] {
		color: var(--hl-on-accent);

		&:focus-visible {
			outline-color: currentColor;
		}
	}

	> i {
		font-size: 18px;
	}

	> .logo {
		margin-left: -2px;
	}
}

// 独自機能のページの前に、仕切りを置く
.apart {
	margin-left: 19px;

	&::before {
		content: '';
		position: absolute;
		top: 11px;
		bottom: 11px;
		left: -11px;
		width: 1px;
		background: var(--hl-line2);
	}
}

.body {
	@include hub.column;
	@include hub.enter;
	@include hub.clear;

	--st-above: var(--st-stage);

	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 26px;
	padding-top: 6px;
	padding-bottom: calc(#{hub.$page-end} + var(--st-tray)); // 末尾の項目を、「反映」の帯の上まで流せるようにする

	&[data-from='next'] {
		--st-from: 40px 0;
	}

	&[data-from='prev'] {
		--st-from: -40px 0;
	}
}

.groups {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: inherit;
}

.switched {
	@include hub.enter;

	&[data-from='next'] {
		--st-from: 40px 0;
	}

	&[data-from='prev'] {
		--st-from: -40px 0;
	}
}

.uis {
	@include hub.card;

	padding: 14px;
}

.group {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 10px;
}

.groupTitle {
	margin: 0;
	padding: 0 4px;
	font-size: 15px;
	font-weight: 700;
	line-height: 1.5;
	text-wrap: balance;
}

@include hub.narrow {
	.stage::before {
		left: -#{hub.$rail};
	}
}

@include hub.phone {
	.stage::before {
		top: -#{hub.$bar};
		left: 0;
	}

	.pages {
		margin-inline: -14px;
	}

	.track {
		padding: 8px 14px;
	}

	.knob {
		top: 8px;
	}

	.body {
		gap: 22px;
	}
}

// 低い器では、上に残さず一緒に流す
@container (height <= 640px) {
	.stage {
		position: relative;

		&::before {
			display: none;
		}
	}

	.body {
		--st-above: 0px;
	}
}
</style>
