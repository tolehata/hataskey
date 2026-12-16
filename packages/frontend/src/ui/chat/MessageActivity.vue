<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="rows.length" aria-live="polite">
	<TransitionGroup :name="motion ? 'fade' : undefined" :css="motion">
		<ActivityLine v-for="row in rows" :key="row.id" :row="row" :animate="motion" :offline="session.offline.value"/>
	</TransitionGroup>
</div>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import { chatSessionKey } from './keys.js';
import { useChatWelcome } from './activity.js';
import { motion } from './workspace.js';
import ActivityLine from './ActivityLine.vue';

const props = defineProps<{ scope: string; loading?: boolean }>();
const session = inject(chatSessionKey)!;
useChatWelcome(session.log, () => props.loading ? undefined : props.scope);
const rows = computed(() => session.log.entries.filter(t => t.scope === props.scope));
</script>
