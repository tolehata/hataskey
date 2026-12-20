<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-28): 案内「Hatask の使い方」「新しくなった Hatask」の見本の絵。
利用者の裁定（2026-11-28）で、本物の部品（ホーム・ToDo・カレンダー・きもち・Apps・じょうろ）に見本の記録を渡して描く。
部品で描けない所（シェルの見出しと下のナビ・設定・おはなの上の段）は、本物のマークアップと CSS を写した。
PC の絵は 1024×640、スマホの絵は 390×780 の「画面」として描き、案内の窓（HyTutorial の previewFit="content"）が枠に合わせて縮める。
絵は見せるだけ：inert で押せない・読み上げない。本人の記録は読まず、通信・保存もしない（通信するカードは出さない設定にしてある）。
-->
<template>
<div :key="`${scene}-${phone}`" :class="$style.root" :data-scene="scene" :data-phone="String(phone)" :style="rootStyle" class="hg-new-home" inert aria-hidden="true">
	<!-- 「画面」を本物の大きさで描き、絵の窓（root）で切り出す・縮める（frame） -->
	<div :class="$style.viewport" :style="viewportStyle">
		<!-- ホーム（使い方の Today・新しいところのデザイン／ホーム／移動） -->
		<HataskTutorialShell v-if="scene === 'today' || scene === 'home' || scene === 'design' || scene === 'nav'" :layout="layout" view="home" :unread="scene === 'nav' ? 3 : 0" :mark="scene === 'nav' ? (phone ? 'nav' : 'bell') : null">
			<div :class="$style.homeScroll">
				<HataskNewHome
					:theme="look" :layout="layout" :now="sample.now" :actions="htsActions"
					:events="sample.events" :todos="sample.todos" :folders="sample.folders" :moods="sample.moods" :meals="sample.meals"
					:flower="sample.flower" :rsvps="sample.rsvps" :counts="sample.counts" :countsKnown="true" :tools="sample.tools"
				/>
			</div>
		</HataskTutorialShell>
	
		<!-- ToDo -->
		<HataskTutorialShell v-else-if="scene === 'todo'" :layout="layout" view="screen" title="ToDo">
			<div :class="$style.screen">
				<HataskTodoPlanner
					theme="look" :colorMode="colorMode" view="all" :items="todoItems" :labels="todoLabels" :filters="todoFilters"
					:viewCounts="{ today: 1, upcoming: 2, overdue: 0, priority: 1, all: 3, completed: 1 }" sort="manual" :embedded="true"
				/>
			</div>
		</HataskTutorialShell>
	
		<!-- カレンダー（使い方）・予定と ToDo（新しいところ） -->
		<HataskTutorialShell v-else-if="scene === 'calendar' || scene === 'plans'" :layout="layout" view="screen" :title="exampleCopy.calendar" :unread="scene === 'plans' ? 1 : 0" :mark="scene === 'plans' ? 'bell' : null">
			<div :class="$style.screen">
				<HataskCalendarPlanner
					theme="look" :colorMode="colorMode" view="month" :title="calendarTitle" :weekdays="weekdays" :days="calendarDays" :labels="calendarLabels" :embedded="true"
				/>
			</div>
		</HataskTutorialShell>
	
		<!-- きもち・ごはん -->
		<HataskTutorialShell v-else-if="scene === 'records'" :layout="layout" view="screen" :title="exampleCopy.mood">
			<div :class="$style.screen">
				<HataskJournal theme="look" kind="mood" :entries="moodEntries" :writable="true" :motion="false" :showCaptureHint="false" :showScores="true" :save="noopSave" :remove="noopRemove"/>
			</div>
		</HataskTutorialShell>
	
		<!-- きもちとおはな（新しいところ）：週ごとのきもちの波 -->
		<HataskTutorialShell v-else-if="scene === 'feelings'" :layout="layout" view="screen" :title="exampleCopy.mood">
			<div :class="$style.screen" data-hatask-theme="look" data-hatagoes="true">
				<HataskMoodTrend period="week" :start="weekStart" :entries="moodEntries" :entryHistory="moodEntries" weekStart="mon" :showScores="true" :today="todayKey"/>
			</div>
		</HataskTutorialShell>
	
		<!-- おはな：上の段（育てているお花）は HataskFlowerCare の写し。じょうろと「きょう届く分」は本物 -->
		<HataskTutorialShell v-else-if="scene === 'garden'" :layout="layout" view="screen" :title="exampleCopy.flowers">
			<div :class="$style.screen" data-hatask-theme="look" data-hatagoes="true">
				<section :class="$style.flowerCard">
					<header :class="$style.flowerHeader"><h3>{{ flowerCopy.growingFlower }}</h3><span :class="$style.flowerHelp"><i class="ti ti-help"></i></span></header>
					<div :class="$style.growing">
						<div :class="$style.ring"><svg viewBox="0 0 160 160"><circle cx="80" cy="80" r="70"/><circle :class="$style.progress" cx="80" cy="80" r="70" :stroke-dashoffset="440 - 440 * sample.flower.progress / 100"/></svg><HataskFlowerImage :flower="{ name: sample.flower.name, emoji: sample.flower.emoji }" :class="$style.flowerImage"/></div>
						<div :class="$style.flowerCopy"><strong>{{ sample.flower.name }}</strong><p :class="$style.remaining">{{ exampleCopy.bloomsIn }}</p><p>{{ exampleCopyX.growth({ progress: sample.flower.progress }) }}</p></div>
					</div>
					<div :class="$style.care">
						<HataskWateringCan :drops="sample.flower.drops ?? 0" :store="20" :pourMinutes="120" :animations="false"/>
						<HataskDropSources :today="{ todo: 2, hatady: 4, login: 1 }"/>
					</div>
				</section>
			</div>
		</HataskTutorialShell>
	
		<!-- Apps -->
		<HataskTutorialShell v-else-if="scene === 'apps'" :layout="layout" view="apps">
			<div :class="$style.homeScroll">
				<HatagoesAppsView :hataskApps="hataskApps" :hataskeyApps="hataskeyApps" :layout="layout" :motion="false" :externalCase="phone"/>
			</div>
		</HataskTutorialShell>
	
		<!-- 設定：components/hatagoes/HatagoesSettings.vue の上の段の写し（本物は中で Hatask の設定を読みに行くので埋め込まない） -->
		<HataskTutorialShell v-else :layout="layout" view="settings">
			<div :class="$style.homeScroll">
				<section :class="$style.settings">
					<header :class="$style.settingsHeader"><h1>{{ exampleCopy.hataskSettings }}</h1></header>
					<section :class="$style.settingsPanel">
						<div :class="$style.panelHeader"><div><h2>{{ exampleCopy.theme }}</h2></div><i class="ti ti-palette"></i></div>
						<span :class="$style.themeRow">
							<span :class="$style.themeSwatch" :style="swatchStyle"></span>
							<span :class="$style.themeName"><b>{{ hataLookLocalName(look) }}</b><small v-if="hataLookShowsLocalName(look)">{{ HATA_LOOK_NAMES[look].en }}</small></span>
							<span :class="$style.themeChange">{{ exampleCopy.change }}<i class="ti ti-chevron-right"></i></span>
						</span>
					</section>
					<div :class="$style.searchBox"><i class="ti ti-search"></i><span>{{ exampleCopy.searchSettingAppName }}</span></div>
					<section :class="$style.settingsPanel">
						<div :class="$style.panelHeader"><div><h2>{{ exampleCopy.home }}</h2><p>{{ exampleCopy.homeDescription }}</p></div><i class="ti ti-layout-dashboard"></i></div>
						<span v-if="!phone" :class="$style.primaryButton"><i class="ti ti-arrows-move"></i>{{ exampleCopy.rearrangeScreen }}</span>
						<h3 :class="$style.groupTitle">{{ exampleCopy.columnsShow }}</h3>
						<div :class="$style.rows">
							<span v-for="card in SETTING_CARDS" :key="card" :class="$style.settingRow"><span><b>{{ card }}</b></span><span :class="$style.switch" data-on="true"></span></span>
						</div>
					</section>
				</section>
			</div>
		</HataskTutorialShell>
	</div>

	<span v-if="scene === 'design'" :class="$style.lookName"><i class="ti ti-palette"></i>{{ hataLookLocalName(look) }}</span>
