<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの左の列の一覧（カテゴリ・サーバー）。
数が多いと左が埋まるので、初めは上の数件だけにして「↓ あと◯件」で開く（利用者の指示）。
選んでいるものが隠れるときは、たたんだままでも見せる。探しているあいだ（full）は全部見せる。
-->
<template>
<div class="hfp-list" role="group" :aria-label="label">
	<button v-for="item in head" :key="item.id" type="button" class="hfl-press hfp-item" :data-phone="phone || undefined" :aria-pressed="selected === item.id" :title="item.label" @click="emit('select', item.id)"><HataFeedIcon :name="item.icon" :size="17" :stroke="1.9"/><span class="hfp-grow hfl-ell">{{ item.label }}</span><span v-if="item.count != null" class="hfp-latin">{{ item.count }}</span></button>
	<template v-if="rest.length">
		<div :id="uid" :class="$style.fold" :data-open="open" :inert="!open">
			<div :class="$style.foldInner"><button v-for="item in rest" :key="item.id" type="button" class="hfl-press hfp-item" :data-phone="phone || undefined" :aria-pressed="selected === item.id" :title="item.label" @click="emit('select', item.id)"><HataFeedIcon :name="item.icon" :size="17" :stroke="1.9"/><span class="hfp-grow hfl-ell">{{ item.label }}</span><span v-if="item.count != null" class="hfp-latin">{{ item.count }}</span></button></div>
		</div>
		<button type="button" class="hfl-press" :class="$style.more" :data-phone="phone || undefined" :aria-expanded="open" :aria-controls="uid" :aria-label="open ? pListCopyX.collapseLabel({ label }) : pListCopyX.expandLabel({ label, restCount: rest.length })" @click="open = !open"><HataFeedIcon :class="$style.arrow" :data-open="open" name="down" :size="16" :stroke="2.2"/>{{ open ? pListCopy.collapse : pListCopyX.more({ restCount: rest.length }) }}</button>
	</template>
</div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { PORTAL_LIST_SHOW } from '@/utility/hatafeed-emoji-portal.js';
import { i18n } from '@/i18n.js';
const pListCopy = i18n.ts._hata._hatafeed._portalList;
const pListCopyX = i18n.tsx._hata._hatafeed._portalList;

export type PortalListItem = { id: string; label: string; icon: HataFeedIconName; count?: number };

const props = withDefaults(defineProps<{
	items: readonly PortalListItem[];
	selected: string;
	label: string;
	/** たたまずに全部見せる */
	full?: boolean;
	phone?: boolean;
}>(), { full: false, phone: false });
const emit = defineEmits<{ select: [id: string] }>();

const uid = useId();
const open = ref(false);

// 1件だけのためにたたまない
const folds = computed(() => !props.full && props.items.length > PORTAL_LIST_SHOW + 1);
const rest = computed(() => folds.value ? props.items.slice(PORTAL_LIST_SHOW).filter(item => open.value || item.id !== props.selected) : []);
const head = computed(() => {
	if (!folds.value) return props.items;
	const hidden = open.value ? undefined : props.items.slice(PORTAL_LIST_SHOW).find(item => item.id === props.selected);
	return [...props.items.slice(0, PORTAL_LIST_SHOW), ...(hidden ? [hidden] : [])];
});
</script>

<style module>
.fold { display: grid; grid-template-rows: 0fr; margin-top: -2px; visibility: hidden; transition: grid-template-rows 0.5s var(--hfl-ease), visibility 0s linear 0.5s; }

.fold[data-open='true'] { grid-template-rows: 1fr; margin-top: 0; visibility: visible; transition: grid-template-rows 0.5s var(--hfl-ease), visibility 0s; }

.foldInner { min-height: 0; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }

.foldInner > button { flex: none; }

.more { box-sizing: border-box; width: 100%; min-height: 36px; padding: 4px 10px; display: flex; align-items: center; gap: 9px; border: 0; border-radius: 13px; background: transparent; color: var(--hl-muted); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; }

/* 開いて長いときも、すぐ折りたためるように下に貼り付ける（左の列の下の余白 14px の分も覆う） */
.more[aria-expanded='true'] { position: sticky; bottom: -14px; padding-bottom: 12px; min-height: 48px; border-top: 1px solid var(--hl-line); border-radius: 0; background: var(--hl-panel); }

/* スマホの面は下まで送れるので、貼り付けない */
.more[data-phone='true'] { position: static; min-height: 46px; padding: 4px 10px; border-top: 0; font-size: 14px; }

.more:hover { background: var(--hl-panel2); color: var(--hl-text); }

.more:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

.arrow { flex: none; transition: transform 0.45s var(--hfl-ease); }

.arrow[data-open='true'] { transform: rotate(180deg); }

:global([data-motion='false']) :is(.fold, .arrow) { transition: none; }

@media (prefers-reduced-motion: reduce) {
	.fold, .arrow { transition: none; }
}
</style>
