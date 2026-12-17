<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面と同じ部品。見出しの字はパネルの見出しと重なるので、読み上げだけに残す -->
<template>
<MkNoteCharmSettings><template #label><span :class="$style.label">{{ i18n.ts._hata._settingsHub._account._items.noteCharm }}</span></template></MkNoteCharmSettings>
</template>

<script lang="ts" setup>
import MkNoteCharmSettings from '@/components/MkNoteCharmSettings.vue';
import { i18n } from '@/i18n.js';
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.label {
	@include hub.unseen;
}
</style>
