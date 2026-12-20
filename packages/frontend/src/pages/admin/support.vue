<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 700px; --MI_SPACER-min: 16px; --MI_SPACER-max: 32px;">
		<SearchMarker path="/admin/support" :label="i18n.ts._hata._admin._support.title" :keywords="['Hatask', '支援情報', '支援者', '特典']" icon="ti ti-heart-handshake">
			<MkLoading v-if="loading"/>
			<div v-else-if="!draft" class="_gaps_m">
				<p role="alert">{{ copy.loadFailed }}</p>
				<MkButton @click="loadSettings">{{ copy.retry }}</MkButton>
			</div>
			<div v-else class="_gaps_l" :class="$style.root">
				<section class="_gaps_m">
					<h2 :class="$style.heading"><i class="ti ti-heart-handshake" aria-hidden="true"></i> {{ copy.information }}</h2>
					<p :class="$style.description">{{ copy.description }}</p>
					<!-- 旗鯖fork: Hatask 統合の段階④。統合ホームの支援の欄はここではなく「Apps のカルーセル」で決める（保存先がカルーセルの設定のため） -->
					<div :class="$style.elsewhere" role="note" data-support-home-column-note>
						<i class="ti ti-info-circle" aria-hidden="true"></i>
						<p>{{ copy.homeColumnNote }}</p>
						<MkA to="/admin/carousel-highlight?tab=apps" :class="$style.elsewhereLink">{{ copy.homeColumnLink }}<i class="ti ti-arrow-right" aria-hidden="true"></i></MkA>
					</div>
					<MkSwitch v-model="draft.enabled" data-support-field="enabled">
						<template #label>{{ copy.enabled }}</template>
						<template #caption>{{ copy.enabledCaption }}</template>
					</MkSwitch>
					<MkSwitch v-model="draft.navButtonVisible" data-support-field="navButtonVisible">
						<template #label>{{ copy.navButtonVisible }}</template>
					</MkSwitch>
				</section>

				<section class="_gaps_m" :class="$style.section">
					<h3 :class="$style.heading"><i class="ti ti-link" aria-hidden="true"></i> {{ copy.destination }}</h3>
					<MkInput v-model="draft.platform" data-support-field="platform">
						<template #label>{{ copy.platform }}</template>
					</MkInput>
					<MkInput v-model="draft.url" type="url" data-support-field="url">
						<template #prefix><i class="ti ti-link" aria-hidden="true"></i></template>
						<template #label>{{ copy.url }}</template>
						<template #caption>{{ copy.urlCaption }}</template>
					</MkInput>
					<MkInput v-model="draft.manageUrl" type="url" data-support-field="manageUrl">
						<template #prefix><i class="ti ti-link" aria-hidden="true"></i></template>
						<template #label>{{ copy.manageUrl }}</template>
						<template #caption>{{ copy.manageUrlCaption }}</template>
					</MkInput>
					<MkTextarea v-model="draft.intro" data-support-field="intro">
						<template #label>{{ copy.intro }}</template>
						<template #caption>{{ copy.lineBreakCaption }}</template>
					</MkTextarea>
				</section>

				<section class="_gaps_m" :class="$style.section">
					<h3 :class="$style.heading"><i class="ti ti-heart-handshake" aria-hidden="true"></i> {{ copy.banner }}</h3>
					<MkSwitch v-model="draft.bannerVisible" data-support-field="bannerVisible">
						<template #label>{{ copy.bannerVisible }}</template>
					</MkSwitch>
					<MkInput v-model="draft.bannerTitle" data-support-field="bannerTitle">
						<template #label>{{ copy.bannerTitle }}</template>
					</MkInput>
					<MkTextarea v-model="draft.bannerMessage" data-support-field="bannerMessage">
						<template #label>{{ copy.bannerMessage }}</template>
						<template #caption>{{ copy.lineBreakCaption }}</template>
					</MkTextarea>
				</section>

				<section class="_gaps_m" :class="$style.section" data-support-benefits>
					<h3 :class="$style.heading"><i class="ti ti-adjustments-horizontal" aria-hidden="true"></i> {{ copy.benefits }}</h3>
					<p :class="$style.description">{{ copy.benefitsCaption }}</p>
					<MkFolder v-for="benefit in draft.benefits" :key="benefit.key" :canPage="false" :data-support-benefit="benefit.key">
						<template #icon><i class="ti" :class="`ti-${supportPolicyDefinition(benefit.key)?.icon ?? 'sparkles'}`" aria-hidden="true"></i></template>
						<template #label>{{ benefitLabel(benefit) }}</template>
						<template #suffix>{{ benefit.visible ? copy.visible : copy.hidden }}</template>
						<div class="_gaps_m">
							<MkSwitch v-model="benefit.visible" data-benefit-field="visible">
								<template #label>{{ copy.benefitVisible }}</template>
							</MkSwitch>
							<MkSwitch v-model="benefit.showBaseline" data-benefit-field="showBaseline">
								<template #label>{{ copy.showBaseline }}</template>
							</MkSwitch>
							<MkInput v-model="benefit.title" data-benefit-field="title">
								<template #label>{{ copy.benefitTitle }}</template>
							</MkInput>
							<MkSelect v-model="benefit.roleId" :items="roleItems(benefit)" data-benefit-field="roleId" @update:modelValue="loadRolePreview">
								<template #label>{{ copy.role }}</template>
							</MkSelect>
							<MkTextarea v-model="benefit.description" data-benefit-field="description">
								<template #label>{{ copy.benefitDescription }}</template>
							</MkTextarea>
							<dl :class="$style.policyPreview" aria-live="polite">
								<div>
									<dt>{{ copy.offered }}</dt>
									<dd>
										<span v-if="benefit.roleId && previewLoading[benefit.roleId]">{{ copy.loading }}</span>
										<span v-else-if="benefit.roleId && previewErrors[benefit.roleId]" role="alert">{{ copy.previewFailed }}</span>
										<strong v-else :data-offered-preview="benefit.key">{{ offeredLabel(benefit) }}</strong>
										<small v-if="supportSnapshotCondition(offeredSnapshot(benefit))">{{ supportSnapshotCondition(offeredSnapshot(benefit)) }}</small>
										<MkButton v-if="benefit.roleId && previewErrors[benefit.roleId]" small @click="loadRolePreview(benefit.roleId)">{{ copy.retry }}</MkButton>
									</dd>
								</div>
								<div>
									<dt>{{ copy.baseline }}</dt>
									<dd>
										<strong :data-baseline-preview="benefit.key">{{ formatSupportSnapshot(benefit.key, baselineSnapshot(benefit.key)) }}</strong>
										<small v-if="supportSnapshotCondition(baselineSnapshot(benefit.key))">{{ supportSnapshotCondition(baselineSnapshot(benefit.key)) }}</small>
									</dd>
								</div>
							</dl>
							<p :class="$style.caption">{{ copy.policyCaption }}</p>
						</div>
					</MkFolder>
				</section>

				<section class="_gaps_m" :class="$style.section" data-supporter-management>
					<h3 :class="$style.heading"><i class="ti ti-users" aria-hidden="true"></i> {{ copy.supporters }}</h3>
					<p :class="$style.description">{{ copy.supportersCaption }}</p>
					<MkButton :disabled="addingUser || removingUserId !== null" :wait="addingUser" data-add-supporter @click="addSupporter"><i class="ti ti-user-plus" aria-hidden="true"></i> {{ copy.addSupporter }}</MkButton>
					<MkInput v-model="query" type="search" data-supporter-search @update:modelValue="onQueryChange">
						<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
						<template #label>{{ copy.search }}</template>
					</MkInput>
					<p v-if="mutationError" :class="$style.error" role="alert">{{ mutationError }}</p>
					<p v-if="mutationNotice" :class="$style.caption" role="status">{{ mutationNotice }}</p>
					<p :class="$style.caption">{{ copy.matchingUsers }}: {{ totalUsers }}</p>
					<MkLoading v-if="usersLoading && users.length === 0"/>
					<div v-if="users.length" class="_gaps_s">
						<div v-for="user in users" :key="user.id" :class="$style.userRow" :data-supporter-id="user.id">
							<MkAvatar :user="user" :class="$style.avatar"/>
							<div :class="$style.userInfo">
								<MkUserName :user="user" :nowrap="false"/>
								<span :class="$style.username">@{{ user.username }}</span>
							</div>
							<MkButton small :wait="removingUserId === user.id" :disabled="addingUser || removingUserId !== null" :aria-label="copyX.removeUserLabel({ name: user.name || user.username })" data-remove-supporter @click="removeSupporter(user)">{{ copy.removeSupporter }}</MkButton>
						</div>
					</div>
					<p v-else-if="!usersLoading && !usersError" :class="$style.caption">{{ query ? copy.noMatchingUsers : copy.noSupporters }}</p>
					<div v-if="usersError" class="_gaps_s">
						<p :class="$style.error" role="alert">{{ copy.usersFailed }}</p>
						<MkButton @click="loadSupporters(failedListReset)">{{ copy.retry }}</MkButton>
					</div>
					<MkButton v-else-if="hasMoreUsers" :wait="usersLoading" :disabled="addingUser || removingUserId !== null" full data-load-supporters @click="loadSupporters(false)">{{ copy.loadMore }}</MkButton>
				</section>

				<MkFolder :canPage="false" defaultOpen data-support-preview>
					<template #icon><i class="ti ti-eye" aria-hidden="true"></i></template>
					<template #label>{{ copy.preview }}</template>
					<div class="_gaps_m">
						<p :class="$style.caption">{{ copy.previewCaption }}</p>
						<p v-if="!draft.enabled || !draft.url.trim()" :class="$style.emptyPreview" data-preview-unconfigured>{{ copy.unconfigured }}</p>
						<div v-else-if="draft.bannerVisible" :class="$style.bannerPreview">
							<i class="ti ti-heart-handshake" :class="$style.bannerIcon" aria-hidden="true"></i>
							<div :class="$style.bannerCopy">
								<h4 :class="$style.bannerTitle" data-preview-title>
									<template v-if="draft.bannerTitle === SUPPORT_DEFAULT_BANNER_TITLE">{{ supportCopy.defaultBannerFirst }}<br>{{ supportCopy.defaultBannerSecond }}</template>
									<template v-else>{{ draft.bannerTitle }}</template>
								</h4>
								<p :class="$style.bannerMessage" data-preview-message>{{ supportBannerMessage(draft.bannerMessage) }}</p>
							</div>
						</div>
						<p v-else :class="$style.caption">{{ copy.bannerHidden }}</p>
						<dl :class="$style.summary">
							<dt>{{ copy.information }}</dt><dd data-preview-enabled>{{ draft.enabled ? copy.on : copy.off }}</dd>
							<dt>{{ copy.destination }}</dt><dd data-preview-url>{{ draft.url.trim() ? copy.configured : copy.notConfigured }}</dd>
							<dt>{{ copy.visibleBenefits }}</dt><dd data-preview-benefits>{{ copyX.itemCount({ n: draft.benefits.filter(benefit => benefit.visible).length }) }}</dd>
							<dt>{{ query.trim() ? copy.matchingSupporters : copy.supporterCount }}</dt><dd data-preview-supporters>{{ usersLoading ? copy.loading : usersError ? copy.notLoaded : copyX.peopleCount({ n: totalUsers }) }}</dd>
							<dt>{{ copy.automaticRoles }}</dt><dd>{{ copy.never }}</dd>
						</dl>
						<MkButton link to="/hatask?tab=support" data-open-saved-support>{{ copy.openSaved }}</MkButton>
					</div>
				</MkFolder>
			</div>
		</SearchMarker>
	</div>
	<template #footer>
		<div v-if="draft" :class="$style.footer">
			<div class="_spacer _gaps_s" style="--MI_SPACER-w: 700px; --MI_SPACER-min: 16px; --MI_SPACER-max: 16px;">
				<p v-if="saveError" :class="$style.error" role="alert">{{ saveError }}</p>
				<p v-else-if="savedNotice" :class="$style.caption" role="status">{{ hasUnsavedChanges ? copy.savedWithChanges : copy.saved }}</p>
				<div :class="$style.saveRow">
					<MkButton primary rounded :wait="saving" :disabled="!hasUnsavedChanges" data-save-support @click="save"><i class="ti ti-check" aria-hidden="true"></i> {{ copy.save }}</MkButton>
					<span v-if="hasUnsavedChanges" :class="$style.caption">{{ copy.unsaved }}</span>
				</div>
			</div>
		</div>
	</template>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { SupportSnapshot } from '@/utility/hatask-support.js';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { SUPPORT_DEFAULT_BANNER_TITLE, SUPPORT_POLICIES, formatSupportSnapshot, supportBannerMessage, supportHttpsUrl, supportPolicyDefinition, supportPolicyDisplay, supportSnapshotCondition } from '@/utility/hatask-support.js';

