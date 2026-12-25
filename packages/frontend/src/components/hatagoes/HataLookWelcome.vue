<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 新デザインの最初のテーマ選択。新デザインのテーマ（registry の look）をまだ選んでいない人に、HataGoes を開いたとき出す。
2026-12-25: 全面の画面から窓に作り替えた。PC は中央の窓（左に選択中のテーマで描いた Hatask の縮図、右に全テーマ）、
スマホ（幅 639px まで）は下から出る窓で、後ろの本物の画面がそのまま見本になる（選んだテーマを preview で親に知らせ、親が画面を描く）。
Start を押すまで閉じられない（× は置かず、Esc・外側の押下でも閉じない）。
-->
<template>
<div ref="rootEl" :class="$style.root" :data-motion="String(motion)" :style="rootStyle" @keydown.tab="trapFocus">
	<!-- 外側を押しても閉じない。フォーカスと後ろの画面のスクロールも動かさない -->
	<div :class="$style.scrim" aria-hidden="true" data-look-scrim @mousedown.prevent @wheel.prevent @touchmove.prevent></div>
	<section :class="$style.window" role="dialog" aria-modal="true" :aria-labelledby="titleId" :aria-describedby="leadId" tabindex="-1">
		<HataLookWelcomePreview :class="$style.preview" :motion="motion"/>
		<div :class="$style.side">
			<header :class="$style.head">
				<h1 :id="titleId" :class="[$style.title, migrating && $style.local]">{{ migrating ? copy.title : 'Choose Your Theme' }}</h1>
				<p :id="leadId" :class="$style.lead">{{ migrating ? i18n.tsx._hata._hatask._lookWelcome.leadMigrating({ n: HATA_LOOK_THEMES.length }) : copy.leadFirst }}</p>
			</header>
			<HataLookSwatches v-model="pick" :labelledby="titleId" :motion="motion" :disabled="saving"/>
			<footer :class="$style.foot">
				<div :class="$style.notes">
					<p v-if="error" :class="$style.error" role="alert">{{ error }}</p>
					<p :class="$style.note">{{ copy.note }}</p>
				</div>
				<button ref="startEl" type="button" :class="$style.start" :disabled="saving" @click="emit('start', pick)">{{ saving ? 'Saving' : 'Start' }}<i class="ti ti-arrow-right" aria-hidden="true"></i></button>
			</footer>
		</div>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import HataLookSwatches from '@/components/hatagoes/HataLookSwatches.vue';
import HataLookWelcomePreview from '@/components/hatagoes/HataLookWelcomePreview.vue';
import { claimZIndex } from '@/os.js';
import { prefer } from '@/preferences.js';
import { focusTrap } from '@/utility/focus-trap.js';
import { HATA_LOOK_THEMES, hataLookVars, isLightHataLook } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._hatask._lookWelcome;

const props = withDefaults(defineProps<{
	/** 前のバージョンを使っていた人か。true なら移行の文言。 */
	migrating: boolean;
	/** はじめに選んでおくテーマ（端末の明暗に合わせた仮のテーマ）。 */
	initial: HataLookTheme;
	saving?: boolean;
	error?: string | null;
}>(), { saving: false, error: null });

const emit = defineEmits<{
	start: [theme: HataLookTheme];
	/** 選択中のテーマ。親が後ろの画面を試しに描く（保存はしない） */
	preview: [theme: HataLookTheme];
}>();

const titleId = useId();
const leadId = useId();
const rootEl = shallowRef<HTMLElement | null>(null);
const startEl = shallowRef<HTMLButtonElement | null>(null);
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- The first suggestion only seeds the user's own choice.
const pick = ref<HataLookTheme>(props.initial);
const systemReduced = ref(false);
let media: MediaQueryList | undefined;
let previousFocus: HTMLElement | null = null;
let trap: { release: () => void } | null = null;

const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
// 旗鯖fork(2026-12-02 利用者の指摘): デッキ UI では Hatask が窓（MkPageWindow）の中に開き、窓は claimZIndex('low') で前に出る。
// 決め打ちの z-index だと窓の裏に回って Start が隠れるので、お知らせの窓（HataNoticeFrame）と同じく 'high' を取る。
const zIndex = claimZIndex('high');
const rootStyle = computed(() => ({ ...hataLookVars(pick.value), colorScheme: isLightHataLook(pick.value) ? 'light' : 'dark', zIndex }));

function onMediaChange(): void { systemReduced.value = media?.matches ?? false; }

// 後ろは focusTrap が inert にする。Tab がブラウザの枠へ抜けないよう、窓の端どうしもつなぐ。
function trapFocus(event: KeyboardEvent): void {
	const items = [...(rootEl.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])].filter(el => el.tabIndex >= 0);
	if (!items.length) { event.preventDefault(); return; }
	const first = items[0], last = items[items.length - 1];
	const active = window.document.activeElement as HTMLElement | null;
	if (event.shiftKey && (active === first || !items.includes(active!))) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
}

watch(pick, theme => emit('preview', theme));

// 保存中は Start が押せなくなってフォーカスが外れる。失敗して窓が残ったら Start に戻す。
watch(() => props.saving, async (saving, before) => {
	if (saving || !before) return;
	await nextTick();
	if (!rootEl.value?.contains(window.document.activeElement)) startEl.value?.focus({ preventScroll: true });
});

