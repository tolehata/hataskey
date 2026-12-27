<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div class="hatady-scope concrnt-ui" data-hatady-theme="hataskey" data-connection-settings @keydown.esc="onEscape">
	<div class="connection-settings">
		<section v-if="section !== 'login'" class="connection-card" :aria-labelledby="titleId">
			<ConnectionServiceHead service="concrnt" :sub="headSub" :status="statusText" :muted="statusMuted" :titleId="titleId"/>
			<!-- 旗鯖fork: 知らせとエラーは、どの連携先のものか分かるよう、このカードの見出しの下に出す。 -->
			<div class="connection-messages">
				<p class="connection-live" role="status" aria-live="polite" aria-atomic="true">{{ notice }}</p>
				<!-- 旗鯖fork: 状態を読み込むまでの知らせは、見出しの状態と重ねず読み上げにだけ出す。 -->
				<p v-if="!concrntState.initialized" class="connection-sr-only" role="status">{{ settingsCopy.checking }}</p>
				<p v-if="error" :id="errorId" class="connection-alert" role="alert">{{ error }}</p>
				<p v-else-if="!linked && concrntState.error" class="connection-alert" role="alert">{{ concrntState.error }}</p>
			</div>

			<div v-if="section === 'account' && step !== 0" class="connection-confirm" :aria-busy="busy">
				<ol class="connection-steps" :aria-label="settingsCopy.steps">
					<li :aria-current="step === 1 ? 'step' : undefined"><b>1</b>{{ settingsCopy.stepServer }}</li>
					<li :aria-current="step === 2 ? 'step' : undefined"><b>2</b>{{ settingsCopy.stepAuth }}</li>
					<li :aria-current="step === 3 ? 'step' : undefined"><b>3</b>{{ settingsCopy.stepConfirm }}</li>
				</ol>
				<form v-if="step === 1" @submit.prevent="checkDomain">
					<h3><i class="ti ti-world" aria-hidden="true"></i>{{ settingsCopy.domainHeading }}</h3>
					<p class="connection-description">{{ settingsCopy.domainLead }}</p>
					<label class="connection-field" :for="domainId">{{ settingsCopy.domainLabel }}
						<input :id="domainId" ref="domainInput" v-model="domainDraft" type="text" inputmode="url" autocomplete="off" autocapitalize="off" :spellcheck="false" placeholder="social.example" :disabled="busy" :aria-invalid="!!error" :aria-describedby="error ? errorId : undefined"/>
					</label>
					<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ settingsCopy.domainNote }}</span></p>
					<div class="connection-actions"><button type="button" class="hy-secondary" :disabled="busy" @click="cancelLink">{{ settingsCopy.back }}</button><button type="submit" class="hy-primary" :disabled="busy || !domainDraft.trim()">{{ busy ? settingsCopy.checkingShort : settingsCopy.checkServer }}<i class="ti ti-arrow-right" aria-hidden="true"></i></button></div>
				</form>
				<form v-else-if="step === 2" @submit.prevent="connect">
					<h3><i class="ti ti-key" aria-hidden="true"></i>{{ settingsCopy.subkeyHeading }}</h3>
					<ConcrntServerIdentity v-if="checkedServer" :server="checkedServer"/>
					<p :id="secretHelpId" class="connection-note"><i class="ti ti-lock" aria-hidden="true"></i><span>{{ settingsCopy.subkeyNote }}</span></p>
					<label class="connection-field" :for="secretId">{{ settingsCopy.subkeyLabel }}
						<input :id="secretId" ref="secretInput" v-model="secretDraft" type="password" autocomplete="off" autocapitalize="off" :spellcheck="false" :disabled="busy" :aria-invalid="!!error" :aria-describedby="error ? secretHelpId + ' ' + errorId : secretHelpId" @paste="pasteSecret"/>
					</label>
					<fieldset class="connection-choice-group" :disabled="busy">
						<legend>{{ settingsCopy.saveHeading }}</legend>
						<label class="connection-choice"><input v-model="saveDraft" data-settings-search-key="link-save-device" type="radio" :name="saveGroup" value="device"/><span><strong>{{ settingsCopy.saveDeviceDefault }}</strong><small>{{ settingsCopy.saveDeviceNote }}</small></span></label>
						<label class="connection-choice"><input v-model="saveDraft" data-settings-search-key="link-save-session" type="radio" :name="saveGroup" value="session"/><span><strong>{{ settingsCopy.saveSession }}</strong><small>{{ settingsCopy.saveSessionNote }}</small></span></label>
					</fieldset>
					<p class="connection-note"><i class="ti ti-device-desktop" aria-hidden="true"></i><span>{{ settingsCopyX.saveScopeNote({ localInstanceName }) }}</span></p>
					<div class="connection-actions"><button type="button" class="hy-secondary" :disabled="busy" @click="backToDomain">{{ settingsCopy.backToServer }}</button><button type="button" class="hy-secondary" :disabled="busy" @click="cancelLink">{{ settingsCopy.cancel }}</button><button type="submit" class="hy-primary" :disabled="busy || !secretDraft.trim()">{{ busy ? settingsCopy.checkingAuth : settingsCopy.linkWithSubkey }}</button></div>
				</form>
				<div v-else class="connection-empty">
					<i class="ti ti-circle-check" aria-hidden="true"></i><h3>{{ settingsCopy.linked }}</h3>
					<p class="connection-description">{{ activeProfile?.name || 'Concrnt' }}</p>
					<ConcrntServerIdentity v-if="linkedServer" :server="linkedServer" centered/>
					<dl class="connection-account-id"><dt>{{ settingsCopy.accountId }}</dt><dd>{{ concrntState.connection?.ccid }}</dd></dl>
					<div class="connection-actions"><button ref="completedButton" type="button" class="hy-primary" @click="finishLink">{{ settingsCopy.goToSettings }}<i class="ti ti-arrow-right" aria-hidden="true"></i></button></div>
				</div>
			</div>

			<template v-else>
				<div v-if="linked && statusExplanation" class="connection-alert" role="alert">
					<strong>{{ statusLabel }}</strong><p>{{ statusExplanation }}</p>
					<div class="connection-actions"><button type="button" class="hy-secondary" :disabled="busy" @click="concrntState.status === 'reauth' ? requestReenter() : recheck()">{{ concrntState.status === 'reauth' ? settingsCopy.reenterSubkey : settingsCopy.checkAgain }}</button></div>
				</div>

				<template v-if="section === 'account'">
					<template v-if="!linked">
						<p class="connection-description">{{ settingsCopy.linkLead }}</p>
						<p class="connection-description">{{ settingsCopyX.linkLimit({ localInstanceName }) }}</p>
						<div class="connection-actions"><button ref="linkButton" type="button" class="hy-primary" :disabled="busy || !concrntState.initialized" @click="beginLink"><i class="ti ti-link" aria-hidden="true"></i>{{ accountCopy.link }}</button></div>
					</template>
					<template v-else>
						<div class="connection-identity">
							<img v-if="activeAvatar" :src="activeAvatar" class="connection-avatar" alt=""/>
							<span v-else class="connection-avatar"><i class="ti ti-user" aria-hidden="true"></i></span>
							<div class="connection-identity-text"><strong>{{ activeProfile?.name || 'Concrnt' }}</strong><ConcrntServerIdentity v-if="linkedServer" :server="linkedServer"/></div>
						</div>
						<label class="connection-row"><span><strong>{{ settingsCopy.enable }}</strong><small>{{ settingsCopy.enableNote }}</small></span><span class="connection-switch"><input type="checkbox" role="switch" :aria-label="settingsCopy.enable" :checked="concrntState.settings.enabled" :disabled="busy" @change="updateBoolean('enabled', $event)"/></span></label>
						<p v-if="!concrntState.settings.enabled" class="connection-note"><i class="ti ti-player-pause" aria-hidden="true"></i><span>{{ settingsCopy.pausedNote }}</span></p>
						<div class="connection-actions"><button type="button" class="hy-secondary" :disabled="busy || !concrntState.settings.enabled" @click="recheck"><i class="ti ti-refresh" aria-hidden="true"></i>{{ settingsCopy.checkConnection }}</button><button type="button" class="hy-secondary connection-danger" :disabled="busy" @click="openConfirmation('unlink', $event)"><i class="ti ti-unlink" aria-hidden="true"></i>{{ settingsCopy.unlinkDevice }}</button></div>
						<div v-if="confirmation === 'unlink'" class="connection-confirm" role="group" :aria-labelledby="confirmTitleId">
							<h3 :id="confirmTitleId">{{ settingsCopy.unlinkQuestion }}</h3><p class="connection-description">{{ settingsCopyX.unlinkNote({ localInstanceName }) }}</p>
							<div class="connection-actions"><button ref="cancelConfirmButton" type="button" class="hy-secondary" :disabled="busy" @click="closeConfirmation">{{ settingsCopy.keep }}</button><button type="button" class="hy-secondary connection-danger" :disabled="busy" @click="confirmUnlink">{{ settingsCopy.unlink }}</button></div>
						</div>
						<details class="connection-details">
							<summary>{{ settingsCopy.connectionHeading }}</summary>
							<div class="connection-row" data-stack="true"><span><strong>{{ settingsCopy.stepServer }}</strong><small>Concrnt v2</small></span><ConcrntServerIdentity v-if="linkedServer" :server="linkedServer"/></div>
							<dl class="connection-account-id"><dt>{{ settingsCopy.accountId }}</dt><dd>{{ concrntState.connection?.ccid }}</dd></dl>
							<fieldset class="connection-choice-group" :disabled="busy">
								<legend>{{ settingsCopy.saveHeading }}</legend>
								<label class="connection-choice"><input type="radio" :aria-label="settingsCopy.saveDevice" :name="saveGroup" value="device" :checked="concrntState.settings.save === 'device'" @change="updateSave('device', $event)"/><span><strong>{{ settingsCopy.saveDevice }}</strong><small>{{ settingsCopy.saveDeviceNote }}</small></span></label>
								<label class="connection-choice"><input type="radio" :aria-label="settingsCopy.saveSession" :name="saveGroup" value="session" :checked="concrntState.settings.save === 'session'" @change="updateSave('session', $event)"/><span><strong>{{ settingsCopy.saveSession }}</strong><small>{{ settingsCopy.saveSessionNote }}</small></span></label>
							</fieldset>
							<p class="connection-note"><i class="ti ti-lock" aria-hidden="true"></i><span>{{ settingsCopyX.notBackedUp({ localInstanceName }) }}</span></p>
						</details>
					</template>
				</template>

				<template v-else-if="section === 'display' && linked">
					<h3 class="connection-section"><i class="ti ti-user" aria-hidden="true"></i>{{ settingsCopy.profileHeading }}</h3>
					<p class="connection-description">{{ settingsCopy.profileLead }}</p>
					<label class="connection-field" :for="profileId">{{ settingsCopy.profile }}<select :id="profileId" :aria-label="settingsCopy.profile" :value="concrntState.settings.profile" :disabled="busy || !concrntState.profiles.length" @change="updateProfile"><option v-if="!concrntState.profiles.length" :value="concrntState.settings.profile">{{ settingsCopy.profileUnavailable }}</option><option v-for="profile in concrntState.profiles" :key="profile.id" :value="profile.id">{{ profile.name || profile.id }}</option></select></label>
					<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ settingsCopy.profileNote }}</span></p>
					<div class="connection-actions"><MkA class="hy-primary" to="/concrnt"><i class="ti ti-arrow-right" aria-hidden="true"></i>{{ settingsCopy.open }}</MkA></div>
					<details class="connection-details">
						<summary>{{ settingsCopy.featuresHeading }}</summary>
						<div class="connection-feature"><span><i class="ti ti-layout-list" aria-hidden="true"></i>{{ settingsCopy.featureTimeline }}</span><small>{{ settingsCopy.featureTimelineNote }}</small></div>
						<div class="connection-feature"><span><i class="ti ti-pencil" aria-hidden="true"></i>{{ settingsCopy.featurePost }}</span><small>{{ settingsCopy.featurePostNote }}</small></div>
						<div class="connection-feature"><span><i class="ti ti-mood-smile" aria-hidden="true"></i>{{ settingsCopy.featureReactions }}</span><small>{{ settingsCopy.featureReactionsNote }}</small></div>
						<div class="connection-feature"><span><i class="ti ti-bell" aria-hidden="true"></i>{{ settingsCopy.notifications }}</span><small>{{ settingsCopy.featureNotificationsNote }}</small></div>
						<details class="connection-details"><summary>{{ settingsCopy.quoteHeading }}</summary><p>{{ settingsCopy.quoteNote }}</p></details>
					</details>
				</template>

				<template v-else-if="section === 'notifications' && linked">
					<h3 class="connection-section"><i class="ti ti-bell" aria-hidden="true"></i>{{ settingsCopy.notificationsHeading }}</h3>
					<div class="connection-row" data-stack="true"><span><strong>{{ settingsCopy.notificationTarget }}</strong><ConcrntServerIdentity v-if="linkedServer" :server="linkedServer"/></span><span class="connection-value">{{ activeProfile?.name || concrntState.settings.profile }}</span></div>
					<label class="connection-row"><span><strong>{{ settingsCopy.showNotifications }}</strong><small>{{ settingsCopyX.showNotificationsNote({ localInstanceName }) }}</small></span><span class="connection-switch"><input type="checkbox" role="switch" :aria-label="settingsCopy.showNotifications" :checked="concrntState.settings.notifications" :disabled="busy" @change="updateBoolean('notifications', $event)"/></span></label>
					<label class="connection-row"><span><strong>{{ settingsCopy.popup }}</strong><small>{{ settingsCopy.popupNote }}</small></span><span class="connection-switch"><input type="checkbox" role="switch" :aria-label="settingsCopy.popup" :checked="concrntState.settings.popups" :disabled="busy || !concrntState.settings.notifications" @change="updateBoolean('popups', $event)"/></span></label>
					<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ settingsCopy.readNote }}</span></p>
					<p v-if="!concrntState.settings.enabled" class="connection-note"><i class="ti ti-player-pause" aria-hidden="true"></i><span>{{ settingsCopy.pausedNotificationsNote }}</span></p>
				</template>

				<template v-else-if="section === 'data'">
					<div v-if="!linked" class="connection-actions"><button type="button" class="hy-secondary" @click="emit('openAccount')">{{ accountCopy.goToAccount }}</button></div>
					<h3 class="connection-section"><i class="ti ti-device-desktop" aria-hidden="true"></i>{{ settingsCopy.dataHeading }}</h3>
					<div class="connection-row" data-stack="true"><span><strong>{{ settingsCopy.connectionInfo }}</strong><small>{{ settingsCopy.notSynced }}</small></span><span class="connection-value">{{ connectionInfoValue }}</span></div>
					<div class="connection-row" data-stack="true"><span><strong>{{ settingsCopy.readStatus }}</strong><small>{{ settingsCopy.readStatusNote }}</small></span><span class="connection-value">{{ settingsCopy.onThisDevice }}</span></div>
					<div class="connection-row" data-stack="true"><span><strong>{{ settingsCopy.sendResults }}</strong><small>{{ settingsCopy.sendResultsNote }}</small></span><span class="connection-value">{{ settingsCopy.keptWhileNeeded }}</span></div>
					<p class="connection-note"><i class="ti ti-lock" aria-hidden="true"></i><span>{{ settingsCopyX.notInBackups({ localInstanceName }) }}</span></p>
					<h3 class="connection-section"><i class="ti ti-database" aria-hidden="true"></i>{{ settingsCopy.cacheHeading }}</h3>
					<p class="connection-description">{{ settingsCopy.cacheLead }}</p>
					<div class="connection-actions"><button type="button" class="hy-secondary" :disabled="busy" @click="openConfirmation('cache', $event)"><i class="ti ti-trash" aria-hidden="true"></i>{{ settingsCopy.clearCache }}</button></div>
					<p class="connection-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ settingsCopy.clearCacheNote }}</span></p>
					<div v-if="confirmation === 'cache'" class="connection-confirm" role="group" :aria-labelledby="confirmTitleId">
						<h3 :id="confirmTitleId">{{ settingsCopy.clearCacheQuestion }}</h3><p class="connection-description">{{ settingsCopy.clearCacheConfirmNote }}</p>
						<div class="connection-actions"><button ref="cancelConfirmButton" type="button" class="hy-secondary" :disabled="busy" @click="closeConfirmation">{{ settingsCopy.keep }}</button><button type="button" class="hy-secondary connection-danger" :disabled="busy" @click="confirmCache">{{ settingsCopy.clearCacheConfirm }}</button></div>
					</div>
				</template>

				<!-- 表示・通知のタブで、連携していないとき -->
				<div v-else class="connection-actions"><button type="button" class="hy-secondary" @click="emit('openAccount')">{{ accountCopy.goToAccount }}</button></div>
			</template>
		</section>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onDeactivated, onMounted, ref, useId, useTemplateRef, watch } from 'vue';
