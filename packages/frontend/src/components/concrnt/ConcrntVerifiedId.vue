<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="concrnt-id" :data-with-id="ccid != null ? 'true' : undefined">
	<span class="concrnt-id-face" aria-hidden="true">{{ initial }}</span>
	<span class="concrnt-id-text">
		<strong>{{ name ?? ccid ?? '' }}</strong>
		<small v-if="domain != null">{{ domain }}</small>
	</span>
	<!-- 確認済みなのは ID だけ。表示名とサーバー名は本人が設定した値なので、印は ccid の行にだけ付ける。画像は読まず頭文字を出す。 -->
	<span v-if="ccid != null" class="concrnt-id-code">
		<span class="concrnt-id-head">{{ copy.accountId }}<span class="concrnt-ok"><i class="ti ti-circle-check" aria-hidden="true"></i>{{ copy.verified }}</span></span>
		<code>{{ ccid }}</code>
	</span>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { i18n } from '@/i18n.js';
import './concrnt-signin.css';

// 旗鯖fork: コンカレントの確認済みの ID の表示。
const props = defineProps<{
	ccid?: string;
	name: string | null;
	domain: string | null;
}>();

const copy = i18n.ts._hata._concrnt._signin;
const initial = computed(() => [...(props.name ?? props.ccid ?? '')][0] ?? '');
</script>
