<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/migration.vue）の、新しいアカウントへ移る側を写した -->
<template>
<div class="_gaps_m">
	<MkInfo :class="$style.lines">{{ i18n.ts._accountMigration.moveAccountDescription }}</MkInfo>
	<template v-if="!$i.movedTo">
		<MkInfo :class="$style.lines">{{ i18n.ts._accountMigration.moveAccountHowTo }}</MkInfo>
		<MkInfo warn>{{ i18n.ts._accountMigration.moveCannotBeUndone }}</MkInfo>
		<MkInput v-model="account">
			<template #prefix><i class="ti ti-plane-departure"></i></template>
			<template #label>{{ i18n.ts._accountMigration.moveToLabel }}</template>
		</MkInput>
		<MkButton danger rounded :disabled="!account || moving" @click="move"><i class="ti ti-check"></i> {{ i18n.ts._accountMigration.startMigration }}</MkButton>
	</template>
	<template v-else>
		<MkInfo :class="$style.lines">{{ i18n.ts._accountMigration.postMigrationNote }}</MkInfo>
		<MkInfo warn>{{ i18n.ts._accountMigration.movedAndCannotBeUndone }}</MkInfo>
		<div>{{ i18n.ts._accountMigration.movedTo }}</div>
		<MkUserInfo v-if="movedTo != null" :user="movedTo" class="_panel _shadow"/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { ref, shallowRef } from 'vue';
import type * as Misskey from 'cherrypick-js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkUserInfo from '@/components/MkUserInfo.vue';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { settleAccountChanges } from '@/settings/settle-staged.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { unisonReload } from '@/utility/unison-reload.js';

const $i = ensureSignin();
const account = ref('');
const moving = ref(false);
const movedTo = shallowRef<Misskey.entities.UserDetailed | null>(null);

if ($i.movedTo) {
	misskeyApi('users/show', { userId: $i.movedTo }).then(user => { movedTo.value = user; }, err => { console.error(err); });
}

async function move(): Promise<void> {
	if (moving.value) return;
	moving.value = true;
	try {
		const moveToAccount = account.value;
		const { canceled } = await os.confirm({ type: 'warning', text: i18n.tsx._accountMigration.migrationConfirm({ account: moveToAccount }) });
		if (canceled) return;
		// 移ったあとに読み込み直す
		if (!await settleAccountChanges()) return;
		await os.apiWithDialog('i/move', { moveToAccount });
		unisonReload();
	} catch {
		// 失敗は apiWithDialog が知らせる
	} finally {
		moving.value = false;
	}
}
</script>

<style lang="scss" module>
// 訳の改行（箇条書き）をそのまま見せる
.lines {
	white-space: pre-line;
}
</style>
