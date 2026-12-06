<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 「新しいカスタム絵文字ポータルに移動しました」（キャンバス HataFeedEmojiMoved*）。
従来のカスタム絵文字の管理（通常・beta。コンパネ・メニュー・サーバー情報から）を開いたときに出す。従来の画面は消さず、ボタンで開く。
色は Hataskey のテーマ。絵は、旧い一覧から新しいポータルへ絵文字が移る動き（動きを減らす設定では止める）。
-->
<template>
<div ref="root" :class="$style.page" :data-phone="phone || undefined" :data-still="!prefer.r.animation.value || undefined">
	<div :class="$style.fit"><div :class="$style.scene" aria-hidden="true">
		<div :class="$style.old"><b><i class="ti ti-icons"></i>{{ movedCopy.customEmoji }}</b><span v-for="(emoji, index) in moving" :key="emoji.name" :class="$style.row" :style="{ '--i': index }"><img :src="emoji.url" alt=""><i></i></span></div>
		<div :class="$style.next">
			<span :class="$style.nextHead"><HataAppMark app="hatafeed" :size="24" cut="var(--MI_THEME-panel)"/><b lang="en">Emoji Portal</b><i class="ti ti-plus"></i></span>
			<span :class="$style.tabs"><span><i class="ti ti-mood-smile"></i>{{ movedCopy.customEmoji }}</span><span><i class="ti ti-world"></i></span></span>
			<span :class="$style.grid"><span v-for="(tile, index) in tiles" :key="index" :data-hop="tile.hop >= 0" :style="{ '--i': Math.max(0, tile.hop) }"><img v-if="tile.url" :src="tile.url" alt=""></span></span>
		</div>
		<span v-for="(emoji, index) in moving" :key="emoji.name" :class="$style.hop" :style="{ '--i': index, offsetPath: pathOf(index) }"><img :src="emoji.url" alt=""></span>
	</div></div>
	<p :class="$style.eye" lang="en">CUSTOM EMOJI PORTAL</p>
	<h2 :class="$style.title">{{ movedCopy.titleLine1 }}<br>{{ movedCopy.titleLine2 }}</h2>
	<div :class="$style.can"><span><i class="ti ti-table"></i>{{ movedCopy.gridTable }}</span><span><i class="ti ti-checks"></i>{{ movedCopy.bulkEdit }}</span><span><i class="ti ti-world"></i>{{ movedCopy.remote }}</span><span><i class="ti ti-file-zip"></i>{{ movedCopy.zipImport }}</span></div>
	<div :class="$style.buttons"><button type="button" class="_button" :class="$style.go" @click="emit('portal')"><i class="ti ti-sparkles"></i>{{ movedCopy.openPortal }}<i class="ti ti-arrow-right"></i></button><button type="button" class="_button" :class="$style.oldButton" @click="emit('old')"><i class="ti ti-history"></i>{{ beta ? movedCopy.openOldAdminScreen : movedCopy.openOldAdminScreen2 }}</button></div>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import { customEmojis } from '@/custom-emojis.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
const movedCopy = i18n.ts._hata._hatafeed._emojiMoved;

withDefaults(defineProps<{ beta?: boolean }>(), { beta: false });
const emit = defineEmits<{ portal: []; old: [] }>();

/** 移る絵の、ポータルの枠の番号 */
const SPOTS = [0, 3, 5, 6, 9];
const PHONE_WIDTH = 700;

const root = ref<HTMLElement>();
const phone = ref(false);
let observer: ResizeObserver | undefined;

// センシティブなものは見本に使わない
const sample = computed(() => customEmojis.value.filter(emoji => !emoji.isSensitive).slice(0, 12));
const moving = computed(() => SPOTS.flatMap(spot => sample.value[spot] ?? []));
const tiles = computed(() => Array.from({ length: 12 }, (_, index) => ({ url: index < sample.value.length ? sample.value[index].url : null, hop: index < sample.value.length ? SPOTS.indexOf(index) : -1 })));

/** 旧い一覧の行から、ポータルの枠までの道 */
function pathOf(index: number): string {
	const column = SPOTS[index] % 4;
	const line = Math.floor(SPOTS[index] / 4);
	const [x0, y0, x1, y1] = [34, 110 + index * 39, 337 + column * 83, 135 + line * 73];
	return `path('M ${x0} ${y0} C ${x0 + 120} ${y0 - 130} ${x1 - 120} ${y1 - 140} ${x1} ${y1}')`;
}

