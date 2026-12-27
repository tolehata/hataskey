<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<!-- 旗鯖fork: 設定の検索はこの根へ移動する。読み込みの間は中に「アカウントとセキュリティを開く」しか無く、そちらへ移ってしまうので、根がフォーカスを受ける。 -->
<div class="hatady-scope concrnt-ui signin-connection" data-hatady-theme="hataskey" data-connection-settings role="group" :aria-label="showCard ? copy.signinButton : copy.othersTitle" tabindex="-1" data-settings-search-focus @keydown.esc="onEscape">
	<!-- 許可が切のときは、連携があると分かるまでカードを出さない（使えない機能を一瞬見せない）。解除してカードが消えたあとの知らせも、ここに出す。 -->
	<p v-if="!showCard" class="connection-live" role="status">{{ loadState === 'loading' ? settingsCopy.checking : notice }}</p>
	<section v-else class="connection-card" :aria-labelledby="titleId">
		<!-- tabindex は、手順が終わったときや、ほかの画面から移ったときにフォーカスを置くため。 -->
		<h2 :id="titleId" ref="cardTitle" class="connection-section" tabindex="-1"><i class="ti ti-login-2" aria-hidden="true"></i>{{ copy.settingsCardTitle }}</h2>
		<p class="connection-description">{{ copy.settingsCardLead }}</p>
		<ConnectionServiceHead nested service="concrnt" :sub="step === 'waiting' ? copy.waitTitle : copy.settingsSub" :status="statusText" :muted="step !== 'waiting' && !linked" :titleId="`${id}-service`"/>
		<div class="connection-messages">
			<p class="connection-live" role="status" aria-live="polite" aria-atomic="true">{{ notice }}</p>
			<p v-if="loadState === 'loading'" class="connection-sr-only" role="status">{{ settingsCopy.checking }}</p>
			<p v-if="loadState === 'failed'" class="connection-alert" role="alert">{{ settingsCopy.loadFailed }}</p>
			<p v-else-if="step === 'idle' && error" class="connection-alert" role="alert">{{ error }}</p>
		</div>

		<div v-if="loadState === 'failed'" class="connection-actions"><button type="button" class="hy-secondary" @click="reload"><i class="ti ti-refresh" aria-hidden="true"></i>{{ i18n.ts.retry }}</button></div>

		<template v-else-if="loadState === 'ready'">
			<template v-if="linked">
				<div class="connection-identity">
					<!-- 画像は読まず、頭文字を出す。 -->
					<span class="connection-avatar signin-face" aria-hidden="true">{{ [...(linked.name ?? linked.ccid)][0] }}</span>
					<span class="connection-identity-text"><strong>{{ linked.name ?? linked.ccid }}</strong><small v-if="linked.domain">{{ linked.domain }}</small></span>
				</div>
				<div class="connection-row" data-stack="true"><span><strong>{{ copy.accountId }}</strong><small class="signin-ccid">{{ linked.ccid }}</small></span></div>
				<div class="connection-row"><span><strong>{{ copy.linkedAt }}</strong></span><span class="connection-value">{{ dateFormat.format(new Date(linked.linkedAt)) }}</span></div>
				<div class="connection-row"><span><strong>{{ copy.lastUsedAt }}</strong></span><span class="connection-value">{{ linked.lastUsedAt ? dateTimeFormat.format(new Date(linked.lastUsedAt)) : i18n.ts.unused }}</span></div>
			</template>

			<!-- パスワードで本人を確かめる（連携の開始・確認済みの ID との連携・解除）。 -->
			<form v-if="form" class="connection-confirm" :aria-labelledby="stepTitleId" :aria-busy="busy" @submit.prevent="submit">
				<h3 :id="stepTitleId">{{ form.title }}</h3>
				<p class="connection-description">{{ form.lead }}</p>
				<ConcrntVerifiedId v-if="step === 'handoff' && handoff" :ccid="handoff.ccid" :name="handoff.name" :domain="handoff.domain"/>
				<label class="connection-field" :for="passwordId">{{ copy.passwordLabel }}
					<input :id="passwordId" ref="passwordInput" v-model="passwordDraft" type="password" autocomplete="current-password webauthn" required :disabled="busy" :aria-invalid="errorField === 'password'" :aria-describedby="errorField === 'password' ? errorId : undefined"/>
				</label>
				<template v-if="$i.twoFactorEnabled">
					<label class="connection-field" :for="codeId">{{ i18n.ts.token }} ({{ i18n.ts['2fa'] }})
						<input :id="codeId" ref="codeInput" v-model="codeDraft" type="text" autocomplete="one-time-code" autocapitalize="off" required :spellcheck="false" :inputmode="backupCode ? undefined : 'numeric'" :disabled="busy" :aria-invalid="errorField === 'code'" :aria-describedby="errorField === 'code' ? errorId : undefined"/>
					</label>
					<button type="button" class="signin-text-button" @click="backupCode = !backupCode">{{ backupCode ? i18n.ts.useTotp : i18n.ts.useBackupCode }}</button>
				</template>
				<p v-if="error" :id="errorId" class="connection-error" role="alert">{{ error }}</p>
				<!-- 空のままでも押せるようにする。どの欄が空かは、required を見てブラウザーが知らせ、その欄へ移す（Enter でも同じ）。 -->
				<div class="connection-actions">
					<button type="submit" class="hy-primary" :class="{ 'connection-danger-primary': step === 'unlink' }" :disabled="busy">{{ form.action }}</button>
					<button type="button" class="hy-secondary" :disabled="busy && step !== 'password'" @click="cancel">{{ i18n.ts.cancel }}</button>
				</div>
			</form>

			<div v-else-if="step === 'waiting' && approval.request.value" ref="panel" class="signin-panel" role="group" :aria-label="copy.waitTitle" tabindex="-1">
				<ConcrntApproval :request="approval.request.value" :remaining="approval.remaining.value" :view="waitView" compact/>
				<button type="button" class="hy-secondary" @click="cancel">{{ i18n.ts.cancel }}</button>
			</div>

			<!-- 拒否・期限切れ。もう一度、パスワードから始める。 -->
			<div v-else-if="step === 'expired' || step === 'denied'" class="connection-confirm">
				<div role="alert">
					<h3>{{ step === 'expired' ? copy.expiredTitle : copy.linkRefusedTitle }}</h3>
					<p class="connection-description">{{ step === 'expired' ? copy.expiredLead : copy.refusedLead }}</p>
				</div>
				<div class="connection-actions">
					<button ref="mainButton" type="button" class="hy-primary" @click="openPassword('password')">{{ copy.retry }}</button>
					<button type="button" class="hy-secondary" @click="cancel">{{ i18n.ts.cancel }}</button>
				</div>
			</div>

			<!-- 承認した ID を見せて、押してから連携する（連携・連携先の変更）。 -->
			<div v-else-if="decision" class="connection-confirm" role="group" :aria-labelledby="stepTitleId" :aria-busy="busy">
				<h3 :id="stepTitleId" ref="stepTitle" tabindex="-1">{{ decision.title }}</h3>
				<ConcrntVerifiedId :ccid="decision.proof.ccid" :name="decision.proof.name" :domain="decision.proof.domain"/>
				<p class="connection-description">{{ decision.lead }}</p>
				<div class="connection-actions">
					<button type="button" class="hy-primary" :disabled="busy" @click="decide">{{ decision.action }}</button>
					<button type="button" class="hy-secondary" :disabled="busy" @click="cancel">{{ i18n.ts.cancel }}</button>
				</div>
			</div>

			<template v-else>
				<template v-if="step === 'taken'">
					<p class="connection-error" role="alert">{{ moveBlocked ? copy.moveForbidden : copy.takenError }}</p>
					<div class="connection-actions">
						<button ref="mainButton" type="button" class="hy-primary" @click="openPassword('password')">{{ copy.applyAnotherAccount }}</button>
						<button v-if="moveProof" type="button" class="hy-secondary" @click="openMove">{{ copy.moveAction }}</button>
					</div>
				</template>
				<div v-else-if="linked || !unavailable" class="connection-actions">
					<button v-if="linked" ref="mainButton" type="button" class="hy-secondary connection-danger" @click="openPassword('unlink')"><i class="ti ti-unlink" aria-hidden="true"></i>{{ copy.unlinkAction }}</button>
					<button v-else ref="mainButton" type="button" class="hy-primary" @click="openPassword('password')"><i class="ti ti-link" aria-hidden="true"></i>{{ accountCopy.link }}</button>
				</div>
				<details class="connection-details">
					<summary><i class="ti ti-help-circle" aria-hidden="true"></i>{{ copy.detailsSummary }}</summary>
					<p>{{ copy.detailsBody }}</p>
				</details>
			</template>
		</template>
	</section>

	<section class="connection-card" :aria-labelledby="othersTitleId">
		<h2 :id="othersTitleId" ref="othersTitle" class="connection-section" tabindex="-1"><i class="ti ti-key" aria-hidden="true"></i>{{ copy.othersTitle }}</h2>
		<div v-for="item in others" :key="item.label" class="connection-row"><span><strong>{{ item.label }}</strong><small>{{ item.sub }}</small></span><span class="connection-value">{{ item.value }}</span></div>
		<div class="connection-actions"><MkA class="hy-secondary" :to="securityPath">{{ copy.openSecurity }}<i class="ti ti-arrow-right" aria-hidden="true"></i></MkA></div>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, useId, useTemplateRef, watch } from 'vue';
