<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 新しい設定画面の枠。子の道筋は描かず、URL だけを読む -->
<template>
<div ref="rootEl" :class="[$style.root, staged.size.value > 0 && $style.staged]" :style="rootStyle">
	<HubNav :current="category?.id ?? null" :showExit="!inWindow" :searchOpen="searchOpen" @go="go" @exit="exit" @search="toggleSearch"/>
	<!-- 重ねる物は、この 1 か所に 1 つだけ出す（検索と HATabo の板、「？」の説明） -->
	<HubSearchPanel v-if="searchOpen" @select="showSetting" @close="closeSearch"/>
	<HubHelp v-else-if="help != null" :key="help.def.key" :def="help.def" :anchor="help.anchor" @close="closeHelp"/>
	<div :class="$style.content" :style="{ '--st-hue': category?.hue }">
		<!-- 帯は、一覧を出さない幅で見える。ウィンドウの中のホームには出さない。ウィンドウの見出しが同じ役をするため -->
		<!-- 検索のボタンは、一覧の頭かこの帯のどちらかに、常に 1 つだけ見える。ただし、一覧を出さない幅のホームを除く。欄が本文の先頭に初めから出ていて、すぐ上の虫眼鏡は要らないため -->
		<div v-if="category != null || !inWindow" :class="$style.bar" data-hub-bar>
			<button type="button" class="_button" :class="$style.back" :inert="searchOpen || help != null" :aria-label="i18n.ts.goBack" :title="i18n.ts.goBack" @click="panel != null ? closePanel() : category != null ? go(HUB_HOME) : exit()">
				<i class="ti ti-arrow-left" aria-hidden="true"></i>
			</button>
			<span :class="$style.barTitle" aria-hidden="true">{{ panel?.label ?? category?.label ?? i18n.ts.settings }}</span>
			<HubSearchButton v-if="category != null" :expanded="searchOpen" @click="toggleSearch"/>
		</div>
		<!-- 板を開いている間は、後ろの物に触れない。知らせ（SetToast）は、切り替えのあとに使うので残す -->
		<main ref="mainEl" :class="[$style.main, reloadNeeded && $style.reloading]" :inert="searchOpen || help != null">
			<HubPage v-if="category != null && page != null" :key="category.id" :category="category" :page="page" :panel="panel" :theme="lookView.look()" :viewedUi="viewedUi" :viewedTab="viewedTab" :from="from" @go="go" @closePanel="closePanel" @viewUi="ui => { viewedUi = ui; }" @viewTab="tab => { viewedTab = tab; }"/>
			<HubHome v-else @go="go" @select="showSetting"/>
			<div role="status" :class="$style.reload">
				<div v-if="reloadNeeded" :class="$style.reloadPill">
					<button type="button" class="_button" :class="$style.reloadButton" @click="reload">
						<i class="ti ti-refresh" aria-hidden="true"></i>{{ i18n.ts._hata._settingsHub._frame.reload }}
					</button>
					<button type="button" class="_button" :class="[$style.reloadButton, $style.reloadSkip]" :aria-label="i18n.ts.skip" :title="i18n.ts.skip" @click="skipReload">
						<i class="ti ti-x" aria-hidden="true"></i>
					</button>
				</div>
			</div>
		</main>
		<!-- 帯も、検索の中で切り替えたあとに使うので、板を開いている間も触れる -->
		<HubTray @apply="changer.applyStaged()" @discard="staged.discard()" @blurred="focusHeading"/>
		<div :class="[$style.toast, reloadNeeded && $style.lifted]">
			<SetToast :notice="changer.notice.value" @acted="focusChanged" @dismiss="dismiss"/>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, provide, ref, shallowRef, useTemplateRef, watch } from 'vue';