</div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import type { HataskTutorialScene } from '@/utility/hatask-tutorial-content.js';
import HataskTutorialShell from '@/components/hatask/tutorial/HataskTutorialShell.vue';
import HataskNewHome from '@/components/hatask/HataskNewHome.vue';
import HataskTodoPlanner from '@/components/hatask/HataskTodoPlanner.vue';
import HataskCalendarPlanner from '@/components/hatask/HataskCalendarPlanner.vue';
import HataskJournal from '@/components/hatask/HataskJournal.vue';
import HataskMoodTrend from '@/components/hatask/HataskMoodTrend.vue';
import HataskFlowerImage from '@/components/hatask/HataskFlowerImage.vue';
import HataskWateringCan from '@/components/hatask/HataskWateringCan.vue';
import HataskDropSources from '@/components/hatask/HataskDropSources.vue';
import HatagoesAppsView from '@/components/hatagoes/HatagoesAppsView.vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { HATA_LOOK_NAMES, HATA_LOOK_TOKENS, hataLookLocalName, hataLookShowsLocalName, hataLookVars, isLightHataLook, toHataLook } from '@/utility/hata-look.js';
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { htsActions, htsCalendarDays, htsCalendarLabels, htsCalendarTitle, htsDateKey, htsHataskApps, htsHataskeyApps, htsHome, htsHomeLayout, htsMoodEntries, htsNow, htsTodoFilters, htsTodoItems, htsTodoLabels, htsWeekdays } from '@/utility/hatask-tutorial-samples.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
const exampleCopy = i18n.ts._hata._hatask._tutorialExample;
const exampleCopyX = i18n.tsx._hata._hatask._tutorialExample;

