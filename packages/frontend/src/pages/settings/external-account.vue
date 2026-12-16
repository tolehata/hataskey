<!--
SPDX-FileCopyrightText: Tolehata
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker path="/settings/external-account" :label="i18n.ts._hata._externalAccount.title" :keywords="['external', 'ohtl', 'oltl', 'timeline', i18n.ts._hata._externalAccount.searchKeyword, 'concrnt', 'concurrent', 'コンカレント', '外部連携']" icon="ti ti-link">
	<div ref="page" class="hatady-scope connection-page" data-hatady-theme="hataskey">
		<header class="connection-header">
			<span class="connection-mark"><i class="ti ti-link" aria-hidden="true"></i></span>
			<div><span class="connection-eyebrow">{{ localInstanceName }} / {{ i18n.ts.settings }}</span><h1>{{ accountCopy.title }}</h1></div>
		</header>
		<nav class="connection-nav" :aria-label="accountCopy.title">
			<HyCapsule v-model="section" :options="sections" :label="accountCopy.title"/>
		</nav>

		<div data-connection-service="misskey"><MisskeyConnection :section="section" @openAccount="section = 'account'"/></div>
		<div data-connection-service="concrnt"><ConcrntSettings :section="section" @openAccount="section = 'account'"/></div>
	</div>
</SearchMarker>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import HyCapsule from '@/components/HyCapsule.vue';
import MisskeyConnection from '@/components/external-account/MisskeyConnection.vue';
import ConcrntSettings from '@/components/concrnt/ConcrntSettings.vue';
import { resolveConnectionService, resolveConnectionTab } from '@/components/external-account/connection-tabs.js';
import type { ConnectionTab } from '@/components/external-account/connection-tabs.js';
import '@/components/concrnt/concrnt-ui.css';
import { instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { instanceName } from '@@/js/config.js';

// 旗鯖fork: Misskey とコンカレントの連携の設定を 1 ページにまとめた。ここは見出し・タブ・URL の指定だけを持ち、
// 処理は連携先ごとのカード（MisskeyConnection・ConcrntSettings）が持つ。
// 検索の索引は template を静的に読むので、SearchMarker の label と keywords には変数を使わない。
const props = defineProps<{
	/** 開くタブ（?tab=） */
	tab?: string;
	/** 開いたときに見せる連携先のカード（?service=） */
	service?: string;
}>();

const accountCopy = i18n.ts._hata._externalAccount;
const localInstanceName = computed(() => instance.name || instanceName);
const sections: { value: ConnectionTab; label: string; icon: string }[] = [
	{ value: 'account', label: accountCopy.tabAccount, icon: 'ti ti-user' },
	{ value: 'display', label: accountCopy.tabDisplay, icon: 'ti ti-layout-list' },
	{ value: 'notifications', label: accountCopy.tabNotifications, icon: 'ti ti-bell' },
	{ value: 'data', label: accountCopy.tabData, icon: 'ti ti-database' },
];
const page = useTemplateRef('page');

const requestedTab = () => resolveConnectionTab(props.tab, sections.map(item => item.value));
const section = ref<ConnectionTab>(requestedTab());

async function showRequestedService() {
	const service = resolveConnectionService(props.service);
	if (service == null) return;
	await nextTick();
	const smooth = prefer.s.animation && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	page.value?.querySelector(`[data-connection-service="${service}"]`)?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'instant' });
}

onMounted(showRequestedService);
// 開いたまま、同じページの別のタブ・連携先へのリンクを押したとき。タブを押しただけでは URL を変えない。
watch(() => props.tab, () => { section.value = requestedTab(); });
watch(() => [props.tab, props.service], showRequestedService);

definePage({
	title: accountCopy.title,
	icon: 'ti ti-link',
});
</script>
