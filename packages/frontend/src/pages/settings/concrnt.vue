<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<SearchMarker path="/settings/concrnt" :label="i18n.ts._hata._concrnt._settings.title" :keywords="['concrnt', 'concurrent', 'コンカレント', '外部連携']" icon="concrnt-icon">
	<ConcrntSettings/>
</SearchMarker>
</template>

<script setup lang="ts">
import ConcrntSettings from '@/components/concrnt/ConcrntSettings.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';

definePage(() => ({ title: i18n.ts._hata._concrnt._settings.title, icon: 'concrnt-icon' }));
</script>
