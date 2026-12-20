<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
⋯ の設定の板（モック ui/menu.js 全部の写し。仕様 7.1・7.9・7.13〜7.15・7.17）。
右上の「メニュー」（VChrome の menuButton）を押すと、右上のカプセルから島の胴が伸びて板になる（VChrome の openSheet）。
中身は本物の表示設定（HatadyDisplaySettings・HataFeedDisplaySettings）と同じ組み方：真ん中寄せ・間 18px・内側 24px、
節の見出しは真ん中寄せ 18px、節の間は上の細い線と 20px（.divided）。選ぶものは帯（VMenuBand）、入り切りは VMenuToggle、
つまみは VMenuSlider、ページを並べるはテーマの行の形。画質は段階の帯だけを出し、細かい項目は「細かく決める」で下に開く。
節はページ・時間・天気・過ごし方・音・画質（確認用の節は景色の窓口にデバッグ表示がないので出さない）。
閉じるは ⋯ 自身（開いている間は × になる）・Esc・外を押す。開いたら最初のボタンにフォーカス、閉じたら ⋯ へ戻す（VChrome が行う）。
モックは値が変わるたびに板を作り直して、フォーカスと送りの位置を戻していた。Vue は同じ要素のまま書き換えるので、どちらも動かない。
状態（端末の保存・景色・音・画質）は持たず、virtual.vue から props で受け、変更は emit で知らせる。
-->

<template>
<Teleport v-if="titleEl && chrome?.shownKey.value === KEY" :to="titleEl">
	<!-- 頭は UI の名前（Hataskey UI V）。板の名前（aria-label）は「メニュー」のまま -->
	<span :class="c('fp-title', 'mn-brand')">
		<i :class="['ti', garden ? 'ti-plant-2' : 'ti-campfire']" aria-hidden="true"></i>
		<span :class="c('mn-brand-word')">{{ T.brand }}</span>
	</span>
