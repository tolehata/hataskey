<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの PC のベータ（キャンバス HataFeedPC の isBeta）。
試せる機能のカード（題・説明・開く／切り替え・フィードバック）。今は試せる機能が無いので、無いときの表示になる。
-->
<template>
<section class="hatafeed-look-scope" :class="[$style.beta, !plain && 'hfl-rise']" :data-plain="plain || undefined" :aria-label="betaCopy.betaFeatures">
	<h2 v-if="!plain" :class="$style.title"><span :class="$style.mark"><HataFeedIcon name="flask" :size="18" :stroke="2"/></span>{{ betaCopy.betaFeatures }}<span :class="$style.count">{{ hataBetaFeatures.length + hataBetaToggleFeatures.length }}</span></h2>
	<div v-if="!hataBetaFeatures.length && !hataBetaToggleFeatures.length" :class="$style.empty"><span :class="$style.emptyMark"><HataFeedIcon name="flask" :size="24" :stroke="1.6"/></span><b>{{ copy.empty }}</b><span>{{ copy.emptyDescription }}</span></div>
	<div v-else class="hfl-scroll" :class="$style.grid">
		<div v-for="feature in hataBetaFeatures" :key="feature.id" class="hfl-card" :class="$style.card">
			<div :class="$style.cardHead"><span>{{ feature.title }}</span><button type="button" class="hfl-press" :class="$style.open" @click="emit('open', feature.route)">{{ betaCopy.open }}<HataFeedIcon name="arrowRight" :size="13" :stroke="2.2"/></button></div>
			<p>{{ feature.desc }}</p>
			<div :class="$style.cardFoot"><span :class="$style.spring"></span><button type="button" class="hfl-press" :class="$style.feedback" @click="emit('feedback')"><HataFeedIcon name="issue" :size="13" :stroke="2"/>{{ betaCopy.feedback }}</button></div>
		</div>
		<div v-for="feature in hataBetaToggleFeatures" :key="feature.id" class="hfl-card" :class="$style.card">
			<div :class="$style.cardHead"><span>{{ feature.title }}</span></div>
			<div :class="$style.cardFoot"><span :class="$style.spring"></span><button type="button" class="hfl-press" :class="$style.feedback" @click="emit('feedback')"><HataFeedIcon name="issue" :size="13" :stroke="2"/>{{ betaCopy.feedback }}</button></div>
		</div>
	</div>
</section>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-look.css';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { hataBetaFeatures, hataBetaToggleFeatures } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const betaCopy = i18n.ts._hata._hatafeed._lookBeta;

// plain: スマホの横から滑り込む面の中。見出しと枠は面が持つ
withDefaults(defineProps<{ plain?: boolean }>(), { plain: false });
const emit = defineEmits<{ open: [route: string]; feedback: [] }>();
const copy = i18n.ts._hata._hatafeed._beta;
</script>

<style module>
.beta {
	flex: 1;
	min-height: 0;
	box-sizing: border-box;
	padding: 16px 18px;
	display: flex;
	flex-direction: column;
	gap: 12px;
	border: 1px solid var(--hl-line);
	border-radius: 22px;
	background: var(--hl-panel);
	color: var(--hl-text);
}

.beta[data-plain='true'] { padding: 4px 16px 16px; border: 0; border-radius: 0; background: transparent; }

.title { margin: 0; display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 700; }

.mark { flex: none; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.count {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 22px;
	height: 22px;
	padding: 0 5px;
	border: 1.5px solid var(--hl-accent);
	border-radius: 999px;
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 12px;
	line-height: 1;
}

.empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; color: var(--hl-muted); font-size: 13px; }

.emptyMark { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.empty > b { color: var(--hl-text); font-size: 14px; }

.grid { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); align-content: start; gap: 12px; }

.card { padding: 16px; display: flex; flex-direction: column; gap: 10px; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel2); }

.cardHead { display: flex; align-items: center; gap: 10px; }

.cardHead > span { flex: 1; font-size: 15px; font-weight: 700; }

.card > p { margin: 0; font-size: 13px; line-height: 1.7; color: var(--hl-sub); }

.cardFoot { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--hl-muted); }

.spring { flex: 1; }

.open, .feedback {
	height: 32px;
	padding: 0 12px;
	display: flex;
	align-items: center;
	gap: 4px;
	border-radius: 999px;
	font: inherit;
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
}

.open { border: 0; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.feedback { border: 1px solid var(--hl-accent); background: transparent; color: var(--hl-accent); }

:is(.open, .feedback):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
