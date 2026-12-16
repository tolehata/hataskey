<!--
SPDX-FileCopyrightText: Tolehata
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker path="/settings/external-account" :label="accountCopy.title" :keywords="externalAccountKeywords" icon="ti ti-link">
	<div class="hatady-scope concrnt-ui" data-hatady-theme="hataskey" data-connection-settings>
		<div class="connection-settings">
			<header class="connection-header">
				<span class="connection-mark"><i class="ti ti-link" aria-hidden="true"></i></span>
				<div><span class="connection-eyebrow">{{ localInstanceName }} / {{ i18n.ts.settings }}</span><h1>{{ accountCopy.title }}</h1></div>
			</header>
			<nav class="connection-nav" :aria-label="accountCopy.title">
				<HyCapsule v-model="section" :options="sections" :label="accountCopy.title"/>
			</nav>

			<MisskeyConnection :section="section" @openAccount="section = 'account'"/>
		</div>
	</div>
</SearchMarker>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import HyCapsule from '@/components/HyCapsule.vue';
import MisskeyConnection from '@/components/external-account/MisskeyConnection.vue';
import type { ConnectionTab } from '@/components/external-account/connection-tabs.js';
import '@/components/concrnt/concrnt-ui.css';
import { instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { instanceName } from '@@/js/config.js';

const accountCopy = i18n.ts._hata._externalAccount;
const externalAccountKeywords = ['external', 'ohtl', 'oltl', 'timeline', accountCopy.searchKeyword];
const localInstanceName = computed(() => instance.name || instanceName);
const section = ref<ConnectionTab>('account');
const sections = [
	{ value: 'account', label: accountCopy.tabAccount, icon: 'ti ti-user' },
	{ value: 'display', label: accountCopy.tabDisplay, icon: 'ti ti-layout-list' },
	{ value: 'notifications', label: accountCopy.tabNotifications, icon: 'ti ti-bell' },
	{ value: 'data', label: accountCopy.tabData, icon: 'ti ti-database' },
];

// 旗鯖fork: Misskey の処理は MisskeyConnection.vue に移した。ここはタブと見出しだけを持つ。
definePage({
	title: accountCopy.title,
	icon: 'ti ti-link',
});
</script>
