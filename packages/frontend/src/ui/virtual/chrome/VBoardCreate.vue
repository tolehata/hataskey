<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
板の中の本物の作成の面（VAppPane の create が開く）。本物の HataGoes の外枠（pages/hatagoes.vue 208〜223 行）の
HatagoesCreateHost と作成の箱（.createMenu）・作成の面（createSurface）を同じ形で置き、Hatask の口（bridge.create）が作成の面へ入力欄を描く。
- 置き場は外枠の PC と同じ（mobile は false。HatagoesCreateHost が body へ出す HatagoesDialog）。基準のボタンはない（画面の真ん中）。
- 板の中の新しい見た目はいつも夜（設計 6.5.1）なので、箱は外枠の新しい見た目（data-look）の色の読み替え（1680〜1704・2002〜2019 行）を夜の値で写す。
  見出しと作成の選び（外枠の header・作成の一覧）は描かない：外枠も新しい見た目の予定・ToDo では入力欄だけを出す（createComposerOnly）。
- 作成の面の data-mode・data-theme・style は、外枠と同じく Hatask のペインのモード（mode）と見た目（appearance）。
-->

<template>
<HatagoesCreateHost :open="open" :mobile="false" :maxHeight="0" :look="true" @close="emit('close')">
	<section :class="[$style.createMenu, $style.overlayTheme]" data-look="true" :style="lookVars" role="dialog" data-hatagoes-create-menu :aria-label="label">
		<div ref="surfaceEl" class="htk-root htk-goes-inline" :class="$style.createSurface" :data-mode="mode" data-embedded="true" :data-theme="appearance?.theme" :style="appearance?.cssVars"></div>
	</section>
</HatagoesCreateHost>
</template>

<script lang="ts" setup>
import { useTemplateRef } from 'vue';
import type { HataGoesAppearance } from '@/utility/hatagoes-context.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import HatagoesCreateHost from '@/components/hatagoes/HatagoesCreateHost.vue';
import { hataLookVars } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';

defineProps<{
	/** 開いているか（外枠の createOpen） */
	open: boolean;
	/** Hatask のペインのモード（外枠の appModes.hatask） */
	mode?: string;
	/** Hatask のペインの見た目（外枠の appearances.hatask） */
	appearance?: HataGoesAppearance;
}>();

const emit = defineEmits<{
	/** 外を押した・Esc（外枠の closeCreate へ） */
	close: [];
}>();

/** 板の中の新しい見た目（VAppPane の NIGHT と同じ） */
const NIGHT: HataLookTheme = 'night';
const lookVars = hataLookVars(NIGHT);
const label = i18n.ts._hata._hatask._shell.create;

const surfaceEl = useTemplateRef<HTMLElement>('surfaceEl');

defineExpose({
	/** 作成の面（外枠の createSurface。開いている間だけある） */
	surface: (): HTMLElement | undefined => surfaceEl.value ?? undefined,
});
</script>

<style lang="scss" module>
/* 外枠 pages/hatagoes.vue の .overlayTheme（1672 行）と、新しい見た目の色の読み替え（2002〜2019 行・1680〜1704 行）の写し */
.overlayTheme { color: var(--fg, var(--MI_THEME-fg)); }
.overlayTheme[data-look='true'] {
	--bg: var(--hl-bg);
	--bg-image: var(--hl-bg-image, none);
	--surface: var(--hl-panel);
	--fg: var(--hl-text);
	--fg-2: var(--hl-sub);
	--fg-3: var(--hl-muted);
	--rule: var(--hl-line);
	--accent: var(--hl-accent);
	--accent-ink: var(--hl-accent);
	--on-accent: var(--hl-on-accent);
	--fill: var(--hl-panel2);
	--fill-2: var(--hl-accent-soft);
	--shadow: 0 12px 32px -24px #0006;
	--card-radius: 22px;
	--case-radius: 999px;
	--control-radius: 999px;
	--MI_THEME-bg: var(--bg);
	--MI_THEME-panel: var(--surface);
	--MI_THEME-panelHighlight: color-mix(in srgb, var(--accent) 10%, var(--surface));
	--MI_THEME-fg: var(--fg);
	--MI_THEME-divider: var(--rule);
	--MI_THEME-accent: var(--accent-ink, var(--accent));
	--MI_THEME-fgOnAccent: var(--on-accent);
	--MI_THEME-fgMuted: var(--fg-2, var(--fg));
	--MI_THEME-fgTransparent: var(--fg-2, var(--fg));
	--MI_THEME-fgTransparentWeak: var(--fg-3, var(--fg-2, var(--fg)));
	--MI_THEME-fgOnPanel: var(--fg);
	--MI_THEME-buttonBg: var(--fill, color-mix(in srgb, var(--accent) 6%, var(--surface)));
	--MI_THEME-buttonHoverBg: var(--fill-2, color-mix(in srgb, var(--accent) 12%, var(--surface)));
	--MI_THEME-inputBorder: var(--rule);
	--MI_THEME-inputBorderHover: var(--accent);
	--MI_THEME-panelBorder: var(--rule);
	--MI_THEME-panelHeaderBg: var(--surface);
	--MI_THEME-panelHeaderFg: var(--fg);
	--MI_THEME-popup: var(--surface);
	--MI_THEME-windowHeader: var(--surface);
	--MI_THEME-pageHeaderBg: var(--surface);
	--MI_THEME-pageHeaderFg: var(--fg);
	--MI_THEME-focus: var(--accent);
}

/* 作成の箱と作成の面（1845・1874・1875・1894 行） */
.createMenu { width: min(480px, calc(100vw - 32px)); max-height: 80dvh; overflow: auto; padding: 20px; box-sizing: border-box; border-radius: 20px; background: var(--MI_THEME-panel); color: var(--MI_THEME-fg); }
.createSurface:empty { display: none; }
.createSurface { margin-bottom: 16px; }
@media (max-width: 700px) { .createMenu { position: fixed; bottom: 0; left: 0; width: 100dvw; max-height: 85dvh; border-radius: 24px 24px 0 0; padding-bottom: max(20px, env(safe-area-inset-bottom)); } }
</style>
