<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed のイシューの管理の一覧（キャンバス HataFeedIssueAdminPC / Mobile の isQueue の左）。
絞り込み（新着・担当未定・回答あり・すべて）、状態の丸・題名・番号・カテゴリ・時刻、優先度 高・固定・担当の印。
検索は PC だけ絞り込みの右に置き、押すと伸びる（36px → 190px・.45 秒）。スマホの検索は見出しの中（親が持つ）。
-->
<template>
<section :class="[$style.list, phone ? undefined : 'hfl-rise']" :data-phone="phone || undefined" :aria-label="listCopy.issueList">
	<div :class="$style.bar">
		<div role="tablist" :aria-label="listCopy.filter" :class="$style.chips">
			<button v-for="item in HATAFEED_ADMIN_FILTERS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.chip" :aria-selected="admin.filter === item.id" :aria-label="listCopyX.tabCount({ label: item.label, p: admin.counts[item.id] })" :title="item.label" @click="admin.setFilter(item.id)"><HataFeedIcon :name="item.icon" :size="17" :stroke="2"/><HataTabLabel :on="admin.filter === item.id" :gap="5">{{ item.label }}</HataTabLabel></button>
		</div>
		<template v-if="!phone">
			<span :class="$style.spring"></span>
			<HataFeedAdminSearch v-model="search" :label="listCopy.searchIssues" :placeholder="listCopy.searchPlaceholder"/>
		</template>
	</div>
	<div class="hfl-scroll" :class="$style.rows" :aria-busy="admin.loading">
		<div v-if="!admin.loading && admin.rows.length === 0" role="status" :class="$style.empty"><HataFeedIcon name="done" :size="28" :stroke="1.8"/>{{ listCopy.noMatchingIssues }}</div>
		<div v-if="admin.rows.length > 0" :class="$style.card">
			<button v-for="row in admin.rows" :key="row.id" type="button" class="hfl-press hfl-row" :class="$style.row" :aria-current="!phone && admin.selectedId === row.id ? 'true' : undefined" :data-on="!phone && admin.selectedId === row.id" :data-admin-issue="row.id" @click="emit('open', row.id)">
				<span role="img" :aria-label="statusLabel[shownStatus(row)]" :class="$style.ring" :data-tone="hataFeedTone(shownStatus(row))"><HataFeedIcon :name="HATAFEED_ADMIN_STATUS_ICON[shownStatus(row)]" :size="16" :stroke="2.1"/></span>
				<span :class="$style.text"><span class="hfl-ell" :class="$style.title">{{ row.title }}</span><span class="hfl-ell" :class="$style.meta"><span :class="$style.no">#{{ row.number }}</span> ・ {{ categoryLabel[row.category] }} ・ <MkTime :time="row.createdAt" mode="relative"/></span></span>
				<span :class="$style.side">
					<HataFeedIcon v-if="row.pinned" name="pin" :size="15" :stroke="2" role="img" aria-hidden="false" :aria-label="listCopy.pinned" :class="$style.pin"/>
					<span v-if="row.priority === 'high'" role="img" :aria-label="listCopy.highPriority" :class="$style.high">{{ listCopy.high }}</span>
					<template v-if="row.assignees?.length"><span role="img" :aria-label="listCopyX.assignee({ p: row.assignees[0].name || row.assignees[0].username })" :class="$style.lead"><HfAvatar :user="row.assignees[0]" :size="24" aria-hidden="true"/></span><span v-if="row.assignees.length > 1" :class="$style.more" aria-hidden="true">+{{ row.assignees.length - 1 }}</span></template>
					<span v-else role="img" :aria-label="listCopy.unassigned" :class="$style.unassigned"><HataFeedIcon name="plus" :size="12" :stroke="2.4"/></span>
					<HataFeedIcon v-if="phone" :class="$style.chevron" name="chevronRight" :size="18" :stroke="2"/>
				</span>
			</button>
		</div>
		<button v-if="admin.hasMore" type="button" class="hfl-press" :class="$style.loadMore" :disabled="admin.loading" @click="admin.loadMore()"><HataFeedIcon name="down" :size="16" :stroke="2.2"/>{{ listCopy.showMore }}</button>
	</div>
</section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedAdminRow, HataFeedIssueAdmin } from '@/utility/hatafeed-issue-admin.js';
import type { HataFeedStatus } from '@/utility/hatafeed.js';
import HfAvatar from '@/components/HfAvatar.vue';
import HataFeedAdminSearch from '@/components/hatafeed/HataFeedAdminSearch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { hataFeedTone } from '@/utility/hatafeed-look.js';
import { HATAFEED_ADMIN_FILTERS, HATAFEED_ADMIN_STATUS_ICON } from '@/utility/hatafeed-issue-admin.js';
import { categoryLabel, statusLabel } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const listCopy = i18n.ts._hata._hatafeed._adminList;
const listCopyX = i18n.tsx._hata._hatafeed._adminList;

