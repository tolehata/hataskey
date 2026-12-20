<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="isLegacyMode" ref="legacyRegion" :class="$style.settingsRegion" role="region" :aria-label="copy.gateway.legacyRegion" tabindex="-1">
	<!-- 旗鯖fork: 旧設定にいる間の帯。
	     ⚠️body へ逃がした position: fixed の全幅帯にしないこと。
	     デッキUIでは設定が列や窓の中に入るため、画面いっぱいの帯は器の外へ
	     はみ出し、⚠️上部のウィンドウに負けて埋もれるうえ、場所も合わない。
	     ⚠️器の中に置いて上端へ貼り付ける。これならどの表示でも収まる。 -->
	<div :class="$style.legacyReturn" data-settings-legacy-banner>
		<p :class="$style.legacyNotice"><i class="ti ti-alert-triangle" aria-hidden="true"></i>{{ copy.gateway.legacyNotice }}</p>
		<!-- 旗鯖fork: ⚠️狭い器（デッキの窓など）では、旧設定は子ページだけを出し、
		     ⚠️一覧へ戻る導線を**1つも持たない**（実測: ヘッダーも戻るボタンも無い）。
		     ⚠️帯から戻れるようにしておくこと。ここが唯一の出口になる。
		     ⚠️forcePage を付けること。付けないとデッキでは新しい窓が開いてしまう。 -->
		<button type="button" :class="$style.legacyReturnButton" :aria-label="copy.gateway.legacyBackToList" @click="openLegacyList">
			<i class="ti ti-chevron-left" aria-hidden="true"></i>{{ copy.gateway.legacyBackToList }}
		</button>
		<button type="button" :class="$style.legacyReturnButton" :aria-label="copy.gateway.returnToRedesigned" @click="openRedesignedSettings">
			{{ copy.gateway.returnToRedesignedButton }}
		</button>
	</div>
	<LegacySettings/>
</section>
<!-- 旗鯖fork(2026-12-20): 新しい設定画面。既定で、「以前の設定画面」を選んだ端末でも新しい道筋ではこちら -->
<section v-else-if="isHubMode" ref="hubRegion" :class="$style.settingsRegion" role="region" :aria-label="i18n.ts.settings" tabindex="-1">
	<SettingsHub @openPrevious="closeHub">
		<!-- まだ新しい画面に移していない設定 -->
		<template #previous><SettingsRedesign @openLegacy="openLegacy"/></template>
	</SettingsHub>
</section>
<section v-else ref="redesignedRegion" :class="$style.settingsRegion" role="region" :aria-label="copy.gateway.redesignedRegion" tabindex="-1">
	<SettingsRedesign @openLegacy="openLegacy"/>
</section>

</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, nextTick, onActivated, onDeactivated, provide, ref, useTemplateRef } from 'vue';
import { i18n } from '@/i18n.js';
// 旗鯖fork(2026-12-20): 新しい設定画面を既定にした。「以前の設定画面」を選んだかは端末の印（アプリの設定の入口と同じ）
import { choosePreviousSettings, usesNewSettings } from '@/utility/open-app-settings.js';
import { isNewSettingsPath } from '@/pages/settings-hub/hub-route.js';
import { DI } from '@/di.js';

const LegacySettings = defineAsyncComponent(() => import('@/pages/settings/index.vue'));
const SettingsRedesign = defineAsyncComponent(() => import('./index.vue'));
const SettingsHub = defineAsyncComponent(() => import('@/pages/settings-hub/entry.vue'));