type SupportAdminResponse = Misskey.Endpoints['admin/hatask/support/show']['res'];
type SupportSettings = SupportAdminResponse['settings'];
type Benefit = SupportSettings['benefits'][number];
type Supporter = Misskey.Endpoints['admin/hatask/support/supporters']['res']['users'][number];

const copy = i18n.ts._hata._admin._support;
const supportCopy = i18n.ts._hata._hatask._support;
// 特典の見出し。サーバーの既定の名前（日本語）のままなら表示する言語の名前にし、運営が付けた名前はそのまま出す。
const benefitLabel = (benefit: Benefit): string => supportPolicyDisplay(benefit.key, benefit.title || (supportPolicyDefinition(benefit.key)?.name ?? ''), '').title;
const copyX = i18n.tsx._hata._admin._support;

const headerTabs = computed(() => []);
const draft = ref<SupportSettings | null>(null);
const loaded = ref<SupportAdminResponse | null>(null);
const loading = ref(true);
const saving = ref(false);
const savedSettings = ref('');
const saveError = ref('');
const savedNotice = ref(false);
const hasUnsavedChanges = computed(() => draft.value !== null && JSON.stringify(draft.value) !== savedSettings.value);
const previewCache = ref<Record<string, Record<string, SupportSnapshot> | null>>({});
const previewLoading = ref<Record<string, boolean>>({});
const previewErrors = ref<Record<string, boolean>>({});
const users = ref<Supporter[]>([]);
const usersLoading = ref(false);
const usersError = ref(false);
const failedListReset = ref(true);
const totalUsers = ref(0);
const hasMoreUsers = ref(false);
const query = ref('');
const addingUser = ref(false);
const removingUserId = ref<string | null>(null);
const mutationError = ref('');
const mutationNotice = ref('');
const requests = new Set<AbortController>();
let disposed = false;
let listRequestId = 0;
let listController: AbortController | null = null;
let queryTimer: number | undefined;
let nextOffset = 0;