</Teleport>
<Teleport v-if="bodyEl && chrome?.shownKey.value === KEY" :to="bodyEl">
	<div :class="c('mn-body')">
		<!-- ページ（輪に出すページを隠す・足す・並べ替える）：本物のテーマの行の形 -->
		<section :class="c('mn-sec')">
			<h3 :class="c('mn-h')">{{ T.pages }}</h3>
			<button type="button" :class="c('mn-theme')" data-key="arrange" aria-haspopup="dialog" @click="onArrange">
				<span :class="c('mn-ic')"><i class="ti ti-layout-cards" aria-hidden="true"></i></span>
				<span :class="c('mn-theme-name')"><b>{{ T.arrange }}</b></span>
				<span :class="c('mn-go')"><i class="ti ti-chevron-right" aria-hidden="true"></i></span>
			</button>
		</section>

		<!-- 時間 -->
		<section :class="c('mn-sec', 'divided')">
			<h3 :class="c('mn-h')">{{ T.time }}</h3>
			<VMenuBand :options="timeOptions" :current="time.mode" :label="T.time" @pick="m => emit('setTime', m as VPrefs['time']['mode'], time.hour)"/>
			<VMenuSlider v-if="time.mode === 'fixed'" :text="T.fixedHour" :min="0" :max="23.75" :step="0.25" :value="time.hour" :format="hhmm" @update="h => emit('setTime', 'fixed', h)"/>
			<!-- 空が 30 秒かけて移っている間は「時刻の移動中」と点の動きにする -->
			<p :class="c('mn-note', timeMoving ? 'moving' : '')" role="status">
				<template v-if="timeMoving">{{ T.timeMoving }}<span :class="c('mn-dots')" aria-hidden="true"><i></i><i></i><i></i></span></template>
				<template v-else>{{ timeNote }}</template>
			</p>
		</section>

		<!-- 天気 -->
		<section :class="c('mn-sec', 'divided')">
			<h3 :class="c('mn-h')">{{ T.weather }}</h3>
			<VMenuBand :options="weatherOptions" :current="weather" :label="T.weather" @pick="w => emit('setWeather', w as VPrefs['weather'])"/>
		</section>

		<!-- 過ごし方 -->
		<section :class="c('mn-sec', 'divided')">
			<h3 :class="c('mn-h')">{{ T.stay }}</h3>
			<VMenuToggle :text="T.hidden" :on="hidden" icon="eye-off" @change="on => emit('setHidden', on)"/>
			<VMenuToggle :text="T.floating" :on="floating" icon="bell" @change="on => emit('setFloating', on)"/>
			<VMenuBand v-if="garden" named :options="tourOptions" :current="roofTour" :label="T.roofTour" @pick="m => emit('setRoofTour', m as VPrefs['roofTour'])"/>
			<template v-else>
				<VMenuToggle :text="T.hatakyu" :on="hatakyu" icon="paw" @change="on => emit('setHatakyu', on)"/>
				<VMenuBand named :options="oliveOptions" :current="olive" :label="T.olive" @pick="m => emit('setOlive', m as VPrefs['olive'])"/>
			</template>
			<!-- 焚き火を押しても切り替えられる（キーボードではここから）。名前と絵は移した logic の CAPSULE_TIMELINES のまま -->
			<VMenuBand named :options="timelineOptions" :current="capsuleTimeline" :label="garden ? i18n.ts._hata._uiV.hataria.water.head : T.capsuleTimeline" @pick="id => emit('setCapsuleTimeline', id as VCapsuleTimeline)"/>
		</section>

		<!-- 音（マナーモードや音量 0 のときは鳴らない） -->
		<section :class="c('mn-sec', 'divided')">
			<h3 :class="c('mn-h')">{{ T.sound }}</h3>
			<VMenuToggle :text="T.soundOn" :on="sound" icon="volume" @change="on => emit('setSound', on)"/>
			<VMenuSlider :text="T.volume" :min="0" :max="1" :step="0.05" :value="volume" :format="percent" @update="v => emit('setVolume', v)"/>
		</section>

		<!-- 画質（仕様 7.9）：段階の帯だけを出し、細かい項目は「細かく決める」で下に開く -->
		<section v-if="quality" :class="c('mn-sec', 'divided')">
			<h3 :class="c('mn-h')">{{ T.quality }}</h3>
			<VMenuBand :options="tierOptions" :current="tierCurrent" :label="T.tiers" @pick="t => emit('setTier', t as VMenuTier)"/>
			<p :class="c('mn-note')">{{ quality.custom ? tx.qualityNowCustom({ label: qualityName }) : tx.qualityNow({ label: qualityName }) }}</p>
			<button type="button" :class="c('mn-row', 'mn-more')" data-key="details" :aria-expanded="detailsOpen" aria-controls="mn-details" @click="detailsOpen = !detailsOpen">
				<span :class="c('mn-ic')"><i class="ti ti-adjustments" aria-hidden="true"></i></span>
				<span :class="c('mn-name')">{{ T.details }}</span>
				<i :class="`ti ti-chevron-down ${css['mn-chev']} mn-chev`" aria-hidden="true"></i>
			</button>
			<div v-if="detailsOpen" id="mn-details" :class="c('mn-details')">
				<VMenuSlider :text="T.resolution" :min="0.5" :max="1" :step="0.05" :value="quality.q.pixelRatio" :format="percent" @release="v => emit('setItem', 'pixelRatio', v)"/>
				<VMenuBand v-if="!garden" named :options="seaOptions" :current="quality.q.sea" :label="T.sea" @pick="v => emit('setItem', 'sea', v as number)"/>
				<VMenuBand named :options="sunShadowOptions" :current="quality.q.sunShadow" :label="T.sunShadow" @pick="v => emit('setItem', 'sunShadow', v as number)"/>
				<VMenuToggle v-for="[key, text, icon] in switches" :key="key" :text="text" :on="!!quality.q[key]" :icon="icon" @change="on => emit('setItem', key, on)"/>
				<VMenuSlider v-for="[part, key, text] in particleSliders" :key="key" :text="text" :min="0.2" :max="1" :step="0.05" :value="particlesOf(quality.q, part)" :format="percent" @update="v => emit('setItem', key, v)"/>
				<VMenuBand named :options="fpsOptions" :current="quality.q.fpsCap" :label="T.fpsCap" @pick="v => emit('setItem', 'fpsCap', v as number)"/>
				<button type="button" :class="c('glass-btn', 'mn-reset')" data-key="reset" :disabled="quality.auto" @click="emit('resetQuality')">{{ T.reset }}</button>
			</div>
		</section>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, ref, useCssModule } from 'vue';
