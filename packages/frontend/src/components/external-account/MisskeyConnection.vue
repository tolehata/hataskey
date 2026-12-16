<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<!-- 旗鯖fork: タブや連携の状態が変わっても、この根は残す（設定の検索はここへ移動する）。 -->
<div class="hatady-scope concrnt-ui" data-hatady-theme="hataskey" data-connection-settings>
	<section v-if="section !== 'login'" class="connection-card" :aria-labelledby="titleId">
		<ConnectionServiceHead service="misskey" :sub="headSub" :status="statusText" :muted="statusMuted" :titleId="titleId"/>

		<template v-if="section === 'account'">
			<template v-if="isLinked">
				<div class="connection-identity">
					<img v-if="externalAvatarUrl" :src="externalAvatarUrl" class="connection-avatar" alt=""/>
					<span v-else class="connection-avatar"><i class="ti ti-user" aria-hidden="true"></i></span>
					<div class="connection-identity-text"><strong>@{{ externalUsername }}</strong><ConcrntServerIdentity :server="linkedServer" fallbackIcon="ti ti-server"/></div>
				</div>
				<label class="connection-row">
					<span><strong>{{ accountCopy.useConnection }}</strong><small>{{ accountCopy.enableNote }}</small></span>
					<span class="connection-switch"><input type="checkbox" role="switch" :aria-label="accountCopy.useConnection" :checked="externalEnabled" @change="onEnabledChange"/></span>
				</label>
				<div class="connection-actions"><button type="button" class="hy-secondary connection-danger" @click="unlinkAccount"><i class="ti ti-unlink" aria-hidden="true"></i>{{ accountCopy.unlink }}</button></div>
				<details class="connection-details">
					<summary>{{ accountCopy.aboutDestination }}</summary>
					<p class="connection-description">{{ accountCopy.introduction }}</p>
					<div class="connection-row" data-stack="true"><span><strong>{{ accountCopy.destination }}</strong><small>{{ accountCopy.destinationNote }}</small></span><ConcrntServerIdentity :server="linkedServer" fallbackIcon="ti ti-server"/></div>
					<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ accountCopy.changeServerNote }}</span></p>
				</details>
			</template>
			<template v-else-if="choosing">
				<p class="connection-description">{{ accountCopy.introduction }}</p>
				<fieldset ref="serverChoices" class="connection-servers" :disabled="linking">
					<legend class="connection-field">{{ accountCopy.destination }}</legend>
					<label v-for="option in hostOptions" :key="option.value" class="connection-server-choice" :data-active="selectedHost === option.value || undefined">
						<input v-model="selectedHost" type="radio" :name="serverGroup" :value="option.value"/>
						<ConcrntServerIdentity :server="serverInfo(option.value)" fallbackIcon="ti ti-server"/>
						<i v-if="selectedHost === option.value" class="ti ti-check" aria-hidden="true"></i>
					</label>
				</fieldset>
				<p class="connection-description">{{ accountCopy.chooseServer }}</p>
				<div class="connection-actions">
					<button type="button" class="hy-primary" :disabled="linking || !selectedHost" @click="startMiAuth"><i class="ti ti-link" aria-hidden="true"></i>{{ linking ? accountCopy.linking : accountCopy.linkAction }}</button>
					<button type="button" class="hy-secondary" :disabled="linking" @click="choosing = false">{{ accountCopy.cancel }}</button>
				</div>
			</template>
			<div v-else class="connection-actions"><button ref="linkButton" type="button" class="hy-primary" @click="choosing = true"><i class="ti ti-link" aria-hidden="true"></i>{{ accountCopy.link }}</button></div>
		</template>

		<template v-else-if="section === 'display' && usable">
			<label class="connection-row"><span><strong>{{ accountCopy.showOhtl }}</strong><small>{{ accountCopy.ohtlDescription }}</small></span><span class="connection-switch"><input type="checkbox" role="switch" :aria-label="accountCopy.showOhtl" :checked="enableOHTL" @change="onTimelineChange('external.enableOHTL', $event)"/></span></label>
			<label class="connection-row"><span><strong>{{ accountCopy.showOltl }}</strong><small>{{ accountCopy.oltlDescription }}</small></span><span class="connection-switch"><input type="checkbox" role="switch" :aria-label="accountCopy.showOltl" :checked="enableOLTL" @change="onTimelineChange('external.enableOLTL', $event)"/></span></label>
		</template>

		<template v-else-if="section === 'notifications' && usable">
			<label class="connection-row"><span><strong>{{ accountCopy.disableNotificationPopup }}</strong><small>{{ accountCopy.disableNotificationPopupDescription }}</small></span><span class="connection-switch"><input type="checkbox" role="switch" :aria-label="accountCopy.disableNotificationPopup" :checked="disableNotificationToast" @change="onNotificationChange"/></span></label>
			<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ accountCopy.muteNote }}</span></p>
			<div class="connection-actions"><MkA class="hy-secondary" to="/my/external-notifications"><i class="ti ti-bell" aria-hidden="true"></i>{{ accountCopy.openNotifications }}</MkA></div>
		</template>

		<template v-else-if="section === 'data'">
			<template v-if="isLinked">
				<div class="connection-row" data-stack="true"><span><strong>{{ accountCopy.favoriteEmojiSection }}</strong><small>{{ accountCopy.favoriteEmojiDescription }}</small></span></div>
				<div v-if="extFavEmojis.length" class="connection-emojis">
					<div v-for="(emoji, idx) in extFavEmojis" :key="emoji + idx" class="connection-emoji">
						<img v-if="emoji.startsWith(':') && getCustomEmojiUrl(emoji)" :src="getCustomEmojiUrl(emoji)" :alt="emoji"/>
						<span v-else>{{ emoji }}</span>
						<button type="button" :aria-label="accountCopyX.removeFavorite({ emoji })" @click="removeExtFavEmoji(idx)"><i class="ti ti-x" aria-hidden="true"></i></button>
					</div>
				</div>
				<p v-else class="connection-note">{{ accountCopy.noFavoriteEmoji }}</p>
				<div class="connection-actions">
					<button type="button" class="hy-secondary" @click="addExtFavEmojiFromPicker"><i class="ti ti-plus" aria-hidden="true"></i>{{ accountCopy.addEmoji }}</button>
					<button v-if="extFavEmojis.length" type="button" class="hy-secondary connection-danger" @click="clearExtFavEmojis"><i class="ti ti-trash" aria-hidden="true"></i>{{ accountCopy.deleteAll }}</button>
				</div>
				<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ accountCopy.favoriteEmojiInteraction }}</span></p>
			</template>
			<div v-else class="connection-actions"><button type="button" class="hy-secondary" @click="emit('openAccount')">{{ accountCopy.goToAccount }}</button></div>
			<div class="connection-row" data-stack="true"><span><strong>{{ accountCopy.emojiCacheSection }}</strong><small>{{ accountCopy.emojiCacheIntroduction }} {{ accountCopy.emojiCachePurpose }}</small></span></div>
			<div class="connection-actions"><button type="button" class="hy-secondary" @click="clearEmojiCache"><i class="ti ti-trash" aria-hidden="true"></i>{{ accountCopy.clearCache }}</button></div>
			<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span><strong>{{ accountCopy.historyKeptTitle }}</strong> {{ accountCopy.historyKeptDescription }}</span></p>
			<details class="connection-details">
				<summary>{{ accountCopy.cacheStoredTitle }}</summary>
				<ul><li>{{ accountCopy.cacheUrlListBefore }} <strong>{{ accountCopy.cacheUrlListName }}</strong>{{ accountCopy.cacheUrlListAfter }}</li><li>{{ accountCopy.cacheServerLimitBefore }} <strong>{{ accountCopy.cacheServerLimitValue }}</strong>{{ accountCopy.cacheServerLimitAfter }}</li><li>{{ accountCopy.cacheDurationBefore }} <strong>{{ accountCopy.cacheDurationValue }}</strong>{{ accountCopy.cacheDurationAfter }}</li></ul>
				<strong>{{ accountCopy.cacheClearTitle }}</strong><ul><li>{{ accountCopy.cacheClearAll }}</li><li>{{ accountCopy.cacheReloadNext }}</li></ul>
				<strong>{{ accountCopy.cacheUseTitle }}</strong><ul><li>{{ accountCopy.cacheUseStale }}</li><li>{{ accountCopy.cacheUseDeleted }}</li><li>{{ accountCopy.cacheUsePrivacy }}</li></ul>
			</details>
		</template>

		<!-- 表示・通知のタブで、連携していない・利用をオフにしているとき -->
		<div v-else class="connection-actions"><button type="button" class="hy-secondary" @click="emit('openAccount')">{{ accountCopy.goToAccount }}</button></div>
	</section>
