<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: サイドメニューの編集画面。2026-12-25 に Hatask・HataFeed・Hatady と同じ見た目に作り直した。
     ここには枠（見出し・3 列・スマホの板とナビ）と、離脱の確認・使い方だけを置く。状態と操作は components/hata-side-studio/studio.ts -->
<template>
<div ref="rootEl" class="hst-skin" :class="$style.root" :style="skin" :data-phone="phone || undefined" :data-ui-s="isUiS ? 'true' : undefined" :data-dragging="dragging || undefined" :inert="tutorialOpen || leaveConfirmOpen || dialog != null || undefined" @click.capture="closeMenuOutside">
	<header :class="$style.head">
		<div :class="$style.headLeft">
			<button v-if="!isHatasabaDeckUi" type="button" class="_button hst-icon" data-ring="true" :aria-label="copy.closeStudio" :title="copy.close" @click="closeStudio"><i class="ti ti-x"></i></button>
			<button v-if="!phone" type="button" class="_button hst-pill" data-studio-opener aria-haspopup="true" :aria-expanded="menu?.kind === 'profiles'" :title="copy.switchProfile" @click="toggleMenu('profiles', $event)"><i class="ti ti-bookmark"></i><b>{{ studioProfileName(profile.name) }}</b><small>{{ draft.profiles.length }}/{{ profileLimit }}</small><i :class="menu?.kind === 'profiles' ? 'ti ti-x' : 'ti ti-chevron-down'"></i></button>
		</div>
		<h1 v-if="phone" :class="$style.title">HataSideStudio</h1>
		<nav v-else class="hst-case" :aria-label="copy.menuToEdit"><span class="hst-logo" title="HataSideStudio"><i class="ti ti-layout-sidebar"></i></span><button v-for="mode in modes" :key="mode.value" type="button" class="_button hst-mode" :aria-pressed="editMode === mode.value" @click="studio.setEditMode(mode.value)"><i :class="mode.icon"></i>{{ mode.label }}</button></nav>
		<div :class="$style.headRight" data-studio-part="actions">
			<div class="hst-cap">
				<button type="button" class="_button hst-icon" :disabled="!canUndo" :aria-label="copy.undo" :title="copy.undo" @click="studio.undo()"><i class="ti ti-arrow-back-up"></i></button>
				<button type="button" class="_button hst-icon" :disabled="!canRedo" :aria-label="copy.redo" :title="copy.redo" @click="studio.redo()"><i class="ti ti-arrow-forward-up"></i></button>
				<button v-if="!phone" type="button" class="_button hst-icon" :aria-label="copy.restoreDefaults" :title="copy.restoreDefaults" @click="studio.resetProfile()"><i class="ti ti-restore"></i></button>
			</div>
			<template v-if="!phone">
				<button v-if="$i?.policies?.canUseUiC" type="button" class="_button hst-icon" :aria-label="i18n.ts._hata._uiC.editStudio" :title="i18n.ts._hata._uiC.editStudio" @click="editUiC"><i class="ti ti-messages"></i></button>
				<button type="button" class="_button hst-icon" :aria-label="copy.howToUse" :title="copy.howToUse" @click="startTutorial"><i class="ti ti-help"></i></button>
				<button type="button" class="_button hst-save" :data-dirty="hasChanges || undefined" :aria-label="hasChanges ? copy.saveChanges : copy.saved" @click="studio.save()"><i :class="hasChanges ? 'ti ti-device-floppy' : 'ti ti-check'"></i>{{ hasChanges ? copy.save : copy.saved }}</button>
			</template>
			<button v-else type="button" class="_button hst-icon" data-ring="true" data-studio-opener aria-haspopup="true" :aria-expanded="menu?.kind === 'more'" :aria-label="menu?.kind === 'more' ? copy.close : copy.otherActions" :title="menu?.kind === 'more' ? copy.close : copy.otherActions" @click="toggleMenu('more', $event)"><i :class="menu?.kind === 'more' ? 'ti ti-x' : 'ti ti-dots'"></i></button>
		</div>
	</header>
	<div v-if="phone" :class="$style.second">
		<div class="hst-case"><button v-for="mode in modes" :key="mode.value" type="button" class="_button hst-mode" :aria-pressed="editMode === mode.value" @click="studio.setEditMode(mode.value)"><i :class="mode.icon"></i>{{ mode.label }}</button></div>
		<button type="button" class="_button hst-pill" data-studio-opener aria-haspopup="true" :aria-expanded="menu?.kind === 'profiles'" :aria-label="copy.switchProfile" :title="copy.switchProfile" @click="toggleMenu('profiles', $event)"><i class="ti ti-bookmark"></i><b>{{ studioProfileName(profile.name) }}</b><i :class="menu?.kind === 'profiles' ? 'ti ti-x' : 'ti ti-chevron-down'"></i></button>
	</div>

	<main :class="$style.body">
		<div v-if="!phone" :class="$style.column">
			<section class="hst-card" data-studio-part="add" :aria-label="copy.addMenu"><StudioCans/></section>
			<section class="hst-card" data-grow="true" :data-aimed="dragging || undefined"><StudioPicker v-if="pick" :key="pick" :kind="pick"/><StudioOrder v-else/></section>
		</div>
		<section :class="[phone ? $style.phonePreview : 'hst-card', $style.preview]" data-grow="true" data-studio-part="preview" :aria-label="copy.sidebarPreview">
			<div v-if="!phone" class="hst-cardhead">
				<h2><span class="hst-mark"><i class="ti ti-layout-sidebar"></i></span>{{ copy.preview }}<small>{{ previewCount }}</small></h2>
				<button type="button" class="_button hst-small" data-studio-opener aria-haspopup="true" :aria-expanded="menu?.kind === 'copy'" :aria-label="copy.copyOrder" :title="copy.copyOrder" @click="toggleMenu('copy', $event)"><i :class="menu?.kind === 'copy' ? 'ti ti-x' : 'ti ti-copy'"></i><span :class="$style.roomy">{{ copy.copyOrder }}</span></button>
				<button type="button" class="_button hst-icon" :aria-pressed="deleteMode" :aria-label="deleteMode ? copy.finishEditing : copy.deleteSeveral" :title="deleteMode ? copy.finishEditing : copy.deleteSeveral" @click="deleteMode = !deleteMode"><i :class="deleteMode ? 'ti ti-check' : 'ti ti-trash-x'"></i></button>
			</div>
			<StudioPreview @search="runPreviewSearch"/>
		</section>
		<div v-if="!phone" :class="$style.column">
			<section class="hst-card" data-grow="true" data-studio-part="settings" :aria-label="copy.studioSettingsAria">
				<div class="hst-tabs" role="tablist"><button v-for="item in tabs" :key="item.value" type="button" class="_button" role="tab" :aria-selected="tab === item.value" @click="tab = item.value"><i :class="item.icon"></i>{{ item.label }}</button></div>
				<div :key="`${tab}:${tab === 'item' ? selectedId : ''}`" class="hst-panel hst-scroll" role="tabpanel">
					<StudioItemPanel v-if="tab === 'item'"/>
					<StudioMenuPanel v-else-if="tab === 'menu'"/>
					<StudioSavePanel v-else @transfer="openSettingsTransfer" @roles="openRoleSettings"/>
				</div>
			</section>
		</div>
	</main>

	<template v-if="phone">
		<div v-if="dragging" class="hst-trash hst-dropbar" data-studio-trash :data-on="studio.drag.target.value?.remove || undefined"><i class="ti ti-trash-x"></i>{{ copy.dropHereToDelete }}</div>
		<nav class="hst-nav" data-studio-part="nav" :data-hidden="dragging || undefined" :aria-label="copy.studioSettingsAria">
			<button type="button" class="_button" :aria-expanded="sheet === 'order'" @click="toggleSheet('order')"><i :class="sheet === 'order' ? 'ti ti-x' : 'ti ti-arrows-sort'"></i>{{ copy.order }}</button>
			<button type="button" class="_button" :aria-expanded="sheet === 'menu'" @click="toggleSheet('menu')"><i :class="sheet === 'menu' ? 'ti ti-x' : 'ti ti-adjustments-horizontal'"></i>{{ copy.overall }}</button>
			<button type="button" class="_button hst-plus" :aria-expanded="sheet === 'add'" :aria-label="sheet === 'add' ? copy.close : copy.add" :title="sheet === 'add' ? copy.close : copy.add" @click="toggleSheet('add')"><i class="ti ti-plus"></i></button>
			<button type="button" class="_button" :aria-pressed="deleteMode" @click="deleteMode = !deleteMode; sheet = null"><i :class="deleteMode ? 'ti ti-check' : 'ti ti-trash-x'"></i>{{ deleteMode ? copy.done : copy.delete }}</button>
			<button type="button" class="_button" :data-dirty="hasChanges || undefined" @click="studio.save()"><i :class="hasChanges ? 'ti ti-device-floppy' : 'ti ti-check'"></i>{{ hasChanges ? copy.save : copy.saved }}</button>
		</nav>
		<Transition name="hst-sheet">
			<section v-if="sheet" ref="sheetEl" class="hst-sheet" data-studio-float>
				<button type="button" class="_button hst-sheetgrip" :aria-label="copy.close" @click="closeSheet" @pointerdown="startSheetSwipe" @pointerup="endSheetSwipe" @pointercancel="swipeFrom = null"></button>
				<template v-if="sheet === 'add'"><StudioPicker v-if="pick" :key="pick" :kind="pick"/><StudioCans v-else/></template>
				<StudioOrder v-else-if="sheet === 'order'"/>
				<div v-else-if="sheet === 'item'" :key="selectedId ?? ''" class="hst-panel hst-scroll"><StudioItemPanel/></div>
				<template v-else>
					<div class="hst-tabs" role="tablist"><button v-for="item in tabs.slice(1)" :key="item.value" type="button" class="_button" role="tab" :aria-selected="menuTab === item.value" @click="tab = item.value"><i :class="item.icon"></i>{{ item.label }}</button></div>
					<div :key="menuTab" class="hst-panel hst-scroll" role="tabpanel"><StudioSavePanel v-if="menuTab === 'save'" @transfer="openSettingsTransfer" @roles="openRoleSettings"/><StudioMenuPanel v-else/></div>
				</template>
			</section>
		</Transition>
	</template>

	<Transition name="hst-fade">
		<div v-if="menu" ref="menuEl" class="hst-pop" data-studio-float :style="menu.place">
			<template v-if="menu.kind === 'profiles'">
				<div v-for="item in draft.profiles" :key="item.id" class="hst-menuitem" :data-current="item.id === draft.activeProfileId || undefined">
					<button type="button" class="_button" :aria-pressed="item.id === draft.activeProfileId" @click="run(() => studio.activateProfile(item.id))"><i :class="item.id === draft.activeProfileId ? 'ti ti-check' : 'ti ti-bookmark'"></i><span>{{ studioProfileName(item.name) }}</span></button>
					<div v-if="item.id === draft.activeProfileId" class="hst-cap">
						<button type="button" class="_button hst-icon" :aria-label="copy.renameActiveProfile" :title="copy.renameProfile" @click="run(studio.renameProfile)"><i class="ti ti-pencil"></i></button>
						<button type="button" class="_button hst-icon" :disabled="draft.profiles.length <= 1" :aria-label="copy.removeActiveProfile" :title="copy.deleteProfile" @click="run(studio.removeProfile)"><i class="ti ti-trash"></i></button>
					</div>
				</div>
				<button type="button" class="_button hst-menuitem" :disabled="draft.profiles.length >= profileLimit" @click="run(studio.addProfile)"><i class="ti ti-plus"></i><span>{{ copy.addProfile }}<small>{{ copyx.profileUsage({ count: draft.profiles.length.toString(), limit: profileLimit.toString() }) }}</small></span></button>
			</template>
			<button v-for="item in menu.kind === 'profiles' ? [] : menuActions" :key="item.icon" type="button" class="_button hst-menuitem" @click="run(item.run)"><i :class="item.icon"></i><span>{{ item.label }}<small v-if="item.text">{{ item.text }}</small></span></button>
		</div>
	</Transition>
	<Transition name="hst-fade"><div v-if="notice" class="hst-toast" role="status" data-studio-float><span>{{ notice }}</span><button type="button" class="_button" @click="studio.undo()">{{ copy.restore }}</button></div></Transition>

	<Teleport to="body">
		<div v-show="!inHataGoes || hataGoesHost?.active.value" class="hst-skin" :class="$style.teleportTheme" :style="skin" :data-phone="phone || undefined" :data-ui-s="isUiS ? 'true' : undefined" @keydown.tab="keepFocus">
			<StudioGuide v-if="tutorialOpen" :screen="rootEl" :phone="phone" @done="finishTutorial"/>
			<StudioWindow v-if="leaveConfirmOpen" icon="ti ti-device-floppy" :title="copy.saveChangesQuestion" :text="copy.unsavedChanges" @cancel="cancelLeave">
				<template #actions><button type="button" class="_button hst-button" @click="cancelLeave">{{ copy.back }}</button><button type="button" class="_button hst-button" @click="confirmLeave(false)">{{ copy.discardAndMove }}</button><button type="button" class="_button hst-button" data-primary="true" @click="confirmLeave(true)">{{ copy.saveAndMove }}</button></template>
			</StudioWindow>
			<StudioWindow v-if="dialog" :key="dialog.title" :icon="dialog.icon" :title="dialog.title" :text="dialog.text" :danger="dialog.danger" @cancel="studio.resolveDialog(false)">
				<input v-if="dialog.kind === 'prompt'" v-model="dialog.value" class="hst-text" maxlength="80" :aria-label="dialog.title" @keydown.enter="submitPrompt">
				<span v-if="dialog.kind === 'select'" class="hst-select" data-wide="true"><select v-model="dialog.value" :aria-label="dialog.title"><option v-for="option in dialog.options" :key="option.value" :value="option.value">{{ option.label }}</option></select><i class="ti ti-chevron-down"></i></span>
				<template #actions><button v-if="dialog.cancelLabel" type="button" class="_button hst-button" @click="studio.resolveDialog(false)">{{ dialog.cancelLabel }}</button><button type="button" class="_button hst-button" :data-danger="dialog.danger || undefined" :data-primary="!dialog.danger || undefined" @click="studio.resolveDialog(true)">{{ dialog.confirmLabel }}</button></template>
			</StudioWindow>
		</div>
	</Teleport>