import { CAPSULE_TIMELINES } from '../logic/capsule-timeline.js';
import { V_CHROME } from '../inject.js';
import { PARTICLE_KEYS, particlesOf } from '../world/part-quality.js';
import VMenuBand from './VMenuBand.vue';
import VMenuSlider from './VMenuSlider.vue';
import VMenuToggle from './VMenuToggle.vue';
import type { MenuBandOption } from './VMenuBand.vue';
import type { ParticlePart } from '../world/part-quality.js';
import type { VCapsuleTimeline, VFloor, VPrefs, VQualityState, VQualityTier, VQualityValues } from '../world-types.js';
import { i18n } from '@/i18n.js';

type VMenuTier = 'auto' | VQualityTier;
/** 入り切りで選べる画質の項目（VQualityValues の真偽の項目） */
type SwitchKey = 'bloom' | 'lensFlare' | 'dof' | 'shadows' | 'plantSway' | 'glassBlur';

const props = withDefaults(defineProps<{
	floor?: VFloor;
	/** 時間の選び（モードと、止める時刻） */
	time: VPrefs['time'];
	/** 空が移っている間（「時刻の移動中」） */
	timeMoving: boolean;
	weather: VPrefs['weather'];
	/** 姿を見せずに過ごす（保存しない。人の集まりの入り直しは virtual.vue） */
	hidden: boolean;
	floating: boolean;
	hatakyu: boolean;
	roofTour: VPrefs['roofTour'];
	olive: VPrefs['olive'];
	capsuleTimeline: VCapsuleTimeline;
	sound: boolean;
	volume: number;
	/** 今の画質（景色の qualityChanged）。景色が始まるまでは null で、画質の節は出さない */
	quality: VQualityState | null;
}>(), { floor: 1 });

const emit = defineEmits<{
	setTime: [mode: VPrefs['time']['mode'], hour: number];
	setWeather: [weather: VPrefs['weather']];
	setHidden: [on: boolean];
	setFloating: [on: boolean];
	setHatakyu: [on: boolean];
	setRoofTour: [mode: VPrefs['roofTour']];
	setOlive: [mode: VPrefs['olive']];
	setCapsuleTimeline: [id: VCapsuleTimeline];
	setSound: [on: boolean];
	setVolume: [volume: number];
	setTier: [tier: VMenuTier];
	setItem: [key: keyof VQualityValues, value: number | boolean];
	resetQuality: [];
	/** 「ページを並べる」を押した（板は閉じてある） */
	arrange: [];
}>();

const KEY = 'menu';
/** 板の幅（狭い画面では左上の戻るの右まで） */
const MENU_W = 480;

const T = computed(() => i18n.ts._hata._uiV.menu);
const garden = computed(() => props.floor === 3);
const tx = computed(() => i18n.tsx._hata._uiV.menu);
const chrome = inject(V_CHROME, null);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (n && css[n] ? [css[n], n] : n ? [n] : []));

const titleEl = computed(() => chrome?.sheetTitle.value ?? null);
const bodyEl = computed(() => chrome?.sheetBody.value ?? null);