import HubHelp from './HubHelp.vue';
import HubHome from './HubHome.vue';
import HubNav from './HubNav.vue';
import HubPage from './HubPage.vue';
import HubSearchButton from './HubSearchButton.vue';
import HubSearchPanel from './HubSearchPanel.vue';
import HubTray from './HubTray.vue';
import { alertFailure } from './failure-alert.js';
import { HUB_HOME, hubPageAt, hubPanelAt, hubPath, isHubPath, parseHubPath } from './hub-route.js';
import { hubScroll } from './hub-scroll.js';
import { hubProductVars } from './product-vars.js';
import { useHubFocus } from './use-hub-focus.js';
import { useHubKeys } from './use-hub-keys.js';
import { useHubPanel } from './use-hub-panel.js';
import { useStagedLeave } from './use-staged-leave.js';
import type { SettingPage } from '@/settings/catalog.js';
import type { SettingDef, UiId } from '@/settings/types.js';
import { openedHelpKey, openHelpKey } from '@/components/settings-hub/open-help.js';
import { closePanelKey, openPanelKey } from '@/components/settings-hub/open-panel.js';
import SetToast from '@/components/settings-hub/SetToast.vue';
import { DI } from '@/di.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { currentUiId, groupOf, isSettingShown, isUiAvailable, settingCategories, settingDefs, settingPlaces } from '@/settings/catalog.js';
import { createSettingChanger, settingChangerKey } from '@/settings/change.js';
import { recordRecent } from '@/settings/recent.js';
import { flushAccount } from '@/settings/server-stores.js';
import { settleBeforeReload } from '@/settings/settle-staged.js';
import { staged } from '@/settings/staged.js';
import { useChatSettingsTools } from '@/ui/chat/route-header.js';
import { activeUi } from '@/utility/active-ui.js';
import { hataLookOverrideKey, hataLookVars, hataLookView, isLightHataLook, useHataLook } from '@/utility/hata-look.js';
import { shouldSuggestReload } from '@/utility/reload-suggest.js';
import { unisonReload } from '@/utility/unison-reload.js';

// ウィンドウとデッキの列では、その中のルーターが渡される。mainRouter を直接使わない
const router = useRouter();
const inWindow = inject(DI.pageWindowClose, null) != null;
const rootEl = useTemplateRef('rootEl');
const mainEl = useTemplateRef('mainEl');
if (!inWindow) useChatSettingsTools(rootEl);

/** この画面が見えていない */
let away = false;
const changer = createSettingChanger({
	onFailed: notice => {
		if (away) alertFailure(notice);
	},
	onUsed: recordRecent,
});
provide(settingChangerKey, changer);

/** 待っている保存を、離れる前に送り出す */
function onLeave(): void {
	away = true;
	flushAccount();
}

onActivated(() => { away = false; });
onDeactivated(onLeave);
onBeforeUnmount(onLeave);

const look = useHataLook({ followClientTheme: true });
const lookView = hataLookView(look, inject(hataLookOverrideKey, null));
const rootStyle = computed(() => ({
	...hataLookVars(lookView.look()),
	'--st-error': hubProductVars(lookView.look())['--MI_THEME-error'], // Hata Look には、誤りと危険な操作の色が無い
	'--st-warn': hubProductVars(lookView.look())['--MI_THEME-warn'], // 注意書きと警告の印
	colorScheme: isLightHataLook(lookView.look()) ? 'light' : 'dark',
}));
onMounted(() => look.load());

// Misskey UI とそのデッキは、画面の上に同じ知らせを出す
const uiShowsReload = ['default', 'deck'].includes(activeUi ?? miLocalStorage.getItem('ui') ?? '');
const reloadNeeded = computed(() => shouldSuggestReload.value && !uiShowsReload);

function skipReload(): void {
	shouldSuggestReload.value = false;
	// 押したボタンは消えるので、先に移しておく
	focusHeading();
}

// #region 場所とスクロール
const place = ref(router.getCurrentFullPath());
const page = shallowRef(hubPageAt(place.value));
/** 移ったときに決める。開いている間に出せない項目になっても（連携を解除したときなど）、結果が読めるように閉じない */
const panel = shallowRef(hubPanelAt(place.value));
const category = computed(() => settingCategories.find(c => page.value != null && c.pages.includes(page.value)) ?? null);
const from = ref<'next' | 'prev' | 'below'>('below');
const scroll = hubScroll(router);
/** 「設定する UI」で選んでいる UI。ページを離れるまで覚える */
const viewedUi = ref<UiId>(currentUiId());
/** ページの中の切り替え（SettingPage の tabs）で選んでいる物。ページを離れるまで覚える */
const viewedTab = ref(page.value?.tabs?.[0].value);
/** 本文の位置を、見ていた中身ごとに分ける */
const viewKey = () => `${viewedUi.value}:${viewedTab.value ?? ''}`;