</div>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import type { CSSProperties } from 'vue';
import StudioCans from '@/components/hata-side-studio/StudioCans.vue';
import StudioGuide from '@/components/hata-side-studio/StudioGuide.vue';
import StudioItemPanel from '@/components/hata-side-studio/StudioItemPanel.vue';
import StudioMenuPanel from '@/components/hata-side-studio/StudioMenuPanel.vue';
import StudioOrder from '@/components/hata-side-studio/StudioOrder.vue';
import StudioPicker from '@/components/hata-side-studio/StudioPicker.vue';
import StudioPreview from '@/components/hata-side-studio/StudioPreview.vue';
import StudioSavePanel from '@/components/hata-side-studio/StudioSavePanel.vue';
import StudioWindow from '@/components/hata-side-studio/StudioWindow.vue';
import { createStudio, provideStudio, studioProfileName } from '@/components/hata-side-studio/studio.js';
import '@/components/hata-side-studio/studio.scss';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { miLocalStorage } from '@/local-storage.js';
import { claimAchievement } from '@/utility/achievements.js';
import * as os from '@/os.js';
import { HK3_THEME_CONTEXT } from '@/components/hataskey3/hk3-theme.js';
import { hataLookOverrideKey, hataLookVars, hataLookView, isLightHataLook, useHataLook } from '@/utility/hata-look.js';
import { HATA_GOES_HOST, HATA_GOES_LEAVE_GUARDS } from '@/utility/hatagoes-context.js';
import { hatagoesAddress, isHatagoesPath } from '@/utility/hatagoes-navigation.js';
import { useHataGoesPopup } from '@/utility/hatagoes-popup.js';
import { holdPopstate } from '@/utility/popstate-hold.js';
import { store } from '@/store.js';
import { usePageHeaderHost } from '@/utility/page-header-host.js';