</div>
</template>

<script lang="ts" setup>
import { ref, computed, defineAsyncComponent, onMounted, reactive, useId, useTemplateRef, watch } from 'vue';
import ConnectionServiceHead from './ConnectionServiceHead.vue';
import type { ConnectionTab } from './connection-tabs.js';
import ConcrntServerIdentity from '@/components/concrnt/ConcrntServerIdentity.vue';
import { fetchExternalServerInfo } from '@/utility/external-server-info.js';
import type { ExternalServerInfo } from '@/utility/external-server-info.js';
import { prefer } from '@/preferences.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import { genId } from '@/utility/id.js';
import { hostname } from '@@/js/config.js';
import { getExternalFavoriteEmojis, setExternalFavoriteEmojis, removeExternalFavoriteEmoji, getExternalCustomEmojis, clearExternalEmojiCache, isAllowedExternalHost } from '@/utility/external-api.js';
import type { ExternalCustomEmoji } from '@/utility/external-api.js';
import { i18n } from '@/i18n.js';
import '@/components/concrnt/concrnt-ui.css';

// 旗鯖fork: Misskey との連携の設定を 1 枚のカードにした。処理は外部アカウント連携のページにあったものをそのまま移している。
const props = defineProps<{
	section: ConnectionTab;
}>();

