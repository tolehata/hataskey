<!--
SPDX-FileCopyrightText: hataskey-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本（操作できる）。今の Hatask（統合後のシェル）を、本物の部品に見本の記録を渡して描く。
- 見出し・下のナビ … WelcomeLookShell（本物の pages/hatagoes.vue の写し）
- Hatask のホーム … components/hatask/HataskNewHome（components/HataskTutorialExample と同じく、見本のシェルを provide してシェルの中の PC／スマホのホームとして描かせる）
- Apps … components/hatagoes/HatagoesAppsView
- Hatady … components/hatady/HatadyLookHome ＋ HatadyLookFeedColumn（preview に見本を渡す）
- HataFeed … components/hatafeed/HataFeedLookHome（preview に見本を渡す）
ログイン前の画面なので、本人の記録は読まず、通信も保存もしない。通信するカード（ログイン日数・HataFeed・支援・Hatady・通知・タイムライン）はホームに出さない。
「画面」は本物の大きさ（PC は幅 1180px 以上、スマホは 360px 以上）で描き、見本の枠に合わせて縮める。
-->
<template>
<div ref="frameEl" :class="$style.frame" :style="frameStyle" class="hg-new-home" data-welcome-look-mock>
	<div v-if="size.width > 0" :class="$style.screen" :style="screenStyle">
		<WelcomeLookShell :layout="layout" :view="view" :unread="unread" :settingsOpen="settingsOpen" :onDark="!light" :lang="lang" @go="go" @back="emit('back')" @settings="settingsOpen = !settingsOpen">
			<template #top>
				<div :class="$style.themes" :data-open="settingsOpen" :inert="!settingsOpen">
					<div :class="$style.themesInner">
						<div :class="$style.themeRow" :data-mobile="mobile" role="group" :aria-label="lang === 'en' ? 'Theme' : mockCopy.theme">
							<strong>{{ lang === 'en' ? 'Theme' : mockCopy.theme }}</strong>
							<button v-for="theme in themes" :key="theme.id" type="button" :class="$style.themeChip" :aria-pressed="theme.on" @click="pick(theme.index)"><span :class="$style.themeSwatch" :style="{ background: theme.swatch }"></span>{{ theme.name }}</button>
						</div>
					</div>
				</div>
			</template>

			<div v-if="view === 'home'" :key="`home-${layout}`" :class="$style.homeScroll" data-welcome-view="home">
				<HataskNewHome
					:theme="look" :layout="layout" :now="sample.now" :actions="homeActions"
					:events="sample.events" :todos="todos" :folders="sample.folders" :moods="moods" :meals="meals"
					:flower="flower" :rsvps="rsvps" :counts="counts" :countsKnown="true" :tools="sample.tools"
				/>
			</div>

			<div v-else-if="view === 'apps'" :key="`apps-${layout}`" :class="$style.homeScroll" data-welcome-view="apps">
				<HatagoesAppsView :hataskApps="hataskApps" :hataskeyApps="hataskeyApps" :layout="layout" :motion="motion" :externalCase="mobile" @open="openApp"/>
			</div>

			<!-- 記録のカードの下の段（リアクション・編集・削除・通報）は通信するので、見本では押しても何もしない -->
			<div v-else-if="view === 'hatady'" :key="`hatady-${layout}`" :class="$style.appScroll" :data-mobile="mobile" data-welcome-view="hatady" @click.capture="blockFooter">
				<HatadyLookHome :layout="layout" :active="false" :revision="0" :preview="hatady.home">
					<template v-if="!mobile" #timeline>
						<HatadyLookFeedColumn
							v-model:sinceDraft="drafts.since" v-model:untilDraft="drafts.until" v-model:jumpDraft="drafts.jump"
							:activities="timeline" :loading="false" :hasMore="false" error="" :scope="timelineScope" :scopeOptions="SCOPE_OPTIONS" :kind="timelineKind"
							:periodActive="false" periodText="" periodError=""
							@update:scope="timelineScope = $event" @update:kind="timelineKind = $event"
						/>
					</template>
				</HatadyLookHome>
			</div>

			<div v-else :key="`hatafeed-${layout}`" :class="[$style.appScroll, $style.hatafeed]" :data-mobile="mobile" data-welcome-view="hatafeed">
				<HataFeedLookHome
					:projectId="null" :isStaff="false" :active="false" :ownEmojiRequests="hataFeed.ownEmojiRequests" :emojiRequests="[]" :emojiChangeRequests="[]"
					:arrangement="mobile ? 'single' : 'wide'" :preview="hataFeed.home" @unread="feedUnread = $event"
				/>
			</div>
		</WelcomeLookShell>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import type { HataMoodLevel } from '@/utility/hata-home-data.js';
