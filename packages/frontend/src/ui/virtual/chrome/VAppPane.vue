<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
板の中の本物の HataGoes のペイン（設計 6.5.1）。アプリの板（VGlassPage）とお気に入りのページ（VFavoritesPage）が使う。
HatagoesPane に渡す値と知らせの受け方は、本物の HataGoes の外枠（pages/hatagoes.vue）が HatagoesPane を使う形に合わせる。
  - 新しい見た目はいつも夜（Night）。ロゴは単色、見た目（appearance）は受け取ってペインへ渡し返す
  - よく使う画面（launcherApps）は外枠と同じ並べ方
  - 板の外へ出る道（別のアプリ・アプリの外・外枠の共通の画面）は VActions.openRoute へ渡す（輪のページか臨時のページを開く。data/route-flow.ts）
  - 同じペインの中でも、別の種類の板の住所（PAGE_PATHS。カレンダーの板から ToDo へなど）へ移ったら、その板を開き、この板はもとの道筋に戻す
    （置き換え（replace）は画面が自分で直した道筋なので、ほかの板へ回さず、板の中に残す）
  - 戻るの口（defineExpose の canGoBack・goBack。use-v-history.ts の VBoardNav）：同じペインの中で進む（push）たびに、進む前の道筋を積んで moved を出す。
    置き換え（replace）は積まずに今の所を差し替え、別の種類の板へ回したとき（movedPath をいったん入れて戻す動き）と板の外へ出たときは積まない。
    goBack は 1 つ前の道筋をペインへ渡す（ペインは syncing のまま自分のルーターを置き換えるので、navigate は出ない）。最初の道筋なら戻れない。
  - アプリの口（register・unregister）と、アプリの設定・よく使う画面を開く処理は外枠と同じ。
    ただし、口がまだないアプリ（ホームの板から開く Hatady・HataFeed の設定）は、外枠のように裏でアプリを組めないので、そのアプリの板を開く
  - 作成の口（defineExpose の create。＋ の追加メニューが VPageHost の createOf で引く）と、ペインの create・closeCreate：
    外枠の create と同じ分け方。きもち・ごはんはそのタブへ、おはな・料理はおはな・レシピのタブへ（別の種類の板の住所ならその板を開く）、
    ほかはアプリの口の create へ。Hatask は作成の面（VBoardCreate。外枠と同じ HatagoesCreateHost）を開き、そこへ入力欄を描いてもらう。
    口がまだないなら登録を待ち（外枠の ensureBridge と同じ 20 秒）、口のないほかのアプリは、外枠のように裏でアプリを組めないので、そのアプリの板を開く。
    作成の面は Esc の積み重ね（esc.ts）に入り（ブラウザの戻るで閉じる）、板を離れたら（active が false）閉じる。
-->

<template>
<HatagoesPane
	:app="target.app"
	:path="panePath"
	:active="active"
	:monochrome="monochrome"
	:appearance="appearance"
	:launcherApps="launcherApps"
	:wide="wide"
	:newLook="NIGHT"
	:lookChosen="true"
	:homeLayout="homeLayout"
	:saveHomeLayout="saveHomeLayout"
	:darkSync="darkSync"
	:feedHeader="places.feedHeader"
	:feedCase="places.feedCase"
	:feedOverlay="places.feedOverlay"
	:hatadyLookActions="places.hatadyLookActions"
	:hatadyLookRow2="places.hatadyLookRow2"
	:hatadyLookPop="places.hatadyLookPop"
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
	@create="create"
	@closeCreate="closeCreate"
	@mode="mode = $event"
/>
<VBoardCreate v-if="target.app === 'hatask'" ref="createBox" :open="createOpen" :mode="mode" :appearance="appearance" @close="closeCreate"/>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, useTemplateRef, watch } from 'vue';
import { V_ACTIONS } from '../inject.js';
import { escStack } from '../esc.js';
import VBoardCreate from './VBoardCreate.vue';
import { PAGE_PATHS, appAddress, leaveAddress, pageKindOf, shellAddress } from '../pages.js';
import type { PaneTarget } from '../pages.js';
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
import { hataskHomeDarkSync } from '@/utility/hatask-home-layout.js';
import { readAkatsukiUsage } from '@/utility/hatask-akatsuki-usage.js';
import { loadHataskRecapStatus } from '@/utility/hatask-recap-status.js';

/** 外枠の置き場（Hatady・HataFeed の板の帯。VAppBand の hosts と同じ名前） */
export type VAppPaneHosts = {
	hatadyLookActions: HTMLElement | null;
	hatadyLookRow2: HTMLElement | null;
	hatadyLookPop: HTMLElement | null;
	feedHeader: HTMLElement | null;
	feedCase: HTMLElement | null;
	feedOverlay: HTMLElement | null;
};