const emit = defineEmits<{
	(ev: 'openAccount'): void;
}>();

const accountCopyX = i18n.tsx._hata._externalAccount;
const MkExternalReactionPicker = defineAsyncComponent(() => import('@/components/MkExternalReactionPicker.vue'));
const accountCopy = i18n.ts._hata._externalAccount;
const accountCopyx = i18n.tsx._hata._externalAccount;
const id = useId();
const titleId = `${id}-title`;
const serverGroup = `${id}-server`;
const serverChoices = useTemplateRef('serverChoices');
const linkButton = useTemplateRef('linkButton');

function onEnabledChange(event: Event) {
	onToggleEnabled((event.target as HTMLInputElement).checked);
}

function onTimelineChange(key: 'external.enableOHTL' | 'external.enableOLTL', event: Event) {
	prefer.commit(key, (event.target as HTMLInputElement).checked);
}

async function onNotificationChange(event: Event) {
	await prefer.commit('external.disableNotificationToast', (event.target as HTMLInputElement).checked);
	await onDisableNotifToastChange();
}

const externalEnabled = prefer.model('external.enabled');
const externalHost = prefer.model('external.host');
const externalToken = prefer.model('external.token');
const externalUserId = prefer.model('external.userId');
const externalUsername = prefer.model('external.username');
const externalAvatarUrl = prefer.model('external.avatarUrl');
const enableOHTL = prefer.model('external.enableOHTL');
const enableOLTL = prefer.model('external.enableOLTL');
// 旗鯖fork: 外部通知のトースト無効化トグル (ON時はWSも接続しない)
const disableNotificationToast = prefer.model('external.disableNotificationToast');

// トグル切替時にWSストリームを再起動 (ON→OFF: 接続開始、OFF→ON: 切断)
async function onDisableNotifToastChange() {
	const { restartExternalNotificationStream } = await import('@/utility/external-notification-stream.js');
	restartExternalNotificationStream();
}

