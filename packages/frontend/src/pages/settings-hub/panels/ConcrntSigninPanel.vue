<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SigninConnection securityPath="/settings/account/security"/>
</template>

<script lang="ts" setup>
import { onBeforeUnmount } from 'vue';
import SigninConnection from '@/components/external-account/SigninConnection.vue';
import { askConcrntLink } from '@/settings/link-concrnt.js';

// 中で解除していれば、行を出さなくなる
onBeforeUnmount(askConcrntLink);
</script>
