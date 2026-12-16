<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="concrnt-chip"><i class="concrnt-logo" aria-hidden="true"></i>{{ i18n.ts._hata._concrnt._signin.confirmedChip }}</div>
</template>

<script lang="ts" setup>
// 旗鯖fork: 二要素認証の画面に添える「コンカレントで確認済み」。
import { i18n } from '@/i18n.js';
import './concrnt-icon.css';
import './concrnt-signin.css';
</script>
