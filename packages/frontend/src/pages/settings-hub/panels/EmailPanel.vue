<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/email.vue）は、入力を決めただけで本人確認が開く。ここでは「保存」を押したときだけ送る。メールで受け取る通知は、通知のカテゴリーで扱う -->
<template>
<form class="_gaps_m" @submit.prevent="save">
	<MkInfo v-if="!instance.enableEmail">{{ i18n.ts.emailNotSupported }}</MkInfo>
	<MkInput v-model="address" type="email" autocomplete="email" :disabled="!instance.enableEmail">
		<template #label>{{ i18n.ts.emailAddress }}</template>
		<template #prefix><i class="ti ti-mail"></i></template>
		<template v-if="$i.email && !$i.emailVerified" #caption>{{ i18n.ts.verificationEmailSent }}</template>
		<template v-else-if="$i.email && address === $i.email" #caption><i class="ti ti-check" :class="$style.verified"></i> {{ i18n.ts.emailVerified }}</template>
	</MkInput>
	<MkButton type="submit" primary rounded :disabled="!canSave"><i class="ti ti-check"></i> {{ i18n.ts.save }}</MkButton>
</form>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import { updateCurrentAccount } from '@/accounts.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';

const $i = ensureSignin();

const address = ref($i.email ?? '');
const saving = ref(false);
const canSave = computed(() => instance.enableEmail && !saving.value && address.value !== '' && address.value !== $i.email);

async function save(): Promise<void> {
	if (!canSave.value) return;
	saving.value = true;
	try {
		const email = address.value;
		const auth = await os.authenticateDialog();
		if (auth.canceled) return;
		const me = await os.apiWithDialog('i/update-email', { password: auth.result.password, token: auth.result.token, email });
		updateCurrentAccount({ email: me.email ?? email, emailVerified: me.emailVerified ?? false });
	} catch {
		// 失敗は apiWithDialog が知らせる
	} finally {
		saving.value = false;
	}
}
</script>

<style lang="scss" module>
.verified {
	color: var(--MI_THEME-success);
}
</style>
