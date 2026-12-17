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
		<main ref="mainEl" :class="$style.main">
			<HubPage v-if="category != null && page != null" :key="category.id" :category="category" :page="page" :from="from" @go="go"/>
			<HubHome v-else @go="go" @openPrevious="emit('openPrevious')"/>
			<div role="status" :class="$style.reload">
				<button v-if="reloadNeeded" type="button" class="_button" :class="$style.reloadButton" @click="unisonReload()">
					<i class="ti ti-refresh" aria-hidden="true"></i>{{ i18n.ts._hata._settingsHub._frame.reload }}
				</button>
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
import { HUB_HOME, isHubPath, parseHubPath } from './hub-route.js';
import type { SettingPage } from '@/settings/catalog.js';
import SetToast from '@/components/settings-hub/SetToast.vue';
import { DI } from '@/di.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { pageOf, settingCategories } from '@/settings/catalog.js';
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

// #region 場所とスクロール
/** ホームなら null */
function pageAt(fullPath: string): SettingPage | null {
	const place = parseHubPath(fullPath);
	const category = settingCategories.find(c => c.id === place.category);
	if (category == null) return null;
	return (place.page != null ? pageOf(`${category.id}/${place.page}`) : undefined) ?? category.pages[0];
}

const page = shallowRef(pageAt(router.getCurrentFullPath()));
const category = computed(() => settingCategories.find(c => page.value != null && c.pages.includes(page.value)) ?? null);
const from = ref<'next' | 'prev' | 'below'>('below');
/** ページごとの、本文のスクロールの位置。ホームは '' */
const positions = new Map<string, number>();
const positionKey = () => page.value?.path ?? '';

// 描き直す前に呼ばれるので、移る前の位置がまだ読める。設定の外での移りは、隠れている間（KeepAlive）にも届くので、触らない
router.useListener('change', ({ beforeFullPath, fullPath }) => {
	if (isHubPath(beforeFullPath)) positions.set(positionKey(), mainEl.value?.scrollTop ?? 0);
	if (!isHubPath(fullPath)) return;
	const before = page.value;
	const after = pageAt(fullPath);
	const pages = settingCategories.find(c => before != null && after != null && c.pages.includes(before) && c.pages.includes(after))?.pages;
	from.value = pages == null ? 'below' : pages.indexOf(after!) > pages.indexOf(before!) ? 'next' : 'prev';
	page.value = after;
});

// change のすぐあとに出る。戻る（replace）ではなく進んだときは、先頭から見せる
router.useListener('push', ({ fullPath }) => {
	if (isHubPath(fullPath)) positions.delete(positionKey());
});

function restorePosition(): void {
	if (mainEl.value != null) mainEl.value.scrollTop = positions.get(positionKey()) ?? 0;
}

watch(page, () => {
	restorePosition();
	focusHeading();
}, { flush: 'post' });
// 隠れていた本文は、位置が 0 になっている
onActivated(restorePosition);

function go(path: string): void {
	if (pageAt(path) === page.value) mainEl.value?.scrollTo({ top: 0, behavior: 'smooth' });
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
	const shown = main.getBoundingClientRect();
	const box = control.getBoundingClientRect();
	if (box.top < shown.top || box.bottom > shown.bottom) main.scrollTop += (box.top + box.bottom - shown.top - shown.bottom) / 2;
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
	overflow-x: clip;
	overflow-y: auto;
	scrollbar-gutter: stable;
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

.reloadButton {
	@include hub.control;
	@include hub.pop;

	display: flex;
	align-items: center;
	gap: 8px;
	height: 46px;
	padding: 0 22px;
	border-radius: 23px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 14px;
	font-weight: 700;
	pointer-events: auto;

	&:focus-visible {
		outline-color: var(--hl-text);
	}

	> i {
		font-size: 18px;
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
