<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面では pages/settings/other.vue の一部で、それだけを読み込めないので、表示を写した -->
<template>
<div class="_gaps_m">
	<MkKeyValue>
		<template #key>ID</template>
		<template #value><span class="_monospace">{{ $i.id }}</span></template>
	</MkKeyValue>
	<MkKeyValue>
		<template #key>{{ i18n.ts.registeredDate }}</template>
		<template #value><MkTime :time="$i.createdAt" mode="detail"/></template>
	</MkKeyValue>
	<FormSection>
		<template #label>{{ i18n.ts.rolesAssignedToMe }}</template>
		<div class="_gaps_s">
			<MkRolePreview v-for="role in $i.roles" :key="role.id" :role="role" :forModeration="false"/>
			<span v-if="$i.roles.length === 0">{{ i18n.ts.none }}</span>
		</div>
	</FormSection>
	<MkFolder>
		<template #icon><i class="ti ti-badges"></i></template>
		<template #label>{{ i18n.ts._role.policies }}</template>
		<div class="_gaps_s">
			<div v-for="(value, policy) in $i.policies" :key="policy" :class="$style.policy">{{ policy }} ... {{ value }}</div>
		</div>
	</MkFolder>
</div>
</template>

<script lang="ts" setup>
import FormSection from '@/components/form/section.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkKeyValue from '@/components/MkKeyValue.vue';
import MkRolePreview from '@/components/MkRolePreview.vue';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';

const $i = ensureSignin();
</script>

<style lang="scss" module>
.policy {
	overflow-wrap: anywhere;
}
</style>
