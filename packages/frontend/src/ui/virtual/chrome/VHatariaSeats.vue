<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div id="v-hataria-seats" :class="$style.layer">
	<TransitionGroup
		:css="!calm"
		:enterActiveClass="$style.enter"
		:leaveActiveClass="$style.leave"
		@beforeLeave="retire"
	>
		<div
			v-for="{ person, name, author } in seats"
			:key="person.id"
			:ref="el => bindSeat(person.id, el)"
			:class="[$style.panel, person.muted && $style.muted]"
			data-swipe-ignore
		>
			<canvas v-face="{ person, image: person.image ?? null, size: 64 }" aria-hidden="true"></canvas>
			<span :class="$style.name"><Mfm :text="name" :author="author" :plain="true" :nowrap="true"/></span>
			<button
				type="button"
				:class="$style.info"
				:aria-label="i18n.tsx._hata._uiV.personCard.label({ name })"
				@click.stop="showInfo(person.id, $event)"
			>
				<i class="ti ti-info-circle" aria-hidden="true"></i>
			</button>
		</div>
	</TransitionGroup>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount } from 'vue';
import { V_WORLD } from '../inject.js';
import { layoutHatariaLabels, seatName } from '../logic/hataria-labels.js';
import { vFace } from './face.js';
import type * as Misskey from 'cherrypick-js';
import type { VPerson } from '../world-types.js';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ people: readonly VPerson[]; calm: boolean }>();
const emit = defineEmits<{ info: [point: { userId: string; x: number; y: number }] }>();
const world = inject(V_WORLD, null);
const seats = computed(() => props.people.slice(0, 6).map(person => ({
	person,
	name: seatName(person),
	author: { host: person.handle.split('@')[2] ?? null } as Misskey.entities.UserLite,
})));
const panels = new Map<string, HTMLElement>();
const points: Array<{ id: string; x: number; y: number }> = [];
let lastWidth = -1;
let lastHeight = -1;

function bindSeat(id: string, el: unknown) {
	if (!(el instanceof HTMLElement)) {
		panels.delete(id);
	} else if (panels.get(id) !== el) {
		lastWidth = -1;
		el.setAttribute('inert', '');
		el.style.visibility = 'hidden';
		panels.set(id, el);
	}
}

// 消える動きが終わるのを待たず、席を離れた時点で操作を止める。
function retire(el: Element) {
	el.setAttribute('inert', '');
}

function showInfo(userId: string, ev: MouseEvent) {
	const panel = panels.get(userId);
	if (!panel || panel.hasAttribute('inert') || !world?.seatAnchor(userId)?.visible) return;
	if (!(ev.currentTarget instanceof HTMLButtonElement) || !panel.contains(ev.currentTarget)) return;
	const r = ev.currentTarget.getBoundingClientRect();
	emit('info', { userId, x: r.left + r.width / 2, y: r.top });
}

// 投影だけを景色のフレームに追従させる。名前やアイコンの再描画・要素の実測はしない。
const offFrame = world?.events.on('frame', f => {
	if (!panels.size) return;
	// 静止中は席の投影を比較するだけで、並べ替えやスタイルの読み書きを繰り返さない。
	const w = window.innerWidth;
	const h = window.innerHeight;
	let changed = lastWidth !== w || lastHeight !== h;
	let count = 0;
	if (f.floor === 3 && f.onFire > 0.5 && !f.ride.busy) {
		for (const id of panels.keys()) {
			const p = world?.seatAnchor(id);
			if (!p?.visible) continue;
			const old = points[count];
			if (!old || old.id !== id || old.x !== p.x || old.y !== p.y) {
				points[count] = { id, x: p.x, y: p.y };
				changed = true;
			}
			count++;
		}
	}
	if (!changed && points.length === count) return;
	points.length = count;
	lastWidth = w;
	lastHeight = h;
	const labels = layoutHatariaLabels(points, w, h);
	for (const [id, el] of panels) {
		const label = labels.find(l => l.id === id);
		if (!label) {
			if (!el.hasAttribute('inert')) {
				el.setAttribute('inert', '');
				el.style.visibility = 'hidden';
			}
			continue;
		}
		const transform = `translate3d(${label.x}px, ${label.y}px, 0) translate(-50%, -50%)`;
		const width = `${label.width}px`;
		if (el.style.maxWidth !== width) el.style.maxWidth = width;
		if (el.style.transform !== transform) el.style.transform = transform;
		if (el.hasAttribute('inert')) {
			el.style.visibility = '';
			el.removeAttribute('inert');
		}
	}
});

const offWave = world?.events.on('seatWave', ({ userId }) => {
	const panel = panels.get(userId);
	if (!panel || panel.hasAttribute('inert')) return;
	const face = panel.querySelector('canvas');
	if (!face?.animate) return;
	for (const previous of face.getAnimations()) previous.cancel();
	const frames = props.calm
		? [{ filter: 'brightness(1.45)' }, { filter: 'none' }]
		: [0, -14, 14, -12, 10, 0].map(angle => ({ transform: `rotate(${angle}deg)` }));
	face.animate(frames, { duration: 780, easing: 'ease-in-out' });
});

onBeforeUnmount(() => {
	offFrame?.();
	offWave?.();
});
</script>

<style lang="scss" module>
.layer {
	position: fixed;
	inset: 0;
	z-index: 5;
	pointer-events: none;
}

.panel {
	position: absolute;
	top: 0;
	left: 0;
	display: flex;
	align-items: center;
	box-sizing: border-box;
	width: max-content;
	height: 44px;
	padding-left: 6px;
	pointer-events: auto;
	user-select: none;
	isolation: isolate;
	font: 500 14px/1.4 var(--font-content);
	color: #f6fbff;
	text-shadow: 0 1px 3px rgba(0, 8, 13, .9);

	&::before {
		content: "";
		position: absolute;
		inset: 2px 0;
		z-index: -1;
		border-radius: 7px;
		border: 1px solid rgba(222, 245, 255, .53);
		background: linear-gradient(155deg, rgba(48, 67, 78, .78), rgba(14, 26, 33, .83) 58%, rgba(31, 48, 52, .77));
		box-shadow: inset 0 1px 0 rgba(255, 255, 255, .1), 0 3px 10px rgba(0, 8, 16, .32);
	}

	canvas {
		flex: none;
		width: 29px;
		height: 29px;
		margin-right: 7px;
		border-radius: 50%;
		box-shadow: 0 0 0 1px rgba(245, 251, 255, .52);
	}
}

.name {
	min-width: 0;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	pointer-events: none;
}

.info {
	display: grid;
	place-items: center;
	flex: none;
	width: 44px;
	height: 44px;
	border: none;
	border-radius: 7px;
	padding: 0;
	cursor: pointer;
	color: inherit;
	background: none;
	font-size: 19px;

	&:hover { background: rgba(233, 246, 255, .12); }
	&:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
}

.muted { opacity: .67; }
.enter { animation: materialize .36s ease-out; }
.leave { animation: materialize .24s ease-in reverse; pointer-events: none; }
@keyframes materialize {
	from { opacity: 0; clip-path: inset(48% 0); }
	to { clip-path: inset(0); }
}

@media (max-width: 560px) {
	.panel {
		font-size: 12px;
		padding-left: 4px;
		&::before { inset: 5px 0; border-radius: 6px; }
		canvas { width: 22px; height: 22px; margin-right: 4px; }
	}
	.info { font-size: 17px; }
}
@media (prefers-reduced-motion: reduce) {
	.enter, .leave { animation: none; }
}
</style>
