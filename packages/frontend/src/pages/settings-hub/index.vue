<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 新しい設定画面の枠。子の道筋は描かず、URL だけを読む -->
<template>
<div :class="$style.root" :style="rootStyle">
	<HubNav :current="category?.id ?? null" :showExit="!inWindow" @go="go" @exit="exit"/>
	<div :class="$style.content" :style="{ '--st-hue': category?.hue }">
		<!-- ウィンドウの中のホームでは、ウィンドウの見出しが同じ役をする -->
		<div v-if="category != null || !inWindow" :class="$style.bar" data-hub-bar>
			<button type="button" class="_button" :class="$style.back" :aria-label="i18n.ts.goBack" :title="i18n.ts.goBack" @click="category != null ? go(HUB_HOME) : exit()">
				<i class="ti ti-arrow-left" aria-hidden="true"></i>
			</button>
			<span :class="$style.barTitle" aria-hidden="true">{{ category?.label ?? i18n.ts.settings }}</span>
		</div>
		<main ref="mainEl" :class="[$style.main, reloadNeeded && $style.reloading]">
			<HubPage v-if="category != null && page != null" :key="category.id" :category="category" :page="page" :from="from" @go="go"/>
			<HubHome v-else @go="go" @openPrevious="emit('openPrevious')"/>
			<div role="status" :class="$style.reload">
				<div v-if="reloadNeeded" :class="$style.reloadPill">
					<button type="button" class="_button" :class="$style.reloadButton" @click="unisonReload()">
						<i class="ti ti-refresh" aria-hidden="true"></i>{{ i18n.ts._hata._settingsHub._frame.reload }}
					</button>
					<button type="button" class="_button" :class="[$style.reloadButton, $style.reloadSkip]" :aria-label="i18n.ts.skip" :title="i18n.ts.skip" @click="skipReload">
						<i class="ti ti-x" aria-hidden="true"></i>
					</button>
				</div>
			</div>
		</main>
		<div :class="[$style.toast, reloadNeeded && $style.lifted]">
			<SetToast :notice="changer.notice.value" @acted="focusSetting" @dismiss="dismiss"/>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onActivated, onMounted, provide, ref, shallowRef, useTemplateRef, watch } from 'vue';
import HubHome from './HubHome.vue';
import HubNav from './HubNav.vue';
import HubPage from './HubPage.vue';
import { HUB_HOME, hubPageAt, isHubPath } from './hub-route.js';
import { hubScroll } from './hub-scroll.js';
import SetToast from '@/components/settings-hub/SetToast.vue';
import { DI } from '@/di.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { settingCategories } from '@/settings/catalog.js';
import { createSettingChanger, settingChangerKey } from '@/settings/change.js';
import { activeUi } from '@/utility/active-ui.js';
import { hataLookOverrideKey, hataLookVars, hataLookView, isLightHataLook, useHataLook } from '@/utility/hata-look.js';
import { shouldSuggestReload } from '@/utility/reload-suggest.js';
import { unisonReload } from '@/utility/unison-reload.js';

const emit = defineEmits<{
	openPrevious: [];
}>();

// ウィンドウとデッキの列では、その中のルーターが渡される。mainRouter を直接使わない
const router = useRouter();
const inWindow = inject(DI.pageWindowClose, null) != null;
const mainEl = useTemplateRef('mainEl');

const changer = createSettingChanger();
provide(settingChangerKey, changer);

const look = useHataLook();
const lookView = hataLookView(look, inject(hataLookOverrideKey, null));
const rootStyle = computed(() => ({ ...hataLookVars(lookView.theme()), colorScheme: isLightHataLook(lookView.theme()) ? 'light' : 'dark' }));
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
const page = shallowRef(hubPageAt(router.getCurrentFullPath()));
const category = computed(() => settingCategories.find(c => page.value != null && c.pages.includes(page.value)) ?? null);
const from = ref<'next' | 'prev' | 'below'>('below');
const scroll = hubScroll(router);