// 選ぶもの：[値, 短い名前, 絵]
const timeOptions = computed<MenuBandOption[]>(() => [['clock', T.value.clock, 'clock'], ['cycle', T.value.cycle, 'refresh'], ['fixed', T.value.fixed, 'player-pause']]);
const weatherOptions = computed<MenuBandOption[]>(() => [[null, T.value.weatherAuto, 'wand'], ['clear', T.value.weatherClear, 'sun'], ['rainLight', T.value.weatherRain, 'cloud-rain'], ['snow', T.value.weatherSnow, 'snowflake'], ['sakura', T.value.weatherSakura, 'flower'], ['leaves', T.value.weatherLeaves, 'leaf']]);
const tierOptions = computed<MenuBandOption[]>(() => [['auto', T.value.tierAuto, 'thumb-up'], ['low', T.value.tierLow, 'antenna-bars-2'], ['medium', T.value.tierMedium, 'antenna-bars-3'], ['high', T.value.tierHigh, 'antenna-bars-5']]);
const seaOptions = computed<MenuBandOption[]>(() => [[0, T.value.seaNone, 'circle-off'], [1, T.value.seaSimple, 'ripple'], [2, T.value.seaFine, 'sparkles']]);
// 日の光の影の細かさ：低＝512・中＝1024・高＝2048（絵の名前は icon-names.ts に ti-… の字で並べてある）
const sunShadowOptions = computed<MenuBandOption[]>(() => [[512, T.value.tierLow, 'layout-grid'], [1024, T.value.tierMedium, 'grid-3x3'], [2048, T.value.tierHigh, 'grid-4x4']]);
const fpsOptions = computed<MenuBandOption[]>(() => [[30, '30', 'feather'], [60, '60', 'wind'], [0, T.value.fpsUnlimited, 'infinity']]);
const tourOptions = computed<MenuBandOption[]>(() => [['auto', T.value.tourAuto, 'refresh'], ['manual', T.value.tourManual, 'hand-click']]);
const oliveOptions = computed<MenuBandOption[]>(() => [['auto', T.value.oliveAuto, 'calendar-event'], ['off', T.value.oliveOff, 'circle-off']]);
// 絵は移した logic の CAPSULE_TIMELINES のまま。名前は id から言語ファイル（_hata._uiV.fire.timelines。焚き火の選び板と同じ）を引く
const timelineOptions = computed(() => CAPSULE_TIMELINES.map((t): MenuBandOption => [t.id, i18n.ts._hata._uiV.fire.timelines[t.id as VCapsuleTimeline], t.icon]));
const switches = computed(() => ([
	['bloom', T.value.bloom, 'sun-high'], ['lensFlare', T.value.lensFlare, 'aperture'], ['dof', T.value.dof, 'focus-2'],
	['shadows', T.value.shadows, 'shadow'], ['plantSway', T.value.plantSway, 'plant'], ['glassBlur', T.value.glassBlur, 'blur'],
] satisfies Array<readonly [SwitchKey, string, string]>).filter(([key]) => !garden.value || key !== 'shadows'));

// 量のつまみ：[受け持ち, 画質の鍵, 名前]。新しい鍵がなければ今までの particles と同じ値を出す
const particleSliders = computed(() => ([
	['weather', PARTICLE_KEYS.weather, T.value.particlesWeather], ['fire', PARTICLE_KEYS.fire, T.value.particlesFire],
	['plants', PARTICLE_KEYS.plants, T.value.particlesPlants], ['motes', PARTICLE_KEYS.motes, T.value.particlesMotes],
] satisfies Array<readonly [ParticlePart, (typeof PARTICLE_KEYS)[ParticlePart], string]>).filter(([part]) => !garden.value || part === 'weather' || part === 'plants'));

const hhmm = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;
const percent = (v: number) => `${Math.round(v * 100)}%`;

/** いまの画質の名前（quality.label は移した logic/quality.js の日本語なので、段階の名前は言語ファイルから引く） */
const qualityName = computed(() => (props.quality?.custom ? T.value.tierCustom : props.quality?.auto ? T.value.tierAuto : T.value[({ low: 'tierLow', medium: 'tierMedium', high: 'tierHigh' } as const)[props.quality?.tier ?? 'medium']]));
/** 時間の下の一行（動いていないとき） */
const timeNote = computed(() => (props.time.mode === 'cycle' ? T.value.noteCycle : props.time.mode === 'fixed' ? T.value.noteFixed : T.value.noteClock));
/** 段階の帯で灯すもの：推奨、細かく決めていればどれも灯さない、そうでなければ選んだ段階 */
const tierCurrent = computed<VMenuTier | null>(() => (props.quality?.auto ? 'auto' : props.quality?.custom ? null : props.quality?.tier ?? null));
/** 「細かく決める」の開き閉じ（閉じて開き直しても覚えている） */
const detailsOpen = ref(false);

/** 「ページを並べる」：メニューのボタンへフォーカスを戻さずに閉じて、並べる画面を頼む */
function onArrange() {
	close(false);
	emit('arrange');
}

const isOpen = computed(() => {
	const opener = chrome?.sheetOpener.value ?? null;
	return opener != null && opener === chrome?.menuButton.value;
});