/** 板の中の新しい見た目は、使う人が選んだテーマではなく、いつも夜（設計 6.5.1） */
const NIGHT: HataLookTheme = 'night';
const NO_HOSTS: VAppPaneHosts = { hatadyLookActions: null, hatadyLookRow2: null, hatadyLookPop: null, feedHeader: null, feedCase: null, feedOverlay: null };

const props = defineProps<{
	/** ペインのアプリと、はじめの道筋（pages.ts の paneTarget） */
	target: PaneTarget;
	/** 輪がこの板で止まっている（HatagoesPane の active・paneActive） */
	active: boolean;
	/** PC の並び（板の幅で決める） */
	wide: boolean;
	/** ホームの並び（ホームを描く板だけ。省くとペインの既定） */
	homeLayout?: HataskHomeLayout;
	/** ホームの並びの保存（渡さなければ、ペインが保存を断る） */
	saveHomeLayout?: (layout: HataskHomeLayout) => Promise<void>;
	/** 外枠の置き場（Hatady・HataFeed の板の帯） */
	hosts?: VAppPaneHosts | null;
}>();

const emit = defineEmits<{
	/** 中の画面が閉じた（HatagoesPane の exit）。焚き火へ戻るのは VPageHost */
	exit: [];
	/** ペインの中で 1 つ進んだ（戻るで戻れる所が 1 つ増えた） */
	moved: [];
}>();

const actions = inject(V_ACTIONS, null);
/** 板の外の画面を開く（輪のページか臨時のページ） */
const goOut = (path: string) => actions?.openRoute(path);
/** 操作の知らせ（右上の島） */
const say = (text: string) => actions?.toast(text);

// 板の中の本物の画面の見出し（definePage）は、UI V の見出し（窓の題）へ渡さない。窓の題は本体の住所の画面が決める
provideMetadataReceiver(() => {});

const places = computed(() => props.hosts ?? NO_HOSTS);

/** ペインの中で移った道筋（外枠の navigateFromPane が slot.path を書き替えるのと同じ） */
const movedPath = ref<string | null>(null);
const panePath = computed(() => movedPath.value ?? props.target.path);
/** 戻る先：同じペインの中で進むたびに、進む前の movedPath を積む（null は最初の道筋） */
const backTrail: Array<string | null> = [];
/** この板の種類（はじめの道筋の住所から。ホームの板は home） */
const ownKind = computed(() => pageKindOf(appAddress(props.target.path)));

/** 夜の見た目は暗い地なので、ロゴは単色（外枠の brandOnDark と同じ決め方） */
const monochrome = !isLightHataLook(NIGHT);
const appearance = shallowRef<HataGoesAppearance | undefined>(undefined);
/** Hatady・HataFeed のダーク連動。ホームの並びがあれば、その設定と夜の見た目から（外枠と同じ）。ほかの板はいつも暗い表示にそろえる */
const darkSync = computed(() => (props.homeLayout ? hataskHomeDarkSync(props.homeLayout, NIGHT) : true));

// よく使う画面（外枠の launcherApps と同じ並べ方）
// computed の中で読むので、Recap の状態が読めたり変わったりすればタイルも変わる
const screens = computed<readonly HatagoesCatalogEntry[]>(() => $i ? hatagoesUsageScreensForViewer({ isAdmin: $i.isAdmin, isModerator: $i.isModerator, policies: $i.policies as Record<string, unknown> }) : []);
const launcherUsage = ref(readAkatsukiUsage($i?.id));
const launcherApps = computed(() => rankHatagoesLauncherScreens(screens.value, launcherUsage.value));
// Recap のタイルを出すか決める状態。板を開いたときに読む（読めたことがあれば API は呼ばない）
onMounted(() => { void loadHataskRecapStatus(); });

function onNavigate(path: string, replace = false) {
	const out = leaveAddress(path, props.target);
	if (out != null) {
		goOut(out);
		return;
	}
	const kind = pageKindOf(appAddress(path));
	if (kind == null || kind === ownKind.value || replace) {
		if (!replace) backTrail.push(movedPath.value);
		movedPath.value = path;
		if (!replace) emit('moved');
		return;
	}
	// ペインはもう自分で移っているので、移った先をいったん渡してから、もとの道筋を渡し直す（ペインが自分のルーターをもとへ置き換える）
	const prev = movedPath.value;
	movedPath.value = path;
	void nextTick(() => { movedPath.value = prev; });
	goOut(appAddress(path));
}

// アプリの口（外枠の registerBridge・unregisterBridge と同じ。別の口を外す知らせでは、今の口を外さない）
const bridges = new Map<HatagoesApp, HataGoesBridge>();

/** 口の登録を待っている作成（外枠の waiting） */
const waiting = new Map<HatagoesApp, Array<() => void>>();

function registerBridge(app: HatagoesApp, bridge: HataGoesBridge) {
	bridges.set(app, bridge);
	for (const done of waiting.get(app) ?? []) done();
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
	const bridge = bridges.get(app);
	if (!bridge) {
		goOut(appAddress(`/${app}`));
		return true;
	}
	try {
		await bridge.openSettings(section);
		return true;
	} catch {
		say(i18n.ts._hata._hatask._shell.couldNotOpenApp);
		return false;
	}
}

