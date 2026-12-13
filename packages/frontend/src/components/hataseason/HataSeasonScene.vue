<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-12-13 利用者の指摘「hataskの正月、クリスマステーマがただ色を変えただけで全然季節感がありません」):
季節テーマの今日の窓の景色。クリスマスは「雪の朝」、お正月は「初日の出」。字は左に載るので、左は空と雪原（霞と海）だけにする。
光は景色の中の 1 か所だけ（雪の朝は小屋の窓、初日の出は日。どちらも data-light）。雪は 22 粒。
グラデーションの id は useId() で 1 枚ごとに変える（同じ景色が PC の日付カードと小窓に同時に入ると、隠れた方の id を指して塗りが消えるため）。
正本はモックの docs/superpowers/mocks/2026-12-13-seasonal-look/art.js。
-->
<template>
<svg
	:class="$style.root"
	viewBox="0 0 640 420"
	preserveAspectRatio="xMidYMid slice"
	aria-hidden="true"
	focusable="false"
	:data-season-scene="season"
	:data-animated="animated || undefined"
	:data-mirrored="mirrored || undefined"
>
	<template v-if="season === 'holly'">
		<defs>
			<linearGradient :id="ids.sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D7E2EA"/><stop offset=".5" stop-color="#E9EDEC"/><stop offset=".78" stop-color="#F6EFE3"/><stop offset="1" stop-color="#F4E6D2"/></linearGradient>
			<linearGradient :id="ids.snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EEF2F4"/></linearGradient>
			<radialGradient :id="ids.lamp" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#F7CF7A" stop-opacity=".55"/><stop offset="1" stop-color="#F7CF7A" stop-opacity="0"/></radialGradient>
		</defs>
		<rect width="640" height="420" :fill="url('sky')"/>
		<!-- 遠い山並みと林 -->
		<path d="M0,250 C80,226 150,214 230,222 C300,229 350,196 430,190 C500,185 560,206 640,200 V420 H0 Z" fill="#E3E9EE"/>
		<path d="M430,190 C470,188 500,196 520,204" fill="none" stroke="#C9D5DD" stroke-width="1.2"/>
		<path :d="xmas.farTrees" fill="#B4C3CD"/>
		<!-- 中ほどの雪原 -->
		<path d="M0,292 C110,262 210,262 320,276 C420,288 520,262 640,258 V420 H0 Z" :fill="url('snow')"/>
		<path d="M0,292 C110,262 210,262 320,276 C420,288 520,262 640,258" fill="none" stroke="#D3DDE4" stroke-width="1.2"/>
		<!-- 小屋（灯りは窓の 1 つだけ。扉にリース、煙突の煙） -->
		<g transform="translate(452,214)">
			<rect x="0" y="22" width="58" height="40" fill="#8A6146"/>
			<path d="M0,30 H58 M0,38 H58 M0,46 H58 M0,54 H58" stroke="#6E4B35" stroke-width="1"/>
			<circle :class="$style.lamp" cx="21" cy="40" r="26" :fill="url('lamp')" data-light/>
			<rect x="14" y="33" width="14" height="13" rx="1.5" fill="#F6C766" stroke="#5B3C29" stroke-width="1.6"/>
			<path d="M21,33 V46 M14,39.5 H28" stroke="#5B3C29" stroke-width="1.2"/>
			<rect x="38" y="38" width="11" height="24" fill="#5B3C29"/>
			<circle cx="43.5" cy="45" r="3.6" fill="none" :stroke="X.fir" stroke-width="2"/>
			<path d="M41.6,48 l1.9,-1.2 1.9,1.2" fill="none" :stroke="X.berry" stroke-width="1.2"/>
			<path d="M-7,25 L29,0 L65,25 Z" fill="#6B4433"/>
			<path d="M-9,26 C0,22 10,14 29,-2 C48,14 58,22 67,26 C60,29 54,22 46,24 C38,26 30,18 22,22 C12,27 2,30 -9,26 Z" fill="#FFFFFF"/>
			<rect x="42" y="2" width="8" height="15" fill="#7A5038"/>
			<path d="M41,3 h10 v3 h-10 z" fill="#FFFFFF"/>
			<path d="M46,-2 C42,-10 50,-16 46,-24 C43,-30 49,-34 47,-40" fill="none" stroke="#C3CDD4" stroke-width="1.4" stroke-linecap="round"/>
		</g>
		<!-- もみの木。いちばん高い木に赤と金の玉、点線の金の飾り、金の星の線 -->
		<path v-for="(p, i) in xmas.firsBack" :key="`b${i}`" :d="p.d" :fill="p.fill ?? 'none'" :fill-opacity="p.fillOpacity" :stroke="p.stroke" :stroke-width="p.strokeWidth"/>
		<g>
			<circle cx="548" cy="218" r="3.6" :fill="X.berry"/>
			<circle cx="574" cy="236" r="3.6" :fill="X.goldPale" :stroke="X.goldLine" stroke-width=".8"/>
			<circle cx="540" cy="262" r="3.8" :fill="X.goldPale" :stroke="X.goldLine" stroke-width=".8"/>
			<circle cx="566" cy="272" r="3.8" :fill="X.berry"/>
			<circle cx="586" cy="258" r="3.4" :fill="X.berry"/>
			<circle cx="556" cy="194" r="3.2" :fill="X.goldPale" :stroke="X.goldLine" stroke-width=".8"/>
			<path d="M528,246 Q556,256 590,240" fill="none" :stroke="X.gold" stroke-width="1.1" stroke-dasharray="1.4 2.6" stroke-linecap="round"/>
			<path d="M534,208 Q554,216 578,204" fill="none" :stroke="X.gold" stroke-width="1.1" stroke-dasharray="1.4 2.6" stroke-linecap="round"/>
			<path d="M560,140 l2.9,6.6 7.1,.6 -5.4,4.7 1.7,7 -6.3,-3.8 -6.3,3.8 1.7,-7 -5.4,-4.7 7.1,-.6 z" :fill="X.goldPale" :stroke="X.goldLine" stroke-width="1.1" stroke-linejoin="round"/>
		</g>
		<path v-for="(p, i) in xmas.firsFront" :key="`f${i}`" :d="p.d" :fill="p.fill ?? 'none'" :fill-opacity="p.fillOpacity" :stroke="p.stroke" :stroke-width="p.strokeWidth"/>
		<!-- 手前の雪の吹きだまりと柵 -->
		<path d="M0,352 C120,330 260,338 360,350 C460,362 560,334 640,330 V420 H0 Z" fill="#FFFFFF"/>
		<path d="M0,352 C120,330 260,338 360,350 C460,362 560,334 640,330" fill="none" stroke="#DCE4EA" stroke-width="1.4"/>
		<path d="M318,348 V324 M344,350 V327 M370,352 V329" stroke="#8A6146" stroke-width="3" stroke-linecap="round"/>
		<path d="M318,332 L370,336" stroke="#8A6146" stroke-width="2"/>
		<g fill="#FFFFFF"><ellipse cx="318" cy="323" rx="3.4" ry="1.8"/><ellipse cx="344" cy="326" rx="3.4" ry="1.8"/><ellipse cx="370" cy="328" rx="3.4" ry="1.8"/></g>
		<!-- 降る雪（右側だけ、22 粒） -->
		<g fill="#FFFFFF" stroke="#9FB2BE" stroke-opacity=".35" stroke-width=".6">
			<circle v-for="(flake, i) in xmas.flakes" :key="i" :class="$style.flake" :cx="flake.cx" :cy="flake.cy" :r="flake.r" :style="flake.style" data-flake/>
		</g>
	</template>
	<template v-else>
		<defs>
			<linearGradient :id="ids.sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6F0E4"/><stop offset=".55" stop-color="#F8E9D6"/><stop offset="1" stop-color="#F3D9BF"/></linearGradient>
			<linearGradient :id="ids.fuji" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3C4860"/><stop offset="1" stop-color="#56647A"/></linearGradient>
			<linearGradient :id="ids.sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E7D3B9"/><stop offset="1" stop-color="#EFE2CF"/></linearGradient>
		</defs>
		<rect width="640" height="420" :fill="url('sky')"/>
		<!-- 初日の出（細い輪つき。光はこれだけ）。富士の右の肩から昇る -->
		<g :class="$style.sun" data-light>
			<circle cx="540" cy="196" r="58" fill="none" :stroke="N.shu" stroke-opacity=".28" stroke-width="1.2"/>
			<circle cx="540" cy="196" r="45" :fill="N.shu"/>
		</g>
		<path d="M0,268 C70,252 120,236 190,246 C240,253 270,240 300,244 L640,250 V420 H0 Z" fill="#E6D6C2"/>
		<!-- 富士（藍のグラデーションに雪の冠） -->
		<g transform="translate(96,0)">
			<path d="M178,300 C240,276 290,216 318,170 C326,158 340,158 348,170 C376,216 426,276 490,300 Z" :fill="url('fuji')"/>
			<path d="M301,193 C308,182 314,173 318,170 C326,158 340,158 348,170 C352,175 358,184 365,193 C358,190 354,198 348,193 C342,188 338,200 332,194 C326,188 320,200 314,194 C309,189 305,196 301,193 Z" fill="#FFFFFF"/>
			<path d="M318,170 C326,158 340,158 348,170" fill="none" stroke="#FFFFFF" stroke-width="1"/>
		</g>
		<!-- 金の霞 -->
		<g fill="#EAD7A8" fill-opacity=".72" :stroke="N.gold" stroke-width="1.1">
			<path d="M400,256 H620 A15,15 0 0 1 620,286 H400 A15,15 0 0 1 400,256 Z"/>
			<path d="M440,278 H680 A13,13 0 0 1 680,304 H440 A13,13 0 0 1 440,278 Z"/>
			<path d="M-20,286 H300 A14,14 0 0 1 300,314 H-20 Z"/>
		</g>
		<!-- 金の波線の海 -->
		<path d="M0,306 H640 V420 H0 Z" :fill="url('sea')"/>
		<path d="M40,330 q12,-6 24,0 q12,6 24,0 M150,346 q12,-6 24,0 q12,6 24,0 M300,328 q12,-6 24,0 q12,6 24,0 M420,352 q12,-6 24,0 q12,6 24,0 M90,370 q12,-6 24,0 q12,6 24,0 M250,384 q12,-6 24,0 q12,6 24,0" fill="none" :stroke="N.gold" stroke-opacity=".55" stroke-width="1"/>
		<!-- つがいの鶴 -->
		<g fill="#FFFFFF" :stroke="N.sumi" stroke-width="1" stroke-linejoin="round">
			<g transform="translate(456,82)">
				<path d="M0,0 C-10,-12 -24,-16 -36,-10 C-24,-8 -14,-2 -6,4 Z"/><path d="M0,0 C8,-14 22,-20 34,-16 C22,-10 12,-2 4,4 Z"/>
				<path d="M-6,4 C2,8 12,8 18,4" fill="none"/><path d="M18,4 l9,-2" fill="none"/>
				<circle cx="20" cy="3" r="1.2" :fill="N.shu" stroke="none"/><path d="M-36,-10 l-4,-1" fill="none"/>
			</g>
			<g transform="translate(494,104) scale(.72)">
				<path d="M0,0 C-10,-12 -24,-16 -36,-10 C-24,-8 -14,-2 -6,4 Z"/><path d="M0,0 C8,-14 22,-20 34,-16 C22,-10 12,-2 4,4 Z"/>
				<path d="M-6,4 C2,8 12,8 18,4" fill="none"/><path d="M18,4 l9,-2" fill="none"/>
				<circle cx="20" cy="3" r="1.4" :fill="N.shu" stroke="none"/>
			</g>
		</g>
		<!-- 右下から光琳風の松の枝 -->
		<g transform="translate(664,430) scale(1.25,1.25)">
			<path d="M0,0 C-20,-30 -36,-50 -70,-62 C-96,-70 -120,-66 -140,-80 M-52,-56 C-60,-80 -58,-96 -76,-112 M-100,-68 C-110,-60 -126,-56 -150,-58" fill="none" stroke="#4A3A2E" stroke-width="7" stroke-linecap="round"/>
			<path d="M0,0 C-20,-30 -36,-50 -70,-62" fill="none" stroke="#2E241C" stroke-width="1.2" stroke-opacity=".5"/>
			<g v-for="(tuft, i) in ny.pineTufts" :key="i" :transform="tuft.transform">
				<path :d="tuft.fan" :fill="N.pine"/>
				<path :d="tuft.lines" :stroke="N.pineLight" stroke-width="1" stroke-opacity=".8"/>
				<path :d="tuft.rim" fill="none" :stroke="N.pineDeep" stroke-width="1.2"/>
			</g>
		</g>
	</template>