import type { HataskNewHomeActions, HataskNewHomeFlower, HataskNewHomeRsvp, HtnMeal, HtnMood, HtnTodo } from '@/utility/hatask-new-home.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { WelcomeLookView } from './WelcomeLookShell.vue';
import type { WelcomeAppId } from './welcome-app-page.js';
import WelcomeLookShell from './WelcomeLookShell.vue';
import HataskNewHome from '@/components/hatask/HataskNewHome.vue';
import HatagoesAppsView from '@/components/hatagoes/HatagoesAppsView.vue';
import HatadyLookHome from '@/components/hatady/HatadyLookHome.vue';
import HatadyLookFeedColumn from '@/components/hatady/HatadyLookFeedColumn.vue';
import HataFeedLookHome from '@/components/hatafeed/HataFeedLookHome.vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { fallbackHataLook, HATA_LOOK_NAMES, HATA_LOOK_TOKENS, hataLookVars, isLightHataLook, hataLookLocalName } from '@/utility/hata-look.js';
import { activityKind } from '@/utility/hatady-home.js';
import { htsDateKey, htsHataskApps, htsHataskeyApps, htsHome, htsHomeLayout } from '@/utility/hatask-tutorial-samples.js';
import { welcomeHataFeed, welcomeHatady } from './welcome-look-samples.js';
import { i18n } from '@/i18n.js';
const mockCopy = i18n.ts._hata._welcome._lookMock;

const props = withDefaults(defineProps<{
	app: WelcomeAppId;
	lang?: 'ja' | 'en';
	/** ページの明暗（テーマを選ぶまでは、これに合わせて昼・夜） */
	dark: boolean;
	motion?: boolean;
}>(), { lang: 'ja', motion: true });

const emit = defineEmits<{
	back: [];
	view: [view: WelcomeLookView];
}>();

/** PC の「画面」の最小の幅。Hatask のホームが4列のまま収まる幅（本物は 960px から5列） */
const DESKTOP_MIN = 1180;
const MOBILE_MIN = 360;
/** この幅より狭い枠ではスマホの画面にする（本物のシェルと同じ 700px） */
const NARROW = 700;
// 見本で選べるテーマ（今のテーマ utility/hata-look.ts のうち、明るいもの・暗いものを3つずつ）
const SAMPLE_LOOKS: readonly HataLookTheme[] = ['day', 'night', 'sakura', 'koke', 'latte', 'soda'];
const SCOPE_OPTIONS = [{ value: 'mine', label: mockCopy.myRecords }, { value: 'recent', label: mockCopy.everyone }, { value: 'following', label: mockCopy.following }] as const;

const frameEl = shallowRef<HTMLElement | null>(null);
const size = reactive({ width: 0, height: 0 });
const view = ref<WelcomeLookView>(initialView(props.app));
const themeIndex = ref<number | null>(null);
const settingsOpen = ref(false);
const feedUnread = ref(0);

function initialView(app: WelcomeAppId): WelcomeLookView {
	return app === 'hatask' ? 'home' : app;
}

watch(() => props.app, app => { view.value = initialView(app); settingsOpen.value = false; });

function go(next: WelcomeLookView): void {
	view.value = next;
	settingsOpen.value = false;
	emit('view', next);
}

function pick(index: number): void { themeIndex.value = index; }

const look = computed<HataLookTheme>(() => themeIndex.value == null ? fallbackHataLook(props.dark) : SAMPLE_LOOKS[themeIndex.value]);
const light = computed(() => isLightHataLook(look.value));
const themes = computed(() => SAMPLE_LOOKS.map((id, index) => ({ id, index, name: props.lang === 'en' ? HATA_LOOK_NAMES[id].en : hataLookLocalName(id), on: id === look.value, swatch: `linear-gradient(135deg, ${HATA_LOOK_TOKENS[id].bg} 0 50%, ${HATA_LOOK_TOKENS[id].accent} 50% 100%)` })));

