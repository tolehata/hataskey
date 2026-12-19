<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
HataFeed のプロジェクトの操作（書き出し・編集・追加・停止・削除）。HataFeed の設定の画面の部品（HataFeedProjectSettings）をそのまま描く。
対象のプロジェクトは保存する設定ではなく、下の操作の対象を選ぶもの。色は、HataFeed の設定の画面を埋め込んだときと同じ入れ物で決まる
-->
<template>
<div class="hatady-scope hatafeed-scope" data-hatady-theme="hataskey" :class="$style.root">
	<HataFeedProjectSettings/>
</div>
</template>

<script lang="ts" setup>
import HataFeedProjectSettings from '@/components/HataFeedProjectSettings.vue';
import '@/components/hatafeed-ui.css';
</script>

<style lang="scss" module>
.root {
	background: transparent;
}
</style>