function requestController(): AbortController {
	const controller = new AbortController();
	requests.add(controller);
	return controller;
}

async function loadSettings() {
	if (disposed) return;
	loading.value = true;
	const controller = requestController();
	try {
		const result = await misskeyApi('admin/hatask/support/show', {}, undefined, controller.signal);
		if (disposed) return;
		loaded.value = result;
		const settings = structuredClone(result.settings);
		// A new server starts with no configured benefits. Keep every supported
		// policy editable, without publishing any sample entitlement or role.
		settings.benefits.push(...SUPPORT_POLICIES.filter(policy => !settings.benefits.some(benefit => benefit.key === policy.key)).map(policy => ({
			key: policy.key, title: policy.name, description: policy.description, roleId: null, visible: false, showBaseline: true,
		})));
		draft.value = settings;
		savedSettings.value = JSON.stringify(settings);
	} catch {
		// No fallback samples: a failed request must not become editable defaults.
	} finally {
		requests.delete(controller);
		if (!disposed) loading.value = false;
	}
}

function roleItems(benefit: Benefit): { value: string | null; label: string }[] {
	const roles = loaded.value?.roles ?? [];
	return [
		{ value: null, label: copy.selectRole },
		...roles.map(role => ({ value: role.id, label: role.name })),
		...(benefit.roleId && !roles.some(role => role.id === benefit.roleId) ? [{ value: benefit.roleId, label: copy.missingRole }] : []),
	];
}

