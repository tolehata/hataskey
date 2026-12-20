<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="spongeSplash" :class="{ animate: prefer.s.animation }" role="status" :aria-label="i18n.ts.loading">
	<div class="foamScene" aria-hidden="true">
		<div class="waterRing"></div>
		<div class="waterRing echo"></div>
		<div class="contact"></div>
		<div class="block">
			<div class="pad"></div>
			<div class="foam"><i></i><i></i><i></i></div>
		</div>
		<div class="drop"></div>
		<div class="bubble"></div>
		<div class="bubble small"></div>
	</div>
	<div class="splashName">{{ i18n.locale._hata._games._sponge.title }}</div>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
</script>

<style lang="scss" scoped>
.spongeSplash {
	--cycle: 1.65s;
	position: absolute;
	inset: 0;
	z-index: 10;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: min(5cqi, 4cqb, 24px);
	padding-bottom: min(5cqb, 30px);
	color: #143945;
	background:
		radial-gradient(ellipse at 4% 0%, #fff6d8c9, transparent 52%),
		linear-gradient(142deg, transparent 28%, #fffffff0 45%, transparent 63%),
		linear-gradient(125deg, #a8cdd2, #d4eaea 55%, #91b8c4);
	pointer-events: none;
	user-select: none;
}

.splashName {
	font: 900 min(9.3cqi, 10cqb, 48px)/1.3 HataSponge, sans-serif;
	letter-spacing: .025em;
	white-space: nowrap;
	-webkit-text-stroke: .12em #fff;
	paint-order: stroke fill;
	text-shadow: 0 .08em .07em #0b45552b;
	filter: drop-shadow(0 .075em .09em #104f5a35);
}

.foamScene {
	position: relative;
	font-size: min(53cqi, 50cqb, 224px);
	width: 1em;
	height: .88em;
}

.foamScene div, .foamScene i, .foamScene ::before {
	position: absolute;
}

.waterRing {
	inset: .625em .03em .025em;
	border-radius: 50%;
	border: .012em solid #ffffffda;
	background: linear-gradient(175deg, #7dd1da55, #ebfcff45);
	box-shadow: 0 .012em .012em #407b944f, inset 0 .01em .015em #16959d4d;
}

.echo {
	opacity: 0;
}

.contact {
	inset: .69em .17em .055em;
	border-radius: 50%;
	background: #19586259;
	filter: blur(.034em);
}

.block {
	inset: .33em .157em .12em;
	transform: rotate(-11deg);
	transform-origin: 50% 100%;
}

.pad, .foam {
	inset: 0;
	border-radius: .12em;
}

.pad {
	top: .09em;
	background: linear-gradient(90deg, #0b8b83, #0c736e 65%, #075452);
	box-shadow: inset 0 -.024em 0 #054e53, 0 .022em .024em #08394226;
}

.foam {
	bottom: .105em;
	overflow: hidden;
	background: linear-gradient(145deg, #fff08d, #ffda54 50%, #ffbf33);
	box-shadow: inset .006em .014em .01em #ffffc1, inset -.012em -.032em .015em #ffb42460,
		0 .04em 0 #ea9224, 0 .055em .018em #7030074d;
}

.foam::before {
	content: '';
	inset: -.24em 0 -.13em;
	border-radius: 50%;
	background: radial-gradient(closest-side, #d46f16aa, #fbab207a 70%, transparent);
	opacity: 0;
}

.foam i {
	border-radius: 50%;
	width: .105em;
	height: .105em;
	top: .159em;
	left: .117em;
	background: #f5a72c;
	box-shadow: inset 0 .015em .009em #c76c1e88, 0 .009em .005em #fff491;
}

.foam i:nth-child(2) {
	top: .073em;
	left: .354em;
	scale: .63;
}

.foam i:nth-child(3) {
	top: .179em;
	left: .479em;
	scale: .8;
}

.drop, .bubble {
	border-radius: 50%;
	background: radial-gradient(circle at 31% 24%, white 9%, transparent 15%),
		radial-gradient(circle at 46% 66%, #edffff, #92e7ec 52%, #18a3b2 86%);
	box-shadow: inset 0 0 0 .009em #08798cb0, 0 .007em .009em #0c596224;
}

.drop {
	width: .119em;
	height: .119em;
	left: .419em;
	top: .095em;
	border-top-right-radius: 9%;
	transform: rotate(-45deg);
}

.bubble {
	width: .11em;
	height: .11em;
	left: .61em;
	top: .157em;
}

.bubble.small {
	width: .063em;
	height: .063em;
	left: .738em;
	top: .116em;
}

@media (prefers-reduced-motion: no-preference) {
	.spongeSplash-leave-active {
		transition: opacity .2s ease-out;
	}

	.spongeSplash-leave-to {
		opacity: 0;
	}

	.animate {
		.drop { animation: drip var(--cycle) infinite; }
		.block { animation: soak var(--cycle) infinite; }
		.foam::before { animation: darken var(--cycle) infinite; }
		.contact { animation: press var(--cycle) infinite; }
		.waterRing { animation: ripple var(--cycle) infinite; }
		.echo { animation-delay: .13s; }
		.bubble { animation: rise var(--cycle) infinite; }
		.small { animation-delay: .115s; animation-fill-mode: backwards; }
	}
}

@keyframes drip {
	0% { transform: translateY(-.105em) scale(.75) rotate(-45deg); opacity: .9; animation-timing-function: ease-in; }
	18% { transform: translateY(.205em) scale(.9, 1.15) rotate(-45deg); opacity: 1; }
	24%, 94% { transform: translateY(.265em) scale(1.6, 0) rotate(-45deg); opacity: 0; }
	95% { transform: translateY(-.105em) scale(.1) rotate(-45deg); opacity: 0; }
	100% { transform: translateY(-.105em) scale(.75) rotate(-45deg); opacity: .9; }
}

@keyframes soak {
	0%, 17%, 70%, 100% { transform: rotate(-11deg); }
	25% { transform: rotate(-3deg) scale(1.12, .69); }
	38% { transform: translateY(-.062em) rotate(-14deg) scale(.96, 1.14); }
	51% { transform: rotate(-8deg) scale(1.03, .95); }
}

@keyframes darken {
	0%, 18%, 80%, 100% { opacity: 0; transform: scale(.2); }
	34% { opacity: .8; transform: scale(1); }
	64% { opacity: 0; transform: scale(1.2); }
}

@keyframes press {
	0%, 16%, 66%, 100% { transform: scale(1); opacity: 1; }
	25% { transform: scale(1.24, 1); opacity: 1; }
	38% { transform: scale(.8, .75); opacity: .56; }
}

@keyframes ripple {
	0%, 19% { transform: scale(.43); opacity: 0; }
	29% { opacity: 1; }
	78%, 100% { transform: scale(1.56); opacity: 0; }
}

@keyframes rise {
	0%, 23% { transform: translate(-.095em, .21em) scale(0); opacity: 0; }
	39% { transform: translate(.018em, -.02em) scale(1.06); opacity: 1; }
	63% { transform: translate(.055em, -.085em) scale(.87); opacity: 1; }
	79%, 100% { transform: translate(.072em, -.16em) scale(.42); opacity: 0; }
}
</style>
