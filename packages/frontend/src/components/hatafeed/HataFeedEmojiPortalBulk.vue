<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの「◯件をまとめて編集」の入力（キャンバス HataFeedEmojiManage* の bulkFields）。触らない項目は「そのまま」。
-->
<template>
<div :class="$style.fields">
	<span class="hfp-thumbs"><span v-for="(emoji, index) in state.pickedEmojis.slice(0, MAX)" :key="emoji.id" class="hfp-popin" :style="{ '--hfp-d': `${index * 0.03}s` }"><img :src="emoji.publicUrl || emoji.originalUrl" :alt="`:${emoji.name}:`" loading="lazy"></span><span v-if="state.pickedEmojis.length > MAX" class="hfp-latin">+{{ state.pickedEmojis.length - MAX }}</span></span>
	<div class="hfp-field"><span>{{ bulkCopy.category }}</span><HataFeedEmojiCategorySelect keep :modelValue="state.bulk.category" :categories="state.categories" @update:modelValue="state.setBulk({ category: $event })"/></div>
	<div class="hfp-field"><span :id="`${uid}-tags`">{{ bulkCopy.tags }}</span><div role="group" :aria-labelledby="`${uid}-tags`" class="hfp-seg"><button v-for="item in TAG_MODES" :key="item.id" type="button" :aria-pressed="state.bulk.tagMode === item.id" @click="state.setBulk({ tagMode: item.id })">{{ item.label }}</button></div><input v-if="state.bulk.tagMode !== 'keep'" class="hfp-in hfl-drop" :value="state.bulk.tags" type="text" :aria-label="bulkCopy.tags" :placeholder="bulkCopy.separateSpaces" autocapitalize="off" @input="state.setBulk({ tags: ($event.target as HTMLInputElement).value })"></div>
	<label class="hfp-field">{{ bulkCopy.authorSourceTerms }}<input class="hfp-in" :value="state.bulk.license" type="text" maxlength="1024" :placeholder="bulkCopy.keep" @input="state.setBulk({ license: ($event.target as HTMLInputElement).value })"></label>
	<div class="hfp-field"><span :id="`${uid}-sens`">{{ bulkCopy.sensitive }}</span><div role="group" :aria-labelledby="`${uid}-sens`" class="hfp-seg"><button v-for="item in SWITCHES" :key="item.id" type="button" :aria-pressed="state.bulk.sensitive === item.id" @click="state.setBulk({ sensitive: item.id })">{{ item.label }}</button></div></div>
	<div class="hfp-field"><span :id="`${uid}-local`">{{ bulkCopy.useServerOnly }}</span><div role="group" :aria-labelledby="`${uid}-local`" class="hfp-seg"><button v-for="item in SWITCHES" :key="item.id" type="button" :aria-pressed="state.bulk.local === item.id" @click="state.setBulk({ local: item.id })">{{ item.label }}</button></div></div>
	<div class="hfp-field"><span :id="`${uid}-role`">{{ bulkCopy.rolesCanReact }}</span><div role="group" :aria-labelledby="`${uid}-role`" class="hfp-seg"><button v-for="item in ROLE_MODES" :key="item.id" type="button" :aria-pressed="state.bulk.roleMode === item.id" @click="state.setBulk({ roleMode: item.id })">{{ item.label }}</button></div><HataFeedEmojiRoleButton v-if="state.bulk.roleMode === 'pick'" class="hfl-drop" :class="$style.role" :roles="state.bulk.roles" @change="state.setBulk({ roles: $event })"/></div>
</div>
</template>

<script setup lang="ts">
import { useId } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedEmojiCategorySelect from '@/components/hatafeed/HataFeedEmojiCategorySelect.vue';
import HataFeedEmojiRoleButton from '@/components/hatafeed/HataFeedEmojiRoleButton.vue';
import { i18n } from '@/i18n.js';
const bulkCopy = i18n.ts._hata._hatafeed._portalBulk;

/** 並べる絵の数 */
const MAX = 12;
const TAG_MODES = [{ id: 'keep', label: bulkCopy.keep }, { id: 'add', label: bulkCopy.add }, { id: 'remove', label: bulkCopy.remove }, { id: 'set', label: bulkCopy.replace }] as const;
const SWITCHES = [{ id: 'keep', label: bulkCopy.keep }, { id: 'on', label: bulkCopy.on }, { id: 'off', label: bulkCopy.off }] as const;
const ROLE_MODES = [{ id: 'keep', label: bulkCopy.keep }, { id: 'all', label: bulkCopy.everyone }, { id: 'pick', label: bulkCopy.chooseRoles }] as const;

defineProps<{ state: HataFeedEmojiPortalState }>();

const uid = useId();
</script>

<style module>
.fields { min-width: 0; display: flex; flex-direction: column; gap: 13px; }

.role { align-self: flex-start; }
</style>
