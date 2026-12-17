<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/accounts.vue）は definePage でウィンドウの見出しを変えるので、一覧と操作を写した -->
<template>
<div class="_gaps_m">
	<MkButton primary rounded @click="showAddMenu"><i class="ti ti-plus"></i> {{ i18n.ts.addAccount }}</MkButton>
	<div class="_gaps_s">
		<button v-for="account in accounts" :key="`${account.host}/${account.id}`" type="button" class="_button" :class="$style.account" aria-haspopup="menu" @click="showMenu(account.host, account.id, $event)">
			<MkUserCardMini v-if="account.user" :user="account.user" :withChart="false"/>
			<!-- この端末で、まだ情報を受け取っていないアカウント -->
			<span v-else v-panel :class="$style.unknown">@{{ account.username }}@{{ account.host }}</span>
		</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue';
import { getAccounts, getAccountWithSigninDialog, getAccountWithSignupDialog, login, removeAccount, switchAccount } from '@/accounts.js';
import MkButton from '@/components/MkButton.vue';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { settleAccountChanges } from '@/settings/settle-staged.js';

const accounts = ref<Awaited<ReturnType<typeof getAccounts>>>([]);

watch(prefer.r.accounts, async () => { accounts.value = await getAccounts(); }, { immediate: true });

function showMenu(host: string, id: string, ev: MouseEvent): void {
	os.popupMenu([{
		text: i18n.ts.switch,
		icon: 'ti ti-switch-horizontal',
		action: async () => {
			if (await settleAccountChanges()) await switchAccount(host, id);
		},
	}, {
		text: i18n.ts.remove,
		icon: 'ti ti-trash',
		action: () => removeAccount(host, id),
	}], ev.currentTarget);
}

function showAddMenu(ev: MouseEvent): void {
	os.popupMenu([{
		text: i18n.ts.existingAccount,
		action: async () => {
			if (await getAccountWithSigninDialog() != null) os.success();
		},
	}, {
		text: i18n.ts.createAccount,
		action: async () => {
			// 作ったアカウントに切り替わって、読み込み直される
			if (!await settleAccountChanges()) return;
			const created = await getAccountWithSignupDialog();
			if (created != null) await login(created.token);
		},
	}], ev.currentTarget);
}
</script>

<style lang="scss" module>
.account {
	width: 100%;
	border-radius: 14px;
	text-align: start;

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-accent);
		outline-offset: 2px;
	}
}

.unknown {
	display: block;
	padding: 16px;
	border-radius: 14px;
	overflow-wrap: anywhere;
}
</style>
