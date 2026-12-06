<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのホームの「対応が必要」。
たたんでいるときは2件。PC は1段に2枚（1段）、デッキの窓は1段に1枚（2段）。「あと◯件」で高さが滑らかに伸びる。
-->
<template>
<HataFeedHomeCard :labelId="labelId" :title="todoCopy.needsAction" icon="todoList" kind="todo" accent :count="items.length">
	<template #actions>
		<button v-if="items.length > SHOW" type="button" class="hfl-press" :class="$style.more" :aria-expanded="open" :aria-controls="listId" :aria-label="open ? todoCopy.collapseAria : todoCopyX.expandAria({ p: items.length - SHOW })" @click="open = !open">{{ open ? todoCopy.collapse : todoCopyX.more({ p: items.length - SHOW }) }}<HataFeedIcon :class="$style.chevron" :data-open="open" name="down" :size="16" :stroke="2.2"/></button>
	</template>
	<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、チェックのかわりに寝ころぶハタキュ -->
	<p v-if="!items.length" :class="$style.empty"><HataKyuArt name="lyingDown" spot="inline" size="60px"><HataFeedIcon name="done" :size="20" :stroke="2"/></HataKyuArt>{{ todoCopy.nothingNeedsAction }}</p>
	<div v-else :id="listId" :class="$style.list" :style="{ '--hfl-todo-per': per, '--hfl-todo-rows': Math.ceil(shown / per) }">
		<div v-for="(item, index) in items" :key="item.key" :class="$style.todo" :data-hidden="index >= shown">
			<span :class="$style.mark"><img v-if="item.imageUrl" :src="item.imageUrl" alt=""><HataFeedIcon v-else :name="item.icon" :size="22" :stroke="1.9"/></span>
			<span :class="$style.text"><b class="hfl-ell">{{ item.title }}</b><span class="hfl-ell">{{ item.sub }}</span></span>
			<button type="button" class="hfl-press" :class="$style.action" @click="emit('run', item)"><HataFeedIcon :name="item.actionIcon" :size="15" :stroke="2.2"/>{{ item.action }}</button>
		</div>
	</div>
</HataFeedHomeCard>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { HataFeedTodo } from '@/utility/hatafeed-home-data.js';
import HataFeedHomeCard from '@/components/hatafeed/HataFeedHomeCard.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import { i18n } from '@/i18n.js';
const todoCopy = i18n.ts._hata._hatafeed._homeTodo;
const todoCopyX = i18n.tsx._hata._hatafeed._homeTodo;

/** たたんでいるときに見せる数（キャンバスの todoShow）。 */
const SHOW = 2;

const props = defineProps<{
	labelId: string;
	items: HataFeedTodo[];
	/** 1段に置く枚数（キャンバスの todoPer。PC は2、デッキの窓は1） */
	per: 1 | 2;
}>();

const emit = defineEmits<{ run: [item: HataFeedTodo] }>();

const listId = computed(() => `${props.labelId}-list`);
const open = ref(false);
const shown = computed(() => open.value ? props.items.length : Math.min(SHOW, props.items.length));
</script>

<style module>
.more {
	flex: none;
	height: 36px;
	padding: 0 10px 0 14px;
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

.chevron { flex: none; transition: transform 0.45s var(--hfl-ease); }

.chevron[data-open='true'] { transform: rotate(180deg); }

.empty {
	height: 76px;
	margin: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	border-radius: 16px;
	background: var(--hl-panel2);
	color: var(--hl-muted);
}

/* 入りきらない分は2件だけ見せ、「あと◯件」で高さが滑らかに伸びる（下のセクションは押しつぶさずに下へずれる）。隠した分は縮み終わってから見えなくする */
.list {
	display: grid;
	grid-template-columns: repeat(var(--hfl-todo-per), minmax(0, 1fr));
	grid-auto-rows: 76px;
	gap: 10px;
	overflow: hidden;
	max-height: calc(var(--hfl-todo-rows) * 76px + (var(--hfl-todo-rows) - 1) * 10px);
	transition: max-height 0.5s var(--hfl-ease);
}

.todo {
	min-width: 0;
	box-sizing: border-box;
	height: 76px;
	padding: 12px 12px 12px 14px;
	display: flex;
	align-items: center;
	gap: 12px;
	border: 1px solid var(--hl-accent);
	border-radius: 16px;
	background: var(--hl-accent-soft);
	visibility: visible;
	transition: visibility 0s 0s;
}

.todo[data-hidden='true'] { visibility: hidden; transition: visibility 0s 0.5s; }

.mark {
	flex: none;
	width: 44px;
	height: 44px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 14px;
	background: var(--hl-panel);
	color: var(--hl-accent);
}

.mark > img { width: 32px; height: 32px; object-fit: contain; }

.text {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.text > b { font-size: 14px; }

.text > span { font-size: 12px; color: var(--hl-sub); }

.action {
	flex: none;
	height: 38px;
	padding: 0 14px 0 11px;
	display: flex;
	align-items: center;
	gap: 5px;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent-fill, var(--hl-accent));
	color: var(--hl-on-accent);
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;
}

:is(.more, .action):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.list, .chevron, .todo) { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.list, .chevron, .todo { transition: none; }
}
</style>