import type * as Misskey from 'misskey-js';
import ConnectionServiceHead from '@/components/external-account/ConnectionServiceHead.vue';
import ConcrntApproval from '@/components/concrnt/ConcrntApproval.vue';
import ConcrntVerifiedId from '@/components/concrnt/ConcrntVerifiedId.vue';
import { useConcrntApproval } from '@/utility/concrnt-signin/approval.js';
import { approvalView } from '@/utility/concrnt-signin/approval-view.js';
import { effectiveDeadlineMs } from '@/utility/concrnt-signin/lifetime.js';
import { clearPendingLink, readPendingLink } from '@/utility/concrnt-signin/pending-link.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { deviceKind } from '@/utility/device-kind.js';
import { isHataPwaStandalone } from '@/utility/hata-pwa-suggest.js';
import { dateTimeFormat as baseDateTimeFormat } from '@/utility/intl-const.js';
import { ensureSignin } from '@/i.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import '@/components/hatady-fonts.scss';
import '@/components/concrnt/concrnt-ui.css';

// 旗鯖fork: 外部アカウント連携の「ログイン」のタブ。コンカレントでのログインに使うアカウントの連携・変更・解除と、ほかのログイン方法の状態。
// パスワード・確認コード・pollToken・引換券は、この部品の変数にだけ置く。画面・URL・保存・ログ・エラーの文には出さない。
type Show = Misskey.Endpoints['hata/concrnt/signin/show']['res'];
type LinkStatus = Misskey.Endpoints['hata/concrnt/signin/link-status']['res'];
type Step = 'idle' | 'password' | 'waiting' | 'expired' | 'denied' | 'confirm' | 'taken' | 'move' | 'handoff' | 'unlink';
type FormStep = Extract<Step, 'password' | 'handoff' | 'unlink'>;

