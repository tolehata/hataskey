<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの＋メニュー（キャンバス HataFeedPC の createItems / otherApps）。
見出し「作成」（2026-11-26 利用者の指示でキャンバスの「Create」から置き換え）→「HataFeed ・ 作成と移動」の3列タイル →「他のアプリ」（Hatask / Hatady を開閉）。
モデレーターにはイシューの管理・絵文字の審査・予定を追加も出す。開閉の動きは 0.5 秒（閉じるときは中身が見えなくなるのを遅らせる）。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.menu">
	<h2 :class="$style.title">{{ createCopy.create }}</h2>
	<h3 :class="$style.section">{{ createCopy.hatafeedCreateGo }}</h3>
	<div :class="$style.grid">
		<button v-for="item in feedItems" :key="item.kind" type="button" class="hfl-press" :class="$style.tile" @click="emit('pick', item.kind)"><HataFeedIcon :class="$style.tileIcon" :name="item.icon" :size="22" :stroke="1.8"/>{{ item.label }}</button>
	</div>
	<h3 :class="[$style.section, $style.sectionLater]">{{ createCopy.otherApps }}</h3>
	<div :class="$style.apps">
		<div v-for="app in otherApps" :key="app.id" :class="$style.app">
			<button type="button" class="hfl-press" :class="$style.appButton" :aria-expanded="openApp === app.id" :aria-controls="`${uid}-${app.id}`" @click="openApp = openApp === app.id ? null : app.id">
				<HataAppMark :app="app.id" :size="22" cut="var(--hl-panel)"/><span>{{ app.name }}</span><HataFeedIcon :class="$style.chevron" :data-open="openApp === app.id" name="chevronDown" :size="16" :stroke="2"/>
			</button>
			<div :id="`${uid}-${app.id}`" :class="$style.fold" :data-open="openApp === app.id" :aria-hidden="openApp !== app.id">
				<div :class="$style.foldInner">
					<div :class="[$style.grid, $style.gridApp]">
						<button v-for="item in app.items" :key="item.label" type="button" class="hfl-press" :class="$style.tile" @click="emit('other', app.id, item.kind)"><HataFeedIcon :class="$style.tileIcon" :name="item.icon" :size="22" :stroke="1.8"/>{{ item.label }}</button>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const createCopy = i18n.ts._hata._hatafeed._createMenu;

/** 選んだもの。issue:〜 はイシューのウィザードを種類を選んだ状態で開く */
export type HataFeedCreateKind = 'issue:bug' | 'issue:featureRequest' | 'issue:adoptionRequest' | 'emoji' | 'ownEmoji' | 'roadmap' | 'addRoadmap' | 'review' | 'admin' | 'portal';
/** ほかのアプリの作成。hatask は今の作成の種類、hatady は記録・目標・本 */
export type HataFeedOtherKind = 'event' | 'todo' | 'mood' | 'meal' | 'activity' | 'goal' | 'book';

const props = withDefaults(defineProps<{ isStaff: boolean; /** 絵文字を直接追加できる（カスタム絵文字の管理の権限） */ canManage?: boolean }>(), { canManage: false });
const emit = defineEmits<{ pick: [kind: HataFeedCreateKind]; other: [app: 'hatask' | 'hatady', kind: HataFeedOtherKind] }>();

const uid = useId();
const openApp = ref<'hatask' | 'hatady' | null>(null);

const feedItems = computed<{ kind: HataFeedCreateKind; label: string; icon: HataFeedIconName }[]>(() => [
	{ kind: 'issue:bug', label: createCopy.reportBug, icon: 'bug' },
	{ kind: 'issue:featureRequest', label: createCopy.sendFeatureRequest, icon: 'bulb' },
	{ kind: 'issue:adoptionRequest', label: createCopy.sendAdoptionRequest, icon: 'download' },
	{ kind: 'emoji', label: props.canManage ? createCopy.addEmoji : createCopy.requestEmoji, icon: 'emoji' },
	props.canManage ? { kind: 'portal', label: createCopy.customEmoji, icon: 'emojiCheck' } : { kind: 'ownEmoji', label: createCopy.emojiRequested, icon: 'emojiCheck' },
	{ kind: 'roadmap', label: createCopy.roadmap, icon: 'map' },
	...(props.isStaff ? [
		{ kind: 'addRoadmap' as const, label: createCopy.addPlan, icon: 'planned' as const },
		{ kind: 'review' as const, label: createCopy.emojiReview, icon: 'shield' as const },
		{ kind: 'admin' as const, label: createCopy.manageIssues, icon: 'adjust' as const },
	] : []),
]);

