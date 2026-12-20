<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
左上のカプセルを、右上の通知の島と同じ「伸びる島」にする（設計 6.4。モック ui/left-island.js 全部の写し）。形は右の島を左右に映したもの。
頭は 1 行目（≡｜階の札｜人）。胴には左のメニューか人の一覧か階を移る操作盤を出す（どれをどの大きさで出すかは logic/left-island.js の leftBody）。
胴が右上のカプセルの下へ回り込むとき（縦向きのスマホ）は、頭を下へ伸ばしてから広がる。動きは右の島と同じばね（createIslandMotion）。
VChrome の #left の口（左上の箱 .lc-cap の中、1 行目の前）に置く。ガラス・縁の SVG・胴だけを描き、箱の大きさと輪郭は毎コマ（景色の frame）書く。
中身はそれぞれの部品が V_LEFT_ISLAND の panel(name, …) で胴の中の置き場をもらって Teleport で描き、want({ w, h }) で出したい大きさを伝える（null でしまう）。
置き場はモックの中身の根そのもの（部品が渡した tag・class・属性に li-panel を足す）なので、入れ子はモックと同じ。
箱（.lc-cap）は透明で押せない。押せるのは輪郭で切ったガラスと、1 行目と、胴の中身だけ（右上のカプセルの上に箱が重なっても邪魔しない）。
-->

<template>
<div ref="glassEl" :class="c('li-glass')"></div>
<!-- 縁の絵（右の島と同じ：外側だけに落ちる影と、内側 1px の縁の光）。id は左の島だけのもの -->
<svg :class="c('li-edge')" aria-hidden="true">
	<defs>
		<linearGradient id="li-line-grad" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#fff" stop-opacity="0.34"/>
			<stop offset="0.35" stop-color="#fff" stop-opacity="0.2"/>
			<stop offset="1" stop-color="#fff" stop-opacity="0.12"/>
		</linearGradient>
		<filter id="li-blur" x="-40%" y="-40%" width="180%" height="180%">
			<feGaussianBlur stdDeviation="11"/>
		</filter>
		<!-- 影は輪郭の外にだけ落とす（覆いの大きさは draw が島に合わせて広げる） -->
		<mask id="li-out" ref="maskEl" maskUnits="userSpaceOnUse">
			<rect ref="maskRectEl" fill="#fff"/>
			<path ref="maskPathEl" fill="#000"/>
		</mask>
		<!-- 縁は 2px で引いて内側の 1px だけ残す -->
		<clipPath id="li-clip">
			<path ref="clipPathEl"/>
		</clipPath>
	</defs>
	<g mask="url(#li-out)">
		<path ref="shadowEl" :class="c('ni-shadow')" filter="url(#li-blur)" transform="translate(0 9)"/>
	</g>
	<g clip-path="url(#li-clip)">
		<path ref="lineEl" :class="c('li-line')"/>
	</g>
</svg>
<div ref="bodyEl" :class="c('li-body')"></div>
</template>

<script lang="ts" setup>
import { inject, onBeforeUnmount, onMounted, ref, useCssModule, useTemplateRef } from 'vue';
import { CAP_PAD, createIslandMotion, islandGeom, islandPath } from '../logic/notify-island.js';
import { leftBody } from '../logic/left-island.js';
import { V_CHROME, V_LEFT_ISLAND, V_WORLD, registerLeftIsland } from '../inject.js';
import type { VLeftIslandImpl, VLeftPanelEntry, VLeftPanelName } from '../inject.js';

