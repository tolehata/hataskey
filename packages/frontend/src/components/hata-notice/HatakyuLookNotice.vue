<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-12-02 利用者の指示): 「ハタキュのテーマが登場しました」。Hatask を開いたときにアカウントごとに1回だけ出す
（以前の Hatask V3 Akatsuki の紹介と同じく「このテーマにする／あとで」。出す条件は utility/hatakyu-look-notice.ts）。
昼「らくがき」・夜「よふかし」を選ぶと、窓そのものがそのテーマの色・線・ハタキュに塗り変わる（押す前に見た目が分かるように）。
はじめに選んでおくのは、いまのテーマの明暗に合う方。
-->
<template>
<HataNoticeFrame ref="frame" :layout="layout" :label="copy.title" :theme="pick" :width="540" @dismiss="choose('later')" @closed="emit('closed')">
	<div :class="$style.body" :data-kyu="pick" :data-layout="layout">
		<HataKyuLayer/>
		<div :class="$style.hero" data-kyu-card="after" aria-hidden="true">
			<span :class="$style.badge">NEW THEME</span>
			<HataKyuArt name="wateringFlower" night="readingBook" spot="sticker" :size="layout === 'sheet' ? '54px' : '66px'" left="16px" bottom="10px" rotate="-6deg"/>
			<HataKyuArt :key="pick" name="waving" night="stargazing" spot="hero" :size="layout === 'sheet' ? '112px' : '136px'" :right="layout === 'sheet' ? 'calc(50% - 56px)' : 'calc(50% - 68px)'" bottom="-6px"/>
			<HataKyuArt name="heartHug" night="lyingDown" spot="sticker" :size="layout === 'sheet' ? '52px' : '62px'" right="18px" bottom="12px" rotate="7deg"/>
		</div>
		<div :class="$style.text">
			<h2 :class="$style.title" data-kyu-heading>{{ copy.title }}</h2>
			<p :class="$style.lead">{{ copy.lead }}</p>
		</div>
		<div role="radiogroup" :aria-label="copy.chooseLabel" :class="$style.choices" @keydown="onChoiceKey">
			<button
				v-for="option in options"
				:key="option.id"
				:ref="el => { choiceEls[option.id] = el as HTMLButtonElement | null; }"
				type="button"
				role="radio"
				class="hn-press"
				:class="$style.choice"
				:aria-checked="pick === option.id"
				:tabindex="pick === option.id ? 0 : -1"
				:disabled="busy"
				:data-look="option.id"
				:style="option.vars"
				@click="pick = option.id"
			>
				<span :class="$style.preview" aria-hidden="true">
					<span :class="$style.miniCard"><span></span><span></span><span></span></span>
					<img :class="$style.miniKyu" :src="option.art" alt="" decoding="async" draggable="false">
				</span>
				<span :class="$style.choiceName" data-kyu-heading>{{ option.name }}<small>{{ option.time }}</small></span>
				<span :class="$style.choiceNote">{{ option.note }}</span>
				<span :class="$style.check" aria-hidden="true"><i class="ti ti-check"></i></span>
			</button>
		</div>
		<p v-if="failed" :class="$style.error" role="alert">{{ copy.saveError }}</p>
		<div :class="$style.actions">
			<button type="button" class="hn-press" :class="$style.later" :disabled="busy" @click="choose('later')">{{ copy.later }}</button>
			<button type="button" class="hn-press" :class="$style.primary" :disabled="busy" :aria-busy="busy" @click="applyPick">
				<i v-if="busy" class="ti ti-loader-2" :class="$style.spin" aria-hidden="true"></i>
				<span>{{ busy ? copy.saving : copyX.apply({ name: pickName }) }}</span>
			</button>
		</div>
		<p :class="$style.note">{{ copy.note }}</p>
	</div>
</HataNoticeFrame>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref } from 'vue';
import type { CSSProperties } from 'vue';
import HataNoticeFrame from '@/components/hata-notice/HataNoticeFrame.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import HataKyuLayer from '@/components/hatakyu/HataKyuLayer.vue';
import { HATA_LOOK_BLENDS, HATA_LOOK_NAMES, HATA_LOOK_TOKENS } from '@/utility/hata-look.js';
import { HATA_KYU_LOOKS, provideHataKyuLook } from '@/utility/hata-kyu-look.js';
import type { HataKyuLook } from '@/utility/hata-kyu-look.js';
import type { HatakyuLookNoticeChoice } from '@/utility/hatakyu-look-notice.js';
import { hatakyuAssetUrl, useHatakyuBranding } from '@/utility/hatakyu-assets.js';
import { prefer } from '@/preferences.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._hatakyuLookNotice;
const copyX = i18n.tsx._hata._hatakyuLookNotice;