const linking = ref(false);
// 旗鯖fork: 「連携する」を押したときだけ接続先の選択を開く。
const choosing = ref(false);

const isLinked = computed(() => {
	return externalToken.value != null && externalUserId.value != null;
});

// 連携済みで、利用もオンのとき、表示・通知の項目を出す
const usable = computed(() => isLinked.value && externalEnabled.value);

const statusText = computed(() => {
	if (!isLinked.value) return accountCopy.statusUnlinked;
	return externalEnabled.value ? accountCopy.statusLinked : accountCopy.paused;
});
const statusMuted = computed(() => !isLinked.value || !externalEnabled.value);

const headSub = computed(() => {
	if (props.section === 'account') return accountCopy.misskeySummary;
	if ((props.section === 'display' || props.section === 'notifications') && !usable.value) return isLinked.value ? accountCopy.resumeToUse : accountCopy.linkToUse;
	return isLinked.value ? `@${externalUsername.value}・${externalHost.value ?? ''}` : accountCopy.misskeySummary;
});

// ===== 接続先候補 =====
// 現在のインスタンスに応じて、接続先候補を動的に生成
const HATACHI_2 = 'misskey.hatachanoima.net';
// 旗鯖fork: 外部サーバー(旗鯖以外。接続先の規約が適用される)
const LES_REQUIN = 'mi.les-requin.net';
const KIGOTEI = 'ddoskey.com';
const BEARBEAR = 'xiapopisland.top';
const JUICE_SERVER = 'mk-juice.dev';
const YUUSKY = 'yugure.hata.blog';

const hostOptions = computed(() => {
	const options: { value: string; label: string }[] = [];
	const currentHost = hostname;

	// 旗池2丁目（自分自身でなければ追加）
	if (currentHost !== HATACHI_2) {
		options.push({ value: HATACHI_2, label: `旗池2丁目 (${HATACHI_2})` });
	}

	// 旗鯖fork: さめすきーとチョリソリング(外部サーバー。接続先の規約が適用される)
	if (currentHost !== LES_REQUIN) {
		options.push({ value: LES_REQUIN, label: `さめすきーとチョリソリング (${LES_REQUIN})` });
	}

	// 旗鯖fork: 㐂五亭（Sharkey。Misskey互換APIとMiAuthを利用）
	if (currentHost !== KIGOTEI) {
		options.push({ value: KIGOTEI, label: `㐂五亭 (${KIGOTEI})` });
	}

	if (currentHost !== BEARBEAR) {
		options.push({ value: BEARBEAR, label: `BearBear (${BEARBEAR})` });
	}

	if (currentHost !== JUICE_SERVER) {
		options.push({ value: JUICE_SERVER, label: `Juice Server (${JUICE_SERVER})` });
	}

	if (currentHost !== YUUSKY) {
		options.push({ value: YUUSKY, label: `ゆうすきー (${YUUSKY})` });
	}

	return options;
});

const selectedHost = ref(hostOptions.value.length > 0 ? hostOptions.value[0].value : '');

// 旗鯖fork: 接続先はURLではなく、サーバーが公開している名前とアイコンで示す（コンカレント連携と同じ表示）。
const serverInfos = reactive<Record<string, ExternalServerInfo>>({});
const knownServerName = (host: string) => hostOptions.value.find(option => option.value === host)?.label.replace(/\s*\([^)]*\)$/u, '');

function serverInfo(host: string): ExternalServerInfo {
	return serverInfos[host] ?? { domain: host, name: knownServerName(host) ?? host };
}

function loadServerInfo(host: string | null | undefined): void {
	if (!host || serverInfos[host]) return;
	void fetchExternalServerInfo(host, knownServerName(host)).then(info => { serverInfos[host] = info; });
}

