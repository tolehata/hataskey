<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の書き出し（キャンバス HataFeedIssueAdminPC / Mobile の isExport）。
範囲（番号・作成日・受付・状態・カテゴリ・含める内容）→ 該当の件数 → JSON で書き出す → 最近の書き出し。
PC は左に範囲・右に書き出し（380px）、狭い窓は縦に積む。スマホは下に件数と書き出しのボタンを固定する。
-->
<template>
<div :class="$style.export" :data-phone="phone || undefined" :data-stack="stack || undefined">
	<section :class="[$style.range, phone ? undefined : 'hfl-rise']" aria-label="書き出す範囲">
		<div :class="[$style.form, phone ? undefined : 'hfl-scroll']">
			<div :class="$style.block"><span :class="$style.legend" aria-hidden="true">番号の範囲</span><div role="group" aria-label="番号の範囲" :class="$style.between"><input v-model="state.numberFrom" inputmode="numeric" :class="$style.field" aria-label="番号（から）" placeholder="1"><span aria-hidden="true">〜</span><input v-model="state.numberTo" inputmode="numeric" :class="$style.field" aria-label="番号（まで）" placeholder="最新"></div></div>
			<div :class="$style.block"><span :class="$style.legend" aria-hidden="true">作成日の範囲</span><div role="group" aria-label="作成日の範囲" :class="$style.between"><input v-model="state.createdFrom" type="date" :class="$style.field" aria-label="作成日（から）"><span aria-hidden="true">〜</span><input v-model="state.createdTo" type="date" :class="$style.field" aria-label="作成日（まで）"></div></div>
			<div :class="[$style.block, $style.wide]"><span :class="$style.legend" aria-hidden="true">受付</span><HataFeedAdminSegments v-model="state.closedState" :class="$style.closed" :items="HATAFEED_EXPORT_CLOSED" label="受付" :phone="phone"/></div>
			<div :class="[$style.block, $style.wide, $style.blockLoose]"><span :class="$style.legend">状態<span :class="$style.any">{{ state.statuses.length ? '選んだ状態だけ' : 'すべての状態' }}</span></span><div role="group" aria-label="状態" :class="$style.chips"><button v-for="key in editableStatusKeys" :key="key" type="button" class="hfl-press" :class="$style.chip" :aria-pressed="state.statuses.includes(key)" @click="state.toggleStatus(key)"><HataFeedIcon :name="HATAFEED_ADMIN_STATUS_ICON[key]" :size="15" :stroke="2"/>{{ statusLabel[key] }}</button></div></div>
			<div :class="[$style.block, $style.wide, $style.blockLoose]"><span :class="$style.legend">カテゴリ<span :class="$style.any">{{ state.categories.length ? '選んだカテゴリだけ' : 'すべてのカテゴリ' }}</span></span><div role="group" aria-label="カテゴリ" :class="$style.chips"><button v-for="key in categoryKeys" :key="key" type="button" class="hfl-press" :class="$style.chip" :aria-pressed="state.categories.includes(key)" @click="state.toggleCategory(key)"><HataFeedIcon :name="HATAFEED_CATEGORY_ICON[key]" :size="15" :stroke="2"/>{{ categoryLabel[key] }}</button></div></div>
			<div :class="[$style.block, $style.wide, $style.blockLoose]"><span :class="$style.legend" aria-hidden="true">含める内容</span><div role="group" aria-label="含める内容" :class="$style.includes"><HataFeedAdminSwitch v-for="item in HATAFEED_EXPORT_INCLUDES" :key="item.id" :on="state.includes[item.id]" :label="item.label" :phone="phone" @toggle="state.toggleInclude(item.id)"/></div></div>
			<div v-if="phone && state.entries.length" :class="$style.block"><span :class="$style.legend">最近の書き出し</span><ul :class="$style.history"><li v-for="entry in state.entries" :key="entry.at"><HataFeedIcon name="clock" :size="16" :stroke="2"/><span :class="$style.when">{{ formatHataFeedExportTime(entry.at) }}</span><span :class="$style.entryCount">{{ entry.count }}</span><span>件</span></li></ul></div>
			<p v-if="phone && state.error" role="alert" :class="$style.error">{{ state.error }}</p>
		</div>
	</section>

	<section v-if="!phone" class="hfl-rise" :class="$style.run" :style="{ animationDelay: '.06s' }" aria-label="書き出し">
		<div :class="$style.summary"><span :class="$style.summaryMark"><HataFeedIcon name="download" :size="28" :stroke="1.9"/></span><div><span>該当するイシュー</span><b role="status" :class="$style.number">{{ state.count ?? '—' }}<span>件</span></b></div></div>
		<div :class="$style.format"><HataFeedIcon name="braces" :size="16" :stroke="2"/>JSON（AIが読みやすい形）</div>
		<p v-if="state.error" role="alert" :class="$style.error">{{ state.error }}</p>
		<button type="button" class="hfl-press" :class="$style.button" :disabled="!state.canExport" @click="state.run()"><HataFeedIcon name="download" :size="18" :stroke="2.2"/>書き出す</button>
		<span :class="$style.limit">1時間に10回まで</span>
		<template v-if="state.entries.length">
			<h3 :class="$style.historyTitle">最近の書き出し</h3>
			<ul :class="$style.history"><li v-for="entry in state.entries" :key="entry.at"><HataFeedIcon name="clock" :size="16" :stroke="2"/><span :class="$style.when">{{ formatHataFeedExportTime(entry.at) }}</span><span :class="$style.entryCount">{{ entry.count }}</span><span>件</span></li></ul>
		</template>
	</section>

	<div v-else :class="$style.foot">
		<div :class="$style.footCount"><span>該当</span><b role="status">{{ state.count ?? '—' }}<span>件</span></b></div>
		<button type="button" class="hfl-press" :class="$style.button" :disabled="!state.canExport" @click="state.run()"><HataFeedIcon name="download" :size="18" :stroke="2.2"/>JSONで書き出す</button>
	</div>