const props = withDefaults(defineProps<{ admin: HataFeedIssueAdmin; phone?: boolean }>(), { phone: false });
const emit = defineEmits<{ open: [id: string] }>();

const search = computed({
	get: () => props.admin.query,
	// eslint-disable-next-line vue/no-mutating-props -- admin は画面で1つの共有の状態（reactive）。値は持ち主の中で変わる
	set: value => { props.admin.query = value; },
});

/** 受付を終了したイシューは、状態によらず「受付終了」（キャンバス） */
function shownStatus(row: HataFeedAdminRow): HataFeedStatus { return row.closed ? 'closed' : row.status; }
</script>

<style module>
.list {
	min-width: 0;
	min-height: 0;
	box-sizing: border-box;
	padding: 12px 8px 8px;
	display: flex;
	flex-direction: column;
	gap: 10px;
	border: 1px solid var(--hl-line);
	border-radius: 22px;
	background: var(--hl-panel);
}

.list[data-phone='true'] { flex: 1; padding: 0; gap: 0; border: 0; border-radius: 0; background: transparent; }

.bar { flex: none; display: flex; align-items: center; gap: 6px; padding: 0 4px; }

.list[data-phone='true'] > .bar { padding: 12px 16px 4px; overflow-x: auto; scrollbar-width: none; }

.list[data-phone='true'] > .bar::-webkit-scrollbar { display: none; }

.chips { display: flex; gap: 2px; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); }

.list[data-phone='true'] .chips { gap: 6px; padding: 0; border: 0; background: transparent; }

.chip {
	flex: none;
	box-sizing: border-box;
	height: 32px;
	min-width: 32px;
	padding: 0 7px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
	transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.list[data-phone='true'] .chip { height: 38px; min-width: 38px; padding: 0 10px; border: 1px solid var(--hl-line); font-size: 13px; }

.chip[aria-selected='true'], .list[data-phone='true'] .chip[aria-selected='true'] { padding: 0 13px 0 10px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.spring { flex: 1; }

.rows { flex: 1; min-height: 0; padding: 0 2px; display: flex; flex-direction: column; gap: 2px; }

.list[data-phone='true'] > .rows { padding: 8px 16px 32px; overscroll-behavior: contain; scrollbar-width: none; }

.card { flex: none; display: flex; flex-direction: column; gap: 2px; }

.list[data-phone='true'] .card { gap: 0; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel); }

.empty {
	margin: 8px 4px;
	padding: 30px 12px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	border: 1px dashed var(--hl-line2);
	border-radius: 16px;
	color: var(--hl-muted);
	font-size: 13px;
}

.list[data-phone='true'] .empty { margin: 0; padding: 34px 16px; border-radius: 18px; font-size: 14px; }

.row {
	flex: none;
	width: 100%;
	box-sizing: border-box;
	padding: 10px 10px 10px 8px;
	display: flex;
	align-items: center;
	gap: 10px;
	border: 1px solid transparent;
	border-radius: 14px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.row[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.list[data-phone='true'] .row { padding: 12px 12px 12px 14px; gap: 12px; border: 0; border-radius: 0; }

.list[data-phone='true'] .row + .row { border-top: 1px solid var(--hl-line); }

.ring {
	flex: none;
	box-sizing: border-box;
	width: 34px;
	height: 34px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
}

.ring[data-tone='active'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.ring[data-tone='done'] { background: var(--hl-panel2); color: var(--hl-sub); }

.ring[data-tone='off'] { border: 1px dashed var(--hl-line2); color: var(--hl-muted); }

.text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }

.title { font-size: 14px; font-weight: 700; }

.meta { font-size: 12px; color: var(--hl-muted); }

.no { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.side { flex: none; display: flex; align-items: center; gap: 4px; }

.pin { color: var(--hl-muted); }

.high {
	height: 20px;
	padding: 0 6px;
	display: flex;
	align-items: center;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 11px;
	font-weight: 700;
}

.lead { display: flex; }

.more { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 11px; color: var(--hl-muted); }

.unassigned {
	box-sizing: border-box;
	width: 24px;
	height: 24px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1.5px dashed var(--hl-line2);
	border-radius: 999px;
	color: var(--hl-muted);
}

.chevron { color: var(--hl-muted); }

.loadMore {
	flex: none;
	align-self: center;
	height: 40px;
	margin: 8px 0;
	padding: 0 16px 0 12px;
	display: flex;
	align-items: center;
	gap: 6px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
	cursor: pointer;
}

.loadMore:disabled { opacity: 0.6; cursor: default; }

:is(.chip, .row, .loadMore):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) .chip { transition: none; }

@media (prefers-reduced-motion: reduce) { .chip { transition: none; } }
</style>
