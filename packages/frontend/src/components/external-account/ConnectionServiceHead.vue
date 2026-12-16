<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="connection-service">
	<span class="connection-service-mark" aria-hidden="true">
		<i v-if="service === 'concrnt'" class="concrnt-icon"></i>
		<i v-else class="ti ti-planet"></i>
	</span>
	<div class="connection-service-text">
		<!-- tabindex は、ほかのタブの「アカウント設定へ」から移ったときにフォーカスを置くため。 -->
		<h2 :id="titleId" class="connection-service-name" tabindex="-1">{{ service === 'concrnt' ? copy.serviceConcrnt : copy.serviceMisskey }} <span v-if="service === 'concrnt'" class="connection-beta">BETA</span></h2>
		<small>{{ sub }}</small>
	</div>
	<span class="connection-status" :data-muted="muted ? 'true' : undefined">{{ status }}</span>
</div>
</template>

<script lang="ts" setup>
import type { ConnectionService } from './connection-tabs.js';
import { i18n } from '@/i18n.js';

// 旗鯖fork: 連携先（Misskey・コンカレント）ごとのカードの見出し。
defineProps<{
	service: ConnectionService;
	sub: string;
	status: string;
	muted?: boolean;
	titleId: string;
}>();

const copy = i18n.ts._hata._externalAccount;
</script>