onMounted(() => {
	media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	onMediaChange();
	media?.addEventListener?.('change', onMediaChange);
	emit('preview', pick.value);
	previousFocus = window.document.activeElement as HTMLElement | null;
	if (rootEl.value) trap = focusTrap(rootEl.value, { zIndex });
	void nextTick(() => {
		const checked = rootEl.value?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
		(checked ?? startEl.value)?.focus({ preventScroll: true });
	});
});

onBeforeUnmount(() => {
	media?.removeEventListener?.('change', onMediaChange);
	trap?.release();
	trap = null;
	if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
});
</script>

<style lang="scss">
@use "../hatask/hatask-fonts.scss";
</style>

<style lang="scss" module>
.root {
	position: fixed;
	inset: 0;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: calc(24px + env(safe-area-inset-top)) calc(24px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(24px + env(safe-area-inset-left));
	color: var(--hl-text);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	word-break: auto-phrase;
	line-break: strict;
}

.scrim {
	position: absolute;
	inset: 0;
	background: color-mix(in srgb, var(--hl-bg) 45%, rgba(0, 0, 0, 0.5));
	transition: background-color 0.35s;
	animation: lookWelcomeFade 0.35s both;
}

.window {
	position: relative;
	box-sizing: border-box;
	display: flex;
	width: min(972px, 100%);
	height: min(690px, 100%);
	overflow: hidden;
	border: 1px solid var(--hl-line2);
	border-radius: 24px;
	background: var(--hl-panel);
	box-shadow: 0 24px 64px rgba(0, 0, 0, 0.34), 0 2px 8px rgba(0, 0, 0, 0.18);
	outline: none;
	transition: background-color 0.35s, border-color 0.35s, color 0.35s;
	animation: lookWelcomeIn 0.42s cubic-bezier(0.2, 0.9, 0.25, 1) both;
}

.preview {
	flex: none;
	width: 340px;
	border-right: 1px solid var(--hl-line);
}

.side {
	flex: 1;
	min-width: 0;
	min-height: 0;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	padding: 26px 28px 22px;
}

.head { flex: none; display: flex; flex-direction: column; gap: 6px; }

.title {
	margin: 0;
	font-family: 'Righteous', 'Zen Kaku Gothic New', sans-serif;
	font-weight: 400;
	font-size: 26px;
	line-height: 1.2;
	text-wrap: balance;

	&.local { font-family: 'Zen Kaku Gothic New', system-ui, sans-serif; font-weight: 700; font-size: 21px; line-height: 1.4; }
}

.lead {
	margin: 0;
	font-weight: 500;
	font-size: 13px;
	line-height: 1.7;
	color: var(--hl-sub);
	text-wrap: pretty;
}

.foot { flex: none; display: flex; align-items: center; gap: 16px; }
.notes { flex: 1; min-width: 0; }

.note, .error {
	margin: 0;
	font-weight: 500;
	font-size: 12px;
	line-height: 1.6;
	color: var(--hl-muted);
	text-wrap: pretty;
}

.error { font-weight: 700; color: var(--hl-accent); }

.start {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	height: 46px;
	margin: 0;
	padding: 0 24px;
	border: 0;
	border-radius: 14px;
	background: var(--hl-accent-fill);
	color: var(--hl-on-accent);
	font-family: 'Righteous', sans-serif;
	font-size: 17px;
	line-height: 1;
	cursor: pointer;
	transition: transform 0.16s;

	&:active:not(:disabled) { transform: scale(0.98); }
	&:focus-visible { outline: 2px solid var(--hl-text); outline-offset: 3px; }
	&:disabled { opacity: 0.6; cursor: default; }
}

// 縮図と 4 列の札が並ばない幅（タブレットなど）では縮図を出さず、札だけの窓にする
@media (max-width: 979px) {
	.preview { display: none; }
	.window { width: min(632px, 100%); }
}

// 高さがとても低い画面（横向きのスマホなど）では余白を詰め、一覧だけをスクロールする
@media (max-height: 480px) and (min-width: 640px) {
	.root { padding: calc(10px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) calc(10px + env(safe-area-inset-left)); }
	.side { padding: 14px 20px 12px; }
	.head { gap: 2px; }
}

// スマホ：下から出る窓。後ろの画面が見本になるので、幕は透明のまま押下だけを受け止める
@media (max-width: 639px) {
	.root {
		align-items: flex-end;
		padding: calc(10px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) calc(10px + env(safe-area-inset-left));
	}

	.scrim { background: transparent; }

	.window {
		width: 100%;
		height: auto;
		max-height: 100%;
		flex-direction: column;
		animation-name: lookWelcomeSheet;
	}

	.side { flex: 0 1 auto; padding: 0; }
	.head { gap: 3px; padding: 18px 18px 8px; }
	.title { font-size: 22px; &.local { font-size: 18px; } }
	.lead { font-size: 12.5px; line-height: 1.6; }

	.foot { flex-direction: column-reverse; align-items: stretch; gap: 8px; padding: 4px 18px 14px; }
	.notes { flex: none; text-align: center; }
	.note { font-size: 11.5px; }
}

.root[data-motion='false'] :is(.scrim, .window) { animation: none; }
.root[data-motion='false'] :is(.scrim, .window, .start) { transition: none; }
.root[data-motion='false'] .start:active { transform: none; }

@keyframes lookWelcomeIn { from { opacity: 0; transform: translateY(14px); } }
@keyframes lookWelcomeSheet { from { opacity: 0; transform: translateY(40px); } }
@keyframes lookWelcomeFade { from { opacity: 0; } }

@media (prefers-reduced-motion: reduce) {
	.scrim, .window { animation: none; transition: none; }
	.start { transition: none; }
}
</style>
