<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
アプリの板の中身（設計 6.5.1。モック ui/snap-page.js の写しの代わりに、本物の画面を描く）。VPageHost が板の入れ物へ Teleport で置く。
  - Hatask の種類（ホーム・カレンダー・ToDo・きもち・ごはん・おはな）・Hatady・HataFeed は、本物の HatagoesPane（pages.ts の PAGE_PATHS の道筋）
  - 通知は、本物の pages/notifications.vue
HatagoesPane に渡す値と知らせの受け方は、本物の HataGoes の外枠（pages/hatagoes.vue）が HatagoesPane を使う形に合わせる。
見た目はいつも夜（Night）と暗い既定のテーマで、ガラスの層をかける（VDarkGlass。Review Focus 2）。並びは板の縦横で PC とスマホを行き来する（Review Focus 4）。
Hatady・HataFeed の板だけ、上の端に外枠の置き場の帯（VAppBand）を置き、帯と中身を合わせて板の大きさにする。
板の外へ出る道（別のアプリ・アプリの外・外枠の共通の画面）は VActions.openRoute へ渡す（臨時のページを開くのは Task 28）。
作成の面（HatagoesCreateHost）は Task 30 が受け持つので、create・closeCreate はまだ受けない。
-->

<template>
<VDarkGlass :page="kind" :portrait="portrait">
	<VAppBand v-if="bandApp" ref="band" :app="bandApp" :wide="!portrait"/>
	<div v-if="pane" :class="c('pane-body')">
		<HatagoesPane
			:app="pane.app"
			:path="panePath"
			:active="active"
			:monochrome="monochrome"
			:appearance="appearance"
			:launcherApps="launcherApps"
			:wide="!portrait"
			:newLook="NIGHT"
			:lookChosen="true"
			:homeLayout="prefs?.homeLayout.value"
			:saveHomeLayout="prefs ? saveHomeLayout : undefined"
			:darkSync="darkSync"
			:feedHeader="hosts.feedHeader"
			:feedCase="hosts.feedCase"
			:feedOverlay="hosts.feedOverlay"
			:hatadyLookActions="hosts.hatadyLookActions"
			:hatadyLookRow2="hosts.hatadyLookRow2"
			:hatadyLookPop="hosts.hatadyLookPop"
			@navigate="onNavigate"
			@shellNavigate="path => goOut(appAddress(path))"
			@notifications="goOut(PAGE_PATHS.notifications)"
			@settings="openAppSettings"
			@register="registerBridge"
			@unregister="unregisterBridge"
			@appearance="appearance = $event"
			@exit="emit('exit')"
			@leave="goOut"
			@openLauncherScreen="openLauncherScreen"
			@openAllApps="goOut(shellAddress('apps'))"
		/>
	</div>
	<div v-else-if="kind === 'notifications'" :class="c('pane-body', '_pageContainer')">
		<!-- active を渡さないと、前もって描いた板・となりの透明な板でも、見ていない通知を既読にしてしまう -->
		<NotificationsPage :active="active"/>
	</div>
