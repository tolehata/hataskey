<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8c): Hatady の PC のナビのカプセルの2段目の入れ物（キャンバス HatadyPC の hd-row2）。
タイムライン・コレクション・管理で開く。開くときは下へ伸びる（grid-template-rows .46s）。
タブをまたいで置いておき、open で開け閉めする（開く動きのため）。中身（hatady-look-nav.module.css の .ctx）はタブごとの部品が持つ。
-->
<template>
<div :class="$style.row2" :data-open="open">
	<div :class="$style.clip"><slot/></div>
</div>
</template>

<script setup lang="ts">
defineProps<{ open: boolean }>();
</script>

<style module>
.row2 { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .46s cubic-bezier(.3, .7, .2, 1); }
.row2[data-open='true'] { grid-template-rows: 1fr; }
.clip { min-height: 0; overflow: hidden; }
:global([data-motion='false']) .row2 { transition: none; }
@media (prefers-reduced-motion: reduce) { .row2 { transition: none !important; } }
</style>