function baselineSnapshot(key: string): SupportSnapshot | undefined {
	return loaded.value?.benefits.find(benefit => benefit.key === key)?.baseline;
}

function offeredSnapshot(benefit: Benefit): SupportSnapshot | null {
	if (!benefit.roleId) return null;
	if (Object.hasOwn(previewCache.value, benefit.roleId)) return previewCache.value[benefit.roleId]?.[benefit.key] ?? null;
	const response = loaded.value;
	if (!response || response.settings.benefits.find(item => item.key === benefit.key)?.roleId !== benefit.roleId) return null;
	return response.benefits.find(item => item.key === benefit.key)?.offered ?? null;
}

function offeredLabel(benefit: Benefit): string {
	if (!benefit.roleId) return copy.selectRole;
	const snapshot = offeredSnapshot(benefit);
	return snapshot ? formatSupportSnapshot(benefit.key, snapshot) : copy.missingRole;
}

async function loadRolePreview(roleId: string | null) {
	if (!roleId || disposed || previewLoading.value[roleId]) return;
	if (Object.hasOwn(previewCache.value, roleId) && !previewErrors.value[roleId]) return;
	previewLoading.value[roleId] = true;
	previewErrors.value[roleId] = false;
	const controller = requestController();
	try {
		const result = await misskeyApi('admin/hatask/support/show', { previewRoleId: roleId }, undefined, controller.signal);
		if (disposed) return;
		// Only cache this role's preview. Never merge the server's saved settings
		// into the draft when a role selection changes or an old response arrives.
		previewCache.value[roleId] = result.rolePreview?.id === roleId ? Object.fromEntries(result.rolePreview.benefits.map(benefit => [benefit.key, benefit.snapshot])) : null;
	} catch {
		if (!disposed) previewErrors.value[roleId] = true;
	} finally {
		requests.delete(controller);
		if (!disposed) previewLoading.value[roleId] = false;
	}
}

