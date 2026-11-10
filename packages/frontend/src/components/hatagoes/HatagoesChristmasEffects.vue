<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<div ref="root" :class="$style.root" data-christmas-effects :data-active="active" :data-motion="motionAllowed" :data-running="running" :style="{ '--winter-fall-distance': `${fallDistance}px` }" aria-hidden="true">
	<div :class="$style.trim"></div>
	<div :class="$style.atmosphere"></div>
	<div :class="$style.weather">
		<span v-for="flake in snowflakes" :key="flake.id" :class="$style.flake" data-christmas-flake :data-depth="flake.depth" :style="flake.style"><i></i></span>
	</div>
	<div :class="$style.lights"><span v-for="index in 13" :key="index" data-christmas-light :style="{ '--light': index, '--twinkle-delay': `${(index * 7 % 13) * -.8}s` }"></span></div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';

const props = defineProps<{ active: boolean; animation: boolean }>();
const root = ref<HTMLElement | null>(null);
const reducedMotion = ref(true);
const documentVisible = ref(false);
const visibleArea = ref(false);
const activated = ref(true);
const fallDistance = ref(40);
const motionAllowed = computed(() => props.animation && !reducedMotion.value);
const running = computed(() => motionAllowed.value && props.active && activated.value && documentVisible.value && visibleArea.value);
let observer: ResizeObserver | undefined;
let motionQuery: MediaQueryList | undefined;

// Match the approved scene without randomizing the positions on each render.
const snowflakes = Array.from({ length: 64 }, (_, index) => {
	const depth = index % 4 === 0 ? 'near' : index % 3 === 0 ? 'middle' : 'far';
	const duration = (depth === 'near' ? 12 : depth === 'middle' ? 19 : 27) + index * 7 % 9;
	return {
		id: index,
		depth,
		style: {
			'--snow-x': `${(index * 37 + 11) % 101}%`,
			'--snow-rest': `${(index * 61 + 17) % 97}%`,
			'--snow-size': `${depth === 'near' ? 4 + index % 3 : depth === 'middle' ? 2.6 : 1.5}px`,
			'--snow-duration': `${duration}s`,
			'--snow-delay': `${-(index * 11 % duration)}s`,
			'--snow-sway': `${index % 2 ? 22 : -18}px`,
			'--snow-opacity': depth === 'near' ? '.65' : depth === 'middle' ? '.5' : '.36',
		},
	};
});

function measure() {
	const element = root.value;
	if (!element) { visibleArea.value = false; return; }
	const bounds = element.getBoundingClientRect();
	const style = window.getComputedStyle(element);
	visibleArea.value = element.isConnected && bounds.width > 0 && bounds.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
	if (bounds.height > 0) fallDistance.value = bounds.height + 40;
}

function syncVisibility() {
	documentVisible.value = !window.document.hidden;
	if (documentVisible.value) measure();
}

function syncMotion(event: MediaQueryListEvent | MediaQueryList) {
	reducedMotion.value = event.matches;
}

onMounted(() => {
	if (typeof window.matchMedia === 'function') {
		motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		syncMotion(motionQuery);
		motionQuery.addEventListener('change', syncMotion);
	} else reducedMotion.value = false;
	if (typeof ResizeObserver !== 'undefined') {
		observer = new ResizeObserver(measure);
		if (root.value) observer.observe(root.value);
	}
	window.document.addEventListener('visibilitychange', syncVisibility);
	window.addEventListener('resize', measure);
	syncVisibility();
});
watch(() => props.active, async active => { if (active) { await nextTick(); measure(); } });
onActivated(async () => { activated.value = true; await nextTick(); syncVisibility(); });
onDeactivated(() => { activated.value = false; });
onBeforeUnmount(() => {
	observer?.disconnect();
	motionQuery?.removeEventListener('change', syncMotion);
	window.document.removeEventListener('visibilitychange', syncVisibility);
	window.removeEventListener('resize', measure);
});
</script>