import { instanceName } from '@@/js/config.js';
import type { ConcrntServerInfo } from '@/utility/concrnt/server-info.js';
import ConnectionServiceHead from '@/components/external-account/ConnectionServiceHead.vue';
import type { ConnectionTab } from '@/components/external-account/connection-tabs.js';
import ConcrntServerIdentity from '@/components/concrnt/ConcrntServerIdentity.vue';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { formatConcrntConnectionError } from '@/utility/concrnt/connection-errors.js';
import { concrntAvatarUrl } from '@/utility/concrnt/media.js';
import { normalizeConcrntServerInfo } from '@/utility/concrnt/server-info.js';
import { checkConcrntDomain, clearConcrntCache, concrntState, initializeConcrnt, linkConcrnt, recheckConcrnt, unlinkConcrnt, updateConcrntSettings } from '@/utility/concrnt/runtime.js';
import { requestConcrntConsent } from '@/utility/concrnt/consent.js';
import '@/components/hatady-fonts.scss';
import './concrnt-ui.css';
const settingsCopy = i18n.ts._hata._concrnt._settings;
const settingsCopyX = i18n.tsx._hata._concrnt._settings;
const accountCopy = i18n.ts._hata._externalAccount;

// 旗鯖fork: 外部アカウント連携の設定にならべる 1 枚のカードにした。見出しとタブはページが持ち、ここは処理を変えない。
const props = defineProps<{
	section: ConnectionTab;
}>();