// 旗鯖fork: 「セキュリティを開く」の行き先。新しい設定画面のパネルは、新しい画面のページを渡す
withDefaults(defineProps<{
	securityPath?: string;
}>(), {
	securityPath: '/settings/security',
});

const INCORRECT_PASSWORD = '932c904e-9460-45b7-9ce6-7ed33be7eb2c';
const INCORRECT_TOTP = 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f';
const REQUEST_EXPIRED = '844e17d8-d336-4e51-b4c8-261573aec72c';
const PROOF_EXPIRED = 'eb3ea5f0-0356-4771-824d-01361da2e05b';
const ALREADY_HAS_LINK = 'da307ac4-854f-4cbc-b9ff-e15eaca83851';
const MOVE_FORBIDDEN = '1b6efe8c-77a5-4360-a45d-50cf667e695e';
const UNAVAILABLE = 'b15a57c7-50dd-474d-a475-1e964d32878b';
const RATE_LIMIT = 'd5826d14-3982-4d2e-8011-b9e9f02499ef';

const $i = ensureSignin();
const copy = i18n.ts._hata._concrnt._signin;
const settingsCopy = i18n.ts._hata._concrnt._settings;
const accountCopy = i18n.ts._hata._externalAccount;

const locale = baseDateTimeFormat.resolvedOptions().locale;
const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
const dateTimeFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' });