async function save() {
	if (!draft.value || saving.value || disposed) return;
	saveError.value = '';
	savedNotice.value = false;
	if ([draft.value.url, draft.value.manageUrl].some(value => value.trim() && !supportHttpsUrl(value))) {
		saveError.value = copy.invalidUrl;
		return;
	}
	if (draft.value.bannerVisible && !draft.value.bannerTitle.trim()) {
		saveError.value = copy.emptyBanner;
		return;
	}
	// Capture the request without clearing the current draft. Edits made while
	// saving remain unsaved instead of being overwritten by the response.
	const submittedDraft = JSON.stringify(draft.value);
	const settings: SupportSettings = JSON.parse(submittedDraft);
	settings.url = settings.url.trim();
	settings.manageUrl = settings.manageUrl.trim();
	saving.value = true;
	const controller = requestController();
	try {
		await misskeyApi('admin/hatask/support/update', { settings }, undefined, controller.signal);
		if (disposed) return;
		savedSettings.value = submittedDraft;
		savedNotice.value = true;
	} catch {
		if (!disposed) saveError.value = copy.saveFailed;
	} finally {
		requests.delete(controller);
		if (!disposed) saving.value = false;
	}
}

async function loadSupporters(reset = true) {
	if (disposed) return;
	if (queryTimer !== undefined) { window.clearTimeout(queryTimer); queryTimer = undefined; }
	const requestId = ++listRequestId;
	listController?.abort();
	const controller = requestController();
	listController = controller;
	usersLoading.value = true;
	usersError.value = false;
	failedListReset.value = reset;
	const offset = reset ? 0 : nextOffset;
	try {
		const result = await misskeyApi('admin/hatask/support/supporters', { offset, limit: 30, query: query.value.trim(), registeredOnly: true }, undefined, controller.signal);
		if (disposed || requestId !== listRequestId) return;
		const nextUsers = reset ? result.users : [...users.value, ...result.users];
		users.value = [...new Map(nextUsers.map(user => [user.id, user])).values()];
		nextOffset = offset + result.users.length;
		totalUsers.value = result.total;
		hasMoreUsers.value = result.hasMore;
	} catch {
		if (!disposed && requestId === listRequestId) usersError.value = true;
	} finally {
		requests.delete(controller);
		if (!disposed && requestId === listRequestId) usersLoading.value = false;
	}
}

function onQueryChange() {
	if (queryTimer !== undefined) window.clearTimeout(queryTimer);
	// Invalidate an in-flight old query before waiting for the debounce.
	listRequestId++;
	listController?.abort();
	users.value = [];
	totalUsers.value = 0;
	hasMoreUsers.value = false;
	nextOffset = 0;
	usersLoading.value = true;
	usersError.value = false;
	queryTimer = window.setTimeout(() => { void loadSupporters(true); }, 300);
}

async function addSupporter() {
	if (addingUser.value || removingUserId.value !== null || disposed) return;
	const user = await os.selectUser({ includeSelf: true, localOnly: true });
	if (disposed) return;
	mutationError.value = '';
	mutationNotice.value = '';
	if (user.host != null) { mutationError.value = copy.localOnly; return; }
	if (users.value.some(item => item.id === user.id)) { mutationNotice.value = copy.alreadyRegistered; return; }
	addingUser.value = true;
	const controller = requestController();
	try {
		await misskeyApi('admin/hatask/support/register', { userId: user.id }, undefined, controller.signal);
		if (disposed) return;
		mutationNotice.value = copy.registered;
		await loadSupporters(true);
	} catch {
		if (!disposed) mutationError.value = copy.registerFailed;
	} finally {
		requests.delete(controller);
		if (!disposed) addingUser.value = false;
	}
}

