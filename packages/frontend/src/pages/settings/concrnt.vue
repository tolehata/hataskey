<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<SearchMarker path="/settings/concrnt" :label="i18n.ts._hata._concrnt._settings.title" :keywords="['concrnt', 'concurrent', 'コンカレント', '外部連携']" icon="concrnt-icon">
	<!-- 旗鯖fork: 設定が 1 つのカードになった。このページは次の段階で外部アカウント連携のページにまとめるまでの間、アカウントのタブだけを出す。 -->
	<ConcrntSettings section="account"/>
</SearchMarker>
</template>

<script setup lang="ts">
import ConcrntSettings from '@/components/concrnt/ConcrntSettings.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';

definePage(() => ({ title: i18n.ts._hata._concrnt._settings.title, icon: 'concrnt-icon' }));
</script>