const id = useId();
const titleId = `${id}-title`;
const othersTitleId = `${id}-others`;
const stepTitleId = `${id}-step`;
const passwordId = `${id}-password`;
const codeId = `${id}-code`;
const errorId = `${id}-error`;
const cardTitle = useTemplateRef<HTMLElement>('cardTitle');
const othersTitle = useTemplateRef<HTMLElement>('othersTitle');
const stepTitle = useTemplateRef<HTMLElement>('stepTitle');
const panel = useTemplateRef<HTMLElement>('panel');
const mainButton = useTemplateRef<HTMLButtonElement>('mainButton');
const passwordInput = useTemplateRef<HTMLInputElement>('passwordInput');
const codeInput = useTemplateRef<HTMLInputElement>('codeInput');

const loadState = ref<'loading' | 'failed' | 'ready'>('loading');
const info = shallowRef<Show | null>(null);
const step = ref<Step>('idle');
const busy = ref(false);
const error = ref('');
const errorField = ref<'password' | 'code' | null>(null);
const notice = ref('');
const passwordDraft = ref('');
const codeDraft = ref('');
const backupCode = ref(false);
/** 未連携の画面で確認した、このアカウントと連携する ID */
const handoff = shallowRef<Misskey.entities.ConcrntProof | null>(null);
/** 連携先を変更するための引換券と、その ID */
const moveProof = shallowRef<Misskey.entities.ConcrntProof | null>(null);
const moveBlocked = ref(false);
/** 開いている間に、サーバーで許可が切られた。連携はできないので「連携する」を出さない */
const unavailable = ref(false);
/** 承認した ID と連携するための引換券。だれの ID かを見て「連携する」を押すまで、連携しない */
const linkProof = shallowRef<Misskey.entities.ConcrntProof | null>(null);
let linkProofTimer: number | null = null;

const linked = computed(() => info.value?.linked === true ? info.value : null);
// 読み込めなかったときは、連携が無いと言い切れないので、許可が切でもカードを出す。
const showCard = computed(() => instance.enableConcrntSignin || linked.value != null || loadState.value === 'failed');
const statusText = computed(() => {
	if (step.value === 'waiting' || loadState.value === 'loading') return copy.settingsChecking;
	if (loadState.value === 'failed') return settingsCopy.statusOffline;
	return linked.value != null ? accountCopy.statusLinked : accountCopy.statusUnlinked;
});

const form = computed<{ title: string; lead: string; action: string } | null>(() => {
	switch (step.value) {
		case 'password': return { title: copy.confirmTitle, lead: copy.confirmLead, action: copy.continue };
		case 'handoff': return { title: copy.linkConfirmTitle, lead: copy.linkConfirmLead, action: accountCopy.link };
		case 'unlink': return { title: copy.unlinkTitle, lead: copy.unlinkLead, action: copy.unlinkAction };
		default: return null;
	}
});
const decision = computed<{ title: string; lead: string; action: string; proof: Misskey.entities.ConcrntProof; endpoint: 'hata/concrnt/signin/link-confirm' | 'hata/concrnt/signin/link-move' } | null>(() => {
	if (step.value === 'confirm' && linkProof.value != null) return { title: copy.linkCheckTitle, lead: copy.linkCheckLead, action: accountCopy.link, proof: linkProof.value, endpoint: 'hata/concrnt/signin/link-confirm' };
	if (step.value === 'move' && moveProof.value != null) return { title: copy.moveTitle, lead: copy.moveLead, action: copy.moveAction, proof: moveProof.value, endpoint: 'hata/concrnt/signin/link-move' };
	return null;
});
const canSubmit = computed(() => passwordDraft.value !== '' && (!$i.twoFactorEnabled || codeDraft.value !== ''));

const others = computed(() => [
	{ label: copy.otherPassword, sub: copy.otherPasswordSub, value: copy.otherPasswordSet },
	// パスキーだけでのログインは、パスワードレスログインを有効にしたときだけ使える
	{ label: copy.otherPasskey, sub: copy.otherPasskeySub, value: !$i.securityKeys ? copy.otherPasskeyNone : $i.usePasswordLessLogin ? copy.otherPasskeySet : copy.otherPasskeySecondFactor },
	{ label: copy.otherTwoFactor, sub: copy.otherTwoFactorSub, value: $i.twoFactorEnabled ? copy.otherTwoFactorOn : copy.otherTwoFactorOff },
]);

