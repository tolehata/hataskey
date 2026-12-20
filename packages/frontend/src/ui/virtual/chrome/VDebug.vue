<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
調べる板（モック ui/debug.js と index.html 49・73〜79 行の #debug、main.js の debug.button(...) の写し）。
開発のとき（_DEV_）だけ、?debug=1 で出す。本番の束に入らないよう、virtual.vue が _DEV_ の枝の中で非同期に読む（台帳の R37）。
- 上の 2 行は景色の値（world.js の調べる板の控え internals.debug.state：fps・描き手・画質・天気と音・計測・自動調整）。景色のコマごとに写す。
  出ている間は internals.debug.visible を立てる（景色が時刻と天気と音の行を書く）。字の中身は景色が書いたもの（移した .js の日本語のまま）。
- 操作の列は、時刻のつまみと、モックの debug.button のうち、本物の景色・部品に口があるものだけ（モックの順のまま）。
  景色の口は internals（start の前は null。押しても何もしない）と goFloor。2F のロール（setUpper）と低スペックの警告（lowSpec）は親へ知らせる
  （ロールは画面の見え方だけを変える。本当に入れるかはサーバーで決まる。警告は data/low-spec-flow.ts が覚えずに出す）。
  明るさの地図と計測（5秒）は、景色が調べる板の控え（internals.debug.buttons。名前と動きの組）に入れた動きを、名前で引いて呼ぶ
  （ほかに口がない。計測の行は、計測の動きの中の debug.setPerf だけが書く）。
- 写さないもの（口がない）：作り物の投稿・人・通知・お知らせ、マスコットの見本と画像、テーマ色、Focus を 5 秒で終える、案内をもう一度出す。
モックとの違い：字は言語ファイル（_hata._uiV.debug）。ボタンに data-debug（言語によらない名前。見比べの写しの台本が押す）を付ける。
-->

<template>
<div id="v-debug" :class="c('debug')">
	<div :class="c('row')"><span data-k="fps">{{ fpsText }}</span><span data-k="backend">{{ view.backend || '–' }}</span><span data-k="tier">{{ tierText }}</span><span data-k="extra">{{ view.extra }}</span></div>
	<div :class="c('row', 'perf')"><span data-k="perf">{{ view.perf }}</span><span data-k="gov">{{ view.governor }}</span></div>
	<div :class="c('controls')">
		<label :class="c('debug-range')"><span>{{ T.time }}</span><input type="range" min="0" max="24" step="0.05" :value="hour" @input="onTime"><output>{{ view.clock }}</output></label>
		<button v-for="b in buttons" :key="b.id" type="button" :data-debug="b.id" @click="b.run">{{ b.label }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, reactive, ref, useCssModule } from 'vue';
import { V_ACTIONS, V_WORLD } from '../inject.js';
import { PICK_RAMP_MS } from '../logic/weather.js';
import { forgetLowSpec, saveLowSpec } from '../logic/low-spec.js';
import { vStorage } from '../data/prefs.js';
import type { VFloor } from '../world-types.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 2F に入れるか（画面の側の値。virtual.vue の upperAllowed） */
	upperAllowed: boolean;
}>();

const emit = defineEmits<{
	/** 「低スペックの警告」（覚えずに出す。data/low-spec-flow.ts の debugShow） */
	lowSpec: [];
	/** 「2F に入れるロール」（画面の見え方だけを変える。virtual.vue の setUpper） */
	setUpper: [allowed: boolean];
}>();

/** 景色の中身（world.js の internals）のうち、調べる板が使う所 */
type DebugInternals = {
	debug?: {
		state: { backend: string; tier: string; fps: number; perf: string; governor: string; extra: string; clock: string };
		visible: boolean;
		/** 景色が控えたボタン（名前と動きの組。world.js の createDebugSink の button） */
		buttons: Map<string, () => void>;
	};
	time?: { hour: number; setMode(mode: 'clock'): void };
	clock?: { setSpeed(v: number): void };
	setTime?(hour: number): void;
	weather?: { setFixed(kind: string | null, o: { rampMs: number }): void };
	startShip?(): void;
	startGulls?(): void;
	skyEvents?: { shootingStar(): void; dawnGlow(): void };
	fire?: { pop(strength: number): void };
	sound?: { director: { horn(x: number): void } };
	delayNextLoad?(): void;
	failNextLoad?(): void;
	trial?: { failed(): void } | null;
	startTrial?(): { loaded(): void } | null;
	stoke?: { stoke(): void };
	balcony?: { olive: { setDress(id: string | null | undefined): void } };
};

