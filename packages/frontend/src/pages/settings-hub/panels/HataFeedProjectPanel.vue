<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
HataFeed のプロジェクトの操作（書き出し・編集・追加・停止・削除）。HataFeed の設定の画面の部品（HataFeedProjectSettings）をそのまま描く。
対象のプロジェクトは保存する設定ではなく、下の操作の対象を選ぶもの。色は hatady-ui.css の look で、設定画面のテーマの色（--hl-*）から作る。hataskey は hatafeed-ui.css の --MI_THEME-* と互いに参照し合い、色が空になる。
見出しは板の名前が受け持つので、部品の見出しと上の仕切りは出さない（headless）
-->
<template>
<div class="hatady-scope hatafeed-scope" data-hatady-theme="look" :class="$style.root">
	<HataFeedProjectSettings headless/>
</div>
</template>

<script lang="ts" setup>
import HataFeedProjectSettings from '@/components/HataFeedProjectSettings.vue';
import '@/components/hatady-fonts.scss';
import '@/components/hatady-ui.css';
import '@/components/hatafeed-ui.css';
</script>

<style lang="scss" module>
.root {
	background: transparent;
}
</style>
