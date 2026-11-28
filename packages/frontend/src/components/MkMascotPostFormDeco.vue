<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

旗鯖fork(マスコットのパワーアップ): 投稿フォーム用の装飾(キャラ専用の絵)。MkPostFormDialog の .shell の中に置く。
  - フォーム本体(MkPostForm)は contain: content で外に描けないので、フォームの外・枠の中に置く
  - Hataskey UI の通常表示だけ(UI S・デッキ・Misskey UI には出さない)。画像と端末の表示設定があるときだけ
  - ふだんはクリックを通す(下のボタンを邪魔しない)。「手前」の絵が投稿ボタンに被るときは表示のときに押し戻す
  - 位置調整モード(mascotDecoAdjustSession)では、本物のフォームの上でドラッグ・矢印キー・下のバーで合わせる
-->
<template>
<div
	v-if="shown && placement"
	ref="rootEl"
	:class="$style.root"
	data-mascot-postform-deco
	:data-adjust="String(adjusting)"
	:data-layer="placement.layer"
	:style="rootStyle"
	:tabindex="adjusting ? 0 : undefined"
	:aria-label="adjusting ? copy.postFormDeco : undefined"
	@pointerdown="onMovePointerDown"
	@keydown="onKeydown"
>
	<div :class="$style.clip" :style="clipStyle">
		<div :class="$style.inner" :data-deco-motion="enterMotion ?? undefined">
			<img :src="imageUrl" :class="$style.img" :style="placement.flip ? { transform: 'scaleX(-1)' } : undefined" draggable="false" alt=""/>
		</div>
	</div>
	<template v-if="adjusting">
		<div :class="$style.frame"></div>
		<div :class="$style.handle" data-deco-resize :title="copy.decoSize" @pointerdown.stop="onResizePointerDown"></div>
		<div :class="$style.tag">{{ placement.size }}px / {{ placement.x }}px / {{ placement.y }}px</div>
	</template>