const linkedServer = computed(() => serverInfo(externalHost.value ?? ''));
watch(externalHost, host => loadServerInfo(host), { immediate: true });
// 旗鯖fork: 接続先の名前とアイコンは、選択を開いたときだけ取りに行く。
watch(choosing, open => { if (open) for (const option of hostOptions.value) loadServerInfo(option.value); });
// 旗鯖fork: 押したボタンが消えるので、開いたら選択中の接続先へ、閉じたら「連携する」へフォーカスを移す。
watch(choosing, open => {
	if (open) serverChoices.value?.querySelector<HTMLInputElement>('input:checked')?.focus();
	else linkButton.value?.focus();
}, { flush: 'post' });

// 選択中のホストが旗鯖かどうか
function isHataSaba(host: string): boolean {
	return host === HATACHI_2;
}

// ===== 有効化トグル =====
async function onToggleEnabled(newValue: boolean) {
	if (newValue) {
		externalEnabled.value = true;
	} else {
		externalEnabled.value = false;
	}
}

// ===== MiAuth =====
async function startMiAuth() {
	const host = selectedHost.value;
	if (!host || !isAllowedExternalHost(host)) return;

	// 接続先に応じた免責事項ポップアップを表示
	if (isHataSaba(host)) {
		// 旗鯖同士の場合
		const { canceled, result } = await os.actions({
			type: 'info',
			title: accountCopy.hataLinkTitle,
			text: accountCopy.hataLinkDescription,
			actions: [
				{ value: 'ok', text: accountCopy.startLink, primary: true },
				{ value: 'cancel', text: accountCopy.cancel },
			],
		});
		if (canceled || result === 'cancel') return;
	} else {
		// 旗鯖以外の外部サーバーの場合
		const { canceled, result } = await os.actions({
			type: 'warning',
			title: accountCopy.externalDisclaimerTitle,
			text: accountCopyx.externalDisclaimer({ host }),
			actions: [
				{ value: 'ok', text: accountCopy.understoodStart, primary: true },
				{ value: 'cancel', text: accountCopy.notNow },
			],
		});
		if (canceled || result === 'cancel') return;
	}

	linking.value = true;

	try {
		const sessionId = genId();
		const callbackUrl = `${window.location.origin}/settings/external-account?miauth=${sessionId}`;
		const permissions = ['read:account', 'read:following', 'write:notes', 'write:reactions', 'read:notifications'].join(',');

		const miAuthUrl = `https://${host}/miauth/${sessionId}?name=${encodeURIComponent(accountCopy.miAuthApplicationName)}&callback=${encodeURIComponent(callbackUrl)}&permission=${permissions}`;

		localStorage.setItem('miauth_session', sessionId);
		localStorage.setItem('miauth_host', host);

		externalHost.value = host;
		window.location.href = miAuthUrl;
	} catch (err) {
		console.error('MiAuth error:', err);
		os.alert({ type: 'error', text: accountCopy.startFailed });
		linking.value = false;
	}
}

async function unlinkAccount() {
	const { canceled } = await os.confirm({
		type: 'warning',
		text: accountCopy.unlinkConfirm,
	});

	if (canceled) return;

	externalToken.value = null;
	externalUserId.value = null;
	externalUsername.value = null;
	externalAvatarUrl.value = null;

	os.success();
}

// ===== 外部TL お気に入り絵文字管理 =====
const extFavEmojis = ref<string[]>([]);
const extCustomEmojis = ref<ExternalCustomEmoji[]>([]);

function loadExtFavEmojis() {
	extFavEmojis.value = getExternalFavoriteEmojis();
}

function removeExtFavEmoji(index: number) {
	const emoji = extFavEmojis.value[index];
	if (!emoji) return;
	removeExternalFavoriteEmoji(emoji);
	loadExtFavEmojis();
}

function clearExtFavEmojis() {
	setExternalFavoriteEmojis([]);
	loadExtFavEmojis();
}

/**
 * 外部TL絵文字キャッシュをクリア
 * - 現サーバーの絵文字一覧キャッシュ(emojiCache)
 * - ホストごとの絵文字URLマップ(externalEmojiUrlMap)
 * - 履歴/お気に入りは保持(ユーザーの能動的選択履歴のため)
 */