const props = withDefaults(defineProps<{
	/** 動きを減らす設定（胴は一度に出て、中身だけが薄れる） */
	calm?: boolean;
}>(), { calm: false });

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** 印を付け外す（モックの classList.toggle。モジュールの class もそろえる） */
function flag(el: Element, name: string, on: boolean) {
	el.classList.toggle(name, on);
	const m = css[name];
	if (m) el.classList.toggle(m, on);
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => v * v * (3 - 2 * v);
// 頭は 1 行目のまわりに 1px（縁の線の内側）。右上のカプセル（ボタン＋上下 5px）と同じ高さになる
const EDGE = 1;
// 胴の中身を入れ替えるときの薄れ方
const FADE_IN_MS = 180;
const FADE_OUT_MS = 120;

const glassEl = useTemplateRef<HTMLElement>('glassEl');
const bodyEl = useTemplateRef<HTMLElement>('bodyEl');
const maskEl = useTemplateRef<SVGMaskElement>('maskEl');
const maskRectEl = useTemplateRef<SVGRectElement>('maskRectEl');
const maskPathEl = useTemplateRef<SVGPathElement>('maskPathEl');
const clipPathEl = useTemplateRef<SVGPathElement>('clipPathEl');
const shadowEl = useTemplateRef<SVGPathElement>('shadowEl');
const lineEl = useTemplateRef<SVGPathElement>('lineEl');

const chrome = inject(V_CHROME, null);
const island = inject(V_LEFT_ISLAND, null);
const world = inject(V_WORLD, null);

/** name → 置き場（頼み・要素・薄れ具合） */
type Panel = { entry: VLeftPanelEntry; el: HTMLElement; fade: number };
const panels = new Map<VLeftPanelName, Panel>();
/** いま胴に出したいもの（口の kind。反応する） */
const kindRef = ref<VLeftPanelName | null>(null);
let kind: VLeftPanelName | null = null;
/** いま胴に出ているもの（しまう途中も残る） */
let shownKind: VLeftPanelName | null = null;
/** 最後に出したいとした大きさ（leftBody の結果） */
let target: ReturnType<typeof leftBody> | null = null;

/** 胴に置き場を作る。押せないまま（胴に出すと押せるようになる） */
function add(entry: VLeftPanelEntry): HTMLElement {
	const node = window.document.createElement(entry.tag);
	node.className = [...entry.class, ...c('li-panel')].join(' ');
	for (const [k, v] of Object.entries(entry.attrs)) node.setAttribute(k, v);
	node.inert = true;
	bodyEl.value?.append(node);
	panels.set(entry.name, { entry, el: node, fade: 0 });
	return node;
}

function remove(entry: VLeftPanelEntry) {
	const p = panels.get(entry.name);
	if (!p || p.entry !== entry) return;
	p.el.remove();
	panels.delete(entry.name);
	if (shownKind === entry.name) shownKind = null;
}

// 頭の大きさ、箱の左上、右上のカプセルの左と下の縁（変わったときだけ測る）
let capW = 0;
let capH = 0;
let left = 0;
let top = 0;
let rightLeft = Infinity;
let rightBottom = 0;
let drawn = '';
let lastBody = { bodyW: 0, bodyH: 0 };

function geometry() {
	return islandGeom({ capW, capH, bodyW: lastBody.bodyW, bodyH: lastBody.bodyH, neck: target?.neck ?? 0 });
}

function measure() {
	const row = chrome?.row.value;
	const cap = chrome?.cap.value;
	const cluster = chrome?.cluster.value;
	if (!row || !cap || !cluster) return;
	const r = row.getBoundingClientRect();
	const changed = capW !== r.width + EDGE * 2 || capH !== r.height + EDGE * 2;
	capW = r.width + EDGE * 2;
	capH = r.height + EDGE * 2;
	const cr = cap.getBoundingClientRect();
	left = cr.left;
	top = cr.top;
	const rr = cluster.getBoundingClientRect();
	rightLeft = rr.width > 0 ? rr.left - CAP_PAD : Infinity;
	rightBottom = rr.bottom + CAP_PAD;
	// 3Dの更新を間引いていても、頭の大きさだけはボタンと同時に変える。胴の開閉は進めない。
	if (changed && r.width > 0) draw(geometry());
}

const motion = createIslandMotion();
type Geom = ReturnType<typeof islandGeom>;

function draw(g: Geom) {
	const cap = chrome?.cap.value;
	const glass = glassEl.value;
	const body = bodyEl.value;
	if (!cap || !glass || !body) return;
	const d = islandPath(g, { mirror: true });
	if (d === drawn) return;
	drawn = d;
	cap.style.width = `${g.w}px`;
	cap.style.height = `${g.h}px`;
	glass.style.clipPath = `path('${d}')`;
	body.style.clipPath = `path('${d}')`;
	for (const p of [maskPathEl.value, clipPathEl.value, shadowEl.value, lineEl.value]) p?.setAttribute('d', d);
	// 影を外側だけに落とす覆いは、島の大きさに合わせて広げる
	for (const m of [maskEl.value, maskRectEl.value]) {
		if (!m) continue;
		m.setAttribute('x', '-120');
		m.setAttribute('y', '-120');
		m.setAttribute('width', String(Math.ceil(g.w + 240)));
		m.setAttribute('height', String(Math.ceil(g.h + 240)));
	}
}

/** 毎コマ（景色の frame）。胴に出すものを決め、ばねで伸び縮みさせ、中身を薄れさせる */
function update(dtMs: number) {
	if (capW <= EDGE * 2 || !chrome) return;
	const want = (n: VLeftPanelName) => panels.get(n)?.entry.size ?? null;
	const t = leftBody({ left, top, capH, viewH: window.innerHeight, rightLeft, rightBottom, rightBody: chrome.body, menu: want('menu'), roster: want('roster'), panel: want('panel') });
	if (t.kind !== kind) {
		kind = t.kind;
		kindRef.value = kind;
		chrome.setCapFlag('open', !!kind && !!panels.get(kind)?.entry.exclusive);
		for (const [n, p] of panels) p.el.inert = n !== kind;
	}
	if (kind) {
		target = t;
		shownKind = kind;
		const p = panels.get(kind)!.el;
		p.style.top = `${capH + t.neck}px`;
		p.style.width = `${t.bodyW}px`;
		p.style.height = `${t.innerH}px`;
	}
	const open = !!kind;
	const s = motion.step(dtMs, { open, capW, bodyW: target ? target.bodyW : capW, bodyH: open ? t.bodyH : 0, calm: props.calm });
	lastBody = s;
	const g = geometry();
	draw(g);
	// 中身は島が中身の幅へ広がるにつれて現れる（4 割まで広がってから）。広がらないときは高さで
	let rv = 0;
	if (target) {
		const grown = target.bodyW > capW + 1 ? clamp01((g.w - capW) / (target.bodyW - capW)) : clamp01(s.bodyH / Math.max(1, target.bodyH));
		rv = props.calm ? s.reveal : smooth(clamp01((grown - 0.4) / 0.6));
	}
	for (const [n, p] of panels) {
		let o: number;
		if (n === kind) {
			p.fade = Math.min(1, p.fade + dtMs / FADE_IN_MS);
			o = Math.min(p.fade, rv);
		} else if (!kind && n === shownKind) {
			// しまう間は、島が縮むのに合わせて薄れる（中身が急に消えない）
			p.fade = Math.min(p.fade, rv);
			o = p.fade;
		} else {
			p.fade = Math.max(0, p.fade - dtMs / FADE_OUT_MS);
			o = p.fade;
		}
		const on = o > 0.001;
		if (p.el.classList.contains('on') !== on) flag(p.el, 'on', on);
		p.el.style.opacity = o.toFixed(3);
	}
	if (!open && s.bodyH === 0 && !s.moving) {
		shownKind = null;
		target = null;
	}
	// 押して開くもの（左メニュー・人の一覧）が胴に出ている間は、後ろの幕より手前に上げる（縮み終わるまで）
	const lifted = !!shownKind && !!panels.get(shownKind)?.entry.exclusive;
	const cap = chrome.cap.value;
	if (cap && cap.classList.contains('lifted') !== lifted) chrome.setCapFlag('lifted', lifted);
}

const impl: VLeftIslandImpl = {
	add,
	remove,
	get kind() {
		return kindRef.value;
	},
	get headRect() {
		return { right: left + capW, bottom: top + capH };
	},
};

let watcher: ResizeObserver | null = null;
const offs: Array<() => void> = [];

onMounted(() => {
	const row = chrome?.row.value;
	const cluster = chrome?.cluster.value;
	if (typeof ResizeObserver !== 'undefined') {
		watcher = new ResizeObserver(() => measure());
		if (row) watcher.observe(row);
		if (cluster) watcher.observe(cluster);
	}
	window.addEventListener('resize', measure);
	measure();
	if (island) offs.push(registerLeftIsland(island, impl));
	if (world) offs.push(world.events.on('frame', f => update(f.dt)));
});

onBeforeUnmount(() => {
	watcher?.disconnect();
	window.removeEventListener('resize', measure);
	for (const off of offs.splice(0)) off();
	// 島だけが外れて殻が残るときのために、箱に書いたものを戻す
	const cap = chrome?.cap.value;
	if (cap) {
		chrome?.setCapFlag('open', false);
		chrome?.setCapFlag('lifted', false);
		cap.style.width = '';
		cap.style.height = '';
	}
	kind = null;
	kindRef.value = null;
	shownKind = null;
	target = null;
});
</script>

<style lang="scss" module>
/* 左上の島のガラス（モック 210 行の :is(.ni-glass, .li-glass) の .li-glass の分と、728 行） */
.li-glass { background: linear-gradient(170deg, rgba(255,255,255,calc(.13 * var(--rd-sheen,1))), rgba(255,255,255,calc(.04 * var(--rd-sheen,1))) 46%, rgba(255,214,170,calc(.05 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), rgba(14,18,28,.3); -webkit-backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.5); backdrop-filter: blur(var(--v-glass-radius, 18px)) saturate(1.5); }
/* 縁の影（モック 218 行の .ni-shadow。左の島の SVG も同じ class で描く） */
.ni-shadow { fill: rgba(0,0,0,.4); }
/* 箱は透明で押せず、大きさは島が書く。ガラス（.li-glass）と胴（.li-body）は輪郭で切り、縁と影は SVG（.li-edge）。
   胴には左のメニュー・人の一覧・操作盤のどれか 1 つ（.li-panel）。中身は島が広がるにつれて浮かぶ（モック 728〜733 行） */
.li-glass { position: absolute; inset: 0; pointer-events: auto; }
.li-edge { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.li-line { fill: none; stroke: url(#li-line-grad); stroke-width: 2; }
.li-body { position: absolute; inset: 0; pointer-events: none; }
.li-panel { position: absolute; left: 0; top: 0; box-sizing: border-box; visibility: hidden; opacity: 0; pointer-events: auto; }
.li-panel.on { visibility: visible; }

/* 「ガラスのぼかし」を切ったとき（モック 476・477 行の .li-glass の分） */
:global(html.no-blur) .li-glass { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
:global(html.no-blur) .li-glass { background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), linear-gradient(160deg, rgba(40,46,60,.86), rgba(18,22,32,.84)); }
</style>