const world = inject(V_WORLD)!;
const actions = inject(V_ACTIONS)!;
const live = () => world.internals as DebugInternals | null;

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const T = computed(() => i18n.ts._hata._uiV.debug);

// ── 景色の値（コマごとに写す） ──
const view = reactive({ backend: '', tier: '', fps: 0, perf: '', governor: '', extra: '', clock: '' });
const fpsText = computed(() => (view.fps > 0 ? `fps ${view.fps.toFixed(0)}` : 'fps –'));
const tierText = computed(() => (view.tier ? i18n.tsx._hata._uiV.debug.tier({ name: view.tier }) : '–'));
/** 時刻のつまみの最初の値（モックは作ったときの time.hour。あとは動かした値のまま） */
const hour = ref(0);
/** 景色の控えを見つけたか（見つけたら出ていることを伝え、つまみを今の時刻にする） */
let seen: DebugInternals['debug'] | null = null;

function refresh() {
	const i = live();
	const d = i?.debug;
	if (!d) return;
	if (seen !== d) {
		seen = d;
		d.visible = true;
		hour.value = i.time?.hour ?? 0;
	}
	Object.assign(view, d.state);
}

function onTime(ev: Event) {
	live()?.setTime?.(Number((ev.target as HTMLInputElement).value));
}

// ── 読み込みの確かめ（次の移動の 1 回だけ効く。字に映す。モック main.js の syncDebugLoadButtons） ──
const delayMs = ref(0);
const failNext = ref(false);

// ── ボタン（モック main.js の debug.button の順） ──
type DebugButton = { id: string; label: string; run: () => void };

/** 天気（モック main.js の weatherNames の順。auto は景色に任せる） */
const WEATHER = ['auto', 'clear', 'wind', 'rainLight', 'rainHeavy', 'snow', 'sakura', 'leaves'] as const;
type DressKey = keyof typeof i18n.ts._hata._uiV.debug.dress;
/** 木の季節の装い（字の鍵と setDress に渡す値。undefined は日付どおり、null は飾らない） */
const DRESS: ReadonlyArray<readonly [DressKey, string | null | undefined]> = [
	['date', undefined], ['christmas', 'christmas'], ['newYear', 'newYear'], ['valentine', 'valentine'], ['tanabata', 'tanabata'], ['halloween', 'halloween'], ['none', null],
];

/**
 * world.js が調べる板の控え（internals.debug.buttons）に使う名前のうち、ここで引くもの（移した .js の日本語のまま。字を合わせないと引けない）。
 * 鍵に使うだけで、画面には出さない（見出しは言語ファイル）。明るさの地図は world/readability.js、計測（5秒）は world.js の debug.button
 */
const WORLD_BUTTON = {
	brightnessMap: '明るさの地図',
	measure: '計測（5秒）',
} as const;

/** 景色が控えたボタンの動きを呼ぶ（控えていなければ何もしない） */
function pressWorldButton(name: string) {
	live()?.debug?.buttons.get(name)?.();
}

/** 操作盤を通さずに移る（モックの debugGo。試しの扉の間は何もしない。断られたら理由を知らせる） */
function goFloor(to: VFloor) {
	if (live()?.trial) return;
	const r = world.goFloor(to);
	if (r.ok) return;
	actions.toast(r.reason === 'locked' ? T.value.locked : r.reason === 'same' ? i18n.tsx._hata._uiV.debug.same({ floor: to }) : T.value.busy);
}

