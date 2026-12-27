<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!--
旗鯖fork(2026-11-27 利用者の指示「このまま実装へ」): Hatady の設定を HataFeed の設定（HataFeedDisplaySettings.vue）と同じ形にした。
正本はキャンバスの HatadySettingsPC / HatadySettingsMobile。Hatady 専用のテーマのカルーセルと、保存・キャンセル・下書きの確認はやめた。
テーマは Hatask のテーマを1行で見せ、押すと Hatask の設定の「テーマを選ぶ」へ。保存済みの Hatady のテーマはそのまま（書き換えない）。
-->
<template>
<component
	:is="embedded ? 'section' : MkWindow"
	ref="windowRef" class="hatady-scope hatafeed-scope" data-hatady-settings-window :class="$style.surface" :data-embedded="embedded" :data-motion="prefer.r.animation.value"
	v-bind="embedded ? { 'data-hatady-theme': 'hataskey' } : { ...dyScope, initialWidth: 650, initialHeight: null, autoHeight: true, canResize: true, centerTitle: true }" @closed="emit('closed')"
>
	<template v-if="!embedded" #header>{{ title }}</template>
	<div ref="settingsRoot" :class="$style.content" data-settings-search-group-id="settings.group.hatady-display-settings">
		<h2 v-if="embedded" :class="$style.embeddedTitle">{{ title }}</h2>
		<section :class="$style.themeGroup" aria-labelledby="hatady-theme-label" data-hatagoes-setting="theme">
			<h2 id="hatady-theme-label" :class="$style.title">{{ copy.theme }}</h2>
			<button type="button" class="hy-secondary" :class="$style.themeRow" @click="openLook"><span :class="$style.swatch" :style="swatch" aria-hidden="true"></span><span :class="$style.themeName"><b>{{ hataLookName(theme) }}</b><small>{{ hdDispCopy.hataskTheme }}</small></span><span :class="$style.themeGo">{{ hdDispCopy.hataskSettings }}<i class="ti ti-chevron-right" aria-hidden="true"></i></span></button>
		</section>
		<section :class="[$style.group, $style.divided]" aria-labelledby="hatady-records-label" data-hatagoes-setting="manage">
			<h2 id="hatady-records-label" :class="$style.title">{{ hdDispCopy.records }}</h2>
			<!-- HataFeed のプロジェクトの操作と同じ1行の帯（アイコンと短い名前。正式な名前は読み上げとツールチップ） -->
			<div role="group" :aria-label="hdDispCopy.recordActions" class="hf-band">
				<button type="button" :aria-label="copy.manageSubjects" :title="copy.manageSubjects" @click="openSubjectManager"><i class="ti ti-palette" aria-hidden="true"></i><span>{{ hdDispCopy.fields }}</span></button>
				<button type="button" :aria-label="copy.exportAll" :title="copy.exportAll" @click="openExport"><i class="ti ti-download" aria-hidden="true"></i><span>{{ hdDispCopy.export }}</span></button>
			</div>
		</section>
		<section :class="$style.group" aria-labelledby="hatady-tutorial-label" data-hatagoes-setting="tutorials">
			<h2 id="hatady-tutorial-label" :class="$style.title">{{ hdDispCopy.tutorial }}</h2>
			<div class="hf-band">
				<button type="button" :title="hdDispCopy.howUseHatady" @click="rerunTutorial($event, 'initial')"><i class="ti ti-book" aria-hidden="true"></i><span>{{ hdDispCopy.howUse }}</span></button>
				<button type="button" :title="hdDispCopy.newHatady" @click="rerunTutorial($event, 'update')"><i class="ti ti-sparkles" aria-hidden="true"></i><span>{{ hdDispCopy.whatsNew }}</span></button>
			</div>
		</section>
		<!-- 端末間の同期は切り替えではなく、知らせるだけ（アカウントのポリシーで決まる） -->
		<section :class="[$style.group, $style.divided]" aria-labelledby="hatady-sync-label" data-hatagoes-setting="sync">
			<h2 id="hatady-sync-label" :class="$style.title">{{ copy.sync }}</h2>
			<div :class="$style.syncRow" :data-sync-state="canSync ? 'on' : 'off'">
				<span :class="$style.syncIcon" aria-hidden="true"><i :class="canSync ? 'ti ti-cloud-check' : 'ti ti-cloud-off'"></i></span>
				<span :class="$style.syncText">
					<b>{{ canSync ? copy.syncEnabled : copy.syncDisabled }}</b>
					<small>{{ canSync ? copy.syncShareAll : `${copy.syncBlockedTitle}。${copy.syncBlockedSub}` }}</small>
				</span>
			</div>
			<ul v-if="canSync" :class="$style.syncItems" :aria-label="hdDispCopy.recordsSync">
				<li v-for="item in syncItems" :key="item">{{ item }}</li>
			</ul>
		</section>
	</div>
</component>
</template>

