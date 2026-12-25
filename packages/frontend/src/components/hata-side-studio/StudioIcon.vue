<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の一覧と設定に出す、項目の絵。アプリの項目はアプリの印にする -->
<template>
<HataAppNavIcon v-if="app" class="hst-appicon" :app="app" :size="size" :monochrome="studio.dark.value"/>
<i v-else :class="icon"></i>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import HataAppNavIcon from '@/components/HataAppNavIcon.vue';
import { hataAppForMenuIcon } from '@/utility/hata-app-brand.js';
import { useStudio } from './studio.js';

const props = withDefaults(defineProps<{ icon: string; menuId?: string; size?: number }>(), { menuId: '', size: 20 });
const studio = useStudio();
const app = computed(() => props.menuId ? hataAppForMenuIcon(props.menuId, props.icon) : null);
</script>
