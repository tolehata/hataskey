<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_pageScrollable">
	<div class="_spacer" :class="$style.root">
		<h2>{{ i18n.ts._hata._uiC.editStudio }}</h2>
		<LayoutEditor/>
	</div>
</div>
</template>

<script lang="ts" setup>
// UI C の左メニューは、プロファイルやグループを持つほかの UI の配置とは別にサーバーへ保存する。
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import LayoutEditor from '@/ui/chat/LayoutEditor.vue';

definePage(() => ({
	title: 'HataSideStudio',
	icon: 'ti ti-layout-sidebar-left-expand',
}));
</script>

<style lang="scss" module>
.root {
	--MI_SPACER-w: 760px;
	--MI_SPACER-min: 16px;
	--MI_SPACER-max: 32px;
	> h2 { margin: 0 0 20px; font-size: 1.15em; }
}
</style>