const mobile = computed(() => size.width > 0 && size.width < NARROW);
const layout = computed(() => mobile.value ? 'mobile' as const : 'desktop' as const);
const screen = computed(() => {
	const width = Math.max(size.width, mobile.value ? MOBILE_MIN : DESKTOP_MIN);
	const scale = size.width > 0 ? size.width / width : 1;
	return { width, height: size.height / scale, scale };
});
const frameStyle = computed<CSSProperties>(() => ({ ...hataLookVars(look.value), colorScheme: light.value ? 'light' : 'dark' }));
const screenStyle = computed<CSSProperties>(() => ({ width: `${screen.value.width}px`, height: `${screen.value.height}px`, transform: `scale(${screen.value.scale})` }));

// ---- Hatask のホーム（見本の記録。押すと見本の中だけ変わる） ----
// 「今」は開いた時刻（案内の絵の 9:41 固定だと、あいさつ・日付のカードの時計と食い違う）
const sample = htsHome(new Date());
const today = htsDateKey(sample.now);
const todos = ref<HtnTodo[]>(sample.todos.map(todo => ({ ...todo })));
const moods = ref<HtnMood[]>([...sample.moods]);
const meals = ref<HtnMeal[]>([...sample.meals]);
const rsvps = ref<HataskNewHomeRsvp[]>(sample.rsvps.map(rsvp => ({ ...rsvp })));
const flower = ref<HataskNewHomeFlower>({ ...sample.flower });
const counts = computed(() => ({ ...sample.counts, todo: todos.value.filter(todo => !todo.done && todo.due === today).length, meal: meals.value.filter(meal => meal.date === today).length }));
const hataskApps = htsHataskApps();
const hataskeyApps = htsHataskeyApps();
let todoSeq = 0;

function openApp(id: string): void {
	if (id === 'hatady' || id.startsWith('hatady.')) go('hatady');
	else if (id === 'feed' || id.startsWith('hatafeed.')) go('hatafeed');
	else go('apps');
}

const homeActions: HataskNewHomeActions = {
	navigate: () => go('apps'),
	openDate: () => {},
	openEvent: () => {},
	createEvent: () => {},
	completeTodo: async (id, done) => { todos.value = todos.value.map(todo => todo.id === id ? { ...todo, done, doneAt: done ? `${today}T09:41:00` : undefined } : todo); },
	undo: async () => {},
	addTodo: async (text, folder) => { todos.value = [...todos.value, { id: `welcome-${++todoSeq}`, text, done: false, due: today, folder: folder ?? undefined }]; },
	answerRsvp: async (eventId, status) => { rsvps.value = rsvps.value.map(rsvp => rsvp.eventId === eventId ? { ...rsvp, myStatus: status } : rsvp); },
	recordMood: async (level: HataMoodLevel) => { moods.value = [{ date: today, time: '09:41', level }, ...moods.value]; },
	recordMeal: slot => { if (!meals.value.some(meal => meal.date === today && meal.slot === slot)) meals.value = [...meals.value, { date: today, slot }]; },
	water: async () => {
		const current = flower.value;
		if (!current.canWater || (current.drops ?? 0) <= 0) return;
		const drops = (current.drops ?? 0) - 1;
		flower.value = { ...current, progress: Math.min(100, current.progress + 8), drops, canWater: drops > 0 };
	},
	openApp,
	openEarthquake: () => {},
	openRecipe: () => {},
};

// 見本のシェル。ホームを「シェルの中の PC／スマホのホーム」として描かせる（通信するカードは htsHomeLayout で出さない）。
// active は false：ホームの部品が表に出ている前提の動き（読み直しなど）をさせない
const launcherApps = ref<readonly HatagoesCatalogEntry[]>(hataskApps);
provide(HATA_GOES_HOST, {
	active: ref(false),
	register: () => () => {},
	changed: () => {},
	newLook: look,
	lookChosen: ref(true),
	windowed: ref(false),
	wide: computed(() => !mobile.value),
	launcherApps,
	openAllApps: () => go('apps'),
	openLauncherScreen: openApp,
	home: { navigate: () => go('apps'), create: () => {}, notifications: () => {} },
	// 通知とタイムラインの列（5列目）は通信するので外し、4列にする（列の幅は下の CSS で4つに分ける）
	homeLayout: ref<HataskHomeLayout>({ ...htsHomeLayout(), columns: ['today', 'plan', 'todo', 'kiroku'] }),
	saveHomeLayout: async () => {},
	homeEditing: ref(false),
	darkSync: ref(false),
});

