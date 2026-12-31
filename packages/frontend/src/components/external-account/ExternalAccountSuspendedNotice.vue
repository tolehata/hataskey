<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: 連携先のアカウントが凍結されているときの案内。解除されたかは、ボタンを押したときに確かめる -->
<template>
<div :class="$style.root" data-external-suspended>
	<div :class="$style.title"><i class="ti ti-user-off" aria-hidden="true"></i><span>{{ copy.suspendedTitle }}</span></div>
	<p :class="$style.description">{{ copy.suspendedDescription }}</p>
	<button type="button" class="_button" :class="$style.button" :disabled="checking" @click="recheck"><i class="ti ti-refresh" aria-hidden="true"></i>{{ copy.recheck }}</button>
	<p role="status" :class="$style.result">{{ result }}</p>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { i18n } from '@/i18n.js';
import { checkExternalAccount } from '@/utility/external-account-suspension.js';

const props = defineProps<{
	host: string;
	token: string;
}>();

const copy = i18n.ts._hata._externalAccount;
const checking = ref(false);
const result = ref('');

async function recheck() {
	if (checking.value) return;
	checking.value = true;
	result.value = '';
	const state = await checkExternalAccount({ host: props.host, token: props.token });
	checking.value = false;
	// 解除されていれば、置いた側がこの案内ごと片付ける
	if (state !== 'active') result.value = state === 'suspended' ? copy.stillSuspended : copy.recheckFailed;
}
</script>

<style lang="scss" module>
.root {
	padding: 20px 16px;
	text-align: center;
	word-break: auto-phrase;
	line-break: strict;
	color: var(--MI_THEME-fg);
}

.title {
	font-weight: 700;
	text-wrap: balance;

	> i {
		margin-right: 6px;
		color: var(--MI_THEME-error);
	}
}

.description {
	max-width: 36em;
	margin: 8px auto 14px;
	font-size: 0.9em;
	line-height: 1.7;
	opacity: 0.8;
	text-wrap: pretty;
}

.button {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 44px;
	padding: 0 18px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: 2px;
	}

	&:disabled {
		opacity: 0.5;
	}
}

.result {
	margin: 10px 0 0;
	font-size: 0.85em;

	&:empty {
		margin: 0;
	}
}
</style>
