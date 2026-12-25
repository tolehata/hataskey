<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の設定「保存」。プロファイルの上限、保存先、管理者のロール設定 -->
<template>
<section class="hst-section"><h3>{{ copy.profile }}</h3><div class="hst-box"><div class="hst-field" data-stack="true">
	<div class="hst-usage"><span>{{ copy.accountSaveLimit }}</span><b>{{ count }}</b><span>/ {{ studio.profileLimit.value }}</span></div>
	<div class="hst-bar"><i :style="{ width: `${Math.min(100, count / studio.profileLimit.value * 100)}%` }"></i></div>
	<small>{{ copy.profileLimitPerDevice }}</small>
</div></div></section>
<section class="hst-section"><h3>{{ copy.saveDestination }}</h3><div class="hst-box"><div class="hst-field" data-stack="true">
	<p>{{ copy.savedOnlyOnDevice }}</p>
	<button type="button" class="_button hst-small" data-wide="true" @click="emit('transfer')"><i class="ti ti-arrows-exchange"></i>{{ copy.exportImportSettings }}</button>
</div></div></section>
<section v-if="$i?.isAdmin || $i?.isModerator" class="hst-section"><h3>{{ copy.forAdmins }}</h3><div class="hst-box">
	<div class="hst-field"><span>{{ copy.roleSettings }}<small>{{ copy.limitConfigurableInRoles }}</small></span><button type="button" class="_button hst-small" @click="emit('roles')"><i class="ti ti-users-group"></i>{{ copy.open }}</button></div>
</div></section>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useStudio } from './studio.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

const emit = defineEmits<{ transfer: []; roles: [] }>();
const copy = i18n.ts._hata._hataSideStudio._main;
const studio = useStudio();
const count = computed(() => studio.draft.value.profiles.length);
</script>