<style lang="scss" module>
.root, .trim, .atmosphere, .weather, .lights {
	position: absolute;
	pointer-events: none;
	user-select: none;
}
.root { inset: 0; }
.root[data-active='false'] { visibility: hidden; }
.trim {
	inset: 0 0 auto;
	height: 2px;
	background: repeating-linear-gradient(90deg, #bb994c 0 24px, transparent 24px 30px, var(--accent) 30px 54px, transparent 54px 60px, #457458 60px 84px, transparent 84px 90px);
	opacity: .75;
}
:global([data-hatask-mode='light']) .trim {
	z-index: 8;
	height: 4px;
	opacity: 1;
	background: repeating-linear-gradient(90deg, #b88b2f 0 24px, #fff8 24px 30px, #b5364f 30px 54px, #fff8 54px 60px, #3e7054 60px 84px, #fff8 84px 90px);
	box-shadow: 0 1px 0 #fff9;
}
.atmosphere {
	inset: 0;
	z-index: 0;
	background: radial-gradient(circle at 9% 15%, #e5bd5533 0, transparent 3%), radial-gradient(circle at 96% 31%, #c3e3db28 0, transparent 5%), radial-gradient(circle at 2% 76%, #e2c58b26 0, transparent 4%), radial-gradient(ellipse at 76% 100%, #dfaf381a 0, transparent 38%);
}
:global([data-hatask-mode='light']) .atmosphere {
	background: radial-gradient(circle at 8% 10%, #fff6ca 0 3px, #d3a23c50 4px, transparent 24px), radial-gradient(circle at 91% 17%, #fff9e4 0 4px, #c79b3d40 5px, transparent 32px), radial-gradient(circle at 4% 64%, #efcf7840 0 7px, transparent 38px), radial-gradient(circle at 95% 83%, #dca7a34d 0 6px, transparent 32px), radial-gradient(ellipse at 0% 100%, #66987c30, transparent 40%);
}
.weather {
	inset: 0;
	z-index: 4;
	overflow: hidden;
	contain: paint;
	mask-image: linear-gradient(90deg, #000 0%, #0009 17%, #0005 40%, #0005 60%, #0009 83%, #000 100%);
}
.flake {
	--winter-flake-opacity: var(--snow-opacity);
	position: absolute;
	top: -14px;
	left: var(--snow-x);
	display: block;
	width: var(--snow-size);
	height: var(--snow-size);
	opacity: var(--winter-flake-opacity);
	animation: winterFall var(--snow-duration) var(--snow-delay) linear infinite;
}
.flake i {
	display: block;
	width: 100%;
	height: 100%;
	border-radius: 50%;
	background: radial-gradient(circle at 32% 28%, #fff 20%, #f2faff 65%, #cce4ef 100%);
	box-shadow: 0 0 3px #e6f7ff44;
	animation: winterSway 6s var(--snow-delay) ease-in-out infinite alternate;
}
.flake[data-depth='near'] i { filter: blur(.35px); box-shadow: 0 0 5px #e7f6ff66; animation-duration: 4.8s; }
.flake[data-depth='far'] i { opacity: .65; animation-duration: 8s; }
:global([data-hatask-mode='light']) .weather { mask-image: linear-gradient(90deg, #000 0%, #000c 17%, #0009 40%, #0009 60%, #000c 83%, #000 100%); }
:global([data-hatask-mode='light']) .flake { --winter-flake-opacity: calc(var(--snow-opacity) + .2); }
:global([data-hatask-mode='light']) .flake i {
	background: radial-gradient(circle at 32% 28%, #f7fcff 20%, #e2eff4 60%, #7d9cae 100%);
	box-shadow: 0 0 0 .6px #7392a56b, 0 1px 2px #466b8066;
}
.lights {
	z-index: 7;
	inset: 0 14px auto;
	height: 17px;
	border-top: 1px solid #b5934a66;
}
.lights span {
	position: absolute;
	top: -1px;
	left: calc((var(--light) - 1) * 8.333%);
	width: 1px;
	height: 5px;
	background: #b59d68;
}
.lights span:nth-child(3n) { height: 9px; }
.lights span::after {
	content: '';
	display: block;
	position: absolute;
	top: 100%;
	left: -1.5px;
	width: 4px;
	height: 5px;
	border-radius: 45% 45% 55% 55%;
	background: #ffedbe;
	box-shadow: 0 0 4px #fff7e0, 0 0 12px #f1c567aa, 0 0 24px #e2ac3b44;
	animation: winterLamp 4.6s var(--twinkle-delay) ease-in-out infinite alternate;
}
.lights span:nth-child(3n+2)::after { background: #f4e0c1; box-shadow: 0 0 4px #ffedd3, 0 0 11px #e49d6188; }
:global([data-hatask-mode='light']) .lights { inset-block-start: 4px; border-top-color: #997b43a6; }
:global([data-hatask-mode='light']) .lights span { height: 3px; background: #927443; }
:global([data-hatask-mode='light']) .lights span:nth-child(3n) { height: 5px; }
:global([data-hatask-mode='light']) .lights span::after {
	left: -2.5px;
	width: 6px;
	height: 7px;
	background: #bb8d25;
	box-shadow: inset 0 1px 1px #fff9, 0 0 3px #aa751b70, 0 0 10px #d6a44450;
}
:global([data-hatask-mode='light']) .lights span:nth-child(3n+2)::after { background: #b5364f; box-shadow: inset 0 1px 1px #ffcbd0, 0 0 8px #b5364f45; }
:global([data-hatask-mode='light']) .lights span:nth-child(3n)::after { background: #3e7054; box-shadow: inset 0 1px 1px #d3e9d9, 0 0 8px #3e705445; }
.root[data-running='false'] .flake, .root[data-running='false'] .flake i, .root[data-running='false'] .lights span::after { animation-play-state: paused; }
.root[data-motion='false'] .flake { animation: none; top: var(--snow-rest); }
.root[data-motion='false'] .flake i, .root[data-motion='false'] .lights span::after { animation: none; }
@keyframes winterFall {
	0% { transform: translate3d(0, 0, 0); opacity: 0; }
	8% { opacity: var(--winter-flake-opacity); }
	90% { opacity: var(--winter-flake-opacity); }
	100% { transform: translate3d(var(--snow-sway), var(--winter-fall-distance), 0); opacity: 0; }
}
@keyframes winterSway { from { transform: translateX(-6px); } to { transform: translateX(9px); } }
@keyframes winterLamp { from { opacity: .6; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
	.flake { top: var(--snow-rest); animation: none; }
	.flake i, .lights span::after { animation: none; }
}
</style>
