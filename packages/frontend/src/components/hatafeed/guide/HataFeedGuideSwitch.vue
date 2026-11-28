<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のスイッチ。
-->
<template>
<span class="hfg-tg"><small>{{ label }}</small><i></i></span>
</template>

<script setup lang="ts">
defineProps<{ label: string }>();
</script>
