<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の入力欄。
-->
<template>
<span class="hfg-f" :class="{ tall }"><small>{{ label }}</small><span><slot>{{ value }}</slot></span></span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ label: string; value?: string; tall?: boolean }>(), { value: '', tall: false });
</script>