const props = defineProps<{
	layout: 'dialog' | 'sheet';
	/** はじめに選んでおくテーマ */
	initial: HataKyuLook;
	/** テーマを保存する。失敗したら例外 */
	apply: (theme: HataKyuLook) => Promise<void>;
}>();

const emit = defineEmits<{
	(ev: 'done', choice: HatakyuLookNoticeChoice): void;
	(ev: 'closed'): void;
}>();

const frame = ref<InstanceType<typeof HataNoticeFrame> | null>(null);
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- はじめの選択だけを受け取り、あとは利用者が選ぶ
const pick = ref<HataKyuLook>(props.initial);
const busy = ref(false);
const failed = ref(false);
const choiceEls: Partial<Record<HataKyuLook, HTMLButtonElement | null>> = {};
let chosen = false;

// 窓の中の HataKyuArt に、いま選んでいるテーマを配る（窓は body の直下に出るので、シェルの配りものは届かない）
provideHataKyuLook(() => pick.value, { art: () => useHatakyuBranding(), motion: () => prefer.r.animation.value });

const pickName = computed(() => HATA_LOOK_NAMES[pick.value].ja);

const options = computed(() => HATA_KYU_LOOKS.map(id => {
	const t = HATA_LOOK_TOKENS[id];
	return {
		id,
		name: HATA_LOOK_NAMES[id].ja,
		time: id === 'rakugaki' ? copy.day : copy.night,
		note: id === 'rakugaki' ? copy.rakugakiNote : copy.yofukashiNote,
		art: hatakyuAssetUrl(id === 'rakugaki' ? 'waving' : 'stargazing'),
		vars: {
			'--pv-bg': t.bg,
			'--pv-image': HATA_LOOK_BLENDS[id]?.bgImage ?? 'none',
			'--pv-panel': t.panel,
			'--pv-line': t.line,
			'--pv-text': t.text,
			'--pv-accent': t.accent,
		} as CSSProperties,
	};
}));

function onChoiceKey(event: KeyboardEvent): void {
	if (busy.value) return;
	const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
	if (step === 0) return;
	event.preventDefault();
	const index = HATA_KYU_LOOKS.indexOf(pick.value);
	const next = HATA_KYU_LOOKS[(index + step + HATA_KYU_LOOKS.length) % HATA_KYU_LOOKS.length];
	pick.value = next;
	void nextTick(() => choiceEls[next]?.focus());
}

async function applyPick(): Promise<void> {
	if (busy.value || chosen) return;
	busy.value = true;
	failed.value = false;
	const theme = pick.value;
	try {
		await props.apply(theme);
	} catch {
		// 保存できなかった。閉じずに、もう一度押せるようにする（あとで、でも閉じられる）
		failed.value = true;
		busy.value = false;
		return;
	}
	chosen = true;
	emit('done', theme);
	os.toast(copyX.applied({ name: HATA_LOOK_NAMES[theme].ja }));
	void frame.value?.leave();
}

function choose(choice: 'later'): void {
	if (busy.value || chosen) return;
	chosen = true;
	emit('done', choice);
	void frame.value?.leave();
}
</script>

<style lang="scss" module>
.body {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.body[data-layout='sheet'] {
	gap: 12px;
}

/* ---------- いちばん上の、テーマの地にハタキュが3人いる絵 ---------- */
.hero {
	position: relative;
	isolation: isolate;
	flex: none;
	height: 172px;
	margin: 2px 0 0;
	overflow: hidden;
	border: 1px solid var(--hl-line);
	border-radius: 20px;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image);
	transition: background-color .3s ease, border-color .3s ease;
}

.body[data-layout='dialog'] .hero {
	/* 右上の × と重ならないよう、絵を少し低く */
	margin-top: 34px;
}

.body[data-layout='sheet'] .hero {
	height: 140px;
}

.badge {
	position: absolute;
	top: 12px;
	left: 14px;
	z-index: 5;
	padding: 3px 10px;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 11px;
	font-weight: 800;
	letter-spacing: .08em;
	line-height: 1.6;
}

