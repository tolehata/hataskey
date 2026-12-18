<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 外部サイトを開く前の確認を省略するドメイン。1 行に 1 つ書く。以前の画面（pages/settings/preferences.vue）の一部で、それだけを読み込めないので写した -->
<template>
<div class="_gaps_m">
	<MkTextarea v-model="text" data-trusted-domains>
		<template #label>{{ i18n.ts._externalNavigationWarning.trustedDomainList }}</template>
		<template #caption>
			<i class="ti ti-alert-triangle" :class="$style.warn" aria-hidden="true"></i>
			{{ i18n.ts._externalNavigationWarning.trustedDomainListDescription }}<br>{{ i18n.ts._externalNavigationWarning.trustedDomainListDescription2 }}
		</template>
	</MkTextarea>
	<div class="_buttons">
		<MkButton primary rounded :disabled="!changed || busy" data-save @click="save"><i class="ti ti-device-floppy"></i> {{ i18n.ts.save }}</MkButton>
		<MkButton danger rounded :disabled="saved.length === 0 || busy" data-remove @click="remove"><i class="ti ti-trash"></i> {{ i18n.ts._externalNavigationWarning.deleteTrustedDomainList }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, ref } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import { i18n } from '@/i18n.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { isSame } from '@/settings/same.js';

const changer = inject(settingChangerKey)!;
const def = settingDefs.get('trusted')!;
const saved = computed<string[]>(() => changer.valueOf(def));
const text = ref(saved.value.join('\n'));
const busy = ref(false);

/** 保存するときと同じ、1 行ずつ前後の空白を除き、空の行を除いた一覧 */
function domainsOf(value: string): string[] {
	return value.trim().split('\n').map(line => line.trim()).filter(line => line !== '');
}

const changed = computed(() => domainsOf(text.value).join('\n') !== saved.value.join('\n'));

async function change(domains: string[]): Promise<void> {
	busy.value = true;
	try {
		await changer.change(def, domains);
		// 保存できたら、保存した形で見せて、どう保存されたかが分かるようにする
		if (isSame(saved.value, domains)) text.value = domains.join('\n');
	} finally {
		busy.value = false;
	}
}

const save = () => change(domainsOf(text.value));
const remove = () => change([]);
</script>

<style lang="scss" module>
.warn {
	color: var(--MI_THEME-warn);
}
</style>