/** 項目が、ある UI や切り替えを選んでいる間だけ出る物なら、そちらに切り替える */
function viewOf(key: string | null | undefined): void {
	if (key == null) return;
	const ui = settingPlaces.get(key)?.ui;
	if (ui != null && isUiAvailable(ui)) viewedUi.value = ui;
	const tab = category.value == null || page.value == null ? undefined : groupOf(category.value, page.value, key)?.tab;
	if (tab != null) viewedTab.value = tab;
}

const { focusSetting, returnToSetting } = useHubFocus(mainEl, viewOf);
/** 移った先で示す項目の key。隠れている画面（KeepAlive）に届いたときは、現れるまで残る */
let target = parseHubPath(router.getCurrentFullPath()).focus;
// パネルを閉じたときも、開いた行のある UI と切り替えに戻る
viewOf(panel.value?.key ?? target);
/** 頼まれたときに、まだ出ていなかった項目。出す条件をサーバーに聞いている間（catalog.ts の onShown）は出ないので、出たら示す */
const late = shallowRef<SettingDef | null>(null);
/** 閉じたパネルの項目の key。同じページの、開いた行へ戻る */
let opener: string | null = null;

function directionOf(before: SettingPage | null, after: SettingPage | null, opening: boolean): typeof from.value {
	if (after === before) return opening ? 'next' : 'prev';
	const pages = settingCategories.find(c => before != null && after != null && c.pages.includes(before) && c.pages.includes(after))?.pages;
	return pages == null ? 'below' : pages.indexOf(after!) > pages.indexOf(before!) ? 'next' : 'prev';
}

// 描き直す前に呼ばれるので、移る前の位置がまだ読める。隠れている画面（KeepAlive）にも届くが、その本文の位置は 0 なので記録しない
router.useListener('change', ({ fullPath }) => {
	const shown = mainEl.value?.isConnected === true;
	if (shown) scroll.save(page.value, panel.value, viewKey(), mainEl.value!.scrollTop);
	if (!isHubPath(fullPath)) return;
	const before = { page: page.value, panel: panel.value };
	const after = { page: hubPageAt(fullPath), panel: hubPanelAt(fullPath) };
	from.value = directionOf(before.page, after.page, after.panel != null);
	place.value = fullPath;
	page.value = after.page;
	panel.value = after.panel;
	if (after.page !== before.page) {
		viewedUi.value = currentUiId();
		viewedTab.value = after.page?.tabs?.[0].value;
	}
	late.value = null;
	searchOpen.value = false;
	help.value = null;
	target = parseHubPath(fullPath).focus;
	viewOf(after.panel?.key ?? target);
	opener = shown && after.page === before.page && after.panel == null ? before.panel?.key ?? null : null;
	// 同じページの中の項目なら、下の watch は動かない
	if (target != null && after.page === before.page && after.panel === before.panel) nextTick(() => arrive(false));
});

/** 移った先の位置を決める。見ていた位置があればそこへ戻し、無ければ先頭から見せて、頼まれた項目を示す */
async function arrive(moved: boolean): Promise<void> {
	if (!mainEl.value?.isConnected) return;
	const saved = scroll.read(router.getCurrentFullPath(), viewKey());
	const key = saved == null ? target : null;
	const back = opener;
	target = opener = null;
	mainEl.value.scrollTop = saved ?? 0;
	if (key != null) {
		if (await focusSetting(key)) return;
		late.value = settingDefs.get(key) ?? null;
	}
	if (key == null && back != null && await returnToSetting(back)) return;
	if (moved) focusHeading();
}

watch([page, panel], () => arrive(true), { flush: 'post' });
watch(() => panel.value == null ? hubPanelAt(place.value) : null, def => {
	if (def == null) return;
	panel.value = def;
	viewOf(def.key);
});
watch(() => late.value != null && isSettingShown(late.value) ? late.value.key : null, key => {
	if (key == null) return;
	late.value = null;
	void focusSetting(key);
}, { flush: 'post' });
// 設定の外から戻ると、画面は作り直されるか、残してあった物が位置 0 で現れる
onMounted(() => arrive(false));
onActivated(() => arrive(false));

function go(path: string): void {
	if (hubPageAt(path) !== page.value) router.pushByPath(path, 'forcePage');
	else if (panel.value != null) closePanel();
	else mainEl.value?.scrollTo({ top: 0, behavior: 'smooth' });
}