<script setup lang="ts">
import { computed, inject, onActivated, onDeactivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import type { HatadyTutorialKind } from '@/utility/hatady-tutorial.js';
import MkWindow from '@/components/MkWindow.vue';
import { revealHatagoesSetting } from '@/utility/hatagoes-setting-section.js';
import { showHatadyTutorial } from '@/utility/hatady-tutorial-launcher.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataLookName, toHataLook } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 当てているテーマの配色も受け取る
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { useHataGoesPopup } from '@/utility/hatagoes-popup.js';
import { useRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import '@/components/hatady-fonts.scss';
import '@/components/hatafeed-ui.css';
const hdDispCopy = i18n.ts._hata._hatady._displaySettings;

const props = withDefaults(defineProps<{ embedded?: boolean; initialSection?: string }>(), { embedded: false });
const emit = defineEmits<{ closed: [] }>();
const title = hdDispCopy.hatadySettings;
const copy = i18n.ts._hata._hatady._displaySettings;
const popup = useHataGoesPopup();
const host = inject(HATA_GOES_HOST, null);
const router = useRouter();
const windowRef = useTemplateRef<{ close?: () => void }>('windowRef');
const settingsRoot = ref<HTMLElement>();
onMounted(() => revealHatagoesSetting(settingsRoot.value, props.initialSection));
watch(() => props.initialSection, section => revealHatagoesSetting(settingsRoot.value, section), { flush: 'post' });

// 配色は Hatask のテーマ（Hatady の画面と同じ。シェルの中ではシェルのテーマ、外では保存されている Hatask のテーマ）
const { attrs: dyScope, theme } = useHataFeedScope();
const swatch = computed(() => ({ background: `linear-gradient(135deg, ${toHataLook(theme.value).tokens.bg} 0 50%, ${toHataLook(theme.value).tokens.accent} 50% 100%)` }));
const canSync = computed(() => ($i?.policies as Record<string, unknown> | undefined)?.canUseHatadySync !== false);
// 「テーマなどの表示設定」は Hatask のテーマになったので外した
const syncItems = [copy.syncItemTimeline, copy.syncItemShelf, copy.syncItemProfile];

/** Hatask の設定（テーマ）を開く。シェルの中ではこの窓を閉じて、シェルの設定の「テーマを選ぶ」へ（HataFeed と同じ） */
function openLook() {
	if (!host?.openSettings) { router.pushByPath('/hatask?view=settings'); return; }
	if (!props.embedded) windowRef.value?.close?.();
	host.openSettings('hatask', 'themePicker');
}

async function openSubjectManager() {
	const { dispose } = popup((await import('@/components/HatadySubjectManager.vue')).default, {}, { closed: () => dispose() });
}

async function openExport() {
	const { dispose } = popup((await import('@/components/HatadyExportDialog.vue')).default, {}, { closed: () => dispose() });
}

let tutorialActive = true;
let stopTutorial: (() => void) | undefined;

async function rerunTutorial(event: MouseEvent, kind: HatadyTutorialKind) {
	const stop = await showHatadyTutorial({ kind, replay: true, isActive: () => tutorialActive, anchorElement: event.currentTarget as HTMLElement, popup });
	if (!stop) return;
	if (tutorialActive) stopTutorial = stop;
	else stop();
}

function stopOwnedTutorial() { tutorialActive = false; stopTutorial?.(); }

onActivated(() => { tutorialActive = true; });
onDeactivated(stopOwnedTutorial);
onUnmounted(stopOwnedTutorial);
</script>

<style module>
.surface[data-embedded='true'] { height: auto; min-height: 0; overflow: visible; overscroll-behavior: auto; background: transparent; }
.content { display: grid; gap: 18px; padding: 24px; text-align: center; }
.surface[data-embedded='true'] .content { padding: 12px 0; }
.embeddedTitle { margin: 0 0 6px; font-size: 18px; line-height: 1.5; }
.themeGroup { display: grid; gap: 18px; }
.group { display: grid; gap: 16px; }
.divided { padding-top: 20px; border-top: 1px solid var(--hy-border); }
.title { margin: 0; font-size: 18px; }
.themeRow { width: 100%; min-height: 60px; padding: 10px 14px; gap: 12px; border-radius: 18px; text-align: left; }
.swatch { flex: none; width: 36px; height: 36px; border: 1px solid var(--hy-border); border-radius: 999px; }
.themeName { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.themeName > small { font-weight: 400; font-size: 12px; color: var(--hy-muted); }
.themeGo { flex: none; display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: var(--hy-accent); }
.syncRow { min-height: 62px; padding: 12px 14px; box-sizing: border-box; border: 1px solid var(--hy-border); border-radius: 18px; display: flex; align-items: center; gap: 12px; text-align: left; }
.syncIcon { flex: none; width: 36px; height: 36px; border-radius: 999px; display: flex; align-items: center; justify-content: center; font-size: 18px; background: var(--hy-soft); color: var(--hy-accent); }
.syncRow[data-sync-state='off'] .syncIcon { background: var(--hy-surface-2); color: var(--hy-muted); }
.syncText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.syncText > small { font-size: 12px; color: var(--hy-muted); }
.syncItems { margin: -6px 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.syncItems > li { padding: 2px 10px; border: 1px solid var(--hy-border); border-radius: 999px; font-size: 12px; color: var(--hy-muted); }
</style>