// この状態は設定の親ルートが有効な間だけ保持する。設定内の子ルート遷移では維持し、
// KeepAlive により親がキャッシュされる場合も、設定から離れた時点で保存せず初期化する。
const isLegacyMode = ref(false);
// ⚠️`@/router.js` は先頭で読まない（openLegacyList の注記）。ルーターは差し込まれた物だけを見る
const router = inject(DI.router, null);
const currentPath = (): string => router?.getCurrentFullPath() ?? window.location.pathname + window.location.search;
const previousChosen = ref(!usesNewSettings());
const path = ref(currentPath());
// 新しい道筋（HATabo・アプリの歯車・通知のリンク）は、以前の画面を選んだ端末でも新しい画面で開く
const isHubMode = computed(() => !previousChosen.value || isNewSettingsPath(path.value));
// 設定の外へ移ったときは変えない。隠れている画面（KeepAlive）が描き直される
router?.useListener('change', ({ fullPath }) => {
	if (fullPath.split(/[?#]/, 1)[0].split('/').filter(part => part !== '')[0] === 'settings') path.value = fullPath;
});
const copy = i18n.ts._hata._settingsRedesign;
const legacyRegion = useTemplateRef<HTMLElement>('legacyRegion');
const redesignedRegion = useTemplateRef<HTMLElement>('redesignedRegion');
const hubRegion = useTemplateRef<HTMLElement>('hubRegion');

function focusSettingsContext(mode: 'legacy' | 'redesigned' | 'hub') {
	void nextTick(() => window.requestAnimationFrame(() => {
		const region = { legacy: legacyRegion, redesigned: redesignedRegion, hub: hubRegion }[mode].value;
		region?.focus({ preventScroll: true });
	}));
}

/**
 * 旗鯖fork: 旧設定の一覧へ戻す。
 *
 * ⚠️`@/router.js` をこのファイルの先頭で取り込まないこと。
 *   ルータ定義が画面と部品を芋づるで引き込み、その中に読み込み時点で
 *   端末設定を読む処理があるため、⚠️この画面の単体検査が丸ごと起動しなくなる
 *   （実測: use-note-capture.ts で Cannot read properties of undefined）。
 *   ⚠️押された瞬間にだけ読み込む。
 * ⚠️`forcePage` を付けること。デッキUIでは navHook が働き、付けないと
 *   同じ画面で戻る代わりに**新しい窓が開く**。
 */
async function openLegacyList() {
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath('/settings', 'forcePage');
	focusSettingsContext('legacy');
}

function openLegacy() {
	isLegacyMode.value = true;
	focusSettingsContext('legacy');
}

function openRedesignedSettings() {
	isLegacyMode.value = false;
	focusSettingsContext('redesigned');
}

function openHub() {
	choosePreviousSettings(false);
	previousChosen.value = false;
	focusSettingsContext('hub');
}

// 以前の画面の「新しい設定画面に戻る」（SettingsHubSwitch.vue）。だれにでも出す
provide('openSettingsHub', openHub);

function closeHub() {
	choosePreviousSettings(true);
	previousChosen.value = true;
	focusSettingsContext('redesigned');
}

// ほかのウィンドウで切り替えていることがある
onActivated(() => {
	previousChosen.value = !usesNewSettings();
	path.value = currentPath();
});

onDeactivated(() => {
	isLegacyMode.value = false;
});
</script>

<style lang="scss" module>
.legacyReturn {
	/* ⚠️fixed にしないこと。器(列・窓・ページ)の外へ出て場所が合わなくなる。
	   ⚠️sticky なら、旧設定がどこに入っていてもその上端へ貼り付く。 */
	position: sticky;
	inset-block-start: 0;
	z-index: 2;
	display: flex;
	box-sizing: border-box;
	align-items: center;
	justify-content: center;
	gap: 12px;
	flex-wrap: wrap;
	padding: 10px max(12px, env(safe-area-inset-right)) 10px max(12px, env(safe-area-inset-left));
	border-block-end: 1px solid color-mix(in srgb, var(--MI_THEME-warn) 40%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-warn) 12%, var(--MI_THEME-panel));
	backdrop-filter: blur(12px);
}

.legacyNotice {
	display: flex;
	align-items: center;
	gap: 7px;
	margin: 0;
	color: var(--MI_THEME-fg);
	font-size: .82rem;
	font-weight: 600;
	line-height: 1.5;
	text-wrap: pretty;
}

.legacyNotice > i { flex: none; color: var(--MI_THEME-warn); }

.settingsRegion {
	outline: 0;
}

/* 旗鯖fork: ⚠️旧設定の中でホイールを堰き止めないこと。
   ⚠️狭い器（デッキの窓など）では `._pageScrollable` の高さが器を超え、
   **自分では1pxも動けないスクロール器**になる。そこに
   `overscroll-behavior: contain` が付いているため、ホイールが外側へ渡らず
   **画面のほぼ全域で無反応**になる（実測: 490x1309 / 中身は溢れていない）。
   ⚠️スクロールバーの近くだけ効いていたのは、そこがこの要素の外だったから。
   ⚠️外へ渡せるようにするだけ。自分が動けるときの挙動は変えない。 */
.settingsRegion :global(._pageScrollable) {
	overscroll-behavior-y: auto;
}

.legacyReturnButton {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-block-size: 44px;
	padding: 8px 14px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-accent) 42%, var(--MI_THEME-divider));
	border-radius: 999px;
	background: var(--MI_THEME-panel);
	box-shadow: 0 4px 14px color-mix(in srgb, var(--MI_THEME-shadow) 16%, transparent);
	color: var(--MI_THEME-accent);
	font: inherit;
	font-size: 0.9rem;
	font-weight: 700;
	line-break: strict;
	text-wrap: pretty;
	word-break: normal;
	cursor: pointer;
}

.legacyReturnButton:hover {
	background: color-mix(in srgb, var(--MI_THEME-accent) 10%, var(--MI_THEME-panel));
}

.legacyReturnButton:focus-visible {
	outline: 3px solid color-mix(in srgb, var(--MI_THEME-accent) 58%, transparent);
	outline-offset: 3px;
}

.legacyReturnButton:active {
	transform: translateY(1px);
}

@media (prefers-reduced-motion: reduce) {
	.legacyReturnButton:active {
		transform: none;
	}
}
</style>