</svg>
</template>

<script lang="ts" setup>
import { useId } from 'vue';
import type { HataSeason } from '@/utility/hata-look.js';
import { HS_NY as N, HS_XMAS as X } from '@/utility/hata-season-art.js';
import { hataNySceneShapes, hataXmasSceneShapes } from './hata-season-scene.js';

withDefaults(defineProps<{
	season: HataSeason;
	/** 雪・灯り・日の出を動かすか（設定の動きと、端末の「動きを減らす」の両方を見た値を渡す） */
	animated?: boolean;
	/** 字が右寄りのとき、景色を左右反転して、山や小屋を字の反対側に置く */
	mirrored?: boolean;
}>(), { animated: false, mirrored: false });

const uid = useId();
const ids = { sky: `${uid}-sky`, snow: `${uid}-snow`, lamp: `${uid}-lamp`, fuji: `${uid}-fuji`, sea: `${uid}-sea` };
const url = (key: keyof typeof ids): string => `url(#${ids[key]})`;
const xmas = hataXmasSceneShapes();
const ny = hataNySceneShapes();
</script>

<style lang="scss" module>
.root {
	display: block;
	width: 100%;
	height: 100%;
	pointer-events: none;

	&[data-mirrored] { transform: scaleX(-1); }
}

// 動きは animated のときだけ。端末の「動きを減らす」でも止める
.root[data-animated] .flake { animation: fall var(--d) linear var(--o) infinite; }
.root[data-animated] .lamp { animation: lamp 4.8s ease-in-out infinite alternate; }
.root[data-animated] .sun { animation: rise 2.4s cubic-bezier(.2, .75, .2, 1) both; }

@keyframes fall {
	from { transform: translate(0, var(--y0)); }
	to { transform: translate(var(--x), var(--y1)); }
}

@keyframes lamp {
	from { opacity: .75; }
	to { opacity: 1; }
}

@keyframes rise {
	from { transform: translateY(26px); }
	to { transform: none; }
}

@media (prefers-reduced-motion: reduce) {
	.root * { animation: none !important; }
}
</style>