</VDarkGlass>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, onMounted, ref, shallowRef, useCssModule, useTemplateRef } from 'vue';
import { V_ACTIONS } from '../inject.js';
import { PAGE_PATHS, appAddress, leaveAddress, paneTarget, shellAddress } from '../pages.js';
import VDarkGlass from './VDarkGlass.vue';
import VAppBand from './VAppBand.vue';
import type { HatagoesApp, HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import type { HataGoesAppearance, HataGoesBridge } from '@/utility/hatagoes-context.js';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import HatagoesPane from '@/components/hatagoes/HatagoesPane.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { provideMetadataReceiver } from '@/page.js';
import { isLightHataLook } from '@/utility/hata-look.js';
import { hatagoesScreenPath } from '@/utility/hatagoes-navigation.js';
import { hatagoesUsageScreensForViewer, rankHatagoesLauncherScreens, recordHatagoesScreenUsage } from '@/utility/hatagoes-launcher-usage.js';
import { useHatagoesPreferences } from '@/utility/hatagoes-preferences.js';
import { hataskHomeDarkSync } from '@/utility/hatask-home-layout.js';
import { readAkatsukiUsage } from '@/utility/hatask-akatsuki-usage.js';

const NotificationsPage = defineAsyncComponent(() => import('@/pages/notifications.vue'));

/** 板の中の新しい見た目は、使う人が選んだテーマではなく、いつも夜（設計 6.5.1） */
const NIGHT: HataLookTheme = 'night';

const props = withDefaults(defineProps<{
	uid: string;
	kind: string;
	portrait: boolean;
	/** 輪がこの板で止まっている（HatagoesPane の active・paneActive） */
	active?: boolean;
}>(), {
	active: false,
});

const emit = defineEmits<{
	/** 中の画面が閉じた（HatagoesPane の exit）。焚き火へ戻るのは VPageHost */
	exit: [];
}>();

const css = useCssModule();
/** モジュールの class と、素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const actions = inject(V_ACTIONS, null);
/** 板の外の画面を開く（臨時のページ。Task 28） */
const goOut = (path: string) => actions?.openRoute(path);
/** 操作の知らせ（右上の島） */
const say = (text: string) => actions?.toast(text);

// 板の中の本物の画面の見出し（definePage）は、UI V の見出し（窓の題）へ渡さない。窓の題は本体の住所の画面が決める
provideMetadataReceiver(() => {});

const pane = computed(() => paneTarget(props.kind));
/** ペインの中で移った道筋（外枠の navigateFromPane が slot.path を書き替えるのと同じ） */
const movedPath = ref<string | null>(null);
const panePath = computed(() => movedPath.value ?? pane.value?.path ?? '');
const bandApp = computed(() => (pane.value?.app === 'hatady' || pane.value?.app === 'hatafeed' ? pane.value.app : null));

const band = useTemplateRef<InstanceType<typeof VAppBand>>('band');
const NO_HOSTS = { hatadyLookActions: null, hatadyLookRow2: null, hatadyLookPop: null, feedHeader: null, feedCase: null, feedOverlay: null };
const hosts = computed(() => band.value?.hosts ?? NO_HOSTS);

/** 夜の見た目は暗い地なので、ロゴは単色（外枠の brandOnDark と同じ決め方） */
const monochrome = !isLightHataLook(NIGHT);
const appearance = shallowRef<HataGoesAppearance | undefined>(undefined);

// よく使う画面（外枠の launcherApps と同じ並べ方）
const screens: readonly HatagoesCatalogEntry[] = $i ? hatagoesUsageScreensForViewer({ isAdmin: $i.isAdmin, isModerator: $i.isModerator, policies: $i.policies as Record<string, unknown> }) : [];
const launcherUsage = ref(readAkatsukiUsage($i?.id));
const launcherApps = computed(() => rankHatagoesLauncherScreens(screens, launcherUsage.value));

// ホームの並び（外枠の HataGoes の設定の homeV4）。ホームの板だけが読み、並べ替えを保存する。
// 板の種類は uid ごとに決まっていて変わらない（VPageHost は uid で描き分ける）ので、作るときに 1 度だけ見る
// eslint-disable-next-line vue/no-setup-props-reactivity-loss
const prefs = props.kind === 'home' ? useHatagoesPreferences() : null;
onMounted(() => {
	if (prefs && $i) void prefs.load();
});
/** Hatady・HataFeed のダーク連動。ホームはホームの並びの設定と夜の見た目から（外枠と同じ）、ほかの板はいつも暗い表示にそろえる */
const darkSync = computed(() => (prefs ? hataskHomeDarkSync(prefs.homeLayout.value, NIGHT) : true));

async function saveHomeLayout(layout: HataskHomeLayout): Promise<void> {
	// 渡すのはホームの板だけ（外枠の HatagoesPane も、渡されていなければ保存を断る）
	if (!prefs) throw new Error('Home layout cannot be saved here');
	try {
		await prefs.save('homeV4', layout);
	} catch (error) {
		say(i18n.ts._hata._hatask._shell.couldNotSaveHome);
		throw error;
	}
}

function onNavigate(path: string) {
	const target = pane.value;
	if (!target) return;
	const out = leaveAddress(path, target);
	if (out == null) movedPath.value = path;
	else goOut(out);
}

// アプリの口（外枠の registerBridge・unregisterBridge と同じ。別の口を外す知らせでは、今の口を外さない）
const bridges = new Map<HatagoesApp, HataGoesBridge>();

function registerBridge(app: HatagoesApp, bridge: HataGoesBridge) {
	bridges.set(app, bridge);
}

function unregisterBridge(app: HatagoesApp, bridge: HataGoesBridge) {
	if (bridges.get(app) === bridge) bridges.delete(app);
}

/** アプリの設定。Hatask は外枠の設定の画面、ほかはそのアプリの口（外枠の openAppSettings と同じ） */
async function openAppSettings(app: HatagoesApp, section?: string): Promise<boolean> {
	if (app === 'hatask') {
		goOut(shellAddress('settings'));
		return true;
	}
	try {
		const bridge = bridges.get(app);
		if (!bridge) throw new Error('bridge');
		await bridge.openSettings(section);
		return true;
	} catch {
		say(i18n.ts._hata._hatask._shell.couldNotOpenApp);
		return false;
	}
}

/** よく使う画面を開く（外枠の openScreen と同じ分け方。画面へ移るのは板の外へ） */
async function openLauncherScreen(id: string) {
	const screen = screens.find(candidate => candidate.id === id);
	if (!screen) return;
	const record = () => { launcherUsage.value = recordHatagoesScreenUsage($i?.id, screen.id, screens); };
	if (screen.action === 'settings') {
		if (await openAppSettings(screen.app)) record();
		return;
	}
	if (screen.action) {
		try {
			const bridge = bridges.get(screen.app);
			if (!bridge?.openTool) throw new Error('tool');
			await bridge.openTool(screen.action);
			record();
		} catch {
			say(i18n.ts._hata._hatask._shell.couldNotOpenScreen);
		}
		return;
	}
	// HataIgo などは HataGoes の中で展開せず、独立した画面へ移る
	if (screen.standalone) {
		record();
		goOut(screen.path);
		return;
	}
	goOut(appAddress(hatagoesScreenPath(screen)));
}
</script>

<style lang="scss" module>
/* 本物の画面（帯の下の残りを埋める。外枠の .appPane と同じく、高さは板が決める） */
.pane-body {
	flex: 1 1 0;
	min-height: 0;
	position: relative;
}
</style>