// ---- Hatady・HataFeed ----
const hatady = welcomeHatady();
const hataFeed = welcomeHataFeed();
const timelineScope = ref('mine');
const timelineKind = ref('all');
const drafts = reactive({ since: '', until: '', jump: '' });
const timeline = computed(() => timelineKind.value === 'all' ? hatady.timeline : hatady.timeline.filter(activity => activityKind(activity) === timelineKind.value));

function blockFooter(event: MouseEvent): void {
	const target = event.target instanceof Element ? event.target : null;
	if (target?.closest('footer')) { event.preventDefault(); event.stopPropagation(); }
}

const unread = computed(() => view.value === 'hatafeed' ? feedUnread.value : view.value === 'hatady' ? 0 : 2);

let observer: ResizeObserver | null = null;
onMounted(() => {
	const element = frameEl.value;
	if (!element) return;
	const measure = () => {
		const width = element.clientWidth, height = element.clientHeight;
		if (Math.abs(width - size.width) > 0.5) size.width = width;
		if (Math.abs(height - size.height) > 0.5) size.height = height;
	};
	measure();
	if (typeof ResizeObserver !== 'undefined') {
		observer = new ResizeObserver(measure);
		observer.observe(element);
	}
});
onBeforeUnmount(() => observer?.disconnect());

defineExpose({ view, go });
</script>

<style lang="scss">
@use "../../components/hatask/hatask-fonts.scss";

/* 4列のホーム（本物の5列から、通信する5列目を外した）。本物の .main[data-cols='5'] の5等分を4等分にする */
[data-welcome-look-mock] [data-hatask-home-main][data-cols='5'] { grid-template-columns: repeat(4, minmax(0, 1fr)); }
</style>

<style module>
.frame {
	position: relative;
	width: 100%;
	height: 100%;
	overflow: hidden;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image, none);
	color: var(--hl-text);
	text-align: left;
}

.screen { position: absolute; top: 0; left: 0; transform-origin: 0 0; }

.homeScroll { flex: 1; min-height: 0; overflow: auto; scrollbar-width: none; }

/* 本物：pages/hatady.vue・pages/hatafeed.vue の本文の入れ物（左右 24px） */
.appScroll { flex: 1; min-height: 0; display: flex; flex-direction: column; box-sizing: border-box; padding: 4px 24px 20px; overflow: auto; scrollbar-width: none; }
.appScroll > * { width: 100%; max-width: 1280px; margin-inline: auto; }
.hatafeed:not([data-mobile='true']) { overflow: hidden; }
.appScroll[data-mobile='true'] { padding: 4px 12px 12px; }

/* テーマの切り替え（本物では設定の画面。見本では見出しの下に開く） */
.themes { flex: none; display: grid; grid-template-rows: 0fr; transition: grid-template-rows 360ms cubic-bezier(.22, 1, .36, 1); }
.themes[data-open='true'] { grid-template-rows: 1fr; }
.themesInner { min-height: 0; overflow: hidden; }
.themeRow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 32px 8px; padding: 10px 14px; border: 1px solid var(--hl-line); border-radius: 20px; background: var(--hl-panel); color: var(--hl-text); }
.themeRow[data-mobile='true'] { margin: 4px 12px 4px; }
.themeRow > strong { margin-right: 6px; font-size: 12px; }
.themeChip { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px 0 8px; border: 1.5px solid var(--hl-line); border-radius: 999px; background: transparent; color: var(--hl-text); font-size: 12px; font-weight: 700; }
.themeChip[aria-pressed='true'] { border-color: var(--hl-accent); }
.themeSwatch { width: 18px; height: 18px; border: 1px solid var(--hl-line2); border-radius: 999px; }
</style>