/* ---------- 見出し ---------- */
.text {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.title {
	margin: 0;
	font-size: 21px;
	line-height: 1.4;
	--kyu-heading-latin: 'LINE Seed JP';
}

.body[data-layout='sheet'] .title {
	font-size: 19px;
}

.lead {
	margin: 0;
	color: var(--hl-sub);
	font-size: 14px;
}

/* ---------- 昼・夜の2枚。どちらも自分のテーマの色で小さな画面を描く（窓の色とは別） ---------- */
.choices {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 10px;
}

.choice {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: 6px;
	min-width: 0;
	padding: 8px 8px 12px;
	border: 1.5px solid var(--hl-line2);
	border-radius: 18px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
	transition: border-color .2s ease, box-shadow .2s ease, background-color .3s ease, transform .18s cubic-bezier(.2, .75, .2, 1), opacity .25s;
}

.choice[aria-checked='true'] {
	border-color: var(--hl-accent);
	box-shadow: 0 0 0 3px var(--hl-accent-soft);
}

.choice:disabled {
	cursor: default;
}

.preview {
	position: relative;
	display: block;
	height: 84px;
	overflow: hidden;
	border-radius: 12px;
	background-color: var(--pv-bg);
	background-image: var(--pv-image);
	box-shadow: inset 0 0 0 1px var(--pv-line);
}

.miniCard {
	position: absolute;
	left: 10px;
	top: 12px;
	width: 58%;
	height: 52px;
	box-sizing: border-box;
	padding: 9px 10px;
	display: flex;
	flex-direction: column;
	gap: 6px;
	background: var(--pv-panel);

	> span {
		display: block;
		height: 5px;
		border-radius: 999px;
		background: var(--pv-text);
		opacity: .22;
	}

	> span:first-child {
		width: 46%;
		opacity: .55;
	}

	> span:last-child {
		width: 72%;
	}
}

/* 昼はマーカーの手描き線のカード、夜は紺の面に白いふち */
.choice[data-look='rakugaki'] .miniCard {
	border: 2px solid #0F7BFF;
	border-radius: 11px 13px 10px 14px / 13px 10px 14px 11px;
	box-shadow: 2px 3px 0 rgba(15, 123, 255, .1);
}

.choice[data-look='yofukashi'] .miniCard {
	border: 1px solid var(--pv-line);
	border-radius: 11px;
	box-shadow: inset 0 1px 0 rgba(238, 250, 250, .06), 0 6px 14px -8px rgba(0, 0, 0, .6);
}

.miniKyu {
	position: absolute;
	right: 2px;
	bottom: -6px;
	width: 72px;
	height: auto;
	pointer-events: none;
	user-select: none;
}

.choice[data-look='rakugaki'] .miniKyu {
	filter: drop-shadow(0 2px 0 rgba(13, 35, 64, .08));
}

.choice[data-look='yofukashi'] .miniKyu {
	filter: drop-shadow(1.2px 0 0 #EEFAFA) drop-shadow(-1.2px 0 0 #EEFAFA) drop-shadow(0 1.2px 0 #EEFAFA) drop-shadow(0 -1.2px 0 #EEFAFA) drop-shadow(0 3px 5px rgba(0, 0, 0, .4));
}

.choiceName {
	display: flex;
	align-items: baseline;
	gap: 6px;
	padding: 0 4px;
	font-size: 16px;
	line-height: 1.35;

	> small {
		font-size: 12px;
		font-weight: 700;
		color: var(--hl-muted);
	}
}

.choiceNote {
	padding: 0 4px;
	font-size: 12px;
	line-height: 1.5;
	color: var(--hl-sub);
}

.check {
	position: absolute;
	top: 14px;
	right: 14px;
	width: 24px;
	height: 24px;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--hl-panel);
	box-shadow: inset 0 0 0 1.5px var(--hl-line2);
	color: transparent;
	font-size: 15px;
	transition: background-color .2s ease, color .2s ease, box-shadow .2s ease;
}

.choice[aria-checked='true'] .check {
	background: var(--hl-accent);
	box-shadow: 0 0 0 2px var(--hl-panel);
	color: var(--hl-on-accent);
}

/* ---------- ボタン ---------- */
.error {
	margin: 0;
	font-size: 13px;
	font-weight: 700;
	color: var(--hl-text);
	padding-left: 10px;
	border-left: 3px solid #E5484D;
}

.actions {
	display: flex;
	gap: 10px;
}

.later,
.primary {
	flex: 1;
	min-width: 0;
	height: 48px;
	border-radius: 999px;
	font: inherit;
	font-size: 15px;
	cursor: pointer;
}

.later {
	border: 1px solid var(--hl-line2);
	background: transparent;
	color: var(--hl-text);
}

.primary {
	flex: 1.4;
	border: 0;
	background: var(--hl-accent-fill, var(--hl-accent));
	color: var(--hl-on-accent);
	font-weight: 700;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
}

.later:disabled,
.primary:disabled {
	cursor: default;
	opacity: .7;
}

.spin {
	font-size: 18px;
}

@media (prefers-reduced-motion: no-preference) {
	.spin {
		animation: hnKyuSpin .9s linear infinite;
	}
}

@keyframes hnKyuSpin {
	to { rotate: 360deg; }
}

.note {
	margin: 0;
	text-align: center;
	font-size: 12px;
	color: var(--hl-muted);
}

@media (prefers-reduced-motion: reduce) {
	.hero,
	.choice,
	.check {
		transition: none;
	}
}
</style>