</div>
<div v-if="shown && adjusting && placement" :class="$style.bar" role="group" :aria-label="copy.postFormDeco">
	<div :class="$style.hint">{{ blocked ? copy.decoBlocked : copy.decoAdjustHint }}</div>
	<div :class="$style.barRow">
		<span :class="$style.stepper"><b>{{ copy.decoSize }}</b><button type="button" data-deco-step="size,-2" :aria-label="copy.decoSmaller" @click="step('size', -2)">−</button><output>{{ placement.size }}px</output><button type="button" data-deco-step="size,2" :aria-label="copy.decoLarger" @click="step('size', 2)">＋</button></span>
		<span :class="$style.stepper"><b>{{ copy.decoHorizontal }}</b><button type="button" data-deco-step="x,1" :aria-label="copy.decoLeft" @click="step('x', 1)">←</button><output>{{ placement.x }}px</output><button type="button" data-deco-step="x,-1" :aria-label="copy.decoRight" @click="step('x', -1)">→</button></span>
		<span :class="$style.stepper"><b>{{ copy.decoVertical }}</b><button type="button" data-deco-step="y,-1" :aria-label="copy.decoUp" @click="step('y', -1)">↑</button><output>{{ placement.y }}px</output><button type="button" data-deco-step="y,1" :aria-label="copy.decoDown" @click="step('y', 1)">↓</button></span>
	</div>
	<div :class="$style.barRow">
		<button type="button" :class="$style.chip" data-deco-layer="front" :aria-pressed="placement.layer === 'front'" @click="setPlacement({ layer: 'front' })">{{ copy.decoLayerFront }}</button>
		<button type="button" :class="$style.chip" data-deco-layer="clip" :aria-pressed="placement.layer === 'clip'" @click="setPlacement({ layer: 'clip' })">{{ copy.decoLayerClip }}</button>
		<button type="button" :class="$style.chip" data-deco-flip :aria-pressed="placement.flip" @click="setPlacement({ flip: !placement.flip })">{{ copy.decoFlip }}</button>
		<button type="button" :class="$style.chip" data-deco-reset @click="setPlacement({ ...DEFAULT_DECO_PLACEMENT[device] })">{{ copy.decoReset }}</button>
		<button type="button" :class="$style.chip" data-deco-cancel @click="finish(false)">{{ copy.decoCancel }}</button>
		<button type="button" :class="[$style.chip, $style.primary]" data-deco-save @click="finish(true)">{{ copy.decoSave }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { MascotDecoDevice, MascotDecoPlacement, MascotPostFormDeco } from '@/utility/mascot-options.js';
import { miLocalStorage } from '@/local-storage.js';
import { prefer } from '@/preferences.js';
import { deviceKind } from '@/utility/device-kind.js';
import { i18n } from '@/i18n.js';
import { activePostFormDeco, decoDisplayUrl, displaySettings } from '@/utility/mascot-store.js';
import { DEFAULT_DECO_PLACEMENT } from '@/utility/mascot-options.js';
import { clampDecoAboveSubmit, decoPush, mascotDecoAdjustSession, moveDeco, shouldShowPostFormDeco } from '@/utility/mascot-postform-deco.js';

const emit = defineEmits<{
	/** フォームを下げる量(px)。絵が画面の上の余白に収まらない分。 */
	(ev: 'push', value: number): void;
	/** 位置調整モードを終えた(保存・やめる)。ダイアログを閉じる合図。 */
	(ev: 'done'): void;
}>();

const copy = i18n.ts._hata._mascotSettings;

// ===== 位置調整モード =====
// 開いた時点のセッションを持つ(作業中の値はこの部品の中だけで変え、保存で返す)
const session = mascotDecoAdjustSession.value;
const working = ref<MascotPostFormDeco | null>(session ? JSON.parse(JSON.stringify(session.deco)) : null);
let finished = !session;
const adjusting = computed(() => !finished && working.value != null);

const device = computed<MascotDecoDevice>(() => session ? session.device : deviceKind === 'desktop' ? 'pc' : 'sp');
const deco = computed<MascotPostFormDeco | null>(() => adjusting.value ? working.value : activePostFormDeco.value);
const shown = computed(() => adjusting.value || shouldShowPostFormDeco({
	ui: miLocalStorage.getItem('ui'),
	deckMode: prefer.s['simpleUi.deckMode'] === true,
	deco: activePostFormDeco.value,
	desktop: deviceKind === 'desktop',
	settings: displaySettings.value,
}));
const imageUrl = computed(() => adjusting.value ? (working.value?.url ?? '') : decoDisplayUrl(activePostFormDeco.value));

// ===== 位置(投稿ボタンに被るときは押し戻す) =====
const rootEl = shallowRef<HTMLElement | null>(null);
const sourcePlacement = computed<MascotDecoPlacement | null>(() => deco.value ? deco.value[device.value] : null);
const placement = ref<MascotDecoPlacement | null>(sourcePlacement.value);
const blocked = ref(false);

function clampToSubmit(p: MascotDecoPlacement): MascotDecoPlacement {
	const el = rootEl.value;
	const submit = el?.parentElement?.querySelector<HTMLElement>('[data-cy-open-post-form-submit]');
	if (!el || !submit) return p;
	return clampDecoAboveSubmit(p, el.getBoundingClientRect(), submit.getBoundingClientRect());
}

watch(sourcePlacement, async (p) => {
	placement.value = p;
	if (!p) return;
	await nextTick();
	const clamped = clampToSubmit(p);
	if (clamped === p) return;
	if (adjusting.value && working.value) {
		blocked.value = true;
		working.value = { ...working.value, [device.value]: clamped };
	} else {
		placement.value = clamped;
	}
}, { immediate: true });

const pad = window.matchMedia?.('(max-width: 500px)')?.matches ? 16 : 32;
watch([shown, placement], () => {
	emit('push', shown.value && placement.value ? decoPush(placement.value, pad) : 0);
}, { immediate: true });
onBeforeUnmount(() => emit('push', 0));

const rootStyle = computed(() => {
	const p = placement.value!;
	return { height: `${p.size}px`, right: `${p.x}px`, transform: `translateY(calc(-100% + ${p.y}px))` };
});
// 「縁で切る」: フォームに重なる分(下の y px)を切り落とす(フォームが半透明なので、後ろに置くだけだと透ける)
const clipStyle = computed(() => placement.value?.layer === 'clip' ? { clipPath: `inset(-40px -40px ${Math.max(0, placement.value.y)}px -40px)` } : undefined);

// 登場の動き(ふだんの表示で最初の1回。アニメーション OFF・動きを減らす設定では付けない)
const motionAllowed = prefer.s.animation !== false && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
const enterMotion = computed(() => {
	const enter = deco.value?.enter;
	return !adjusting.value && motionAllowed && enter && enter !== 'none' ? enter : null;
});

// ===== 位置調整の操作 =====
function setPlacement(patch: Partial<MascotDecoPlacement>) {
	if (!adjusting.value || !working.value) return;
	blocked.value = false;
	working.value = { ...working.value, [device.value]: { ...working.value[device.value], ...patch } };
}

function step(field: 'x' | 'y' | 'size', delta: number) {
	if (!adjusting.value || !working.value) return;
	blocked.value = false;
	working.value = { ...working.value, [device.value]: moveDeco(working.value[device.value], field, delta, device.value) };
}

function onKeydown(ev: KeyboardEvent) {
	if (!adjusting.value) return;
	const amount = ev.shiftKey ? 10 : 1;
	const moves: Record<string, ['x' | 'y', number]> = { ArrowLeft: ['x', amount], ArrowRight: ['x', -amount], ArrowUp: ['y', -amount], ArrowDown: ['y', amount] };
	const move = moves[ev.key];
	if (!move) return;
	ev.preventDefault();
	step(move[0], move[1]);
}

function drag(ev: PointerEvent, onMove: (dx: number, dy: number) => void) {
	if (!adjusting.value) return;
	ev.preventDefault();
	rootEl.value?.focus();
	let px = ev.clientX, py = ev.clientY;
	const move = (mv: PointerEvent) => { onMove(mv.clientX - px, mv.clientY - py); px = mv.clientX; py = mv.clientY; };
	const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
}

function onMovePointerDown(ev: PointerEvent) {
	drag(ev, (dx, dy) => { step('x', -dx); step('y', dy); });
}

function onResizePointerDown(ev: PointerEvent) {
	// 左上の丸: 上・左へ引くと大きく
	drag(ev, (dx, dy) => step('size', -(Math.abs(dy) >= Math.abs(dx) ? dy : dx * 0.8)));
}

function finish(save: boolean) {
	if (finished || !session) return;
	finished = true;
	mascotDecoAdjustSession.value = null;
	session.done(save ? working.value : null);
	emit('done');
}

// 保存もやめるも押さずに閉じたときは「やめる」扱い(作業中の値は捨てる)
onBeforeUnmount(() => {
	if (finished || !session) return;
	finished = true;
	if (mascotDecoAdjustSession.value === session) mascotDecoAdjustSession.value = null;
	session.done(null);
});
</script>

<style lang="scss" module>
.root {
	position: absolute;
	top: 0;
	z-index: 3;
	aspect-ratio: 120 / 96;
	pointer-events: none;
	touch-action: none;
	outline: none;
}
.root[data-adjust='true'] { pointer-events: auto; cursor: move; }
.clip, .inner { width: 100%; height: 100%; }
.inner { transform-origin: 50% 100%; }
.img { display: block; width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 2px 6px rgba(0,0,0,.2)); user-select: none; -webkit-user-drag: none; }
.frame { position: absolute; inset: 0; border: 1.5px dashed var(--MI_THEME-accent); border-radius: 4px; pointer-events: none; }
.root[data-adjust='true']:focus-visible .frame { border-style: solid; }
.handle { position: absolute; left: -8px; top: -8px; width: 16px; height: 16px; border-radius: 50%; background: #fff; border: 2px solid var(--MI_THEME-accent); cursor: nwse-resize; }
.tag { position: absolute; right: 100%; top: 0; margin-right: 10px; padding: 2px 8px; border-radius: 6px; background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); font-size: 11px; white-space: nowrap; pointer-events: none; font-variant-numeric: tabular-nums; }