function open() {
	const opener = chrome?.menuButton.value;
	if (!chrome || !opener || isOpen.value) return;
	// 頭は自分で描く（title を空に）。板の名前（aria-label）は「メニュー」
	chrome.openSheet({ key: KEY, label: T.value.label, title: '', opener, width: MENU_W, fill: true });
}

/** focusBack: × や Esc で閉じたら、メニューのボタンにフォーカスを戻す */
function close(focusBack = true) {
	if (isOpen.value) chrome?.closeSheet(focusBack);
}

function toggle() {
	if (isOpen.value) close();
	else open();
}

defineExpose({ open, close, toggle, isOpen });
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;
@use './v-menu' as m;

.glass-btn { @include g.glass-btn; }
@include m.row;

/* 頭の場の名前（モック 127 行の .fp-title と 989〜991 行）：読み込みの画面と同じ、Righteous の枠線だけの字 */
.fp-title { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; letter-spacing: .08em; }
.mn-brand { gap: 8px; }
.mn-brand :global(.ti) { color: rgba(236, 226, 210, .62); }
.mn-brand-word { font-family: 'Camp Righteous', var(--font-content); font-size: 19px; line-height: 1.05; font-weight: 400; letter-spacing: .03em; color: transparent; -webkit-text-stroke: .9px rgba(236, 226, 210, .92); }

/* メニューの中身：本物の表示設定（HatadyDisplaySettings）と同じ組み方。真ん中寄せ・間 18px・内側 24px、節の間は上の細い線と 20px */
.mn-body { container-type: inline-size; display: grid; gap: 18px; padding: 6px 24px 24px; text-align: center; }
/* 狭い板（スマホの縦）は内側を 16px にして、帯の名前が折れないようにする */
@media (max-width: 440px) { .mn-body { padding: 6px 16px 20px; } }
.mn-sec { display: grid; gap: 12px; }
.mn-sec.divided { padding-top: 20px; border-top: 1px solid rgba(255,255,255,.1); }
.mn-h { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: .02em; }
.mn-note { margin: -2px 0 0; font-size: 12px; color: var(--ink-dim); }
/* 空が 30 秒かけて移っている間：「時刻の移動中」と、3 つの点が順に浮かんで明るくなる（光らせない） */
.mn-note.moving { color: rgba(255, 214, 172, .86); }
.mn-dots { display: inline-flex; align-items: flex-end; gap: 3px; height: 1em; margin-left: 3px; vertical-align: -1px; }
.mn-dots i { width: 3px; height: 3px; border-radius: 50%; background: currentColor; opacity: .25; animation: mn-dot 1.2s ease-in-out infinite; }
.mn-dots i:nth-child(2) { animation-delay: .18s; }
.mn-dots i:nth-child(3) { animation-delay: .36s; }
@keyframes mn-dot { 0%, 70%, 100% { opacity: .25; transform: none; } 35% { opacity: 1; transform: translateY(-3px); } }
@media (prefers-reduced-motion: reduce) { .mn-dots i { animation: none; opacity: .7; } }

/* ページを並べる：本物のテーマの行の形（題と小さな説明、右に ›） */
.mn-theme { width: 100%; min-height: 60px; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid rgba(255,255,255,.12); border-radius: 18px; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.mn-theme:hover, .mn-more:hover { background: rgba(255,255,255,.06); }
.mn-theme:focus-visible, .mn-more:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
.mn-theme-name { flex: 1; min-width: 0; display: grid; gap: 2px; }
.mn-theme-name b { font-size: 13.5px; font-weight: 600; }
.mn-go { flex: none; color: var(--ink-dim); font-size: 18px; }
/* 細かく決める：押すと下に開く */
.mn-more { width: 100%; background: transparent; color: var(--ink); font: inherit; font-size: 13.5px; }
.mn-chev { flex: none; color: var(--ink-dim); font-size: 18px; transition: transform .25s ease; }
.mn-more[aria-expanded="true"] .mn-chev { transform: rotate(180deg); }
.mn-details { display: grid; gap: 12px; animation: mn-in .25s ease; }
@keyframes mn-in { from { opacity: 0; transform: translateY(-6px); } }
.mn-reset { justify-self: center; min-width: 140px; }
.mn-reset:disabled { opacity: .45; cursor: default; }
@media (prefers-reduced-motion: reduce) { .mn-details { animation: none; } .mn-chev { transition: none; } }
</style>
