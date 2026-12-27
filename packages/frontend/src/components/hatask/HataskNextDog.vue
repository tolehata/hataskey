<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-19 利用者の指示): Next Task に予定が無いときの表示。「Nothing next」の文字の代わりに、
輪郭だけの犬がごはんの皿のまわりを走り回って、ごはんを待っている（CSS のアニメーション。線は currentColor）。
「視差効果を減らす」・アニメーションを切っているときは、皿の前でおすわりして待つ（動かない）。読み上げは「次の予定はありません」。
-->
<template>
<!-- 旗鯖fork(2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md): PC（playable）では押すと隠しゲーム。目印は出さない -->
<span ref="rootEl" :class="$style.root" :data-motion="String(motion)" :data-offscreen="!onScreen || undefined" :data-refused="refused || undefined" role="img" :aria-label="label" data-next-dog @click="onClick">
	<svg :class="$style.svg" viewBox="0 0 132 34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<!-- ごはんの皿（右端） -->
		<g :class="$style.bowl">
			<path d="M112 26.5h16l-2.2 4.5h-11.6z"/>
			<path d="M114.5 26.5c1.2-2.2 3.4-3.2 5.5-3.2s4.3 1 5.5 3.2"/>
		</g>
		<!-- 犬（走る道すじに沿って動く） -->
		<g :class="$style.runner">
			<g :class="$style.dog">
				<!-- しっぽ -->
				<path :class="$style.tail" d="M8 15.5c-2.6-1-3.8-3.6-3.2-6"/>
				<!-- からだ -->
				<path d="M8 15c0-3 2.6-4.8 6.2-4.8h7.6c2.6 0 4.4 1.6 4.8 3.6l.4 2.2c.3 1.8-1 3.4-2.8 3.4H11.6C9.6 19.4 8 17.6 8 15z"/>
				<!-- あたま・耳・鼻 -->
				<path d="M24.6 12.6c.6-3 2.6-4.8 5.2-4.8 2.4 0 3.8 1.4 4.6 3.2l2.4.8c.8.3 1 1.2.4 1.8l-1.6 1.4c-.6.5-1.4.7-2.2.6l-3.2-.3"/>
				<path :class="$style.ear" d="M28.4 8.4c-.4-2.2.4-3.8 1.6-4.4.6 1.6.6 3.2 0 4.6"/>
				<circle cx="31.6" cy="10.8" r=".55" fill="currentColor" stroke="none"/>
				<!-- あし（前後で交互に） -->
				<path :class="[$style.leg, $style.legA]" d="M12 19v6.5"/>
				<path :class="[$style.leg, $style.legB]" d="M15.4 19v6.5"/>
				<path :class="[$style.leg, $style.legB]" d="M21 19v6.5"/>
				<path :class="[$style.leg, $style.legA]" d="M24.2 18.6v6.9"/>
			</g>
		</g>
		<!-- 地面の線（うすく） -->
		<path :class="$style.ground" d="M2 32h108"/>
	</svg>
	<span :class="$style.srOnly">{{ label }}</span>
	<span v-if="refused" :class="$style.bubble" data-dog-refused>{{ nextDogCopy.refused }}</span>
</span>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue';
import { useOnScreen } from '@/composables/use-on-screen.js';
import { prefer } from '@/preferences.js';
import { HATASK_DOG_GAME, dogGameAllowed } from '@/utility/hatask-dog-game.js';
import type { Point } from '@/utility/hatask-dog-game.js';
import { i18n } from '@/i18n.js';
const nextDogCopy = i18n.ts._hata._hatask._nextDog;

const props = withDefaults(defineProps<{ motion?: boolean; label?: string; playable?: boolean }>(), { motion: true, label: i18n.ts._hata._hatask._nextDog.noNextEvent, playable: false });
const emit = defineEmits<{ (event: 'play', origin: Point): void }>();

const rootEl = shallowRef<HTMLElement | null>(null);
const onScreen = useOnScreen(rootEl);
const refused = ref(false);
let refuseTimer: number | undefined;