async function removeSupporter(user: Supporter) {
	if (addingUser.value || removingUserId.value !== null || disposed) return;
	const { canceled } = await os.confirm({ type: 'warning', title: copy.removeTitle, text: `${copyX.removeUserLabel({ name: user.name || user.username })}\n${copy.removeCaption}`, okText: copy.removeSupporter });
	if (canceled || disposed) return;
	mutationError.value = '';
	mutationNotice.value = '';
	removingUserId.value = user.id;
	const controller = requestController();
	try {
		await misskeyApi('admin/hatask/support/unregister', { userId: user.id }, undefined, controller.signal);
		if (disposed) return;
		users.value = users.value.filter(item => item.id !== user.id);
		totalUsers.value = Math.max(0, totalUsers.value - 1);
		mutationNotice.value = copy.removed;
		await loadSupporters(true);
	} catch {
		if (!disposed) mutationError.value = copy.removeFailed;
	} finally {
		requests.delete(controller);
		if (!disposed) removingUserId.value = null;
	}
}

onMounted(() => { void loadSettings(); void loadSupporters(true); });
onUnmounted(() => {
	disposed = true;
	listRequestId++;
	if (queryTimer !== undefined) window.clearTimeout(queryTimer);
	for (const controller of requests) controller.abort();
	requests.clear();
});

definePage({ title: copy.title, icon: 'ti ti-heart-handshake' });
</script>

<style lang="scss" module>
.root {
	container: support-admin / inline-size;
}

.heading {
	display: flex;
	align-items: center;
	gap: 10px;
	margin: 0;
	font-size: 1.1em;
}

.section {
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 24px;
}

.elsewhere {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr);
	align-items: start;
	gap: 4px 10px;
	padding: 12px 14px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-infoBg, var(--MI_THEME-panel));
	color: var(--MI_THEME-fg);

	> i { margin-top: 2px; color: var(--MI_THEME-accent); }
	> p { margin: 0; font-size: 0.9em; line-height: 1.6; }
}

.elsewhereLink {
	grid-column: 2;
	justify-self: start;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	color: var(--MI_THEME-accent);
	font-weight: 700;
	font-size: 0.9em;
}

.description,
.caption {
	margin: 0;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-line;
	overflow-wrap: anywhere;
}

.caption {
	font-size: 0.85em;
}

.policyPreview {
	display: grid;
	gap: 14px;
	margin: 0;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 14px;

	> div {
		display: flex;
		justify-content: space-between;
		gap: 8px 16px;
		flex-wrap: wrap;
	}

	dt { color: var(--MI_THEME-fgTransparentWeak); }
	dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
	strong { color: var(--MI_THEME-accent); }
	small { display: block; color: var(--MI_THEME-fgTransparentWeak); }
}

.userRow {
	display: flex;
	align-items: center;
	gap: 12px;
	padding-block: 12px;
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.avatar { width: 40px; height: 40px; flex-shrink: 0; }
.userInfo { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.username { display: block; font-size: 0.85em; color: var(--MI_THEME-fgTransparentWeak); }
.error { margin: 0; color: var(--MI_THEME-error); white-space: pre-line; }
.footer { background: color(from var(--MI_THEME-bg) srgb r g b / 0.85); backdrop-filter: var(--MI-blur, blur(15px)); }
.saveRow { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.bannerPreview { display: flex; align-items: flex-start; gap: 16px; padding: 20px; background: var(--MI_THEME-panel); border: 1px solid var(--MI_THEME-divider); border-radius: 12px; }
.bannerIcon { font-size: 2em; flex-shrink: 0; color: var(--MI_THEME-accent); }
.bannerCopy { min-width: 0; flex: 1; }
.bannerTitle { margin: 0 0 12px; font-size: 1.25em; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
.bannerMessage { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
.emptyPreview { margin: 0; padding-block: 24px; text-align: center; white-space: pre-line; overflow-wrap: anywhere; }
.summary { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; margin: 0; }
.summary dt { color: var(--MI_THEME-fgTransparentWeak); }
.summary dd { margin: 0; text-align: right; font-weight: 700; }

@container support-admin (max-width: 360px) {
	.userRow { flex-wrap: wrap; }
	.userInfo { flex-basis: calc(100% - 52px); }
}
</style>