const emit = defineEmits<{
	/** ownFocus: 移ったあと、このカードが自分の手順の欄へフォーカスを移す */
	(ev: 'openAccount', ownFocus?: boolean): void;
}>();

const localInstanceName = computed(() => instance.name || instanceName);
const step = ref<0 | 1 | 2 | 3>(0);
const domainDraft = ref('');
const checkedDomain = ref('');
const checkedServer = ref<ConcrntServerInfo | null>(null);
const secretDraft = ref('');
const saveDraft = ref<'device' | 'session'>('device');
const localBusy = ref(false);
const error = ref('');
const notice = ref('');
const confirmation = ref<'unlink' | 'cache' | null>(null);
const busy = computed(() => localBusy.value || concrntState.busy);
const linked = computed(() => concrntState.connection != null);
const activeProfile = computed(() => concrntState.profiles.find(profile => profile.id === concrntState.settings.profile));
// 旗鯖fork: よその画像はメディアプロキシ経由で読む。
const activeAvatar = computed(() => concrntAvatarUrl(activeProfile.value?.avatarUrl));
const linkedServer = computed(() => {
	const domain = concrntState.connection?.domain;
	if (!domain) return null;
	return concrntState.server?.domain === domain ? concrntState.server : normalizeConcrntServerInfo(domain, null);
});
const statusLabels = { connected: accountCopy.statusLinked, unlinked: settingsCopy.statusUnlinked, paused: settingsCopy.statusPaused, offline: settingsCopy.statusOffline, reauth: settingsCopy.statusReauth, unknownAuth: settingsCopy.statusUnknownAuth };
const statusLabel = computed(() => statusLabels[concrntState.status]);
// 旗鯖fork: 状態をまだ読み込んでいないうちは「未連携」と言い切らない。
const statusText = computed(() => !concrntState.initialized ? settingsCopy.checking : !linked.value ? settingsCopy.statusUnlinked : statusLabel.value);
const statusMuted = computed(() => !concrntState.initialized || !linked.value || concrntState.status !== 'connected');
const connectionInfoValue = computed(() => !concrntState.initialized ? settingsCopy.checking : !linked.value ? settingsCopy.statusUnlinked : concrntState.settings.save === 'device' ? settingsCopy.saveDevice : settingsCopy.saveSession);
const headSub = computed(() => {
	if (!concrntState.initialized) return accountCopy.concrntSummary;
	if (props.section === 'display' || props.section === 'notifications') {
		if (!linked.value) return accountCopy.linkToUse;
		return `${activeProfile.value?.name || 'Concrnt'}・${concrntState.connection?.domain ?? ''}`;
	}
	if (props.section === 'data' && linked.value) return `${activeProfile.value?.name || 'Concrnt'}・${concrntState.connection?.domain ?? ''}`;
	return accountCopy.concrntSummary;
});
const statusExplanation = computed(() => {
	if (['offline', 'unknownAuth', 'reauth'].includes(concrntState.status) && concrntState.error) return concrntState.error;
	if (concrntState.status === 'offline') return settingsCopy.offlineNote;
	if (concrntState.status === 'unknownAuth') return settingsCopy.unknownAuthNote;
	if (concrntState.status === 'reauth') return settingsCopy.reauthNote;
	return '';
});
const id = useId();
const titleId = `${id}-title`;
const domainId = `${id}-domain`;
const secretId = `${id}-secret`;
const secretHelpId = `${id}-secret-help`;
const profileId = `${id}-profile`;
const errorId = `${id}-error`;
const saveGroup = `${id}-save`;
const confirmTitleId = `${id}-confirmation`;
const domainInput = useTemplateRef<HTMLInputElement>('domainInput');
const secretInput = useTemplateRef<HTMLInputElement>('secretInput');
const linkButton = useTemplateRef<HTMLButtonElement>('linkButton');
const completedButton = useTemplateRef<HTMLButtonElement>('completedButton');
const cancelConfirmButton = useTemplateRef<HTMLButtonElement>('cancelConfirmButton');
let confirmationOpener: HTMLElement | null = null;
let disposed = false;
let actionGeneration = 0;