/** 押されたとき：PC（playable）で動いてよければ、犬のまん中の位置で play を出す。動きを減らす設定なら「また今度ね」 */
function onClick(): void {
	if (!props.playable || !rootEl.value) return;
	const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
	const allowed = dogGameAllowed({ finePointer: true, reducedMotion, animation: prefer.s.animation !== false });
	if (allowed === 'refuse') {
		refused.value = true;
		window.clearTimeout(refuseTimer);
		refuseTimer = window.setTimeout(() => { refused.value = false; }, HATASK_DOG_GAME.refuseMs);
		return;
	}
	if (allowed !== 'play') return;
	const rect = rootEl.value.getBoundingClientRect();
	emit('play', { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
}

onBeforeUnmount(() => window.clearTimeout(refuseTimer));
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: block;
	width: 100%;
	max-width: 168px;
	color: var(--hl-sub, currentColor);
}

.svg {
	display: block;
	width: 100%;
	height: auto;
	overflow: visible;
}

.ground { opacity: 0.35; stroke-dasharray: 2 4; }

.bowl { color: var(--hl-accent, currentColor); }

.runner, .dog, .leg, .tail, .ear {
	transform-box: fill-box;
}

.leg { transform-origin: 50% 0%; }
.tail { transform-origin: 100% 100%; }
.ear { transform-origin: 50% 100%; }

// 皿のまわりを行ったり来たり（端で向きを変える）。皿の手前で止まって、ちょっと跳ねる
.root[data-motion='true'] .runner { animation: dogRun 5.6s cubic-bezier(0.45, 0, 0.55, 1) infinite; }
.root[data-motion='true'] .dog { transform-origin: 50% 50%; animation: dogTurn 5.6s steps(1, end) infinite; }
.root[data-motion='true'] .legA { animation: dogLeg 0.32s ease-in-out infinite alternate; }
.root[data-motion='true'] .legB { animation: dogLeg 0.32s ease-in-out infinite alternate-reverse; }
.root[data-motion='true'] .tail { animation: dogWag 0.36s ease-in-out infinite alternate; }
.root[data-motion='true'] .ear { animation: dogEar 0.64s ease-in-out infinite alternate; }

// 見えていないあいだは止める
.root[data-offscreen] .svg * { animation-play-state: paused !important; }

// 動かないとき：皿の前でおすわり
.root[data-motion='false'] .runner { transform: translateX(68px); }

@keyframes dogRun {
	0% { transform: translateX(0) translateY(0); }
	40% { transform: translateX(70px) translateY(0); }
	44% { transform: translateX(72px) translateY(-3px); }
	48% { transform: translateX(72px) translateY(0); }
	52% { transform: translateX(72px) translateY(-3px); }
	56% { transform: translateX(72px) translateY(0); }
	100% { transform: translateX(0) translateY(0); }
}

// 行きは右向き、帰りは左向き
@keyframes dogTurn {
	0% { transform: scaleX(1); }
	58% { transform: scaleX(-1); }
	100% { transform: scaleX(1); }
}

@keyframes dogLeg {
	from { transform: rotate(-24deg); }
	to { transform: rotate(24deg); }
}

@keyframes dogWag {
	from { transform: rotate(-16deg); }
	to { transform: rotate(18deg); }
}

@keyframes dogEar {
	from { transform: rotate(-6deg); }
	to { transform: rotate(10deg); }
}

@media (prefers-reduced-motion: reduce) {
	.root .runner, .root .dog, .root .leg, .root .tail, .root .ear { animation: none !important; }
	.root .runner { transform: translateX(68px); }
}

.srOnly {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip: rect(0 0 0 0);
	white-space: nowrap;
}

// 旗鯖fork(2026-11-26): 動きを減らす設定で押されたとき。犬は首をかしげて「また今度ね」（動かない）
.root[data-refused] .dog { transform-origin: 30px 12px; rotate: -12deg; }

.bubble {
	position: absolute;
	left: 50%;
	bottom: calc(100% + 6px);
	translate: -50% 0;
	padding: 6px 12px;
	border-radius: 14px;
	background: var(--hl-panel, #fff);
	border: 1px solid var(--hl-line2, #ccc);
	box-shadow: 0 8px 20px rgb(0 0 0 / 12%);
	color: var(--hl-text, inherit);
	font-size: 12px;
	white-space: nowrap;
	z-index: 1;
}
</style>