/** この幅以下は、スマホの並び（2 段の見出し・下のナビ・下から出る板） */
const PHONE_WIDTH = 800;

const copy = i18n.ts._hata._hataSideStudio._main;
const copyx = i18n.tsx._hata._hataSideStudio._main;
const hk3ThemeContext = inject(HK3_THEME_CONTEXT, null);
const hataGoesHost = inject(HATA_GOES_HOST, null);
const inHataGoes = hataGoesHost != null;
const isUiS = hk3ThemeContext != null;
const popup = useHataGoesPopup();
const pageRouter = useRouter();
const studioRouter = inHataGoes ? pageRouter : mainRouter;
const isHatasabaDeckUi = computed(() => miLocalStorage.getItem('ui') === 'simple' && prefer.r['simpleUi.deckMode'].value === true);

// 枠の色は Hatask のテーマ。UI S では UI S の色（studio.scss が --hk3-* から割り当てる）
const look = useHataLook({ followClientTheme: true });
const lookView = hataLookView(look, inject(hataLookOverrideKey, null));
const theme = computed(() => hataGoesHost?.newLook?.value ?? lookView.look());
const previewDark = computed(() => hk3ThemeContext ? hk3ThemeContext.value['color-scheme'] === 'dark' : store.r.darkMode.value);
const dark = computed(() => isUiS ? previewDark.value : !isLightHataLook(theme.value));
const skin = computed<CSSProperties>(() => hk3ThemeContext ? hk3ThemeContext.value : { ...hataLookVars(theme.value), colorScheme: dark.value ? 'dark' : 'light' });

