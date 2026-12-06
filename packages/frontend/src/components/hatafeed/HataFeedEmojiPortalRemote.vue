<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの、リモートの1件（キャンバス HataFeedEmojiManage* の remoteFields）。
元のサーバーと出典を見せて、このサーバーでの名前や出典を書く。同じ名前があるときは候補を出す。出典が空なら追加できない。
-->
<template>
<div :class="$style.remote">
	<div class="hfp-rows">
		<div><HataFeedIcon name="globe" :size="17" :stroke="1.9"/><span class="hfp-grow hfl-ell">{{ emoji.host }}</span><a :href="`https://${emoji.host}`" target="_blank" rel="noopener noreferrer" :class="$style.link">{{ remoteCopy.openServer }}<HataFeedIcon name="external" :size="14" :stroke="2"/></a></div>
		<div><HataFeedIcon name="license" :size="17" :stroke="1.9"/><span class="hfp-grow" :class="$style.license">{{ emoji.license?.trim() || remoteCopy.notStated }}</span><span v-if="!emoji.license?.trim()" class="hfp-chip" data-tone="bad">{{ remoteCopy.needsChecking }}</span></div>
	</div>
	<HataFeedEmojiPortalFields remote :values="state.remoteValues(emoji)" :categories="state.categories" :nameError="nameError" :fixName="nameError && same ? state.remoteNameFix(emoji) : ''" :phone="phone" @patch="state.patchRemote(emoji, $event)"/>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { PortalRemoteEmoji } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedEmojiPortalFields from '@/components/hatafeed/HataFeedEmojiPortalFields.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const remoteCopy = i18n.ts._hata._hatafeed._portalRemote;

const props = withDefaults(defineProps<{ state: HataFeedEmojiPortalState; emoji: PortalRemoteEmoji; phone?: boolean }>(), { phone: false });

const nameError = computed(() => props.state.remoteNameError(props.emoji));
const same = computed(() => props.state.localNames.has(props.state.remoteValues(props.emoji).name));
</script>

<style module>
.remote { min-width: 0; display: flex; flex-direction: column; gap: 13px; }

.link { display: flex; align-items: center; gap: 4px; color: var(--hl-accent); font-weight: 700; text-decoration: none; white-space: nowrap; }

.license { overflow-wrap: anywhere; }
</style>