// 描き直す前に呼ばれるので、移る前の位置がまだ読める。隠れている画面（KeepAlive）にも届くが、その本文の位置は 0 なので記録しない
router.useListener('change', ({ beforeFullPath, fullPath }) => {
	if (isHubPath(beforeFullPath) && mainEl.value?.isConnected) scroll.save(beforeFullPath, mainEl.value.scrollTop);
	if (!isHubPath(fullPath)) return;
	const before = page.value;
	const after = hubPageAt(fullPath);
	const pages = settingCategories.find(c => before != null && after != null && c.pages.includes(before) && c.pages.includes(after))?.pages;
	from.value = pages == null ? 'below' : pages.indexOf(after!) > pages.indexOf(before!) ? 'next' : 'prev';
	page.value = after;
});

function restoreScroll(): void {
	if (mainEl.value != null) mainEl.value.scrollTop = scroll.read(router.getCurrentFullPath());
}

watch(page, () => {
	restoreScroll();
	focusHeading();
}, { flush: 'post' });
// 設定の外から戻ると、画面は作り直されるか、残してあった物が位置 0 で現れる
onMounted(restoreScroll);
onActivated(restoreScroll);

function go(path: string): void {
	if (hubPageAt(path) === page.value) mainEl.value?.scrollTo({ top: 0, behavior: 'smooth' });
	else router.pushByPath(path, 'forcePage');
}

function exit(): void {
	router.pushByPath('/', 'forcePage');
}
// #endregion

// #region フォーカス
function focusHeading(): void {
	mainEl.value?.querySelector('h1')?.focus({ preventScroll: true });
}

/** 通知のボタンは押すと消えるので、変えた項目へ戻す。もう無いか、触れないときは見出しへ */
async function focusSetting(key: string | undefined): Promise<void> {
	// 選択肢は、値が戻ってから、選ばれている物だけがフォーカスを受ける
	await nextTick();
	const main = mainEl.value;
	if (main == null) return;
	const control = key == null ? null : main.querySelector<HTMLElement>(`[data-setting="${key}"] button:not([tabindex="-1"])`);
	control?.focus({ preventScroll: true });
	if (control == null || window.document.activeElement !== control) return focusHeading();
	// 上の見出しと下の知らせに隠れない範囲（settings-hub.scss の clear）
	const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(control);
	const shown = main.getBoundingClientRect();
	const top = shown.top + (Number.parseFloat(scrollMarginTop) || 0);
	const bottom = shown.bottom - (Number.parseFloat(scrollMarginBottom) || 0);
	const box = control.getBoundingClientRect();
	if (box.top < top || box.bottom > bottom) main.scrollTop += (box.top + box.bottom - top - bottom) / 2;
}

function dismiss(): void {
	const key = changer.notice.value?.key;
	changer.dismiss();
	focusSetting(key);
}
// #endregion

definePage(() => ({ title: i18n.ts.settings, icon: 'ti ti-settings' }));
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	--st-height: calc(100cqh - (var(--MI-stickyTop, 0px) + var(--MI-stickyBottom, 0px)));

	container: st / inline-size;
	position: relative;
	display: flex;
	height: var(--st-height);
	min-height: 0;
	overflow: clip;
	background: var(--hl-bg-image), var(--hl-bg);
	color: var(--hl-text);
	font-size: 14px;
	font-weight: 500;
	line-height: 1.5;
	word-break: auto-phrase;
	line-break: strict;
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

// 右にも戻るボタンと同じ幅を空けて、中央に置く
.barTitle {
	flex: 1;
	min-width: 0;
	padding-right: 40px;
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
	--st-below: 88px; // 下に重なる通知の分

	overflow-x: clip;
	overflow-y: auto;
	scrollbar-gutter: stable;
}

.reloading {
	--st-below: 144px; // 再読み込みの知らせも重なる
}

// 変えた所から離れていても見えるように、本文の下の端に残す
.reload {
	position: sticky;
	z-index: 5;
	bottom: 24px;
	display: grid;
	justify-items: center;
	pointer-events: none;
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
	inset: 0;
	pointer-events: none;
	transition: bottom .42s hub.$ease;
}

.lifted {
	bottom: 56px;
}

@include hub.phone {
	.bar {
		display: flex;
	}

	.main {
		scrollbar-gutter: auto;
		scrollbar-width: none;
	}

	.reload {
		bottom: 20px;
	}
}
</style>