const waitView = approvalView({ purpose: 'link', mobile: deviceKind !== 'desktop', standalone: isHataPwaStandalone(window) });

// 画面を離れる・取り消すたびに進める。前の返事は、これが変わっていれば使わない。
let generation = 0;
/** link-start に渡すまでの間だけ持つ */
let credentials: { password: string; token?: string } | null = null;

const approval = useConcrntApproval<LinkStatus>({
	start: () => {
		const body = credentials;
		credentials = null;
		if (body == null) return Promise.reject(new Error('no credentials'));
		return misskeyApi('hata/concrnt/signin/link-start', body);
	},
	poll: pollToken => misskeyApi('hata/concrnt/signin/link-status', { pollToken }),
	onResult,
	onError: onApprovalError,
});

const errorIdOf = (err: unknown) => (err as { id?: unknown } | null | undefined)?.id;

function clearSecrets(): void {
	credentials = null;
	passwordDraft.value = '';
	codeDraft.value = '';
	// 描き直しを待たずに、欄からも消す
	if (passwordInput.value) passwordInput.value.value = '';
	if (codeInput.value) codeInput.value.value = '';
}

function dropLinkProof(): void {
	linkProof.value = null;
	if (linkProofTimer != null) window.clearTimeout(linkProofTimer);
	linkProofTimer = null;
}

/** 手順を替える。前の手順の返事・秘密・エラーは、どれも次へ持ち越さない */
function setStep(next: Step): void {
	generation++;
	approval.stop();
	clearSecrets();
	if (next !== 'taken' && next !== 'move') {
		moveProof.value = null;
		moveBlocked.value = false;
	}
	if (next !== 'handoff') handoff.value = null;
	dropLinkProof();
	unavailable.value = false;
	backupCode.value = false;
	busy.value = false;
	error.value = '';
	errorField.value = null;
	notice.value = '';
	step.value = next;
}

async function focus(target: { value: HTMLElement | null }): Promise<void> {
	await nextTick();
	target.value?.focus();
}

async function fetchInfo(): Promise<Show | null> {
	const gen = generation;
	const res = await misskeyApi('hata/concrnt/signin/show', {}).catch(() => null);
	return gen === generation ? res : null;
}

/** 読み込みの途中で手順が替わったり、画面を離れたりしたら false */
async function load(): Promise<boolean> {
	setStep('idle');
	loadState.value = 'loading';
	const gen = generation;
	const res = await fetchInfo();
	if (gen !== generation) return false;
	info.value = res;
	loadState.value = res != null ? 'ready' : 'failed';
	if (res == null) return true;
	if (res.linked) {
		// 1 つのアカウントに連携は 1 つ。先に連携していれば、引き継いだ ID は使えない
		clearPendingLink();
		return true;
	}
	const pending = instance.enableConcrntSignin ? readPendingLink($i.id) : null;
	if (pending == null) return true;
	if (pending === 'expired') {
		// ログインしている間に期限が過ぎた
		error.value = copy.applyTicketExpired;
		return true;
	}
	setStep('handoff');
	handoff.value = pending;
	return true;
}

/** 知らせて、見出しへ戻す */
async function announce(message: string): Promise<void> {
	const gen = generation;
	// 知らせの入れ物を先に描き、あとから字を入れる（読み上げを確かにする）
	await nextTick();
	if (gen !== generation) return;
	notice.value = message;
	(showCard.value ? cardTitle : othersTitle).value?.focus();
}

/** 連携・解除が済んだあと */
async function complete(res: Show, message: string): Promise<void> {
	setStep('idle');
	clearPendingLink();
	info.value = res;
	await announce(message);
}

/** 「再試行」。押したボタンは消えるので、見出しへ戻す */
async function reload(): Promise<void> {
	if (await load()) await announce('');
}

/** 連携が済んだ。連携した日などを読み直して出す。読み直せなくても、連携したことは知らせる */
async function finishLink(): Promise<void> {
	if (await load()) await announce(linked.value != null || loadState.value === 'failed' ? settingsCopy.linkedNotice : '');
}