async function clearEmojiCache() {
	const { canceled } = await os.confirm({
		type: 'warning',
		title: accountCopy.clearCacheConfirmTitle,
		text: accountCopy.clearCacheConfirmText,
	});
	if (canceled) return;
	clearExternalEmojiCache();
	os.success();
}

function getCustomEmojiUrl(reaction: string): string {
	const match = reaction.match(/^:([^:]+):$/);
	if (!match) return '';
	const name = match[1];
	const emoji = extCustomEmojis.value.find(e => e.name === name);
	return emoji?.url ?? '';
}

function addExtFavEmojiFromPicker(ev: MouseEvent) {
	// 旗鯖fork: anchorElement を渡してボタン周辺にピッカーを表示する
	// (これがないと画面右サイドや下端にデフォルト位置で表示されてしまう)
	const anchor = ev.currentTarget as HTMLElement;
	const { dispose } = os.popup(MkExternalReactionPicker, {
		anchorElement: anchor,
	}, {
		done: (reaction: string) => {
			if (!reaction) return;
			const list = getExternalFavoriteEmojis().filter(e => e !== reaction);
			list.push(reaction);
			setExternalFavoriteEmojis(list);
			loadExtFavEmojis();
		},
		closed: () => dispose(),
	});
}

// MiAuthコールバック処理
async function handleMiAuthCallback() {
	const url = new URL(window.location.href);
	const sessionParam = url.searchParams.get('miauth');

	if (!sessionParam) return;

	const savedSession = localStorage.getItem('miauth_session');
	const savedHost = localStorage.getItem('miauth_host');

	if (!savedSession || !savedHost || sessionParam !== savedSession || !isAllowedExternalHost(savedHost)) {
		console.error('Invalid MiAuth session');
		localStorage.removeItem('miauth_session');
		localStorage.removeItem('miauth_host');
		return;
	}

	url.searchParams.delete('miauth');
	window.history.replaceState({}, '', url.toString());

	try {
		const res = await window.fetch(`https://${savedHost}/api/miauth/${savedSession}/check`, {
			method: 'POST',
		});

		if (!res.ok) {
			throw new Error('Failed to verify MiAuth');
		}

		const data = await res.json();

		if (!data.ok || !data.token || !data.user) {
			throw new Error('Invalid MiAuth response');
		}

		externalHost.value = savedHost;
		externalToken.value = data.token;
		externalUserId.value = data.user.id;
		externalUsername.value = data.user.username;
		externalAvatarUrl.value = data.user.avatarUrl ?? null;
		// 旗鯖fork: 連携が済んだので、利用もオンにする（失敗・途中でやめたときは変えない）。
		externalEnabled.value = true;

		localStorage.removeItem('miauth_session');
		localStorage.removeItem('miauth_host');

		// 外部TL同意をサーバーに記録
		prefer.commit('hataConsent.externalTl', true);
		prefer.commit('hataConsent.externalTlDate', new Date().toISOString());
		misskeyApi('hata/consent/update', { type: 'externalTl', agree: true }).catch(console.error);

		os.success();
	} catch (err) {
		console.error('MiAuth callback error:', err);
		os.alert({ type: 'error', text: accountCopy.completeFailed });
	}
}

// 旗鯖fork: どのタブでも置き続けるので、MiAuth の受け取りと同意の記録はここで行う。
onMounted(async () => {
	handleMiAuthCallback();
	loadExtFavEmojis();
	if (isLinked.value) {
		// 既存ユーザー対策: 連携済みなのに同意フラグが立っていない場合は自動で記録
		if (!prefer.s['hataConsent.externalTl']) {
			prefer.commit('hataConsent.externalTl', true);
			prefer.commit('hataConsent.externalTlDate', new Date().toISOString());
			misskeyApi('hata/consent/update', { type: 'externalTl', agree: true }).catch(console.error);
		}
		try {
			extCustomEmojis.value = await getExternalCustomEmojis();
		} catch (e) {
			// ignore
		}
	}
});
</script>
