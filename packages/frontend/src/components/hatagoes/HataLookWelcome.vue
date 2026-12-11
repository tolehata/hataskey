<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: 新デザインの最初のテーマ選択（キャンバス「テーマ選択（新規・移行時）」）。
新デザインのテーマ（registry の look）をまだ選んでいない人に、HataGoes を開いたとき全面で出す。
前のバージョンを使っていた人には「NEW LOOK」の移行文言、はじめての人には「Choose Your Theme」。選んでいるテーマの色で画面全体を描く。
-->
<template>
<div ref="rootEl" :class="$style.root" class="hg-new-home" :data-motion="String(motion)" :style="rootStyle" role="dialog" aria-modal="true" :aria-labelledby="titleId" @keydown.tab="trapFocus">
	<div :class="$style.inner">
		<div :class="[$style.head, $style.rise]">
			<div :class="$style.brand">
				<svg width="30" height="30" viewBox="10 10 80 80" aria-hidden="true" :class="$style.logoGoes"><rect x="19" y="16" width="8" height="70" rx="4" fill="currentColor"/><polygon points="31,21 58.414,36 31,36" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><polygon points="31,43 71.207,43 84,50 71.207,57 31,57" fill="var(--hl-accent)" stroke="var(--hl-accent)" stroke-width="3" stroke-linejoin="round"/><polygon points="31,64 58.414,64 31,79" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>
				<span :class="$style.word">Hatask</span>
				<span :class="$style.times" aria-hidden="true">×</span>
				<svg width="28" height="28" viewBox="10 10 80 80" aria-hidden="true" :class="$style.logoTask"><rect x="20" y="18" width="7" height="66" rx="3.5" fill="currentColor"/><polygon points="30,24 82,50 30,76" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><polyline points="37,50 45,58 59,42" fill="none" stroke="var(--hl-bg)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>
				<span :class="$style.word">Hatask</span>
			</div>
			<template v-if="migrating">
				<span :class="$style.badge">NEW LOOK</span>
				<h1 :id="titleId" :class="$style.mincho"><span>{{ welcomeLookCopy.titleFirst }}</span><span>{{ welcomeLookCopy.titleSecond }}</span></h1>
				<p :class="$style.lead"><span>{{ welcomeLookCopy.leadRetired }}</span><span>{{ i18n.tsx._hata._hatask._lookWelcome.leadReborn({ n: HATA_LOOK_THEMES.length }) }}</span><span>{{ welcomeLookCopy.leadChoose }}</span></p>
			</template>
			<template v-else>
				<h1 :id="titleId" :class="$style.display">Choose Your Theme</h1>
				<p :class="$style.lead"><span>{{ welcomeLookCopy.welcome }}</span><span>{{ welcomeLookCopy.leadChooseFirst }}</span></p>
			</template>
		</div>

		<HataLookPicker v-model="pick" :motion="motion" :disabled="saving" :class="$style.rise"/>

		<div :class="[$style.foot, $style.rise]" :style="{ animationDelay: '.5s' }">
			<p v-if="error" :class="$style.error" role="alert">{{ error }}</p>
			<button ref="startEl" type="button" :class="[$style.start, $style.press]" :disabled="saving" @click="emit('start', pick)">
				{{ saving ? 'Saving' : 'Start' }}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
			</button>
			<p :class="$style.note">{{ welcomeLookCopy.note }}</p>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId } from 'vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import HataLookPicker from '@/components/hatagoes/HataLookPicker.vue';
import { claimZIndex } from '@/os.js';
import { prefer } from '@/preferences.js';
import { HATA_LOOK_THEMES, hataLookVars } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';
const welcomeLookCopy = i18n.ts._hata._hatask._lookWelcome;

const props = withDefaults(defineProps<{
	/** 前のバージョンを使っていた人か。true なら「NEW LOOK」の移行文言。 */
	migrating: boolean;
	/** はじめに選んでおくテーマ（端末の明暗に合わせた仮のテーマ）。 */
	initial: HataLookTheme;
	saving?: boolean;
	error?: string | null;
}>(), { saving: false, error: null });

const emit = defineEmits<{ start: [theme: HataLookTheme] }>();

const titleId = useId();
const rootEl = shallowRef<HTMLElement | null>(null);
const startEl = shallowRef<HTMLButtonElement | null>(null);
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- The first suggestion only seeds the user's own choice.
const pick = ref<HataLookTheme>(props.initial);
const systemReduced = ref(false);
let media: MediaQueryList | undefined;
let previousFocus: HTMLElement | null = null;