const studio = provideStudio(createStudio({ isUiS, dark, previewDark }));
const { canRedo, canUndo, deleteMode, dialog, draft, editMode, hasChanges, notice, phone, pick, profile, profileLimit, selectedId, sheet, tab } = studio;
const dragging = computed(() => studio.drag.dragging.value != null);

const modes = [
	{ value: 'expanded', label: copy.expanded, icon: 'ti ti-layout-sidebar-left-expand' },
	{ value: 'collapsed', label: copy.collapsed, icon: 'ti ti-layout-sidebar-left-collapse' },
] as const;
const tabs = [
	{ value: 'item', label: copy.item, icon: 'ti ti-pointer' },
	{ value: 'menu', label: copy.overall, icon: 'ti ti-layout-sidebar' },
	{ value: 'save', label: copy.save, icon: 'ti ti-device-floppy' },
] as const;
const menuTab = computed(() => tab.value === 'save' ? 'save' : 'menu');
const previewCount = computed(() => {
	const { buttons, groups, widgets } = studio.counts.value;
	return editMode.value === 'collapsed'
		? copyx.collapsedPreviewCount({ buttons: buttons.toString() })
		: copyx.expandedPreviewCount({ buttons: buttons.toString(), groups: groups.toString(), widgets: widgets.toString() });
});