const hubPanel = useHubPanel(router);

function pathOf(path: string, open?: string): string {
	return hubPath(...path.split('/') as [string, string], open);
}

provide(openPanelKey, (def, query) => {
	const extra = query == null ? '' : Object.entries(query).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
	if (page.value != null) hubPanel.open(pathOf(page.value.path, def.key) + extra);
});

function closePanel(): void {
	if (page.value != null) hubPanel.close(pathOf(page.value.path));
}

// パネルの中から閉じる（テーマの引き継ぎの「中断」と「完了」）
provide(closePanelKey, closePanel);

function exit(): void {
	router.pushByPath('/', 'forcePage');
}

useStagedLeave(router, changer.applyStaged);

/** 保存に失敗したら、知らせを見せるために残る */
async function reload(): Promise<void> {
	if (await settleBeforeReload(changer.applyStaged)) unisonReload();
}
// #endregion

// #region 検索
const searchOpen = ref(false);

// 「？」の説明。検索の板と同じ所に出し、どちらか 1 つだけを開く
const help = shallowRef<{ def: SettingDef; anchor: HTMLElement } | null>(null);
provide(openHelpKey, (def, anchor) => {
	searchOpen.value = false;
	help.value = { def, anchor };
});
provide(openedHelpKey, computed(() => help.value?.def.key ?? null));

/** 説明を閉じて、押した「？」へ戻る */
async function closeHelp(): Promise<void> {
	const anchor = help.value?.anchor;
	help.value = null;
	await nextTick();
	if (anchor?.isConnected === true) anchor.focus({ preventScroll: true });
}

/** ホームでは本文の欄へ、ほかのページでは板の欄へ */
function focusSearch(): void {
	rootEl.value?.querySelector<HTMLElement>('[role="search"] input')?.focus();
}

async function openSearch(): Promise<void> {
	help.value = null;
	searchOpen.value = page.value != null;
	await nextTick();
	focusSearch();
}

/** 板を閉じて、開いたボタンへ戻る。ボタンは一覧と帯の 2 つあるが、フォーカスを受けるのは見えている方だけ */
async function closeSearch(): Promise<void> {
	searchOpen.value = false;
	await nextTick();
	for (const button of rootEl.value?.querySelectorAll<HTMLElement>('[data-hub-search]') ?? []) {
		button.focus();
		if (window.document.activeElement === button) return;
	}
}

function toggleSearch(): Promise<void> {
	return searchOpen.value ? closeSearch() : openSearch();
}

/** 検索で選んだ項目へ移る */
async function showSetting(def: SettingDef): Promise<void> {
	searchOpen.value = false;
	const path = pathOf(def.page);
	if (hubPageAt(path) !== page.value || panel.value != null) {
		router.pushByPath(path, 'forcePage');
		// 描き直したあとの arrive が示す
		if (hubPageAt(path) === page.value) target = def.key;
	} else if (!await focusSetting(def.key)) {
		focusHeading();
	}
}

useHubKeys(rootEl, inWindow, {
	onSearch: openSearch,
	onEscape: () => {
		if (help.value != null) {
			closeHelp();
			return true;
		}
		if (!searchOpen.value) return false;
		closeSearch();
		return true;
	},
});
// #endregion

// #region フォーカス
function focusHeading(): void {
	const main = mainEl.value;
	(main?.querySelector<HTMLElement>('[data-hub-panel-title]') ?? main?.querySelector('h1'))?.focus({ preventScroll: true });
}

/** 通知のボタンは押すと消えるので、変えた所へ戻す。検索の結果にあればその行、無ければページの項目。どちらも触れないときは見出しへ */
async function focusChanged(key: string | undefined): Promise<void> {
	await nextTick();
	const row = key == null ? null : rootEl.value?.querySelector<HTMLElement>(`[data-hit="${CSS.escape(key)}"] [role="switch"]`);
	row?.focus();
	if (row != null && window.document.activeElement === row) return;
	if (searchOpen.value) return focusSearch();
	if (key == null || !await returnToSetting(key)) focusHeading();
}

function dismiss(): void {
	const key = changer.notice.value?.key;
	changer.dismiss();
	focusChanged(key);
}
// #endregion