const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
// 旗鯖fork(2026-12-02 利用者の指摘): デッキ UI では Hatask が窓（MkPageWindow）の中に開き、窓は claimZIndex('low') で前に出る。
// 決め打ちの z-index だと窓の裏に回って Start が隠れるので、お知らせの窓（HataNoticeFrame）と同じく 'high' を取る。
const zIndex = claimZIndex('high');
const rootStyle = computed(() => ({ ...hataLookVars(pick.value), zIndex }));

function onMediaChange(): void { systemReduced.value = media?.matches ?? false; }

// 選ぶまで閉じられない全面の画面なので、フォーカスを中に閉じ込める。
function trapFocus(event: KeyboardEvent): void {
	const items = [...(rootEl.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])].filter(el => el.tabIndex >= 0);
	if (!items.length) return;
	const first = items[0], last = items[items.length - 1];
	if (event.shiftKey && window.document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && window.document.activeElement === last) { event.preventDefault(); first.focus(); }
}

onMounted(() => {
	media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	onMediaChange();
	media?.addEventListener?.('change', onMediaChange);
	previousFocus = window.document.activeElement as HTMLElement | null;
	void nextTick(() => {
		const checked = rootEl.value?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
		if (checked) checked.focus({ preventScroll: true });
		else startEl.value?.focus();
	});
});

onBeforeUnmount(() => {
	media?.removeEventListener?.('change', onMediaChange);
	if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
});
</script>

<style lang="scss">
@use "../hatask/hatask-fonts.scss";
</style>

<style lang="scss" module>
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	position: fixed;
	inset: 0;
	box-sizing: border-box;
	overflow-y: auto;
	padding: 48px 24px;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image, none);
	// 段階⑤: オーロラ系統のにじみは画面に固定する（入れ子の面どうしで継ぎ目が出ない）
	background-attachment: fixed;
	color: var(--hl-text);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	word-break: auto-phrase;
	line-break: strict;
	display: flex;
	justify-content: center;
	transition: background-color 0.6s $ease, color 0.6s;

	&[data-motion='false'] { transition: none; }

	@media (max-width: 600px) { padding: 32px 16px; }
}

.inner {
	width: 100%;
	max-width: 1180px;
	margin: auto 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 30px;
}

.head {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12px;
	text-align: center;
}

.brand { display: flex; align-items: center; gap: 5px; }
.logoGoes { display: block; color: var(--hl-text); }
.logoTask { display: block; color: var(--hl-accent); }
.word { font-family: 'Righteous', sans-serif; font-size: 22px; letter-spacing: 0.02em; }
.times { margin: 0 4px; opacity: 0.4; }

.badge {
	padding: 4px 12px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font-family: 'Righteous', sans-serif;
	font-size: 13px;
	letter-spacing: 0.1em;
}

.mincho {
	margin: 0;
	font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif;
	font-weight: 700;
	font-size: 34px;
	line-height: 1.4;

	span { display: block; }

	@media (max-width: 600px) { font-size: 28px; }
}

.display {
	margin: 0;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 44px;
	letter-spacing: 0.02em;
	line-height: 1.15;

	@media (max-width: 600px) { font-size: 34px; }
}

.lead {
	margin: 0;
	font-size: 15px;
	line-height: 1.8;
	color: var(--hl-sub);

	span { display: block; }
}

.foot { display: flex; flex-direction: column; align-items: center; gap: 10px; }

.start {
	height: 54px;
	padding: 0 28px 0 32px;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	display: flex;
	align-items: center;
	gap: 10px;
	font-family: 'Righteous', sans-serif;
	font-size: 20px;
	letter-spacing: 0.04em;
	cursor: pointer;
	transition: background-color 0.6s, color 0.6s, transform 0.18s $ease;

	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 3px; }
	&:disabled { opacity: 0.6; cursor: default; }
}

.note { margin: 0; font-size: 12px; color: var(--hl-muted); }
.error { margin: 0; font-size: 13px; color: var(--hl-accent); }

.root[data-motion='true'] {
	.rise { animation: hgRise 0.72s $ease both; }
	.press:active { transform: scale(0.95); }
}

.root[data-motion='false'] .start { transition: none; }

@keyframes hgRise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }

@media (prefers-reduced-motion: reduce) {
	.rise { animation: none !important; }
	.root, .start { transition: none; }
}
</style>
