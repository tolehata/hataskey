<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): リアクションに使えるロールを選ぶ札。選んでいなければ全員。
ロールの一覧を読めるのは管理者・モデレーターだけなので、それ以外の人には今の値だけを見せる。
-->
<template>
<button type="button" class="hfl-press hfp-chip" :data-tone="roles.length ? 'line' : undefined" :aria-label="roleCopyX.rolesLabel({ label })" :title="iAmModerator ? label : roleCopyX.moderatorOnly({ label })" :disabled="disabled || !iAmModerator" @click="choose"><span class="hfl-ell">{{ label }}</span><HataFeedIcon name="chevronRight" :size="12" :stroke="2.2"/></button>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { PortalRole } from '@/utility/hatafeed-emoji-portal.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
const roleCopy = i18n.ts._hata._hatafeed._roleButton;
const roleCopyX = i18n.tsx._hata._hatafeed._roleButton;

const props = withDefaults(defineProps<{ roles: readonly PortalRole[]; disabled?: boolean }>(), { disabled: false });
const emit = defineEmits<{ change: [roles: PortalRole[]] }>();

const label = computed(() => props.roles.length === 0 ? roleCopy.everyone : props.roles.map(role => role.name).join('、'));

async function choose(): Promise<void> {
	const os = await import('@/os.js');
	const result = await os.selectRole({
		initialRoleIds: props.roles.map(role => role.id),
		title: i18n.ts.rolesThatCanBeUsedThisEmojiAsReaction,
		infoMessage: i18n.ts.rolesThatCanBeUsedThisEmojiAsReactionEmptyDescription,
		publicOnly: true,
	});
	if (!result.canceled) emit('change', result.result.map(role => ({ id: role.id, name: role.name })));
}
</script>