// ===== 画面の幅 =====
const rootEl = ref<HTMLElement | null>(null);
let widthObserver: ResizeObserver | null = null;

function measure() {
	const width = rootEl.value?.clientWidth ?? 0;
	if (width > 0) phone.value = width <= PHONE_WIDTH;
}

watch(phone, value => {
	// 並びが変わると、開いていた物の置き場も変わる
	studio.drag.cancel();
	closeMenu();
	sheet.value = value && selectedId.value ? 'item' : null;
	if (selectedId.value) void nextTick(() => { if (selectedId.value) studio.drag.reveal(selectedId.value); });
});

// ===== メニュー =====
type MenuKind = 'profiles' | 'copy' | 'more';
const menu = ref<{ kind: MenuKind; place: CSSProperties } | null>(null);
const menuEl = ref<HTMLElement | null>(null);
let menuOpener: HTMLElement | null = null;
const menuActions = computed(() => [
	{ icon: 'ti ti-layout-sidebar-left-collapse', label: copy.expandedToCollapsed, text: copy.copyButtonsIntoOneColumn, run: () => studio.copyLayout('expandedToCollapsed') },
	{ icon: 'ti ti-layout-sidebar-left-expand', label: copy.collapsedToExpanded, text: copy.copyCollapsedOrderToExpanded, run: () => studio.copyLayout('collapsedToExpanded') },
	{ icon: 'ti ti-list-check', label: copy.importCurrentOrder, text: copy.applyExistingSidebarSettings, run: studio.importCurrentSidebar },
	...(menu.value?.kind === 'more' ? [
		{ icon: 'ti ti-restore', label: copy.restoreDefaults, text: '', run: studio.resetProfile },
		...($i?.policies.canUseUiC ? [{ icon: 'ti ti-messages', label: i18n.ts._hata._uiC.editStudio, text: '', run: editUiC }] : []),
		{ icon: 'ti ti-help', label: copy.howToUse, text: '', run: startTutorial },
	] : []),
]);

function toggleMenu(kind: MenuKind, event: MouseEvent) {
	if (menu.value?.kind === kind || !rootEl.value) {
		closeMenu();
		return;
	}
	menuOpener = event.currentTarget as HTMLElement;
	const button = menuOpener.getBoundingClientRect();
	const root = rootEl.value.getBoundingClientRect();
	menu.value = {
		kind,
		place: {
			top: `${button.bottom - root.top + 8}px`,
			maxHeight: `${root.bottom - button.bottom - 18}px`,
			...(kind === 'profiles' && !phone.value ? { left: `${button.left - root.left}px` } : { right: `${root.right - button.right}px` }),
		},
	};
	// 板は画面の終わりにあるので、開いたら中へ、閉じたら元のボタンへフォーカスを移す
	void nextTick(() => menuEl.value?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true }));
}

