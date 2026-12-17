<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 検索のボタン。板が開いている間は、このボタンが × になる -->
<template>
<button
	type="button"
	class="_button"
	:class="$style.root"
	:aria-label="i18n.ts._hata._settingsHub._search.title"
	:title="expanded ? i18n.ts.close : i18n.ts._hata._settingsHub._search.title"
	:aria-haspopup="expanded == null ? undefined : 'dialog'"
	:aria-expanded="expanded"
	data-hub-search
>
	<i :class="expanded ? 'ti ti-x' : 'ti ti-search'" aria-hidden="true"></i>
</button>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';

withDefaults(defineProps<{
	/** 板が開いているか。ホームでは板を開かず、本文の欄へ移るだけなので、渡さない */
	expanded?: boolean;
}>(), { expanded: undefined });
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	@include hub.round-button;

	// 板の後ろの膜より上に出す
	position: relative;
	z-index: 12;
}
</style>