const props = withDefaults(defineProps<{
	scene: HataskTutorialScene;
	phone?: boolean;
}>(), { phone: false });

const layout = computed(() => props.phone ? 'mobile' as const : 'desktop' as const);
const { theme } = useHataFeedScope();

/** 新しいデザインの絵で、テーマが移り変わる順と間 */
const CYCLE: readonly HataLookTheme[] = ['day', 'night', 'sakura', 'koke', 'soda', 'latte', 'nebula', 'sprout'];
const CYCLE_MS = 2600;
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = ref(reducedMotionQuery.matches);
const motion = computed(() => prefer.r.animation.value && !reducedMotion.value);
const cycle = ref(0);
// 旗鯖fork(2026-12-19): 見本は組み込みのテーマで見せる。当てているテーマが組み込みでなければ、明暗の合う昼・夜
const ownLook = computed<HataLookTheme>(() => { const l = toHataLook(theme.value); return l.look ?? (l.light ? 'day' : 'night'); });
const look = computed<HataLookTheme>(() => props.scene === 'design' && cycle.value > 0 ? CYCLE[cycle.value] : ownLook.value);
const colorMode = computed(() => isLightHataLook(look.value) ? 'light' as const : 'dark' as const);
/**
 * 絵の窓と、その中の「画面」。案内の絵の枠はほぼ正方形（PC で 430×446 ほど）なので、PC の窓は 760×720。
 * ホームは本物の PC の幅（1280）で描き、Today は左（Today・Today's Plan・ToDo の列）、移動は右上（タブ・通知）を切り出す。
 * 新しいデザインとホームは全体を縮めて見せる。そのほかの画面は窓と同じ幅で描く（本物の狭い窓のときの並び）。
 */
type Frame = { width: number; height: number; screen: { width: number; height: number; x: number; scale: number } };
const frame = computed<Frame>(() => {
	if (props.phone) return { width: 390, height: 780, screen: { width: 390, height: 780, x: 0, scale: 1 } };
	const box = { width: 760, height: 720 };
	switch (props.scene) {
		case 'today': return { ...box, screen: { width: 1280, height: 720, x: 0, scale: 1 } };
		case 'nav': return { ...box, screen: { width: 1280, height: 720, x: 520, scale: 1 } };
		// 右端の列（通知とタイムライン）は通信するので見本では出さない。その空いた列を切り落として 0〜1030px を見せる
		case 'home':
		case 'design': return { ...box, screen: { width: 1280, height: 976, x: 0, scale: 760 / 1030 } };
		default: return { ...box, screen: { ...box, x: 0, scale: 1 } };
	}
});
const rootStyle = computed<CSSProperties>(() => ({ ...hataLookVars(look.value), colorScheme: colorMode.value, width: `${frame.value.width}px`, height: `${frame.value.height}px` }));
const viewportStyle = computed<CSSProperties>(() => {
	const screen = frame.value.screen;
	return { width: `${screen.width}px`, height: `${screen.height}px`, transform: `translateX(${-screen.x}px) scale(${screen.scale})` };
});
const swatchStyle = computed(() => ({ background: `linear-gradient(135deg, ${HATA_LOOK_TOKENS[look.value].bg} 0 50%, ${HATA_LOOK_TOKENS[look.value].accent} 50% 100%)` }));