const otherApps: { id: 'hatask' | 'hatady'; name: string; items: { kind: HataFeedOtherKind; label: string; icon: HataFeedIconName }[] }[] = [
	{ id: 'hatask', name: 'Hatask', items: [
		{ kind: 'event', label: createCopy.event, icon: 'planned' },
		{ kind: 'todo', label: 'ToDo', icon: 'todoCheck' },
		{ kind: 'mood', label: createCopy.mood, icon: 'mood' },
		{ kind: 'meal', label: createCopy.meals, icon: 'meal' },
	] },
	{ id: 'hatady', name: 'Hatady', items: [
		{ kind: 'activity', label: createCopy.record, icon: 'record' },
		{ kind: 'goal', label: createCopy.goal, icon: 'goal' },
		{ kind: 'book', label: createCopy.backlog, icon: 'books' },
	] },
];
</script>

<style module>
.menu {
	display: flex;
	flex-direction: column;
	gap: 10px;
	color: var(--hl-text);
}

/* 日本語の見出し（2026-11-26 利用者の指示で「Create」から置き換え）。書体は本文と同じ、大きさはキャンバスの 17px */
.title {
	margin: 0;
	text-align: center;
	font-weight: 700;
	font-size: 17px;
	line-height: 1.5;
}

.section {
	margin: 2px 2px 0;
	font-size: 12px;
	font-weight: 700;
	color: var(--hl-muted);
}

.sectionLater { margin-top: 8px; }

.grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
}

.gridApp { padding: 2px 0 12px; }

.tile {
	height: 76px;
	min-height: 0;
	margin: 0;
	padding: 0 4px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8px;
	border: 1px solid var(--hl-line);
	border-radius: 16px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	font-size: 12px;
	line-height: 1.3;
	text-align: center;
	cursor: pointer;
}

.tileIcon { flex: none; color: var(--hl-accent); }

.apps { display: flex; flex-direction: column; border-top: 1px solid var(--hl-line); }

.app { border-bottom: 1px solid var(--hl-line); }

.appButton {
	width: 100%;
	height: 52px;
	min-height: 0;
	margin: 0;
	padding: 0 4px;
	display: flex;
	align-items: center;
	gap: 10px;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 15px;
	letter-spacing: 0.02em;
	cursor: pointer;
}

.appButton > svg:first-child { flex: none; color: var(--hl-sub); }

.appButton > span { flex: 1; text-align: left; }

.chevron { flex: none; color: var(--hl-muted); transition: transform 0.45s var(--hfl-ease); }

.chevron[data-open='true'] { transform: rotate(180deg); }

/* 開閉。高さを 0.5 秒で滑らかに。閉じるときは、縮み終わってから中身を見えなくする */
.fold {
	display: grid;
	grid-template-rows: 0fr;
	transition: grid-template-rows 0.5s var(--hfl-ease);
}

.fold[data-open='true'] { grid-template-rows: 1fr; }

.foldInner {
	min-height: 0;
	overflow: hidden;
	visibility: hidden;
	transition: visibility 0s 0.5s;
}

.fold[data-open='true'] > .foldInner { visibility: visible; transition: visibility 0s 0s; }

:is(.tile, .appButton):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

@media (prefers-reduced-motion: reduce) {
	.fold, .foldInner, .chevron { transition: none; }
}

:global([data-motion='false']) :is(.fold, .foldInner, .chevron) { transition: none; }
</style>
