<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- カスタム CSS。以前の画面と同じ部品で、注意とセーフモードの案内を出し、保存したら再読み込みを聞く -->
<template>
<XCustomCss/>
</template>

<script lang="ts" setup>
import { keepPanelTitle } from './panel-router.js';
import XCustomCss from '@/pages/settings/custom-css.vue';

keepPanelTitle();
</script>
