<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 自分の申請の「…」のメニュー（キャンバス HataFeedEmojiPC の actionsFor）。状態ごとにできることだけを出す。
-->
<template>
<div role="menu" :aria-label="oMenuCopy.actions" class="hfl-drop" :class="$style.menu" data-own-emoji-menu="">
	<button v-for="action in actions" :key="action.id" type="button" role="menuitem" class="hfl-press hfl-row" :class="$style.item" :data-danger="action.danger || undefined" @click="emit('pick', action.id)"><HataFeedIcon :name="action.icon" :size="17" :stroke="1.9"/>{{ action.label }}</button>
	<span v-if="!actions.length" :class="$style.none">{{ oMenuCopy.noActionsAvailable }}</span>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { OwnEmojiAction } from '@/utility/hatafeed-own-emoji.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { ownEmojiActions } from '@/utility/hatafeed-own-emoji.js';
import { i18n } from '@/i18n.js';
const oMenuCopy = i18n.ts._hata._hatafeed._ownEmojiMenu;

const props = defineProps<{ request: HataFeedEmojiRequest }>();
const emit = defineEmits<{ pick: [action: OwnEmojiAction['id']] }>();

const actions = computed(() => ownEmojiActions(props.request));
</script>

<style module>
.menu { position: absolute; top: 44px; right: 6px; z-index: 10; box-sizing: border-box; width: 210px; padding: 6px; display: flex; flex-direction: column; gap: 2px; border: 1px solid var(--hl-line2); border-radius: 16px; background: var(--hl-panel); box-shadow: 0 18px 40px rgb(0 0 0 / 30%); }

.item { height: 42px; padding: 0 10px; display: flex; align-items: center; gap: 10px; border: 0; border-radius: 12px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }

.item[data-danger='true'] { color: var(--hl-accent); }

.item:hover { background: var(--hl-panel2); }

.item:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

.none { padding: 10px; font-size: 12px; color: var(--hl-muted); }
</style>