// ── 作成（外枠の create・closeCreate・ensureBridge と同じ分け方） ──
/** 口の登録を待つ長さ（外枠の ensureBridge と同じ） */
const BRIDGE_WAIT_MS = 20000;
/** Esc の積み重ねの名前（板ごとに別） */
const createEscId = `board-create-${useId()}`;
const createOpen = ref(false);
/** Hatask のペインのモード（外枠の appModes.hatask） */
const mode = ref<string | undefined>(undefined);
const createBox = useTemplateRef<InstanceType<typeof VBoardCreate>>('createBox');
let createController: AbortController | null = null;

/** 口が登録されるまで待つ（外枠の ensureBridge。裏でアプリを組むところは除く） */
async function waitBridge(app: HatagoesApp, signal: AbortSignal): Promise<HataGoesBridge> {
	if (!bridges.has(app)) await new Promise<void>((resolve, reject) => {
		const cleanup = () => {
			window.clearTimeout(timeout);
			signal.removeEventListener('abort', abort);
			waiting.set(app, (waiting.get(app) ?? []).filter(item => item !== done));
		};
		const timeout = window.setTimeout(() => { cleanup(); reject(new Error('load')); }, BRIDGE_WAIT_MS);
		const done = () => { cleanup(); resolve(); };
		const abort = () => { cleanup(); reject(signal.reason ?? new Error('cancelled')); };
		waiting.set(app, [...(waiting.get(app) ?? []), done]);
		signal.addEventListener('abort', abort, { once: true });
	});
	signal.throwIfAborted();
	const bridge = bridges.get(app);
	if (!bridge) throw new Error('load');
	return bridge;
}

/** 外枠の navigate(hatagoesUrl(path)) の代わり。別の種類の板の住所ならその板を開き、そうでなければ板の中で移る（戻れる） */
function showPath(path: string) {
	const kind = pageKindOf(appAddress(path));
	if (kind != null && kind !== ownKind.value) {
		goOut(appAddress(path));
		return;
	}
	if (panePath.value === path) return;
	backTrail.push(movedPath.value);
	movedPath.value = path;
	emit('moved');
}

/** 作成を開く（外枠の create(app, kind)。PC の外枠と同じく、ごはんもタブへ） */
async function create(app: HatagoesApp, kind: string) {
	if (app === 'hatask' && (kind === 'mood' || kind === 'meal')) {
		closeCreate();
		showPath(`/hatask?tab=${kind}`);
		return;
	}
	if (app === 'hatask' && (kind === 'garden' || kind === 'recipe' || kind === 'cooking')) {
		closeCreate();
		showPath(`/hatask?tab=${kind === 'garden' ? 'garden' : 'recipe'}`);
		return;
	}
	if (app !== props.target.app && !bridges.has(app)) {
		closeCreate();
		goOut(appAddress(`/${app}`));
		return;
	}
	createController?.abort();
	const controller = new AbortController();
	createController = controller;
	if (app === 'hatask' && !createOpen.value) {
		createOpen.value = true;
		escStack.open(createEscId, closeCreate);
	}
	try {
		if (app === 'hatask') await nextTick();
		const bridge = await waitBridge(app, controller.signal);
		controller.signal.throwIfAborted();
		await bridge.create(kind, controller.signal, app === 'hatask' ? createBox.value?.surface() : undefined);
	} catch {
		if (controller.signal.aborted) return;
		say(i18n.ts._hata._hatask._shell.couldNotOpenEditor);
		if (createController === controller) closeCreate();
	}
}

/** 作成を閉じる（外枠の closeCreate） */
function closeCreate() {
	createController?.abort();
	createController = null;
	if (!createOpen.value) return;
	createOpen.value = false;
	escStack.close(createEscId);
}

// 板を離れたら閉じる（隠れた板に作成の面を残さない）
watch(() => props.active, on => { if (!on) closeCreate(); });
onBeforeUnmount(closeCreate);

defineExpose({
	/** 作成を開く（＋ の追加メニュー。外枠の create と同じ値） */
	create(app: HatagoesApp, kind: string): void {
		void create(app, kind);
	},
	/** 最初の道筋から動いているか */
	canGoBack: (): boolean => backTrail.length > 0,
	/** 1 つ前の道筋へ戻る（積まない） */
	goBack(): void {
		if (backTrail.length === 0) return;
		movedPath.value = backTrail.pop() ?? null;
	},
});

/** よく使う画面を開く（外枠の openScreen と同じ分け方。画面へ移るのは板の外へ） */
async function openLauncherScreen(id: string) {
	const screen = screens.value.find(candidate => candidate.id === id);
	if (!screen) return;
	const record = () => { launcherUsage.value = recordHatagoesScreenUsage($i?.id, screen.id, screens.value); };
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