definePage(() => ({ title: i18n.ts.settings, icon: 'ti ti-settings' }));
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	--st-tray: 0px; // 「反映」の帯が出ている間、上に重なる物を持ち上げる高さ
	--st-height: calc(100cqh - (var(--MI-stickyTop, 0px) + var(--MI-stickyBottom, 0px)));

	container: st / inline-size;
	position: relative;
	display: flex;
	height: var(--st-height);
	min-height: 0;
	overflow: clip;
	background: var(--hl-bg-image), color-mix(in srgb, var(--hl-bg) var(--bambu-page-alpha, 100%), transparent);
	color: var(--hl-text);
	font-size: 14px;
	font-weight: 500;
	line-height: 1.5;
	word-break: auto-phrase;
	line-break: strict;
}

.staged {
	--st-tray: #{hub.$tray + 10px};
}

.content {
	@include hub.category;

	position: relative;
	flex: 1;
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.bar {
	display: none;
	flex: none;
	align-items: center;
	height: hub.$bar;
	padding: 0 8px;
}

.back {
	@include hub.round-button;
}

.barTitle {
	grid-column: 3;
	min-width: 0;
	overflow: hidden;
	font-size: 16px;
	font-weight: 700;
	text-align: center;
	text-overflow: ellipsis;
	white-space: nowrap;
}

// スクロールするのはここだけ。overscroll-behavior は付けない（動けないときに、外側へ渡らなくなる）
.main {
	position: relative;
	flex: 1;
	min-height: 0;
	--st-below: calc(88px + var(--st-tray)); // 下に重なる通知と帯の分

	overflow-x: clip;
	overflow-y: auto;
	scrollbar-gutter: stable;
}

// 検索と URL で示した項目（use-hub-focus.ts）。線の枠を 1 回だけ出して、消す
.main [data-hub-mark] {
	animation: mark 1.7s;
}

@keyframes mark {
	0%, 65% { outline: 2.5px solid var(--hl-accent); outline-offset: 2px; }
	100% { outline: 2.5px solid transparent; outline-offset: 2px; }
}

.reloading {
	--st-below: calc(144px + var(--st-tray)); // 再読み込みの知らせも重なる
}

// 変えた所から離れていても見えるように、本文の下の端に残す
.reload {
	position: sticky;
	z-index: 5;
	bottom: calc(24px + var(--st-tray));
	display: grid;
	justify-items: center;
	pointer-events: none;
	transition: bottom .42s hub.$ease;
}

.reloadPill {
	@include hub.pop;

	display: flex;
	height: 46px;
	border-radius: 23px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	pointer-events: auto;
}

.reloadButton {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 8px;
	height: 100%;
	padding: 0 16px 0 20px;
	border-radius: 23px;
	font-size: 14px;
	font-weight: 700;

	&:focus-visible {
		outline-color: currentColor;
		outline-offset: -5px;
	}

	> i {
		font-size: 18px;
	}
}

.reloadSkip {
	position: relative;
	width: 48px;
	justify-content: center;
	padding: 0 4px 0 0;

	&::before {
		content: '';
		position: absolute;
		left: 0;
		width: 1px;
		height: 20px;
		background: currentColor;
		opacity: .35;
	}
}

.toast {
	position: absolute;
	z-index: 20;
	inset: 0 0 var(--st-tray);
	pointer-events: none;
	transition: bottom .42s hub.$ease;
}

.lifted {
	bottom: calc(56px + var(--st-tray));
}

@include hub.phone {
	.bar {
		display: grid;
		// 戻る・検索、UI C の左右の操作に同じ幅を予約して、題を画面の中央に置く。
		--side: 0px;
		grid-template-columns: var(--side) 40px minmax(0, 1fr) 40px var(--side);
		padding-top: env(safe-area-inset-top);

		&:has([data-chat-menu], [data-chat-widgets]) { --side: 40px; }
		> * { grid-row: 1; }
		> [data-chat-menu] { grid-column: 1; }
		> .back { grid-column: 2; }
		> [data-hub-search] { grid-column: 4; }
		> [data-chat-widgets] { grid-column: 5; }
	}

	.main {
		scrollbar-gutter: auto;
		scrollbar-width: none;
	}

	.reload {
		bottom: calc(20px + var(--st-tray));
	}
}
</style>
