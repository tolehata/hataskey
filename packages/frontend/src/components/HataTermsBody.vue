<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<ul v-if="body == null"><li v-for="term in defaultTerms(kind)" :key="term">{{ term }}</li></ul>
<p v-else :class="$style.body">{{ body }}</p>
</template>

<script lang="ts" setup>
import type { HataTermsKind } from '@/utility/hata-terms.js';
import { defaultTerms } from '@/utility/hata-terms.js';

defineProps<{
	kind: HataTermsKind;
	/** null なら初期の文章 */
	body: string | null;
}>();
</script>

<style lang="scss" module>
.body { white-space: pre-wrap; overflow-wrap: anywhere; line-break: strict; }
</style>