</div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedAdminExportState } from '@/utility/hatafeed-admin-export.js';
import HataFeedAdminSegments from '@/components/hatafeed/HataFeedAdminSegments.vue';
import HataFeedAdminSwitch from '@/components/hatafeed/HataFeedAdminSwitch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_EXPORT_CLOSED, HATAFEED_EXPORT_INCLUDES, formatHataFeedExportTime } from '@/utility/hatafeed-admin-export.js';
import { HATAFEED_ADMIN_STATUS_ICON } from '@/utility/hatafeed-issue-admin.js';
import { HATAFEED_CATEGORY_ICON } from '@/utility/hatafeed-look.js';
import { categoryKeys, categoryLabel, editableStatusKeys, statusLabel } from '@/utility/hatafeed.js';

const props = withDefaults(defineProps<{ state: HataFeedAdminExportState; phone?: boolean; stack?: boolean }>(), { phone: false, stack: false });

onMounted(() => { void props.state.recount(); });
</script>

<style module>
.export { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 380px; grid-template-rows: minmax(0, 1fr); gap: 14px; }

.export[data-stack='true'] { display: flex; flex-direction: column; overflow-y: auto; scrollbar-width: thin; }

.export[data-phone='true'] { position: relative; display: flex; flex-direction: column; gap: 0; }

.range { min-height: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.export[data-stack='true'] > .range { flex: none; }

.export[data-phone='true'] > .range { flex: 1; border: 0; border-radius: 0; background: transparent; }

.form { flex: 1; min-height: 0; padding: 20px 24px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-content: start; gap: 20px 24px; }

.export[data-phone='true'] .form { padding: 16px 16px 24px; display: flex; flex-direction: column; gap: 18px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.export[data-phone='true'] .form > * { flex: none; }

.block { min-width: 0; display: flex; flex-direction: column; gap: 6px; }

.blockLoose { gap: 8px; }

.wide { grid-column: 1 / -1; }

.legend { font-size: 12px; font-weight: 700; color: var(--hl-muted); }

.any { margin-left: 8px; font-weight: 400; }

.between { display: flex; align-items: center; gap: 8px; color: var(--hl-muted); }

.field {
	flex: 1;
	min-width: 0;
	box-sizing: border-box;
	height: 40px;
	padding: 0 12px;
	border: 1px solid var(--hl-line2);
	border-radius: 12px;
	background: var(--hl-bg);
	color: var(--hl-text);
	font: inherit;
	font-size: 14px;
}

.export[data-phone='true'] .field { height: 46px; font-size: 15px; }

.closed { width: min(420px, 100%); box-sizing: border-box; }

.export[data-phone='true'] .closed { width: 100%; }

.chips { display: flex; flex-wrap: wrap; gap: 6px; }

.chip {
	height: 34px;
	padding: 0 12px 0 9px;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	font-size: 13px;
	cursor: pointer;
}

.export[data-phone='true'] .chip { height: 40px; }

.chip[aria-pressed='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); font-weight: 700; }

.includes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }

.export[data-phone='true'] .includes { grid-template-columns: repeat(2, minmax(0, 1fr)); }

.run { min-height: 0; padding: 22px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto; scrollbar-width: thin; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.run > * { flex: none; }

.export[data-stack='true'] > .run { flex: none; overflow: visible; }

.summary { display: flex; align-items: center; gap: 14px; }

.summaryMark { width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; border-radius: 18px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.summary > div { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--hl-muted); }

.number { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 34px; line-height: 1; color: var(--hl-text); }

.number > span { margin-left: 4px; font-family: 'Zen Kaku Gothic New', sans-serif; font-size: 14px; }

.format { padding: 12px 14px; display: flex; align-items: center; gap: 8px; border-radius: 14px; background: var(--hl-panel2); color: var(--hl-sub); font-size: 13px; }

.button {
	height: 48px;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font: inherit;
	font-size: 15px;
	font-weight: 700;
	cursor: pointer;
}

.button:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: default; }

.limit { font-size: 12px; color: var(--hl-muted); text-align: center; }

.error { margin: 0; font-size: 12px; color: var(--hl-accent); }

.historyTitle { margin: 6px 0 0; font-size: 12px; color: var(--hl-muted); }

.history { margin: 0; padding: 0; display: flex; flex-direction: column; list-style: none; }

.history > li { height: 44px; display: flex; align-items: center; gap: 10px; border-top: 1px solid var(--hl-line); color: var(--hl-muted); font-size: 13px; }

.export[data-phone='true'] .history > li { border-top: 0; border-bottom: 1px solid var(--hl-line); font-size: 14px; }

.when { flex: 1; color: var(--hl-text); }

.entryCount { font-family: Righteous, sans-serif; font-synthesis: none; color: var(--hl-sub); }

.foot { flex: none; padding: 12px 16px max(26px, env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 12px; border-top: 1px solid var(--hl-line); background: var(--hl-panel); }

.foot > .button { flex: 1; height: 52px; }

.footCount { flex: none; display: flex; flex-direction: column; line-height: 1.2; }

.footCount > span { font-size: 11px; color: var(--hl-muted); }

.footCount > b { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 24px; }

.footCount > b > span { margin-left: 2px; font-family: 'Zen Kaku Gothic New', sans-serif; font-size: 12px; }

:is(.field, .chip, .button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

@container (max-width: 640px) {
	.export[data-stack='true'] .form { grid-template-columns: minmax(0, 1fr); }

	.export[data-stack='true'] .includes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
