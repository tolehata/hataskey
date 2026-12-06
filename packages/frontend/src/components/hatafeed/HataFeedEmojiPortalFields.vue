<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの1件の入力（キャンバス HataFeedEmojiManage* の oneFields / remoteFields）。
名前・カテゴリ・タグ・作者/出典/利用条件・センシティブ・このサーバーのみ・ロール。
-->
<template>
<div :class="$style.fields">
	<label class="hfp-field">{{ pFieldsCopy.name }}<span class="hfp-name" :data-bad="nameError !== ''"><span aria-hidden="true">:</span><input :value="values.name" type="text" maxlength="128" autocapitalize="off" autocomplete="off" spellcheck="false" :aria-invalid="nameError !== ''" @input="emit('patch', { name: ($event.target as HTMLInputElement).value.trim() })"><span aria-hidden="true">:</span></span></label>
	<span v-if="nameError" role="alert" class="hfp-error"><HataFeedIcon name="alertCircle" :size="14" :stroke="2.2"/><span class="hfp-grow">{{ nameError }}</span><button v-if="fixName" type="button" class="hfl-press hfp-chip" data-tone="line" @click="emit('patch', { name: fixName })">{{ pFieldsCopyX.renameTo({ fixName }) }}</button></span>
	<div class="hfp-field"><span>{{ pFieldsCopy.category }}</span><HataFeedEmojiCategorySelect :modelValue="values.category" :categories="categories" @update:modelValue="emit('patch', { category: $event })"/></div>
	<label class="hfp-field">{{ pFieldsCopy.tags }}<input class="hfp-in" :value="values.tags" type="text" :placeholder="pFieldsCopy.separateSpaces" autocapitalize="off" @input="emit('patch', { tags: ($event.target as HTMLInputElement).value })"></label>
	<label class="hfp-field">{{ pFieldsCopy.authorSourceTerms }}<textarea class="hfp-in" rows="2" maxlength="1024" :value="values.license" :data-bad="values.license.trim() === ''" :placeholder="remote ? pFieldsCopy.remotePlaceholder : ''" @input="emit('patch', { license: ($event.target as HTMLTextAreaElement).value })"></textarea></label>
	<div class="hfp-rows">
		<div><HataFeedIcon name="eyeOff" :size="17" :stroke="1.9"/><span class="hfp-grow">{{ pFieldsCopy.sensitive }}</span><HataFeedEmojiToggle :on="values.isSensitive" :label="pFieldsCopy.sensitive" :phone="phone" @toggle="emit('patch', { isSensitive: !values.isSensitive })"/></div>
		<div><HataFeedIcon name="homeSmall" :size="17" :stroke="1.9"/><span class="hfp-grow">{{ pFieldsCopy.useServerOnly }}</span><HataFeedEmojiToggle :on="values.localOnly" :label="pFieldsCopy.useServerOnly" :phone="phone" @toggle="emit('patch', { localOnly: !values.localOnly })"/></div>
		<div><HataFeedIcon name="lock" :size="17" :stroke="1.9"/><span class="hfp-grow">{{ pFieldsCopy.rolesCanReact }}</span><HataFeedEmojiRoleButton :class="$style.role" :roles="values.roles" @change="emit('patch', { roles: $event })"/></div>
	</div>
</div>
</template>

<script setup lang="ts">
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { PortalValues } from '@/utility/hatafeed-emoji-portal.js';
import HataFeedEmojiCategorySelect from '@/components/hatafeed/HataFeedEmojiCategorySelect.vue';
import HataFeedEmojiRoleButton from '@/components/hatafeed/HataFeedEmojiRoleButton.vue';
import HataFeedEmojiToggle from '@/components/hatafeed/HataFeedEmojiToggle.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const pFieldsCopy = i18n.ts._hata._hatafeed._portalFields;
const pFieldsCopyX = i18n.tsx._hata._hatafeed._portalFields;

withDefaults(defineProps<{
	values: PortalValues;
	categories: readonly string[];
	nameError: string;
	/** 同じ名前があるときの、名前の候補 */
	fixName?: string;
	remote?: boolean;
	phone?: boolean;
}>(), { fixName: '', remote: false, phone: false });
const emit = defineEmits<{ patch: [values: Partial<PortalValues>] }>();
</script>

<style module>
.fields { min-width: 0; display: flex; flex-direction: column; gap: 13px; }

.role { max-width: 46%; }
</style>