onMounted(() => {
	const measure = () => { phone.value = (root.value?.clientWidth ?? PHONE_WIDTH) < PHONE_WIDTH; };
	measure();
	if (typeof ResizeObserver !== 'function' || !root.value) return;
	observer = new ResizeObserver(measure);
	observer.observe(root.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style module>
/* シェルの外の画面（コンパネなど）では読み込まれていないので、ここでも読み込む */
@font-face { font-family: 'Righteous'; font-style: normal; font-weight: 400; font-display: swap; src: url('/client-assets/Righteous-Regular.woff2') format('woff2'); }

.page { box-sizing: border-box; min-height: 100%; padding: 32px 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px; text-align: center; word-break: auto-phrase; }

.page[data-phone='true'] { padding: 20px 16px 24px; gap: 20px; }

.fit { width: 640px; height: 330px; }

.page[data-phone='true'] > .fit { width: min(100%, 358px); height: 190px; display: flex; justify-content: center; }

.scene { position: relative; flex: none; width: 640px; height: 330px; }

.page[data-phone='true'] .scene { transform: scale(0.56); transform-origin: 50% 0; }

.old { position: absolute; left: 0; top: 52px; box-sizing: border-box; width: 196px; height: 226px; padding: 14px; display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--MI_THEME-divider); border-radius: 20px; background: var(--MI_THEME-panel); transform: rotate(-4deg); opacity: 0.72; filter: saturate(0.35); overflow: hidden; }

.old > b { display: flex; align-items: center; gap: 6px; font-size: 11px; opacity: 0.7; }

.row { flex: none; padding: 4px 7px; display: flex; align-items: center; gap: 9px; border-radius: 11px; background: var(--MI_THEME-bg); }

.row > img { flex: none; width: 24px; height: 24px; object-fit: contain; }

.row > i { flex: 1; height: 6px; border-radius: 999px; background: var(--MI_THEME-divider); }

.next { position: absolute; right: 0; top: 0; box-sizing: border-box; width: 356px; height: 330px; padding: 16px; display: flex; flex-direction: column; gap: 12px; border: 1.5px solid var(--MI_THEME-accent); border-radius: 28px; background: var(--MI_THEME-panel); box-shadow: 0 26px 70px -18px rgb(0 0 0 / 45%); animation: movedFloat 7s ease-in-out 1s infinite; }

.nextHead { display: flex; align-items: center; gap: 9px; color: var(--MI_THEME-accent); }

.nextHead > b { flex: 1; text-align: left; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 17px; letter-spacing: 0.02em; color: var(--MI_THEME-fg); }

.nextHead > i { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); }

.tabs { align-self: flex-start; padding: 3px; display: flex; gap: 2px; border: 1px solid var(--MI_THEME-divider); border-radius: 999px; }

.tabs > span { height: 28px; min-width: 28px; padding: 0 8px; display: flex; align-items: center; gap: 5px; border-radius: 999px; font-size: 11px; }

.tabs > span:first-child { padding: 0 11px 0 8px; background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); font-weight: 700; }

.grid { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(4, 1fr); grid-template-rows: repeat(3, 1fr); gap: 8px; }

.grid > span { min-width: 0; min-height: 0; display: flex; align-items: center; justify-content: center; border-radius: 16px; background: var(--MI_THEME-bg); }

.grid img { max-width: 80%; width: 34px; height: 34px; object-fit: contain; }

.hop { position: absolute; left: 0; top: 0; opacity: 0; offset-rotate: 0deg; }

.hop > img { display: block; width: 36px; height: 36px; object-fit: contain; }

.hop { animation: movedHop 6s cubic-bezier(0.45, 0.05, 0.4, 1) calc(1.1s + var(--i) * 1.2s) infinite; }

.grid > span[data-hop='true'] { animation: movedLand 6s ease calc(1.1s + var(--i) * 1.2s) infinite; }

.grid > span[data-hop='true'] > img { animation: movedIn 6s ease calc(1.1s + var(--i) * 1.2s) infinite backwards; }

.row > img { animation: movedLeave 6s ease calc(1.1s + var(--i) * 1.2s) infinite; }

.eye { margin: 0 0 -16px; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 13px; letter-spacing: 0.1em; color: var(--MI_THEME-accent); }

.title { margin: 0; font-size: 28px; line-height: 1.5; }

.page[data-phone='true'] > .title { font-size: 22px; }

.can { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }

.can > span { height: 36px; padding: 0 14px 0 11px; display: flex; align-items: center; gap: 7px; border: 1px solid var(--MI_THEME-divider); border-radius: 999px; background: var(--MI_THEME-panel); font-size: 13px; }

.can i { color: var(--MI_THEME-accent); }

.buttons { display: flex; gap: 12px; }

.page[data-phone='true'] > .buttons { width: 100%; max-width: 420px; flex-direction: column; gap: 10px; }

.go, .oldButton { box-sizing: border-box; height: 54px; padding: 0 26px 0 22px; display: flex; align-items: center; justify-content: center; gap: 8px; border-radius: 999px; font-size: 15px; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.25s; }

.go { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); font-weight: 700; }

.oldButton { border: 1px solid var(--MI_THEME-divider); font-size: 14px; }

:is(.go, .oldButton):active { transform: scale(0.95); }

.go > i:last-child { transition: transform 0.3s cubic-bezier(0.2, 0.75, 0.2, 1); }

.go:hover > i:last-child { transform: translateX(5px); }

:is(.go, .oldButton):focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }

@keyframes movedHop { 0% { offset-distance: 0%; opacity: 0; scale: 0.6; } 4% { opacity: 1; scale: 1; } 20% { opacity: 1; scale: 1.15; } 24% { offset-distance: 100%; opacity: 0; scale: 0.9; } 100% { offset-distance: 100%; opacity: 0; } }

@keyframes movedLand { 0%, 20% { transform: none; } 24% { transform: scale(1.16); } 32% { transform: scale(0.97); } 42%, 100% { transform: none; } }

@keyframes movedIn { 0%, 21% { opacity: 0; transform: scale(0.5); } 25% { opacity: 1; transform: scale(1.2); } 32% { transform: none; } 92% { opacity: 1; transform: none; } 97%, 100% { opacity: 0; transform: scale(0.7); } }

@keyframes movedLeave { 0%, 1% { opacity: 1; } 4%, 93% { opacity: 0.12; } 99%, 100% { opacity: 1; } }

@keyframes movedFloat { 0%, 100% { translate: 0 0; } 50% { translate: 0 -6px; } }

.page[data-still='true'] :is(.next, .hop, .grid > span, .grid img, .row > img) { animation: none; }

@media (prefers-reduced-motion: reduce) {
	.next, .hop, .grid > span[data-hop='true'], .grid > span[data-hop='true'] > img, .row > img { animation: none; }

	.go, .oldButton, .go > i:last-child { transition: none; }
}
</style>
