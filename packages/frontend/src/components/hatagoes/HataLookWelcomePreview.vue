<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-12-25): 最初のテーマ選択の窓（HataLookWelcome）の左に出す、Hatask の画面の縮図。
色は囲んでいる窓の --hl-*（選択中のテーマ）で描く。中の予定・ToDo・お花は見本で、本人の記録は読まない。
-->
<template>
<div :class="$style.root" :data-motion="String(motion)" aria-hidden="true">
	<div :class="$style.screen">
		<div :class="[$style.card, $style.nav]">
			<span :class="$style.current"><i class="ti ti-home"></i><em>{{ catalog.today }}</em></span>
			<span><i class="ti ti-calendar-month"></i></span>
			<span><i class="ti ti-checkbox"></i></span>
			<span><i class="ti ti-mood-smile"></i></span>
			<span><i class="ti ti-soup"></i></span>
		</div>
		<div :class="$style.hero">
			<p :class="$style.date">{{ dateLabel }}</p>
			<p :class="$style.hello"><span v-for="line in greeting" :key="line">{{ line }}</span></p>
		</div>
		<div :class="[$style.card, $style.apps]">
			<div v-for="app in apps" :key="app.icon"><i :class="app.icon"></i><span>{{ app.label }}</span></div>
		</div>
		<div :class="[$style.card, $style.todo]">
			<p :class="$style.title">Hatask ToDo<span>ALL</span></p>
			<p :class="$style.item">{{ copy.sampleCards }}</p>
			<p :class="$style.item">{{ copy.sampleCleaning }}</p>
			<p :class="$style.item" data-done>{{ copy.sampleShopping }}</p>
		</div>
		<div :class="[$style.card, $style.todo]">
			<p :class="$style.title">Today's Plan<span>ALL</span></p>
			<p :class="$style.item">14:00 {{ copy.sampleCleaning }}</p>
		</div>
		<div :class="[$style.card, $style.flower]">
			<!-- 縮図を出さない幅では読み込まない（lazy） -->
			<img :src="flowerImage" alt="" loading="lazy" decoding="async">
			<div><p :class="$style.title">Flowers</p><p :class="$style.flowerName">{{ i18n.ts._hata._film._pc.flowerName }}</p></div>
			<b>100%</b>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { hataTodayDateLabel, hataTodayGreeting } from '@/utility/hata-today-window.js';
import { getHataskFlowerImageSource } from '@/utility/hatask-flower-image.js';

withDefaults(defineProps<{ motion?: boolean }>(), { motion: true });

const copy = i18n.ts._hata._hatask._lookWelcome;
const catalog = i18n.ts._hata._hatask._catalog;
const now = new Date();
const dateLabel = hataTodayDateLabel(now, false);
const greeting = hataTodayGreeting(now, $i ? $i.name || $i.username : null);
const flowerImage = getHataskFlowerImageSource({ speciesId: 'au8' }) ?? undefined;
const apps = [
	{ icon: 'ti ti-calendar-month', label: catalog.calendar },
	{ icon: 'ti ti-checkbox', label: 'ToDo' },
	{ icon: 'ti ti-soup', label: catalog.meals },
	{ icon: 'ti ti-mood-smile', label: catalog.mood },
	{ icon: 'ti ti-flower', label: catalog.flowers },
];
</script>

<style lang="scss" module>
.root {
	position: relative;
	box-sizing: border-box;
	overflow: hidden;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image, none);
	color: var(--hl-text);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-weight: 500;
	font-size: 12px;
	line-height: 1.3;
	user-select: none;
	transition: background-color 0.35s;

	p { margin: 0; }
}

.screen {
	position: absolute;
	top: 26px;
	left: 24px;
	right: 24px;
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.card {
	border: 1px solid var(--hl-line);
	border-radius: 14px;
	background: var(--hl-panel);
	transition: background-color 0.35s, border-color 0.35s;
}

.nav {
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 4px;
	border-radius: 999px;
	color: var(--hl-muted);
	font-size: 16px;

	> span { flex: 1; min-width: 0; height: 28px; display: grid; place-items: center; }

	> .current {
		flex: 2.1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		border-radius: 999px;
		background: var(--hl-accent-fill);
		color: var(--hl-on-accent);
		font-size: 14px;

		em { font-style: normal; font-weight: 700; font-size: 11px; white-space: nowrap; }
	}
}

.hero {
	position: relative;
	box-sizing: border-box;
	height: 138px;
	padding: 0 14px 13px;
	border-radius: 14px;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	justify-content: flex-end;
	background: linear-gradient(180deg, #22314f 0, #3f5468 62%, #38504f 62.5%, #26393b);
	color: #fff;

	&::before {
		content: '';
		position: absolute;
		top: 24px;
		right: 42px;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: #efe6cf;
	}
}

.date { position: relative; margin-bottom: 2px !important; font-size: 10px; }

.hello {
	position: relative;
	font-family: 'Shippori Mincho B1', 'Zen Old Mincho', serif;
	font-weight: 700;
	font-size: 17px;
	line-height: 1.4;

	> span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}

.apps {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	padding: 11px 4px 9px;

	> div { display: grid; justify-items: center; gap: 5px; min-width: 0; font-size: 9.5px; white-space: nowrap; }

	i {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 9px;
		background: var(--hl-accent-soft);
		color: var(--hl-accent);
		font-size: 19px;
	}
}

.todo { display: grid; gap: 9px; padding: 12px 14px; }

.title {
	display: flex;
	justify-content: space-between;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 14px;

	> span { color: var(--hl-accent); font-size: 11px; }
}

.item {
	display: flex;
	align-items: center;
	gap: 9px;
	color: var(--hl-sub);

	&::before {
		content: '';
		flex: none;
		box-sizing: border-box;
		width: 15px;
		height: 15px;
		border: 1.5px solid var(--hl-line2);
		border-radius: 5px;
	}

	&[data-done] { color: var(--hl-muted); text-decoration: line-through; }
	&[data-done]::before { border-color: var(--hl-accent); background: var(--hl-accent); }
}

.flower {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 14px;

	> img {
		box-sizing: border-box;
		width: 50px;
		height: 50px;
		padding: 4px;
		border: 3px solid var(--hl-accent);
		border-radius: 50%;
		object-fit: contain;
	}

	> b { margin-left: auto; font-family: 'Righteous', sans-serif; font-weight: 400; color: var(--hl-accent); }
}

.flowerName { margin-top: 3px !important; font-weight: 700; }

.root[data-motion='false'], .root[data-motion='false'] .card { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.root, .card { transition: none; }
}
</style>
