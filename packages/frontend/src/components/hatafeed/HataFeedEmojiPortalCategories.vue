<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルのカテゴリの検索と一覧（利用者の指示）。PC の左の列と、スマホの「並べ方としぼり込み」で共通。
少ないときは検索欄を出さない。探しているあいだは、たたまずに当てはまるものを全部見せる（「すべて」はいつも先頭）。
-->
<template>
<div :class="$style.categories">
	<input v-if="searchable" v-model="query" class="hfp-in" :class="$style.search" :data-phone="phone || undefined" type="search" :aria-label="pCatCopy.findCategory" :placeholder="pCatCopy.findCategory" autocapitalize="none" spellcheck="false">
	<HataFeedEmojiPortalList :label="pCatCopy.categories" :items="items" :selected="state.filter.category" :full="word !== ''" :phone="phone" @select="state.setFilter({ category: $event })"/>
	<p v-if="word !== '' && items.length <= 1" role="status" :class="$style.none">{{ pCatCopy.nothingFound }}</p>
</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedEmojiPortalList from '@/components/hatafeed/HataFeedEmojiPortalList.vue';
import { PORTAL_LIST_SHOW } from '@/utility/hatafeed-emoji-portal.js';
import { i18n } from '@/i18n.js';
const pCatCopy = i18n.ts._hata._hatafeed._portalCategories;

const props = withDefaults(defineProps<{ state: HataFeedEmojiPortalState; phone?: boolean }>(), { phone: false });

const query = ref('');

// 全角・半角と大文字・小文字の違いは区別しない
const plain = (text: string): string => text.normalize('NFKC').toLowerCase().trim();
const searchable = computed(() => props.state.categoryRows.length > PORTAL_LIST_SHOW + 1);
const word = computed(() => searchable.value ? plain(query.value) : '');
const items = computed(() => props.state.categoryRows.filter(item => item.id === '*' || word.value === '' || plain(item.label).includes(word.value)).map(item => ({ ...item, icon: item.id === '*' ? 'grid' as const : 'folder' as const })));
</script>

<style module>
.categories { display: flex; flex-direction: column; gap: 8px; font-weight: 400; }

.search { width: auto; height: 38px; margin: 0 4px; font-size: 13px; }

.search[data-phone='true'] { height: 46px; margin: 0; font-size: 15px; }

.none { margin: 0; padding: 4px 10px; font-size: 12.5px; color: var(--hl-muted); }
</style>
