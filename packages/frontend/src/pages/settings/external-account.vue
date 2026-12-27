<!--
SPDX-FileCopyrightText: Tolehata
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker path="/settings/external-account" :label="i18n.ts._hata._externalAccount.title" :keywords="['external', 'ohtl', 'oltl', 'timeline', i18n.ts._hata._externalAccount.searchKeyword, 'concrnt', 'concurrent', 'コンカレント', '外部連携']" icon="ti ti-link">
	<div ref="page" class="hatady-scope connection-page" data-hatady-theme="hataskey" :data-connection-tab="section">
		<header class="connection-header">
			<span class="connection-mark"><i class="ti ti-link" aria-hidden="true"></i></span>
			<div><span class="connection-eyebrow">{{ localInstanceName }} / {{ i18n.ts.settings }}</span><h1>{{ accountCopy.title }}</h1></div>
		</header>
		<nav class="connection-nav" :aria-label="accountCopy.title">
			<HyCapsule v-model="section" :options="sections" :label="accountCopy.title"/>
		</nav>

		<div data-connection-service="misskey"><MisskeyConnection :section="section" @openAccount="openAccount('misskey')"/></div>
		<div data-connection-service="concrnt">
			<!-- ログインに使うのはコンカレントのアカウントなので、?service=concrnt はこのカードを見せる。タブを離れたら、途中の手順ごと片付ける。 -->
			<SigninConnection v-if="section === 'login'"/>
			<ConcrntSettings :section="section" @openAccount="ownFocus => openAccount('concrnt', ownFocus)"/>
		</div>
	</div>
</SearchMarker>
</template>

<script lang="ts" setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import HyCapsule from '@/components/HyCapsule.vue';
import MisskeyConnection from '@/components/external-account/MisskeyConnection.vue';
import SigninConnection from '@/components/external-account/SigninConnection.vue';
import ConcrntSettings from '@/components/concrnt/ConcrntSettings.vue';
import { resolveConnectionService, resolveConnectionTab } from '@/components/external-account/connection-tabs.js';
import type { ConnectionService, ConnectionTab } from '@/components/external-account/connection-tabs.js';
import '@/components/hatady-fonts.scss';
import '@/components/concrnt/concrnt-ui.css';
import { instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { useRouter } from '@/router.js';
import { settingsContentPath } from '@/utility/open-app-settings.js'; // 旗鯖fork: /old からの表示にも対応
import { i18n } from '@/i18n.js';
import { instanceName } from '@@/js/config.js';

// 旗鯖fork: Misskey とコンカレントの連携の設定を 1 ページにまとめた。ここは見出し・タブ・URL の指定だけを持ち、
// 処理は連携先ごとのカード（MisskeyConnection・ConcrntSettings）と、「ログイン」のタブ（SigninConnection）が持つ。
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
	{ value: 'login', label: i18n.ts._hata._concrnt._signin.tabLogin, icon: 'ti ti-login-2' },
	{ value: 'display', label: accountCopy.tabDisplay, icon: 'ti ti-layout-list' },
	{ value: 'notifications', label: accountCopy.tabNotifications, icon: 'ti ti-bell' },
	{ value: 'data', label: accountCopy.tabData, icon: 'ti ti-database' },
];
const page = useTemplateRef('page');

const requestedTab = () => resolveConnectionTab(props.tab, sections.map(item => item.value));
const section = ref<ConnectionTab>(requestedTab());

// カードの中身（連携の状態・アイコンなど）は、開いたあとに届いて伸びる。この間だけ、見せているカードの上端を合わせ直す。
const FOLLOW_GROWTH_MS = 5000;
const USER_ACTIONS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
let stopFollowing = () => {};
let showRequest = 0;

function followGrowth(root: HTMLElement, align: () => void) {
	stopFollowing();
	let height = root.offsetHeight;
	const alignIfGrown = () => {
		// 見張り始めの 1 回目は高さが同じ。ここで合わせると、なめらかな移動が止まる。
		if (root.offsetHeight === height) return;
		height = root.offsetHeight;
		align();
	};
	const observer = new ResizeObserver(alignIfGrown);
	const stop = () => {
		observer.disconnect();
		window.clearTimeout(timer);
		for (const type of USER_ACTIONS) window.removeEventListener(type, stop, { capture: true });
	};
	const timer = window.setTimeout(() => {
		// 一度も描かれない裏のタブでは ResizeObserver の知らせが届かないので、終える前に 1 回だけ比べる。
		alignIfGrown();
		stop();
	}, FOLLOW_GROWTH_MS);
	// 利用者が操作を始めたら、逆らって動かさない。
	for (const type of USER_ACTIONS) window.addEventListener(type, stop, { capture: true, passive: true });
	observer.observe(root);
	stopFollowing = stop;
}

async function showCard(service: ConnectionService, options: { smooth?: boolean; focusHeading?: boolean } = {}) {
	const request = ++showRequest;
	await nextTick();
	const root = page.value;
	const card = root?.querySelector(`[data-connection-service="${service}"]`);
	if (request !== showRequest || root == null || card == null) return;
	card.scrollIntoView({ block: 'start', behavior: options.smooth ? 'smooth' : 'instant' });
	if (options.focusHeading) card.querySelector('h2')?.focus({ preventScroll: true });
	followGrowth(root, () => card.scrollIntoView({ block: 'start', behavior: 'instant' }));
}

function showRequestedService(smooth: boolean) {
	const service = resolveConnectionService(props.service);
	if (service != null) void showCard(service, { smooth });
}

/** URL に指定があれば、開いたときと同じ所を見せる。無ければ今のタブのままにする */
function showRequested(smooth: boolean) {
	if (props.tab == null && props.service == null) return;
	section.value = requestedTab();
	showRequestedService(smooth);
}

const prefersSmooth = () => prefer.s.animation && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 「アカウント設定へ」を押した側のカードへ移る。カードが自分の手順を始めるとき（ownFocus）は、フォーカスを任せる。
function openAccount(service: ConnectionService, ownFocus = false) {
	section.value = 'account';
	void showCard(service, { focusHeading: !ownFocus });
}

function stopShowing() {
	showRequest++;
	stopFollowing();
}

onMounted(() => showRequestedService(prefersSmooth()));
onBeforeUnmount(stopShowing);
watch(section, () => stopFollowing());

// 設定の枠（NestedRouterView）は URL が変わるたびにこのページを作り直すので、ふだん props は開いたまま変わらない。
// 作り直さない所に置かれたときも、URL の指定に合わせる。タブを押しただけでは URL を変えない。
watch(() => props.tab, () => { section.value = requestedTab(); });
watch(() => [props.tab, props.service], () => showRequestedService(prefersSmooth()));

// KeepAlive で残ったページに戻ったとき。URL に指定があれば開いたときと同じ所を見せ、無ければ前のタブのままにする。
let left = false;
onDeactivated(() => {
	left = true;
	stopShowing();
});
onActivated(() => {
	if (!left) return; // 初めて開いたときは onMounted が行う
	left = false;
	showRequested(false);
});

// 今と同じ URL への移動（設定の検索など）。ページは作り直されず props も変わらないので、ここで URL の指定をもう一度見せる。
// 指定のタブを開いたままなら section は変わらず、進めている手順は残る。
const router = useRouter();
router.useListener('same', () => {
	if (left || settingsContentPath(router.getCurrentFullPath()).split(/[?#]/u, 1)[0] !== '/settings/external-account') return;
	showRequested(prefersSmooth());
});

definePage({
	title: accountCopy.title,
	icon: 'ti ti-link',
});
</script>