function closeMenu() {
	if (menuEl.value?.contains(window.document.activeElement)) menuOpener?.focus({ preventScroll: true });
	menu.value = null;
}

function closeMenuOutside(event: MouseEvent) {
	const target = event.target as Element;
	if (menu.value && !menuEl.value?.contains(target) && !target.closest('[data-studio-opener]')) closeMenu();
}

function run(action: () => unknown) {
	closeMenu();
	void action();
}

function submitPrompt(event: KeyboardEvent) {
	if (!event.isComposing) studio.resolveDialog(true); // 変換の確定の Enter では閉じない
}

// ===== スマホの板 =====
const sheetEl = ref<HTMLElement | null>(null);
const swipeFrom = ref<number | null>(null);

function toggleSheet(kind: 'order' | 'menu' | 'add') {
	pick.value = null;
	sheet.value = sheet.value === kind ? null : kind;
}

function closeSheet() {
	pick.value = null;
	if (sheet.value === 'item') studio.deselect();
	else sheet.value = null;
}

function startSheetSwipe(event: PointerEvent) {
	swipeFrom.value = event.clientY;
	(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function endSheetSwipe(event: PointerEvent) {
	if (swipeFrom.value != null && event.clientY - swipeFrom.value > 40) closeSheet();
	swipeFrom.value = null;
}

// ===== ほかの画面・窓 =====
function editUiC() {
	if (!$i?.policies.canUseUiC) return;
	const { dispose } = popup(defineAsyncComponent(() => import('@/ui/chat/StudioDialog.vue')), {}, { closed: () => dispose() });
}

function openSettingsTransfer() {
	const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkHataSettingsTransfer.vue')), {}, { closed: () => dispose() });
}

function openRoleSettings() {
	studioRouter.push('/admin/roles');
}

function runPreviewSearch(query: string) {
	const normalized = query.trim();
	studioRouter.pushByPath(normalized ? `/search?q=${encodeURIComponent(normalized)}` : '/search');
}

// ===== 使い方 =====
const tutorialOpen = ref(false);

function startTutorial() {
	closeMenu();
	sheet.value = null;
	tutorialOpen.value = true;
}

function finishTutorial(skipped: boolean) {
	tutorialOpen.value = false;
	miLocalStorage.setItem('hataSideStudioTutorialDone', '1');
	claimAchievement('hataSideStudioPioneer');
	if (!skipped) os.toast(copy.studioReady, 'ti ti-confetti');
}

// ===== 離脱の確認 =====
const leaveConfirmOpen = ref(false);
const pendingPath = ref<string | null>(null);
/** 確認のあとの移り方。shell は、Hatask の殻の「もどる」の続き（pendingShellLeave） */
type LeaveMode = 'push' | 'replace' | 'back' | 'shell';
const pendingNavigationMode = ref<LeaveMode>('push');
const previousNavHook = studioRouter.navHook;
let bypassNavigation = false;
let leavingBack = false;
let pendingShellLeave: (() => void) | null = null;
let studioPageActive = true;
const studioNavHook: NonNullable<typeof studioRouter.navHook> = (fullPath, flag) => {
	if (studioPageActive && !bypassNavigation && hasChanges.value && (!inHataGoes || hataGoesHost.active.value)) {
		askLeave(fullPath, 'push');
		return true;
	}
	return previousNavHook?.(fullPath, flag) ?? false;
};
studioRouter.navHook = studioNavHook;

/** ブラウザーの「戻る」で、この画面から離れるか。デッキのウィンドウや UI V の中では、「戻る」はこの画面のものではない */
function catchesBack(): boolean {
	if (!inHataGoes) return pageRouter === mainRouter;
	return hataGoesHost.active.value && !hataGoesHost.windowed?.value && isHatagoesPath(mainRouter.getCurrentFullPath());
}

let heldBackPath: string | null = null;
const releasePopstate = holdPopstate(fullPath => {
	if (leavingBack) {
		leavingBack = false;
		return false;
	}
	if (!studioPageActive || !hasChanges.value || !catchesBack() || fullPath === hatagoesAddress(mainRouter.getCurrentFullPath())) return false;
	heldBackPath = fullPath;
	return true;
});

/** popstate は取り消せないので、アドレスを積み直してから聞く。戻る先は、積み直した項目のすぐ下にある */
function onPopstate() {
	if (heldBackPath == null) return;
	const path = heldBackPath;
	heldBackPath = null;
	window.history.pushState(window.history.state, '', hatagoesAddress(mainRouter.getCurrentFullPath()));
	settleBeforeLeave();
	askLeave(path, 'back');
}

/** この画面の外から離れるときは、つかんでいる物や開いている窓が残っていることがある */
function settleBeforeLeave() {
	studio.drag.cancel();
	studio.resolveDialog(false);
	closeMenu();
	tutorialOpen.value = false;
}

/** Hatask の殻の「もどる」。外側のルーターで置き換えるので navHook を通らず、殻から先に聞かれる */
const leaveGuards = inject(HATA_GOES_LEAVE_GUARDS, null);

function guardShellLeave(leave: () => void): boolean {
	if (!studioPageActive || !hataGoesHost?.active.value || !hasChanges.value) return false;
	settleBeforeLeave();
	askLeave(null, 'shell');
	pendingShellLeave = leave;
	return true;
}

leaveGuards?.add(guardShellLeave);

function askLeave(path: string | null, mode: LeaveMode) {
	pendingShellLeave = null;
	pendingPath.value = path;
	pendingNavigationMode.value = mode;
	leaveConfirmOpen.value = true;
}

function cancelLeave() {
	pendingShellLeave = null;
	pendingPath.value = null;
	pendingNavigationMode.value = 'push';
	leaveConfirmOpen.value = false;
}

function navigatePending() {
	const path = pendingPath.value ?? '/settings/hata-custom';
	const mode = pendingNavigationMode.value;
	const shellLeave = pendingShellLeave;
	cancelLeave();
	if (mode === 'shell') {
		shellLeave?.();
		return;
	}
	if (mode === 'back') {
		leavingBack = true;
		window.history.back();
		return;
	}
	bypassNavigation = true;
	try {
		if (mode === 'replace' && path === '/settings/hata-custom') studioRouter.replace('/settings/hata-custom');
		else studioRouter.pushByPath(path);
	} finally {
		bypassNavigation = false;
	}
}

function confirmLeave(saveFirst: boolean) {
	if (saveFirst && !studio.save()) return;
	navigatePending();
}

function closeStudio() {
	if (hasChanges.value) askLeave('/settings/hata-custom', 'replace');
	else studioRouter.replace('/settings/hata-custom');
}

function onBeforeUnload(event: BeforeUnloadEvent) {
	if (!studioPageActive || !hasChanges.value) return;
	event.preventDefault();
	event.returnValue = '';
}

/** 窓が開いている間、Tab を窓の外へ出さない */
function keepFocus(event: KeyboardEvent) {
	const panel = (event.target as Element).closest('[role="dialog"]');
	const items = [...panel?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select') ?? []];
	const from = event.shiftKey ? items[0] : items.at(-1);
	if (event.target !== from && !(event.shiftKey && event.target === panel)) return;
	event.preventDefault();
	(event.shiftKey ? items.at(-1) : items[0])?.focus();
}

/** Esc は、いちばん手前に開いている物から 1 つずつ閉じる */
function onKeydown(event: KeyboardEvent) {
	if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !studioPageActive || (inHataGoes && !hataGoesHost.active.value)) return;
	if (dialog.value) studio.resolveDialog(false);
	else if (leaveConfirmOpen.value) cancelLeave();
	else if (tutorialOpen.value) finishTutorial(true);
	else if (menu.value) closeMenu();
	else if (pick.value) pick.value = null;
	else if (sheet.value) closeSheet();
	else if (deleteMode.value) deleteMode.value = false;
	else return;
	event.preventDefault();
	event.stopPropagation();
}

window.addEventListener('beforeunload', onBeforeUnload);
window.addEventListener('popstate', onPopstate);
window.addEventListener('keydown', onKeydown);
onMounted(() => {
	if (!isUiS) void look.load();
	measure();
	if (typeof ResizeObserver !== 'undefined' && rootEl.value) {
		widthObserver = new ResizeObserver(measure);
		widthObserver.observe(rootEl.value);
	}
	if (miLocalStorage.getItem('hataSideStudioTutorialDone') !== '1') startTutorial();
});
// RouterView keeps editors alive after navigation. Their retained hook must
// pass through while another page is visible, then protect edits on re-entry.
onActivated(() => { studioPageActive = true; leavingBack = false; });
onDeactivated(() => {
	studioPageActive = false;
	studio.drag.cancel();
	studio.resolveDialog(false);
	closeMenu();
	cancelLeave();
	tutorialOpen.value = false; // Teleport の中身は裏に回っても残り、次の画面を覆う
});
onBeforeUnmount(() => {
	studioPageActive = false;
	widthObserver?.disconnect();
	if (studioRouter.navHook === studioNavHook) studioRouter.navHook = previousNavHook;
	releasePopstate();
	leaveGuards?.delete(guardShellLeave);
	window.removeEventListener('beforeunload', onBeforeUnload);
	window.removeEventListener('popstate', onPopstate);
	window.removeEventListener('keydown', onKeydown);
});

// 自前の見出しを出すので、スマホの UI S のタイトルバーを重ねない
usePageHeaderHost(true, { mascot: false });

definePage(() => ({
	title: 'HataSideStudio',
	icon: 'ti ti-layout-sidebar-left-expand',
}));
</script>

<style lang="scss" module>
@font-face {
	font-family: 'Righteous';
	font-style: normal;
	font-weight: 400;
	font-display: swap;
	src: url('/client-assets/Righteous-Regular.woff2') format('woff2');
}

.root {
	container: studio / inline-size;
	position: relative;
	display: flex;
	flex-direction: column;
	/* --MI-page-bottom-inset は、スマホの UI S が下に浮かべるドックの分。下のナビと重ねない */
	height: calc(100cqh - (var(--MI-stickyTop, 0px) + var(--MI-stickyBottom, 0px) + var(--MI-page-bottom-inset, 0px)));
	min-height: 0;
	overflow: clip;
	background: var(--hl-bg-image, none), color-mix(in srgb, var(--hl-bg) var(--bambu-page-alpha, 100%), transparent);
}
.teleportTheme {
	/* Hataskey UI デッキや Hatask の全画面層より上、通知トーストより下。
	   表示域を基準にし、デッキ内の overflow とスタッキングから切り離す。 */
	position: fixed;
	z-index: 3500000;
	inset: 0;
	pointer-events: none;
}

.head { position: relative; z-index: 6; display: flex; flex: none; align-items: center; gap: 16px; padding: 14px 28px 0; }
.headLeft, .headRight { display: flex; flex: 1 1 0; align-items: center; gap: 10px; min-width: max-content; }
.headRight { justify-content: flex-end; gap: 6px; }
.body { display: grid; flex: 1; grid-template-rows: minmax(0, 1fr); grid-template-columns: 300px minmax(0, 1fr) 372px; gap: 14px; min-height: 0; padding: 14px 28px 16px; }
.column { display: flex; flex-direction: column; gap: 14px; min-width: 0; min-height: 0; }

@container studio (max-width: 1120px) {
	.head { gap: 10px; padding-inline: 16px; }
	.body { grid-template-columns: 248px minmax(0, 1fr) 324px; gap: 10px; padding-inline: 16px; }
}

@container studio (max-width: 1300px) {
	.roomy { display: none; }
}

@container studio (max-width: 960px) {
	.head { gap: 8px; padding-inline: 12px; }
	.headLeft { gap: 6px; }
	.headRight { gap: 2px; }
	.body { grid-template-columns: 208px minmax(0, 1fr) 288px; gap: 8px; padding: 12px 12px 12px; }
	.column { gap: 8px; }
	.root :global(.hst-card) { padding: 12px; }
	.preview:global(.hst-card) { padding-inline: 8px; }
	.root :global(.hst-options[data-tall]):has(button:nth-child(4)) { display: grid; grid-template-columns: 1fr 1fr; }
	.preview h2 small { display: none; }
}

.root[data-phone] {
	.head { gap: 8px; padding: 10px 10px 8px; }
	.headLeft, .headRight { flex: none; min-width: 0; }
	.body { display: flex; padding: 0 12px; }
}
.title { flex: 1; min-width: 0; margin: 0; overflow: hidden; font: 400 18px/1.2 'Righteous', system-ui, sans-serif; letter-spacing: .01em; text-overflow: ellipsis; white-space: nowrap; }
.second {
	position: relative;
	z-index: 5;
	display: flex;
	flex: none;
	align-items: center;
	gap: 6px;
	margin: 0 10px 8px;

	> :global(.hst-case) { flex: 1; gap: 0; height: 52px; padding: 4px; }
	:global(.hst-mode) { flex: 1; height: 42px; }
	> :global(.hst-pill) { gap: 6px; max-width: 168px; height: 52px; }
	b { font-size: 13px; }
}
.phonePreview { display: flex; flex: 1; min-width: 0; min-height: 0; }
.preview { min-width: 0; }
</style>