/** このアカウントは、ほかの画面などで先に連携していた。読み直して出す */
async function showExisting(): Promise<void> {
	if (await load()) await announce(linked.value != null ? i18n.ts._hata._customSettings._general.linked : '');
}

function openPassword(next: 'password' | 'unlink'): void {
	setStep(next);
	void focus(passwordInput);
}

function openMove(): void {
	setStep('move');
	void focus(stepTitle);
}

function showIdleError(message: string): void {
	setStep('idle');
	error.value = message;
	void focus(mainButton);
}

/** 許可が切られた。引き継いだ ID は、入に戻ったときのために残す */
function showUnavailable(): void {
	setStep('idle');
	unavailable.value = true;
	error.value = copy.unavailable;
	void focus(cardTitle);
}

function cancel(): void {
	if (step.value === 'handoff') clearPendingLink();
	setStep('idle');
	void focus(mainButton);
}

function onEscape(ev: KeyboardEvent): void {
	// 変換中の Esc は、変換の取り消し。確認済みの ID は取り消すと失われるので、キャンセルのボタンでだけ捨てる
	if (ev.isComposing || step.value === 'idle' || step.value === 'handoff' || (busy.value && step.value !== 'password')) return;
	cancel();
}

function messageOf(err: unknown, atStart: boolean): string {
	switch (errorIdOf(err)) {
		case INCORRECT_PASSWORD: return i18n.ts.incorrectPassword;
		case INCORRECT_TOTP: return i18n.ts.incorrectTotp;
		case RATE_LIMIT: return i18n.ts.rateLimitExceeded;
		case undefined: return atStart ? copy.startFailed : settingsCopy.actionFailed;
		default: return settingsCopy.actionFailed;
	}
}

/** 同じ画面に残り、知らせて、直す欄へ戻す */
function showFormError(err: unknown, atStart = false): void {
	const errId = errorIdOf(err);
	busy.value = false;
	error.value = messageOf(err, atStart);
	errorField.value = errId === INCORRECT_PASSWORD ? 'password' : errId === INCORRECT_TOTP ? 'code' : null;
	void focus(errorField.value === 'code' ? codeInput : passwordInput);
}

async function submit(): Promise<void> {
	if (busy.value || !canSubmit.value || form.value == null) return;
	const at = step.value as FormStep;
	const proofToken = handoff.value?.proofToken;
	const body = { password: passwordDraft.value, ...($i.twoFactorEnabled ? { token: codeDraft.value } : {}) };
	clearSecrets();
	busy.value = true;
	error.value = '';
	errorField.value = null;
	notice.value = '';
	if (at === 'password') await startLink(body);
	else if (at === 'unlink') await unlink(body);
	else if (proofToken != null) await linkHandoff({ ...body, proofToken });
}

async function startLink(body: { password: string; token?: string }): Promise<void> {
	const gen = generation;
	credentials = body;
	await approval.begin();
	if (gen !== generation) return;
	if (approval.phase.value === 'waiting') {
		busy.value = false;
		step.value = 'waiting';
		void focus(panel);
	} else if (approval.phase.value === 'start-failed' && busy.value) {
		// API のエラーは onApprovalError が出す。ここに来るのは通信の失敗だけ
		showFormError(null, true);
	}
}

function onResult(result: Exclude<LinkStatus, { status: 'pending' }>): void {
	switch (result.status) {
		case 'linked':
			void finishLink();
			break;
		case 'confirm':
			showLinkCheck(result);
			break;
		case 'taken':
			showTaken(result.movable ? result : null, !result.movable);
			break;
		default:
			setStep('denied');
			void focus(mainButton);
	}
}

function onApprovalError(err: unknown): void {
	const errId = errorIdOf(err);
	if (errId === ALREADY_HAS_LINK) void showExisting();
	else if (errId === UNAVAILABLE) showUnavailable();
	else if (approval.request.value == null) showFormError(err, true); // link-start の失敗
	else if (errId === REQUEST_EXPIRED) showExpired();
	else showIdleError(messageOf(err, true));
}

function showExpired(): void {
	setStep('expired');
	void focus(mainButton);
}

watch(approval.phase, phase => {
	if (phase === 'expired') showExpired();
});