// 見本の記録（開いた日が基準）
const sample = htsHome(htsNow());
const todayKey = htsDateKey(sample.now);
const weekStart = htsDateKey(new Date(sample.now.getFullYear(), sample.now.getMonth(), sample.now.getDate() - ((sample.now.getDay() + 6) % 7)));
const todoItems = htsTodoItems(sample);
const todoLabels = htsTodoLabels();
const todoFilters = htsTodoFilters(sample);
const weekdays = htsWeekdays();
const calendarDays = htsCalendarDays(sample);
const calendarLabels = htsCalendarLabels();
const calendarTitle = htsCalendarTitle(sample.now);
const moodEntries = htsMoodEntries(sample.now);
const hataskApps = htsHataskApps();
const hataskeyApps = htsHataskeyApps();
const flowerCopy = i18n.ts._hata._hatask._flowerCare;
const SETTING_CARDS = [exampleCopy.carousel, exampleCopy.quickApps, exampleCopy.calendar, 'Today\'s Plan', 'Focus'] as const;

async function noopSave(): Promise<void> { /* 見本では保存しない */ }

async function noopRemove(): Promise<void> { /* 見本では消さない */ }

// 見本のシェル。ホームを「シェルの中の PC／スマホのホーム」として描かせる（通信するカードは htsHomeLayout で出さない）。
// active は false：ホームの部品が表に出ている前提の動き（読み直しなど）をさせない
provide(HATA_GOES_HOST, {
	active: ref(false),
	register: () => () => {},
	changed: () => {},
	newLook: look,
	lookChosen: ref(true),
	windowed: ref(false),
	home: { navigate: () => {}, create: () => {}, notifications: () => {} },
	homeLayout: ref(htsHomeLayout()),
	saveHomeLayout: async () => {},
	homeEditing: ref(false),
	darkSync: ref(false),
});

watch([() => props.scene, motion], ([scene, animate], _, onCleanup) => {
	cycle.value = 0;
	if (!animate || scene !== 'design') return;
	const timer = window.setInterval(() => { cycle.value = (cycle.value + 1) % CYCLE.length; }, CYCLE_MS);
	onCleanup(() => window.clearInterval(timer));
}, { immediate: true });

function updateMotion(event: MediaQueryListEvent) { reducedMotion.value = event.matches; }

onMounted(() => reducedMotionQuery.addEventListener('change', updateMotion));
onUnmounted(() => reducedMotionQuery.removeEventListener('change', updateMotion));
</script>

<style lang="scss">
@use "./hatask/hatask-fonts.scss";
</style>
<style lang="scss" src="./hatask/hatask-themes.scss"></style>

<style lang="scss" module>
.root {
	position: relative;
	box-sizing: border-box;
	overflow: hidden;
	border-radius: 18px;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image, none);
	text-align: left;
	pointer-events: none;
	user-select: none;

	&[data-phone='true'] { border-radius: 28px; }
}

.viewport { position: absolute; top: 0; left: 0; transform-origin: 0 0; }

.homeScroll { flex: 1; min-height: 0; overflow: hidden; }
.screen { height: 100%; overflow: hidden; padding: 16px 20px; box-sizing: border-box; }
.root[data-phone='true'] .screen { padding: 4px 14px 0; }

.lookName {
	position: absolute;
	left: 50%;
	bottom: 18px;
	transform: translateX(-50%);
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 8px 18px;
	border-radius: 999px;
	background: var(--hl-accent-fill, var(--hl-accent));
	color: var(--hl-on-accent);
	font-size: 15px;
	font-weight: 700;
	box-shadow: 0 8px 24px rgb(0 0 0 / 0.2);
}

