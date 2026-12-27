<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<component
	:is="embedded ? 'section' : MkWindow"
	ref="windowRef" class="hatady-scope hatafeed-scope" data-hatafeed-window :class="$style.surface" :data-embedded="embedded" :data-motion="prefer.r.animation.value"
	v-bind="embedded ? { 'data-hatady-theme': 'hataskey' } : { ...feedScope, initialWidth: 650, initialHeight: null, autoHeight: true, canResize: true, centerTitle: true }" @closed="emit('closed')"
>
	<template v-if="!embedded" #header>{{ displayCopy.header }}</template>
	<div ref="settingsRoot" :class="$style.content">
		<!-- 旗鯖fork(2026-11-25 段階7): HataFeed 専用のテーマと若葉のアニメーションはやめた。テーマは Hatask の設定で選ぶ（設定の画面に埋め込むときは、その画面の色） -->
		<section :class="$style.themeGroup" aria-labelledby="hatafeed-theme-label" data-settings-search-group-id="settings.group.hatafeed-theme" data-hatagoes-setting="theme">
			<h2 id="hatafeed-theme-label" :class="$style.title">{{ displayCopy.theme }}</h2>
			<button type="button" class="hy-secondary" :class="$style.themeRow" @click="openLook"><span :class="$style.swatch" :style="swatch" aria-hidden="true"></span><span :class="$style.themeName"><b>{{ hataLookName(theme) }}</b><small>{{ dispCopy.hataskTheme }}</small></span><span :class="$style.themeGo">{{ dispCopy.hataskSettings }}<i class="ti ti-chevron-right" aria-hidden="true"></i></span></button>
		</section>
		<div data-hatagoes-setting="projects"><HataFeedProjectSettings @changed="emit('projectsChanged')"/></div>
		<section :class="$style.tutorials" :aria-label="displayCopy.tutorial" data-hatagoes-setting="tutorials">
			<h2 :class="$style.title">{{ displayCopy.tutorial }}</h2>
			<!-- 旗鯖fork(2026-11-25 利用者の指示): 上のプロジェクトの操作と同じ1行の帯にする -->
			<div class="hf-band">
				<button type="button" :title="displayCopy.howToUse" @click="rerunTutorial($event, 'initial')"><i class="ti ti-book" aria-hidden="true"></i><span>{{ displayCopy.howToUseShort }}</span></button>
				<button type="button" :title="displayCopy.whatIsNew" @click="rerunTutorial($event, 'update')"><i class="ti ti-sparkles" aria-hidden="true"></i><span>{{ displayCopy.whatIsNewShort }}</span></button>
			</div>
		</section>
	</div>
</component>
</template>

<script setup lang="ts">
import { computed, inject, onActivated, onDeactivated, onUnmounted, onMounted, useTemplateRef, watch, ref } from 'vue';
import { revealHatagoesSetting } from '@/utility/hatagoes-setting-section.js';
import type { HataFeedTutorialKind } from '@/utility/hatafeed-tutorial-content.js';
import MkWindow from '@/components/MkWindow.vue';
import HataFeedProjectSettings from '@/components/HataFeedProjectSettings.vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataLookName, toHataLook } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 当てているテーマの配色も受け取る
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { useRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import { iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
import { canManageEmoji } from '@/utility/hatafeed-emoji-portal.js';
import { showHataFeedTutorial } from '@/utility/hatafeed-tutorial-launcher.js';
import { useHataGoesPopup } from '@/utility/hatagoes-popup.js';
import '@/components/hatady-fonts.scss';
import '@/components/hatafeed-ui.css';
const dispCopy = i18n.ts._hata._hatafeed._displaySettings;

const props = withDefaults(defineProps<{ embedded?: boolean; initialSection?: string }>(), { embedded: false });
const popup = useHataGoesPopup();
const settingsRoot = ref<HTMLElement>();
onMounted(() => revealHatagoesSetting(settingsRoot.value, props.initialSection));
watch(() => props.initialSection, section => revealHatagoesSetting(settingsRoot.value, section), { flush: 'post' });
const emit = defineEmits<{ closed: []; projectsChanged: [] }>();
const displayCopy = i18n.ts._hata._hatafeed._displaySettings;
const { attrs: feedScope, theme } = useHataFeedScope();
const host = inject(HATA_GOES_HOST, null);
const router = useRouter();
const windowRef = useTemplateRef<{ close?: () => void }>('windowRef');
const swatch = computed(() => ({ background: `linear-gradient(135deg, ${toHataLook(theme.value).tokens.bg} 0 50%, ${toHataLook(theme.value).tokens.accent} 50% 100%)` }));

/**
 * Hatask の設定（テーマ）を開く。シェルの中ではこの窓を閉じて、シェルの設定の画面へ。
 * 旗鯖fork(2026-11-26 利用者の指示): 設定の画面の先頭で止まらず、テーマを選ぶ窓まで一度に開く（'themePicker'）
 */
function openLook() {
	if (!host?.openSettings) { router.pushByPath('/hatask?view=settings'); return; }
	if (!props.embedded) windowRef.value?.close?.();
	host.openSettings('hatask', 'themePicker');
}

let tutorialActive = true;
let stopTutorial: (() => void) | undefined;

async function rerunTutorial(event: MouseEvent, kind: HataFeedTutorialKind) {
	const stop = await showHataFeedTutorial({ kind, replay: true, isStaff: iAmModerator, canManage: canManageEmoji(), isActive: () => tutorialActive, anchorElement: event.currentTarget as HTMLElement, popup });
	if (!stop) return;
	if (tutorialActive) stopTutorial = stop;
	else stop?.();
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
.themeGroup { display: grid; gap: 18px; }
.title { margin: 0; font-size: 18px; }
.themeRow { width: 100%; min-height: 60px; padding: 10px 14px; gap: 12px; border-radius: 18px; text-align: left; }
.swatch { flex: none; width: 36px; height: 36px; border: 1px solid var(--hy-border); border-radius: 999px; }
.themeName { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.themeName > small { font-weight: 400; font-size: 12px; color: var(--hy-muted); }
.themeGo { flex: none; display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: var(--hy-accent); }
.tutorials { display: grid; gap: 16px; }
</style>