function showLinkCheck(proof: Misskey.entities.ConcrntProof): void {
	setStep('confirm');
	linkProof.value = proof;
	const now = Date.now();
	linkProofTimer = window.setTimeout(() => {
		// 送ったあとは、返事で決める
		if (!busy.value) showIdleError(copy.applyTicketExpired);
	}, effectiveDeadlineMs(proof.proofExpiresAt, now) - now);
	void focus(stepTitle);
}

function showTaken(proof: Misskey.entities.ConcrntProof | null, blocked: boolean): void {
	setStep('taken');
	moveProof.value = proof;
	moveBlocked.value = blocked;
	void focus(mainButton);
}

async function linkHandoff(body: { password: string; token?: string; proofToken: string }): Promise<void> {
	const gen = generation;
	try {
		const result = await misskeyApi('hata/concrnt/signin/link', body);
		// 結果が出たら、この引換券はもう使えない。画面を離れたあとでも捨てる
		clearPendingLink();
		if (gen !== generation) return;
		// この引換券では変更できない。変更は、もう一度アプリで確認してから選ぶ
		if (result.status === 'taken') showTaken(null, false);
		else await finishLink();
	} catch (err) {
		if (gen !== generation) return;
		switch (errorIdOf(err)) {
			case INCORRECT_PASSWORD:
			case INCORRECT_TOTP:
			case RATE_LIMIT:
				showFormError(err);
				break;
			case UNAVAILABLE:
				showUnavailable();
				break;
			case PROOF_EXPIRED:
				clearPendingLink();
				showIdleError(copy.applyTicketExpired);
				break;
			case ALREADY_HAS_LINK:
				await showExisting();
				break;
			default:
				// 連携は済んだのに、返事だけ届かなかったことがある
				if (!await finishIf(true, settingsCopy.linkedNotice) && gen === generation) showFormError(err);
		}
	}
}

async function decide(): Promise<void> {
	if (busy.value || decision.value == null) return;
	const { endpoint, proof: { proofToken } } = decision.value;
	const gen = generation;
	busy.value = true;
	try {
		const result = await misskeyApi(endpoint, { proofToken });
		if (gen !== generation) return;
		// 確認の間に、ほかの人か申請と連携されていた。この引換券では変更できない
		if (result.status === 'taken') showTaken(null, false);
		else await finishLink();
	} catch (err) {
		if (gen !== generation) return;
		// 引換券はもう使えないかもしれないので、どの失敗でも連携の最初からやり直す
		switch (errorIdOf(err)) {
			case MOVE_FORBIDDEN:
				showTaken(null, true);
				break;
			case UNAVAILABLE:
				showUnavailable();
				break;
			case PROOF_EXPIRED:
				showIdleError(copy.applyTicketExpired);
				break;
			case ALREADY_HAS_LINK:
				await showExisting();
				break;
			default:
				if (!await finishIf(true, settingsCopy.linkedNotice) && gen === generation) showIdleError(messageOf(err, false));
		}
	}
}

async function unlink(body: { password: string; token?: string }): Promise<void> {
	const gen = generation;
	try {
		await misskeyApi('hata/concrnt/signin/unlink', body);
		if (gen === generation) await complete({ linked: false }, copy.unlinkedNotice);
	} catch (err) {
		if (gen !== generation) return;
		const known = [INCORRECT_PASSWORD, INCORRECT_TOTP, RATE_LIMIT].some(v => v === errorIdOf(err));
		// 解除は済んだのに、失敗が返ることがある
		if (!known && (await finishIf(false, copy.unlinkedNotice) || gen !== generation)) return;
		showFormError(err);
	}
}

/** 失敗のあとに読み直し、連携の有無が望んだとおりになっていれば済んだことにする */
async function finishIf(wanted: boolean, message: string): Promise<boolean> {
	const res = await fetchInfo();
	if (res == null || res.linked !== wanted) return false;
	await complete(res, message);
	return true;
}

onMounted(() => { void load(); });

// KeepAlive で残ったページ。離れたら取得をやめて入力を消し、戻ったら読み直す。
let left = false;
onDeactivated(() => {
	left = true;
	setStep('idle');
});
onActivated(() => {
	if (!left) return; // 初めて開いたときは onMounted が行う
	left = false;
	void load();
});
onBeforeUnmount(() => setStep('idle'));
</script>
