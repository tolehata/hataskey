<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-11-26 キャンバス HataskExportReminderPC / Mobile・版 191): しばらく書き出していない人への「データを書き出しませんか？」。
最後の書き出しの日と、書き出す記録の種類を見せる（なくしたくないものが分かるように）。
-->
<template>
<HataNoticeFrame ref="frame" :layout="layout" :label="exportCopy.title" :theme="theme" :width="460" @dismiss="choose('later')" @closed="emit('closed')">
	<div :class="$style.head" :data-layout="layout">
		<span :class="$style.icon"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1-8.5 15a12 12 0 0 1-8.5-15a12 12 0 0 0 8.5-3M9 12l2 2l4-4"/></svg></span>
		<h2 :class="$style.title" :data-layout="layout">{{ exportCopy.title }}</h2>
	</div>
	<p :class="$style.lead"><b>{{ lead }}</b><br><span>{{ exportCopy.body }}</span></p>
	<dl :class="$style.facts">
		<dt :class="$style.term"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 3"/></svg>{{ exportCopy.lastExport }}</dt>
		<dd :class="$style.last" :data-never="lastExportAt == null || undefined" data-export-last>{{ lastText }}</dd>
		<dt :class="[$style.term, $style.termTop]"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M5 6v.01M5 12v.01M5 18v.01"/></svg>{{ exportCopy.recordsExport }}</dt>
		<dd :class="$style.chips"><span v-for="item in items" :key="item" :class="$style.chip">{{ item }}</span></dd>
	</dl>
	<!-- 旗鯖fork(2026-11-26 利用者のキャンバスの手直し・版 1795686863-dad1): PC は次のお知らせの一文をボタンの上へ。スマホのシートでは出さない -->
	<p v-if="layout === 'dialog'" :class="$style.note" data-export-note>{{ exportCopy.note }}</p>
	<div :class="$style.actions">
		<button type="button" class="hn-press" :class="$style.later" @click="choose('later')">{{ exportCopy.later }}</button>
		<button type="button" class="hn-press" :class="$style.primary" @click="choose('export')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5l5-5M12 4v12"/></svg>{{ exportCopy.export }}</button>
	</div>
	<button type="button" class="hn-press" :class="$style.off" @click="choose('off')">{{ exportCopy.stopRegularReminders }}</button>
</HataNoticeFrame>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import HataNoticeFrame from '@/components/hata-notice/HataNoticeFrame.vue';
import { hataskExportDaysSince } from '@/utility/hatask-export-reminder.js';
import type { HataskExportChoice } from '@/utility/hatask-export-reminder.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';
const exportCopy = i18n.ts._hata._hatask._exportReminder;
const exportCopyX = i18n.tsx._hata._hatask._exportReminder;

const props = defineProps<{
	layout: 'dialog' | 'sheet';
	theme: HataLookTheme;
	lastExportAt: string | null;
	/** 判定した時刻（日数の数え方をそろえる） */
	now: number;
	items: readonly string[];
}>();

const emit = defineEmits<{
	(ev: 'choose', choice: HataskExportChoice): void;
	(ev: 'closed'): void;
}>();

const frame = ref<InstanceType<typeof HataNoticeFrame> | null>(null);
const dateFormat = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
const days = computed(() => props.lastExportAt == null ? null : hataskExportDaysSince(props.lastExportAt, new Date(props.now)));
const lead = computed(() => days.value == null ? exportCopy.neverExported : exportCopyX.daysSince({ days: days.value }));
const lastText = computed(() => props.lastExportAt == null ? exportCopy.notExportedYet : exportCopyX.lastExport2({ p: dateFormat.format(new Date(props.lastExportAt)), days: days.value ?? 0 }));
let chosen = false;

function choose(choice: HataskExportChoice): void {
	if (chosen) return;
	chosen = true;
	emit('choose', choice);
	void frame.value?.leave();
}
</script>

<style lang="scss" module>
.head {
	display: flex;
	align-items: center;
	gap: 14px;
}

.head[data-layout='dialog'] {
	padding-right: 36px;
}

.icon {
	flex: none;
	width: 56px;
	height: 56px;
	border-radius: 16px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
}

.title {
	margin: 0;
	min-width: 0;
	font-size: 20px;
	font-weight: 700;
	line-height: 1.4;
}

.title[data-layout='sheet'] {
	font-size: 18px;
}

.lead {
	margin: 0;
	font-size: 14px;

	> span {
		color: var(--hl-sub);
	}
}

.facts {
	margin: 0;
	padding: 12px 14px;
	border-radius: 16px;
	background: var(--hl-panel2);
	display: grid;
	grid-template-columns: auto 1fr;
	gap: 8px 14px;
	align-items: center;
}

.term {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 12px;
	color: var(--hl-muted);

	> svg {
		flex: none;
	}
}

.termTop {
	align-self: start;
	padding-top: 4px;
}

.last {
	margin: 0;
	font-size: 13px;
	font-weight: 700;
	color: var(--hl-text);
}

.last[data-never] {
	color: var(--hl-accent);
}

.chips {
	margin: 0;
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.chip {
	padding: 2px 9px;
	border-radius: 999px;
	border: 1px solid var(--hl-line2);
	font-size: 12px;
	color: var(--hl-sub);
}

.actions {
	display: flex;
	gap: 8px;
	margin-top: 2px;
}

.later,
.primary {
	flex: 1;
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
	border: 0;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-weight: 700;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 7px;

	> svg {
		flex: none;
	}
}

.note {
	margin: 0;
	text-align: center;
	font-size: 12px;
	color: var(--hl-muted);
}

.off {
	align-self: center;
	min-height: 40px;
	padding: 0 12px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	font: inherit;
	font-size: 13px;
	text-decoration: underline;
	text-underline-offset: 3px;
	cursor: pointer;
}
</style>
