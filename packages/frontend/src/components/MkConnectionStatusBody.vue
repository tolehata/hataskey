<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 切断の帯・カードの中身（絵・文・操作のカプセル）。
     文は中央に置き、絵は文のすぐ左、操作は右端（帯）か 3 段目（カード）。見た目の正はモック docs/superpowers/mocks/2026-12-08-disconnect -->
<template>
<div :class="$style.body" data-connection-body :data-layout="layout" :data-back="back" :data-motion="motion">
	<span :class="$style.mark" aria-hidden="true">
		<i class="ti ti-plug-connected-x" :class="$style.iconDown"></i>
		<i class="ti ti-check" :class="$style.iconBack"></i>
	</span>
	<span :class="$style.copy">
		<span :class="$style.copyDown" data-copy="down" :aria-hidden="back ? 'true' : undefined">
			<span :class="$style.title">{{ i18n.ts.disconnectedFromServer }}</span>
			<span :class="$style.sub">{{ i18n.ts._hata.connectionStatus.reconnecting }}</span>
		</span>
		<span :class="$style.copyBack" data-copy="back" :aria-hidden="back ? undefined : 'true'">
			<span :class="$style.title">{{ i18n.ts._hata.connectionStatus.reconnected }}</span>
		</span>
	</span>
	<span :class="$style.capsule">
		<button type="button" :aria-label="i18n.ts.reload" :title="i18n.ts.reload" :disabled="back" :tabindex="back ? -1 : undefined" @click="emit('reload')"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		<span :class="$style.sep" aria-hidden="true"></span>
		<button type="button" :aria-label="i18n.ts.close" :title="i18n.ts.close" :disabled="back" :tabindex="back ? -1 : undefined" @click="emit('close')"><i class="ti ti-x" aria-hidden="true"></i></button>
	</span>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import { useConnectionMotion } from '@/utility/connection-status.js';

defineProps<{
	layout: 'strip' | 'card';
	back: boolean;
}>();

const emit = defineEmits<{
	(ev: 'reload'): void;
	(ev: 'close'): void;
}>();

const motion = useConnectionMotion();
</script>

<style lang="scss" module>
// 色は置き場が --hata-conn-* で決める。決めていない所では Misskey のテーマの色に戻る
.body {
	--hcb-fg: var(--hata-conn-fg, var(--MI_THEME-fg));
	--hcb-line-strong: var(--hata-conn-line-strong, color-mix(in srgb, var(--MI_THEME-fg) 16%, transparent));
	--hcb-hover: var(--hata-conn-hover, var(--MI_THEME-buttonHoverBg));
	--hcb-muted: var(--hata-conn-muted, color-mix(in srgb, var(--MI_THEME-fg) 64%, transparent));
	display: grid;
	grid-template-columns: 1fr minmax(0, max-content) 1fr;
	align-items: center;
	column-gap: 10px;
	box-sizing: border-box;
	color: var(--hcb-fg);
}

// 帯：両脇の列を同じ幅（1fr）にして文を真ん中に置き、狭くて入らないときだけ操作の側に寄せる
.body[data-layout='strip'] > .mark { justify-self: end; }
.body[data-layout='strip'] > .copy { grid-column: 2; }
.body[data-layout='strip'] > .capsule { grid-column: 3; justify-self: end; }

// 状態の絵（切断 → チェック）
.mark {
	position: relative;
	flex: none;
	display: grid;
	place-items: center;
	width: 22px;
	height: 22px;
	font-size: 20px;
	line-height: 1;
}

.mark > * {
	grid-area: 1 / 1;
	transition: opacity .25s ease, transform .35s cubic-bezier(.2, .75, .2, 1);
}

.iconDown { color: var(--MI_THEME-warn); }

.iconBack {
	color: var(--MI_THEME-success);
	opacity: 0;
	transform: scale(.6) rotate(-20deg);
}

.body[data-back='true'] .iconDown { opacity: 0; transform: scale(.6); }
.body[data-back='true'] .iconBack { opacity: 1; transform: none; }

// 文の入れ替え
.copy {
	position: relative;
	flex: 1 1 auto;
	display: grid;
	min-width: 0;
}

.copy > span {
	grid-area: 1 / 1;
	display: flex;
	flex-direction: column;
	justify-content: center;
	align-items: center;
	min-width: 0;
	text-align: center;
	transition: opacity .25s ease, transform .3s cubic-bezier(.22, 1, .36, 1);
}

.title {
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 13px;
	font-weight: 700;
	line-height: 1.35;
}

.sub {
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	margin-top: 2px;
	font-size: 12px;
	line-height: 1.35;
	color: var(--hcb-muted);
}

.copy > .copyBack { opacity: 0; transform: translateY(6px); }
// つながり直したら、消えていく題は幅を持たない（絵が「再接続しました」のすぐ左に来るように）
.body[data-back='true'] .copy > .copyDown { position: absolute; inset: 0; opacity: 0; transform: translateY(-6px); }
.body[data-back='true'] .copy > .copyBack { opacity: 1; transform: none; }

// 絵のカプセル（デザインシステムの Button「絵のカプセル」：絵だけのボタンを細い仕切りで 1 つに）
.capsule {
	flex: none;
	display: flex;
	align-items: center;
	height: 40px;
	padding: 0 2px;
	box-sizing: border-box;
	border-radius: 9999px;
	box-shadow: inset 0 0 0 1px var(--hcb-line-strong);
	transition: opacity .2s ease, transform .3s cubic-bezier(.22, 1, .36, 1);
}

.capsule button {
	display: grid;
	place-items: center;
	width: 44px;
	height: 36px;
	padding: 0;
	border: 0;
	border-radius: 9999px;
	background: transparent;
	color: inherit;
	font-size: 18px;
	cursor: pointer;
	transition: background .15s ease, transform .18s cubic-bezier(.2, .75, .2, 1);

	&:hover:not(:disabled) { background: var(--hcb-hover); }
	&:active:not(:disabled) { transform: scale(.96); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	&:disabled { cursor: default; }
}

.sep {
	flex: none;
	width: 1px;
	height: 16px;
	background: var(--hcb-line-strong);
}

.body[data-back='true'] .capsule { opacity: 0; transform: scale(.92); pointer-events: none; }

// カード：300px 幅で文を中央に置くため「絵と題 ／ 補足 ／ 操作」の 3 段にして、題は 1 行に保つ
.body[data-layout='card'] {
	grid-template-areas: 'mark title .' '. sub .' 'capsule capsule capsule';
	column-gap: 8px;
	row-gap: 2px;
}

.body[data-layout='card'] .mark { grid-area: mark; justify-self: end; }
.body[data-layout='card'] .copy { display: contents; }
.body[data-layout='card'] .copy > span { display: contents; }
.body[data-layout='card'] .title { grid-area: title; font-size: 13.5px; }
.body[data-layout='card'] .sub { grid-area: sub; justify-self: center; margin: 0; }
.body[data-layout='card'] .capsule { grid-area: capsule; justify-self: center; margin-top: 8px; }
.body[data-layout='card'] .copy > .copyBack { display: none; }
.body[data-layout='card'][data-back='true'] { grid-template-areas: 'mark title .'; }
.body[data-layout='card'][data-back='true'] .copy > .copyDown { display: none; }
.body[data-layout='card'][data-back='true'] .copy > .copyBack { display: contents; }
.body[data-layout='card'][data-back='true'] .capsule { display: none; }

.body[data-motion='false'],
.body[data-motion='false'] * {
	transition: none !important;
}
</style>
