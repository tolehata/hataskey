<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- プラグインの一覧とインストール。以前の画面と同じ部品で、インストールの警告とセーフモードの注意もそのまま出る -->
<template>
<div class="_gaps_m">
	<template v-if="installing">
		<MkButton :class="$style.back" @click="installing = false"><i class="ti ti-arrow-left" aria-hidden="true"></i> {{ i18n.ts.goBack }}</MkButton>
		<XInstall/>
	</template>
	<XPlugins v-else/>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { keepPanelTitle, providePanelRoutes } from './panel-router.js';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import XInstall from '@/pages/settings/plugin.install.vue';
import XPlugins from '@/pages/settings/plugin.vue';

const installing = ref(false);

// 一覧の「インストール」と、インストールのあとの一覧へ戻る移動を、このパネルの中で受ける
keepPanelTitle();
providePanelRoutes({
	'/settings/plugin/install': () => { installing.value = true; },
	'/settings/plugin': () => { installing.value = false; },
});
</script>

<style lang="scss" module>
.back {
	align-self: flex-start;
}
</style>
