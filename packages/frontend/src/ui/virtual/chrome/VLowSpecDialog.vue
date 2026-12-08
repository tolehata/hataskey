<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
低スペックの警告の窓（設計 4.8。モック ui/low-spec-dialog.js 全部の写し）。窓の形・フォーカス・窓の外の inert・強いボタンは VLsWindow
（描き手の失敗の窓と分け合う。台帳の R30）。ここは字と、選んだあとの消える動きだけ。いつ出すか・選んだあとどうするかは data/low-spec-flow.ts。
題「この UI はお使いの端末では非推奨です」と、短い 1 文の説明（スマホの幅でも 1 行に収まる。文末の「。」は付けない）。
字は文節の塊ごとに折り返す（塊の中では割らない。モックの phrases と同じ .ls-ph の span）。
ボタンを押すと choose を出して消え始め（leaving）、消える動き（240ms。動きを減らす設定では 0）のあとに done を出す（モックの removeLater）。
Esc では閉じない（Esc の積み重ねにも入れない）。選ぶまで残る。
モックとの違い：字は言語ファイル（_hata._uiV.lowSpec）。塊は字の鍵ごとに分ける（_hata._uiV.swipeTip の titleA・titleB と同じ）。
英字どうしが塊の境目で隣り合う言語（英語）は、塊の間に空白を置く（日本語は詰めて並べる）。
-->

<template>
<VLsWindow :calm="calm" :leaving="chosen" :stayLabel="T.stay" @switch="pick('switch')" @stay="pick('stay')">
	<template #title>
		<template v-for="(p, i) in title" :key="i">{{ p.gap ? ' ' : '' }}<span :class="c('ls-ph')">{{ p.text }}</span></template>
	</template>
	<template #text>
		<template v-for="(p, i) in text" :key="i">{{ p.gap ? ' ' : '' }}<span :class="c('ls-ph')">{{ p.text }}</span></template>
	</template>
</VLsWindow>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, useCssModule } from 'vue';
import VLsWindow from './VLsWindow.vue';
import type { VLowSpecChoice } from '../data/low-spec-flow.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 動きを減らす設定（出る動き・消える動きをしない） */
	calm?: boolean;
}>();

const emit = defineEmits<{
	/** ボタンを押した（1 度だけ） */
	choose: [c: VLowSpecChoice];
	/** 消え終わった（親が外す） */
	done: [];
}>();

/** 消える動きの長さ（モックの removeLater(veil, calm ? 0 : 240)） */
const LEAVE_MS = 240;

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const T = computed(() => i18n.ts._hata._uiV.lowSpec);

/** 英字どうしが隣り合う境目（英語などの語の間） */
const LATIN_END = /[A-Za-z0-9.,!?'")]$/;
const LATIN_START = /^[A-Za-z0-9'"(]/;

/** 文節の塊。gap は前の塊との間に空白を置くか */
function phrases(parts: string[]): { text: string; gap: boolean }[] {
	return parts.map((text, i) => ({ text, gap: i > 0 && LATIN_END.test(parts[i - 1]) && LATIN_START.test(text) }));
}

const title = computed(() => phrases([T.value.titleA, T.value.titleB, T.value.titleC]));
const text = computed(() => phrases([T.value.textA, T.value.textB]));

/** 選んだ（消え始めた） */
const chosen = ref(false);
let leaveTimer: number | null = null;

function pick(choice: VLowSpecChoice) {
	if (chosen.value) return;
	chosen.value = true;
	emit('choose', choice);
	leaveTimer = window.setTimeout(() => {
		leaveTimer = null;
		emit('done');
	}, props.calm ? 0 : LEAVE_MS);
}

onBeforeUnmount(() => {
	if (leaveTimer != null) window.clearTimeout(leaveTimer);
});
</script>

<style lang="scss" module>
/* モック index.html 1128 行（文節の塊ごとに、折り返さない） */
.ls-ph { display: inline-block; white-space: nowrap; }
</style>