const buttons = computed<DebugButton[]>(() => {
	const t = T.value;
	return [
		{ id: 'clock', label: t.clock, run: () => live()?.time?.setMode('clock') },
		...[1, 60, 600].map(v => ({ id: `speed-${v}`, label: `×${v}`, run: () => {
			live()?.clock?.setSpeed(v);
			live()?.time?.setMode('clock');
		} })),
		...WEATHER.map(k => ({ id: `weather-${k}`, label: t.weather[k], run: () => live()?.weather?.setFixed(k === 'auto' ? null : k, { rampMs: PICK_RAMP_MS }) })),
		{ id: 'ship', label: t.ship, run: () => live()?.startShip?.() },
		{ id: 'gulls', label: t.gulls, run: () => live()?.startGulls?.() },
		{ id: 'shooting-star', label: t.shootingStar, run: () => live()?.skyEvents?.shootingStar() },
		{ id: 'brightness-map', label: t.brightnessMap, run: () => pressWorldButton(WORLD_BUTTON.brightnessMap) },
		{ id: 'measure', label: t.measure, run: () => pressWorldButton(WORLD_BUTTON.measure) },
		{ id: 'pop', label: t.pop, run: () => live()?.fire?.pop(1) },
		{ id: 'horn', label: t.horn, run: () => live()?.sound?.director.horn(0) },
		{ id: 'role', label: i18n.tsx._hata._uiV.debug.role({ state: props.upperAllowed ? t.roleOn : t.roleOff }), run: () => emit('setUpper', !props.upperAllowed) },
		{ id: 'go-3', label: t.goRoof, run: () => goFloor(3) },
		{ id: 'go-2', label: t.goUpper, run: () => goFloor(2) },
		{ id: 'go-1', label: t.goLounge, run: () => goFloor(1) },
		{ id: 'delay', label: delayMs.value ? i18n.tsx._hata._uiV.debug.delayNext({ sec: delayMs.value / 1000 }) : t.delay, run: () => {
			const i = live();
			if (!i?.delayNextLoad) return;
			i.delayNextLoad();
			delayMs.value += 5000;
		} },
		{ id: 'fail', label: failNext.value ? t.failNext : t.fail, run: () => {
			const i = live();
			if (!i?.failNextLoad) return;
			i.failNextLoad();
			failNext.value = true;
		} },
		{ id: 'doors-close', label: t.doorsClose, run: () => { live()?.startTrial?.(); } },
		{ id: 'doors-open', label: t.doorsOpen, run: () => live()?.trial?.failed() },
		{ id: 'doors-trial', label: t.doorsTrial, run: () => live()?.startTrial?.()?.loaded() },
		{ id: 'stoke', label: t.stoke, run: () => live()?.stoke?.stoke() },
		{ id: 'dawn', label: t.dawn, run: () => live()?.skyEvents?.dawnGlow() },
		...DRESS.map(([k, id]) => ({ id: `dress-${k}`, label: t.dress[k], run: () => live()?.balcony?.olive.setDress(id) })),
		{ id: 'low-spec', label: t.lowSpec, run: () => emit('lowSpec') },
		{ id: 'low-spec-next', label: t.lowSpecNext, run: () => {
			saveLowSpec(vStorage);
			actions.toast(t.lowSpecNextSay);
		} },
		{ id: 'low-spec-forget', label: t.lowSpecForget, run: () => {
			forgetLowSpec(vStorage);
			actions.toast(t.lowSpecForgetSay);
		} },
	];
});

const offs = [
	world.events.on('frame', refresh),
	// 本物の移動が始まったら、景色が読み込みの確かめを使った（試しの扉・起動の扉では使わない。world.js の beginTrip）
	world.events.on('rideStarted', r => {
		if (r.boot || live()?.trial) return;
		delayMs.value = 0;
		failNext.value = false;
	}),
];
refresh();

onBeforeUnmount(() => {
	for (const off of offs) off();
	if (seen) seen.visible = false;
});
</script>

<style lang="scss" module>
/* モック index.html 49・73〜79 行（#debug は .debug に。出し入れは親の v-if なので [hidden] の規則は要らない） */
.debug, .debug * { box-sizing: border-box; }
.debug, .debug * { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.debug { position: fixed; left: max(12px, env(safe-area-inset-left)); bottom: max(12px, env(safe-area-inset-bottom)); z-index: 40; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #d8f6ff; background: rgba(4, 10, 20, .62); border: 1px solid rgba(159, 232, 255, .25); border-radius: 10px; padding: 8px 10px; max-width: min(92vw, 360px); pointer-events: auto; }
.debug .row { display: flex; gap: 10px; flex-wrap: wrap; }
.debug .controls { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.debug button, .debug select { font: inherit; color: inherit; background: rgba(159, 232, 255, .1); border: 1px solid rgba(159, 232, 255, .3); border-radius: 6px; padding: 3px 7px; cursor: pointer; }
.debug input[type=range] { width: 100%; }
.debug label { display: flex; align-items: center; gap: 6px; width: 100%; }
</style>
