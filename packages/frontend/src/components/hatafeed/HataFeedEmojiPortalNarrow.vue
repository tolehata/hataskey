<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの、形式と更新日のしぼり込み（キャンバス HataFeedEmojiManage* の m-two）。
-->
<template>
<div class="hfp-two">
	<label class="hfp-field">{{ narrowCopy.format }}<span class="hfp-select" :class="$style.small"><select :value="state.filter.type" @change="state.setFilter({ type: valueOf($event) })"><option value="*">{{ narrowCopy.all }}</option><option v-for="item in state.types" :key="item" :value="item">{{ item }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></span></label>
	<label class="hfp-field">{{ narrowCopy.updated }}<span class="hfp-select" :class="$style.small"><select :value="state.filter.when" @change="state.setFilter({ when: valueOf($event) as PortalWhen })"><option v-for="item in PORTAL_WHENS" :key="item.id" :value="item.id">{{ item.label }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></span></label>
</div>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { PortalWhen } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { PORTAL_WHENS } from '@/utility/hatafeed-emoji-portal.js';
import { i18n } from '@/i18n.js';
const narrowCopy = i18n.ts._hata._hatafeed._portalNarrow;

defineProps<{ state: HataFeedEmojiPortalState }>();

function valueOf(event: Event): string { return (event.target as HTMLSelectElement).value; }
</script>

<style module>
.small > select { height: 38px; padding: 0 26px 0 10px; font-size: 12.5px; }

.small > svg { right: 9px; }
</style>
