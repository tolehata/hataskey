<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask の設定を Hatask（旧 HataGoes）の設定画面の中へそのまま並べるための枠。
  窓（MkModalWindow / SettingsEmbeddedWindow）と同じ受け口（props・close()・closed）だけを持ち、何も描かない。
-->
<template>
<div :class="$style.frame"><slot/></div>
</template>

<script lang="ts" setup>
// 窓に渡す props をここで受け止め、div の属性として漏れないようにする（中身は使わない）。
defineProps<{ width?: number; height?: number; withOkButton?: boolean; panelClass?: string; panelTheme?: string; panelMode?: string }>();
defineEmits<{ (ev: 'close'): void; (ev: 'esc'): void; (ev: 'closed'): void }>();
defineExpose({ close: () => {} });
</script>

<style lang="scss" module>
.frame { min-width: 0; }
</style>