/* 写し：components/hatask/HataskFlowerCare.vue の .card / .header / .growing / .ring / .care */
.flowerCard { min-width: 0; padding: 14px 18px 16px; border: var(--card-border, 1px solid var(--rule)); border-radius: 24px; box-shadow: var(--shadow); background: var(--surface); color: var(--fg); }
.flowerHeader { display: flex; align-items: center; gap: 4px; min-height: 44px; margin-bottom: 4px; }
.flowerHeader h3 { flex: 1; margin: 0; font: 700 13px/1.5 var(--htk-font-head); color: var(--fg-2); }
.flowerHelp { display: grid; place-items: center; width: 44px; min-height: 44px; color: var(--fg-2); font-size: 20px; }
.growing { display: grid; grid-template-columns: 110px minmax(0, 1fr); align-items: center; gap: 8px 22px; }
.ring { position: relative; width: 110px; height: 110px; display: grid; place-items: center; }
.ring svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: var(--rule); stroke-width: 4; }
.ring .progress { stroke: var(--accent); stroke-linecap: round; stroke-dasharray: 440; transform: rotate(-90deg); transform-origin: center; }
.flowerImage { width: 64px; height: 64px; }
.flowerCopy strong { font-size: 20px; }
.flowerCopy p { margin: 4px 0 0; color: var(--fg-2); font-size: 12px; }
.remaining { font-weight: 700; color: var(--fg) !important; }
.care { display: grid; gap: 12px; min-width: 0; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--rule); }

/* 写し：components/hatagoes/HatagoesSettings.vue（--s-* は本物ではシェルの --bg などから決まる。見本では同じ値の --hl-* から） */
.settings { --s-surface: var(--hl-panel); --s-fg: var(--hl-text); --s-muted: var(--hl-sub); --s-accent: var(--hl-accent); --s-rule: var(--hl-line); display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; width: 100%; max-width: 650px; margin: 0 auto; padding: 20px 14px 28px; color: var(--s-fg); font-size: 13px; }
.settingsHeader { padding: 2px 4px 4px; }
.settingsHeader h1 { margin: 0; font-size: 20px; line-height: 1.35; }
.settingsPanel { box-sizing: border-box; min-width: 0; padding: 16px; border: 1px solid var(--s-rule); border-radius: 20px; background: var(--s-surface); box-shadow: 0 3px 12px rgb(0 0 0 / 4%); }
.settingsPanel h2 { margin: 0; font-size: 16px; line-height: 1.5; }
.panelHeader { display: flex; align-items: start; gap: 12px; }
.panelHeader > div { flex: 1; }
.panelHeader > i { font-size: 19px; color: var(--s-accent); }
.panelHeader p { margin: 4px 0 0; color: var(--s-muted); font-size: 12px; line-height: 1.6; }
.themeRow { display: flex; align-items: center; gap: 12px; box-sizing: border-box; width: 100%; margin-top: 12px; padding: 10px 14px; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel2); color: var(--hl-text); }
.themeSwatch { flex: none; width: 36px; height: 36px; border: 1px solid var(--hl-line2); border-radius: 999px; }
.themeName { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.themeName b { font-size: 15px; }
.themeName small { color: var(--hl-muted); font-size: 12px; }
.themeChange { display: inline-flex; align-items: center; gap: 2px; color: var(--hl-accent); font-size: 13px; font-weight: 700; }
.searchBox { display: flex; align-items: center; gap: 9px; min-height: 46px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--s-rule); border-radius: 14px; background: var(--s-surface); color: var(--s-muted); }
.primaryButton { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 44px; margin-top: 14px; border-radius: 12px; background: var(--hl-accent-fill, var(--s-accent)); color: var(--hl-on-accent, #fff); font-weight: 700; }
.groupTitle { margin: 16px 0 4px; color: var(--s-muted); font-size: 12px; font-weight: 600; }
.rows { display: flex; flex-direction: column; }
.settingRow { position: relative; display: flex; align-items: center; gap: 12px; box-sizing: border-box; min-height: 52px; padding: 9px 2px; border-top: 1px solid var(--s-rule); }
.settingRow > span:first-child { flex: 1; min-width: 0; }
.settingRow b { font-size: 13px; }
.switch { flex: none; width: 44px; height: 26px; border-radius: 99px; background: var(--s-rule); position: relative; }
.switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: white; box-shadow: 0 1px 3px rgb(0 0 0 / 20%); }
.switch[data-on='true'] { background: var(--s-accent); }
.switch[data-on='true']::after { transform: translateX(18px); }
</style>