/* 位置調整のバー: フォームの下に出す(.shell が基準) */
.bar {
	position: absolute;
	top: 100%;
	left: 50%;
	transform: translateX(-50%);
	z-index: 3;
	display: flex;
	flex-direction: column;
	gap: 6px;
	width: max-content;
	max-width: 100%;
	margin-top: 12px;
	padding: 8px 12px;
	border-radius: 14px;
	background: var(--MI_THEME-popup);
	border: 1px solid var(--MI_THEME-divider);
	box-shadow: 0 6px 24px rgba(0,0,0,.22);
	font-size: 12px;
}
.hint { opacity: .75; text-align: center; }
.barRow { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 10px; }
.stepper { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.stepper b { font-weight: 600; opacity: .75; margin-right: 2px; }
.stepper button { width: 26px; height: 26px; border-radius: 8px; border: 1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); cursor: pointer; padding: 0; }
.stepper output { min-width: 42px; text-align: center; font-variant-numeric: tabular-nums; }
.chip { border: 1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); border-radius: 999px; padding: 5px 12px; cursor: pointer; font-size: 12px; white-space: nowrap; }
.chip[aria-pressed='true'] { background: var(--MI_THEME-accentedBg); border-color: var(--MI_THEME-accent); color: var(--MI_THEME-accent); font-weight: 700; }
.primary { background: var(--MI_THEME-accent); border-color: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); font-weight: 700; }
</style>

<style lang="scss">
/* 旗鯖fork: 装飾の登場の動き(keyframes は module 外)。ひょこっは切り抜きも一緒に動かし、最後の位置より下には絵を出さない。 */
[data-deco-motion='peek'] { animation: htkDecoPeek 420ms cubic-bezier(.34,1.56,.64,1) both; }
[data-deco-motion='pop'] { animation: htkDecoPop 320ms cubic-bezier(.34,1.56,.64,1) both; }
@keyframes htkDecoPeek { from { transform: translateY(70%); clip-path: inset(-20px -20px 70% -20px); } to { transform: none; clip-path: inset(-20px); } }
@keyframes htkDecoPop { from { transform: scale(.3); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { [data-deco-motion] { animation: none !important; } }
</style>
