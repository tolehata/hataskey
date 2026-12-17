<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/migration.vue）は 2 つの移行が折りたたみの中で 1 つになっているので、こちらの半分を写した。相手のアカウントの確認が要るので、反映の帯にはためない -->
<template>
<div class="_gaps_m">
	<MkInfo :class="$style.lines">{{ i18n.ts._accountMigration.moveFromDescription }}</MkInfo>
	<MkLoading v-if="loading"/>
	<!-- 今の一覧が分からないまま保存すると、登録してあった分が消える -->
	<MkError v-else-if="failed" @retry="load"/>
	<template v-else>
		<MkInput v-for="(_, i) in aliases" :key="i" v-model="aliases[i]">
			<template #prefix><i class="ti ti-plane-arrival"></i></template>
			<template #label>{{ i18n.tsx._accountMigration.moveFromLabel({ n: i + 1 }) }}</template>
		</MkInput>
		<div class="_buttons">
			<MkButton rounded :disabled="aliases.length >= MAX_ALIASES" @click="aliases.push('')"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>
			<MkButton primary rounded :disabled="saving" @click="save"><i class="ti ti-check"></i> {{ i18n.ts.save }}</MkButton>
		</div>
	</template>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import * as Misskey from 'cherrypick-js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { alertApiError } from '@/settings/alert-api-error.js';
import { updateAccount } from '@/settings/server-stores.js';
import { misskeyApi } from '@/utility/misskey-api.js';

/** サーバーの上限 */
const MAX_ALIASES = 10;

const $i = ensureSignin();
const aliases = ref<string[]>([]);
const loading = ref(true);
const failed = ref(false);
const saving = ref(false);

async function load(): Promise<void> {
	loading.value = true;
	failed.value = false;
	try {
		const users = $i.alsoKnownAs?.length ? await misskeyApi('users/show', { userIds: $i.alsoKnownAs }) : [];
		aliases.value = users.length > 0 ? users.map(user => `@${Misskey.acct.toString(user)}`) : [''];
	} catch (err) {
		console.error(err);
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

async function save(): Promise<void> {
	if (saving.value) return;
	saving.value = true;
	try {
		const alsoKnownAs = aliases.value.map(alias => alias.trim()).filter(alias => alias !== '');
		const sent = updateAccount({ alsoKnownAs });
		os.promiseDialog(sent, null, err => alertApiError(err));
		await sent;
	} catch {
		return;
	} finally {
		saving.value = false;
	}
	await load();
}

void load();
</script>

<style lang="scss" module>
// 訳の改行（箇条書き）をそのまま見せる
.lines {
	white-space: pre-line;
}
</style>
