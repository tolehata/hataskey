<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<section :data-motion-enabled="motionEnabled ? 'true' : 'false'" data-settings-surface="hatafeed" :aria-label="surfaceCopy.hatafeedSettings">
	<HataFeedDisplaySettings embedded/>
</section>
</template>
<script setup lang="ts">
import HataFeedDisplaySettings from '@/components/HataFeedDisplaySettings.vue';
import { i18n } from '@/i18n.js';
const surfaceCopy = i18n.ts._hata._hatafeed._settingsSurface;
withDefaults(defineProps<{ motionEnabled?: boolean }>(), { motionEnabled: true });
</script>