function clearSecret() {
	secretDraft.value = '';
	if (secretInput.value) secretInput.value.value = '';
}

function pasteSecret(event: ClipboardEvent) {
	const field = secretInput.value;
	if (busy.value || !field || !event.clipboardData) return;
	const pasted = event.clipboardData.getData('text/plain');
	if (!pasted) return;
	// A password input removes line breaks; preserve copied field separators before that happens.
	event.preventDefault();
	field.setRangeText(pasted.replace(/\s+/gu, ' '), field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end');
	secretDraft.value = field.value;
}

async function beginLink() {
	if (busy.value) return;
	clearSecret();
	domainDraft.value = concrntState.connection?.domain ?? '';
	checkedDomain.value = '';
	checkedServer.value = null;
	saveDraft.value = linked.value ? concrntState.settings.save : 'device';
	confirmation.value = null;
	error.value = '';
	notice.value = '';
	step.value = 1;
	await nextTick();
	domainInput.value?.focus();
}

function resetLink() {
	actionGeneration++;
	clearSecret();
	checkedDomain.value = '';
	checkedServer.value = null;
	step.value = 0;
	error.value = '';
}

// 旗鯖fork: アカウント以外のタブで「サブキーを再入力」を押したら、アカウントのタブへ移ってから手順を始める。
let reenterPending = false;

async function requestReenter() {
	if (props.section === 'account') {
		await beginLink();
		return;
	}
	if (busy.value) return;
	reenterPending = true;
	emit('openAccount', true);
}

async function cancelLink() {
	if (busy.value) return;
	resetLink();
	await nextTick();
	linkButton.value?.focus();
}

async function backToDomain() {
	if (busy.value) return;
	clearSecret();
	checkedDomain.value = '';
	checkedServer.value = null;
	error.value = '';
	step.value = 1;
	await nextTick();
	domainInput.value?.focus();
}

async function checkDomain() {
	if (busy.value || !domainDraft.value.trim()) return;
	const generation = ++actionGeneration;
	localBusy.value = true;
	error.value = '';
	try {
		const domain = domainDraft.value.trim();
		// 旗鯖fork: 接続先へアクセスする前に、外部サーバー連携の免責事項への同意を求める。同意しなければ連携を始めない。
		if (!await requestConcrntConsent(domain)) return;
		if (disposed || generation !== actionGeneration) return;
		const server = await checkConcrntDomain(domain);
		if (disposed || generation !== actionGeneration) return;
		checkedDomain.value = server.domain;
		checkedServer.value = normalizeConcrntServerInfo(server.domain, server.meta);
		step.value = 2;
		localBusy.value = false;
		await nextTick();
		secretInput.value?.focus();
	} catch (cause) {
		if (!disposed && generation === actionGeneration) error.value = formatConcrntConnectionError(cause, 'server');
	} finally {
		if (!disposed && generation === actionGeneration) localBusy.value = false;
	}
}

async function connect() {
	if (busy.value || !checkedDomain.value || !secretDraft.value.trim()) return;
	if (!/^concrnt-subkey\s/.test(secretDraft.value.trim())) {
		error.value = settingsCopy.subkeyInvalid;
		clearSecret();
		secretInput.value?.focus();
		return;
	}
	const generation = ++actionGeneration;
	localBusy.value = true;
	error.value = '';
	try {
		const pending = linkConcrnt(secretDraft.value.trim(), checkedDomain.value, saveDraft.value);
		clearSecret();
		await pending;
		if (disposed || generation !== actionGeneration) return;
		if (!concrntState.connection) throw new Error('Connection was not confirmed');
		step.value = 3;
		notice.value = settingsCopy.linkedNotice;
		await nextTick();
		completedButton.value?.focus();
	} catch {
		if (!disposed && generation === actionGeneration) error.value = concrntState.error || settingsCopy.linkFailed;
	} finally {
		clearSecret();
		if (!disposed && generation === actionGeneration) localBusy.value = false;
	}
}

function finishLink() {
	clearSecret();
	checkedDomain.value = '';
	step.value = 0;
}

// 旗鯖fork: タブを替えたとき。確認中（busy）の連携は止めず、待機中の手順だけをサブキーごと片付ける（フォーカスは動かさない）。
watch(() => props.section, section => {
	const reenter = reenterPending && section === 'account';
	reenterPending = false;
	confirmation.value = null;
	error.value = '';
	notice.value = '';
	// サブキーは、確認中でも必ず消す（走っている連携は止めない）。
	clearSecret();
	if ((step.value === 1 || step.value === 2) && !busy.value) resetLink();
	if (reenter) void beginLink();
});

async function perform(action: () => Promise<void> | void, success: string) {
	if (busy.value) return false;
	localBusy.value = true;
	error.value = '';
	notice.value = '';
	try {
		await action();
		if (disposed) return false;
		notice.value = success;
		return true;
	} catch {
		if (!disposed) error.value = concrntState.error || settingsCopy.actionFailed;
		return false;
	} finally {
		if (!disposed) localBusy.value = false;
	}
}

function updateBoolean(key: 'enabled' | 'notifications' | 'popups', event: Event) {
	const input = event.target as HTMLInputElement;
	const checked = input.checked;
	input.checked = concrntState.settings[key];
	return perform(() => updateConcrntSettings({ [key]: checked }), settingsCopy.saved);
}

function updateSave(save: 'device' | 'session', event: Event) {
	const fieldset = (event.target as HTMLInputElement).closest('fieldset');
	for (const input of fieldset?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? []) {
		input.checked = input.value === concrntState.settings.save;
	}
	return perform(() => updateConcrntSettings({ save }), settingsCopy.saveChanged);
}

function updateProfile(event: Event) {
	const select = event.target as HTMLSelectElement;
	const profile = select.value;
	select.value = concrntState.settings.profile;
	return perform(() => updateConcrntSettings({ profile }), settingsCopy.profileChanged);
}

function recheck() {
	if (!concrntState.settings.enabled) return;
	return perform(async () => {
		await recheckConcrnt();
		if (concrntState.status !== 'connected') throw new Error('Connection was not confirmed');
	}, settingsCopy.checked);
}

async function openConfirmation(action: 'unlink' | 'cache', event: Event) {
	if (busy.value) return;
	confirmationOpener = event.currentTarget as HTMLElement;
	confirmation.value = action;
	error.value = '';
	await nextTick();
	cancelConfirmButton.value?.focus();
}

async function closeConfirmation() {
	if (busy.value) return;
	confirmation.value = null;
	await nextTick();
	if (confirmationOpener?.isConnected) confirmationOpener.focus();
}

async function confirmUnlink() {
	if (!await perform(() => unlinkConcrnt(), settingsCopy.unlinked)) return;
	clearSecret();
	confirmation.value = null;
	await nextTick();
	linkButton.value?.focus();
}

async function confirmCache() {
	if (!await perform(() => clearConcrntCache(), settingsCopy.cacheCleared)) return;
	await closeConfirmation();
}

function onEscape() {
	if (busy.value) return;
	if (confirmation.value) closeConfirmation();
	else if ((step.value === 1 || step.value === 2) && props.section === 'account') cancelLink();
}

onMounted(async () => {
	try { await initializeConcrnt(); } catch {
		if (!disposed) error.value = concrntState.error || settingsCopy.loadFailed;
	}
});
// 旗鯖fork: KeepAlive で隠れたページにサブキーを残さない。走っている連携は渡したあとなので止まらない。
onDeactivated(clearSecret);
onBeforeUnmount(() => {
	disposed = true;
	reenterPending = false;
	actionGeneration++;
	clearSecret();
});
</script>
