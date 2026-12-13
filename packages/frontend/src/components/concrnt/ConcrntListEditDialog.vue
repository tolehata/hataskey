<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: コンカレのリストを作る・直す窓（設計書 6.11。リストの板の「新しいリスト」と行の ✎ から開く）。
名前・アイコン・説明はリストの文書（list.json）に、2 段目でのふるまいはピンの文書の項目に書く（service が書く直前に読み直し、知らない欄を残す）。
中身はコミュニティ・ユーザーの切り替えで並べて 1 つずつ外し、「探して足す」で探す（ConcrntExplore の addTo）をこの窓の中に開く。
閉じるのは下の「やめる」「保存」（作るときは「作る」）・Esc（変換中は閉じない）・外。窓の中に × は置かない。
消すのは確かめてから（設計書 8）。同意が無い間は何も読まず書かない。絵はメディアプロキシを通し、アイコンの URL は https だけを書く。
-->

<template>
<MkModalWindow
	ref="windowEl" :width="exploring ? 760 : 560" :height="exploring ? 820 : 760" :fitContent="mode === 'create' && !exploring" :withCloseButton="false"
	@click="cancel()" @close="cancel()" @esc="onModalEsc" @closed="emit('closed')"
>
	<template #header><i :class="exploring ? 'ti ti-search' : mode === 'create' ? 'ti ti-plus' : 'ti ti-pencil'" aria-hidden="true"></i> {{ exploring ? copy.findAndAdd : mode === 'create' ? copy.createTitle : copy.editTitle }}</template>
	<div ref="rootEl" :class="$style.root" data-concrnt-list-dialog :aria-busy="busy" @keydown="onKeydown">
		<ConcrntExplore v-if="exploring && uri" ref="exploreEl" :class="$style.explore" :addTo="uri" initialTarget="communities" @close="closeExplore"/>
		<template v-else>
			<p v-if="!consented" :class="$style.notice">{{ timelineCopy.linkLead }}</p>
			<div :class="$style.nameRow">
				<button
					ref="iconButton" type="button" class="_button" :class="$style.iconButton" data-concrnt-list-icon
					:aria-label="copy.chooseIcon" :title="copy.chooseIcon" :disabled="busy || !consented" @click="chooseIcon"
				>
					<img v-if="iconPreview" :src="iconPreview" alt="" decoding="async" referrerpolicy="no-referrer">
					<i v-else class="ti ti-mood-smile" aria-hidden="true"></i>
				</button>
				<label :class="$style.field">
					<span>{{ copy.name }}</span>
					<input v-model="name" type="text" data-concrnt-list-name :placeholder="copy.namePlaceholder" maxlength="100" :disabled="busy" :aria-invalid="name.trim() === '' || undefined">
				</label>
			</div>
			<p v-if="iconInvalid" :class="$style.error" role="alert" data-concrnt-icon-error>{{ copy.iconHttpsOnly }}</p>
			<label :class="[$style.field, $style.description]">
				<span>{{ copy.description }}<small>{{ copy.optional }}</small></span>
				<input v-model="description" type="text" data-concrnt-list-description :placeholder="copy.descriptionPlaceholder" maxlength="500" :disabled="busy">
			</label>
			<template v-if="mode === 'create'">
				<label :class="$style.check">
					<input v-model="pinOnCreate" type="checkbox" data-concrnt-pin-on-create :disabled="busy">
					<span>{{ copy.pinOnCreate }}</span>
				</label>
				<p :class="$style.hint">{{ copy.createHint }}</p>
			</template>
			<template v-else>
				<section v-if="pin" :class="$style.group" data-concrnt-behaviour>
					<h5 :class="$style.groupHead">{{ copy.behaviour }}<small>{{ copy.behaviourHint }}</small></h5>
					<template v-if="profiles.length > 1">
						<b :class="$style.rowTitle">{{ copy.defaultProfile }}</b>
						<div :class="$style.chips" role="radiogroup" :aria-label="copy.defaultProfile">
							<button
								v-for="profile in profiles" :key="profile.id" type="button" class="_button" :class="$style.chip" role="radio"
								:aria-checked="postProfile === profile.id" :data-current="postProfile === profile.id || undefined" :disabled="busy" @click="settings.defaultProfile = profile.id"
							><i :class="postProfile === profile.id ? 'ti ti-check' : 'ti ti-user'" aria-hidden="true"></i>{{ profile.name || profile.id }}</button>
						</div>
					</template>
					<div :class="$style.rowText"><b :class="$style.rowTitle">{{ copy.defaultDestinations }}</b><span>{{ copy.defaultDestinationsHint }}</span></div>
					<div :class="$style.chips" role="group" :aria-label="copy.defaultDestinations">
						<button
							type="button" class="_button" :class="$style.chip" role="checkbox" data-concrnt-dest="home"
							:aria-checked="settings.defaultPostHome" :data-current="settings.defaultPostHome || undefined" :disabled="busy" @click="settings.defaultPostHome = !settings.defaultPostHome"
						><i :class="settings.defaultPostHome ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i>{{ homeLabel }}</button>
						<button
							v-for="timeline in destinationCandidates" :key="timeline" type="button" class="_button" :class="$style.chip" role="checkbox" :data-concrnt-dest="timeline"
							:aria-checked="settings.defaultPostTimelines.includes(timeline)" :data-current="settings.defaultPostTimelines.includes(timeline) || undefined" :disabled="busy" @click="toggleDestination(timeline)"
						><i :class="settings.defaultPostTimelines.includes(timeline) ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i>{{ nameOf(timeline) }}</button>
					</div>
					<MkSwitch v-model="settings.excludeSelf" data-concrnt-exclude-self :disabled="busy">
						<template #label>{{ copy.excludeSelf }}</template>
						<template #caption>{{ copy.excludeSelfHint }}</template>
					</MkSwitch>
					<MkSwitch v-if="iconPreview" v-model="settings.isIconTab" data-concrnt-icon-tab :disabled="busy">
						<template #label>{{ copy.iconTab }}</template>
						<template #caption>{{ copy.iconTabHint }}</template>
					</MkSwitch>
				</section>
				<section :class="$style.group" data-concrnt-contents>
					<h5 :class="$style.groupHead">{{ copy.contents }}<small v-if="entries">{{ countsLabel }}</small></h5>
					<div :class="$style.seg" role="tablist">
						<button type="button" class="_button" role="tab" :aria-selected="tab === 'community'" data-concrnt-entries-tab="community" @click="tab = 'community'">{{ copy.communities }}</button>
						<button type="button" class="_button" role="tab" :aria-selected="tab === 'user'" data-concrnt-entries-tab="user" @click="tab = 'user'">{{ copy.users }}</button>
					</div>
					<p v-if="entriesError" :class="$style.error" role="alert">{{ copy.contentsFailed }}</p>
					<p v-else-if="!entries && consented" :class="$style.hint" role="status">{{ copy.loading }}</p>
					<p v-else-if="entries && !shownEntries.length" :class="$style.hint">{{ copy.contentsEmpty }}</p>
					<ul v-else-if="entries" :class="$style.entries">
						<li v-for="entry in shownEntries" :key="entry.key" :class="$style.entry" data-concrnt-entry>
							<span :class="[$style.thumb, tab === 'user' ? $style.thumbRound : null]">
								<img v-if="avatarOf(entry.href)" :src="avatarOf(entry.href)" alt="" decoding="async" referrerpolicy="no-referrer">
								<i v-else :class="tab === 'community' ? 'ti ti-users-group' : 'ti ti-user'" aria-hidden="true"></i>
							</span>
							<b :class="$style.entryName">{{ nameOf(entry.href) }}</b>
							<span :class="$style.capsule">
								<button
									type="button" class="_button" :class="$style.capsuleButton" data-concrnt-entry-remove
									:aria-label="copy.removeItem" :title="copy.removeItem" :disabled="busy || removing.has(entry.href)" @click="removeEntry(entry)"
								><i class="ti ti-trash" aria-hidden="true"></i></button>
							</span>
						</li>
					</ul>
					<button type="button" class="_button" :class="$style.textButton" data-concrnt-explore-add :disabled="busy || !consented" @click="exploring = true"><i class="ti ti-search" aria-hidden="true"></i>{{ copy.findAndAdd }}</button>
				</section>
			</template>
			<p v-if="error" :class="$style.error" role="alert">{{ error }}</p>
		</template>
	</div>
	<template #footer>
		<div :class="$style.footer">
			<template v-if="exploring">
				<span :class="$style.grow"></span>
				<button type="button" class="_button" :class="$style.plainButton" data-concrnt-explore-back @click="closeExplore"><i class="ti ti-arrow-left" aria-hidden="true"></i>{{ copy.backToEdit }}</button>
			</template>
			<template v-else>
				<button v-if="mode === 'edit'" type="button" class="_button" :class="$style.dangerButton" data-concrnt-delete :disabled="busy || confirming || !consented" @click="removeList"><i class="ti ti-trash" aria-hidden="true"></i>{{ copy.delete }}</button>
				<span :class="$style.grow"></span>
				<button type="button" class="_button" :class="$style.plainButton" data-concrnt-cancel :disabled="busy" @click="cancel">{{ copy.cancel }}</button>
				<button type="button" class="_button" :class="$style.primaryButton" data-concrnt-submit :disabled="!canSubmit" @click="submit">{{ mode === 'create' ? copy.create : copy.save }}</button>
			</template>
		</div>
	</template>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import type { ConcrntEmoji, ConcrntListEntry, ConcrntPinnedList, ConcrntTimelineInfo } from '@/utility/concrnt/types.js';
import type { ConcrntListChange } from '@/utility/concrnt/service.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import ConcrntExplore from '@/components/concrnt/ConcrntExplore.vue';
import * as os from '@/os.js';
import { CONCRNT_SCHEMAS, ConcrntListGoneError } from '@/utility/concrnt/service.js';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { concrntState, runConcrntAction } from '@/utility/concrnt/runtime.js';
import { concrntListState, concrntPinState, refreshConcrntLists, refreshConcrntPins, selectConcrntList } from '@/utility/concrnt/composer.js';
import { safeConcrntMediaUrl } from '@/utility/concrnt/content.js';
import { concrntAvatarUrl, concrntEmojiUrl } from '@/utility/concrnt/media.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';
const copy = i18n.ts._hata._concrnt._listEditDialog;
const copyX = i18n.tsx._hata._concrnt._listEditDialog;
const timelineCopy = i18n.ts._hata._concrnt._timeline;
const destCopyX = i18n.tsx._hata._concrnt._destinationPicker;

const props = defineProps<{
	mode: 'create' | 'edit';
	uri?: string;
	profile: string;
}>();

const emit = defineEmits<{
	done: [uri?: string];
	close: [];
	closed: [];
}>();

type Settings = Pick<ConcrntPinnedList, 'defaultPostHome' | 'defaultPostTimelines' | 'defaultProfile'> & { excludeSelf: boolean; isIconTab: boolean };

const windowEl = useTemplateRef('windowEl');
const iconButton = useTemplateRef('iconButton');
const exploreEl = useTemplateRef('exploreEl');
const rootEl = useTemplateRef('rootEl');
const consented = hasConcrntConsent();
const numberFormatter = new Intl.NumberFormat(versatileLang);

const list = props.mode === 'edit' ? concrntListState.items.find(item => item.uri === props.uri) : undefined;
const pin = computed(() => props.mode === 'edit' ? concrntPinState.items.find(item => item.uri === props.uri) : undefined);

const initialName = list?.name ?? '';
const initialIcon = list?.iconUrl ?? '';
const initialDescription = list?.description ?? '';
const name = ref(initialName);
const iconUrl = ref(initialIcon);
const description = ref(initialDescription);
const pinOnCreate = ref(true);

function settingsOf(item: ConcrntPinnedList | undefined): Settings {
	return {
		defaultPostHome: item?.defaultPostHome ?? true,
		defaultPostTimelines: [...(item?.defaultPostTimelines ?? [])],
		...(item?.defaultProfile ? { defaultProfile: item.defaultProfile } : {}),
		excludeSelf: item?.excludeSelf === true,
		isIconTab: item?.isIconTab === true,
	};
}

const initialSettings = settingsOf(pin.value);
const settings = reactive<Settings>(settingsOf(pin.value));

const busy = ref(false);
/** 作った結果が分からない（届いたかもしれない）間は、もう一度作らない（同じリストを 2 つ作らない）。送った記録で確かめる。 */
const blocked = ref(false);
/** 消す前の確かめの窓を待っている間（「リストを消す」を重ねて押せない）。 */
const confirming = ref(false);
const error = ref('');
const exploring = ref(false);
const tab = ref<'community' | 'user'>('community');
const entries = ref<ConcrntListEntry[] | null>(null);
const entriesError = ref(false);
const removing = ref(new Set<string>());
const info = reactive<Record<string, ConcrntTimelineInfo | undefined>>({});
const failedInfo = ref(new Set<string>());
let closing = false;

// ===== アイコン =====
const iconChanged = computed(() => iconUrl.value !== initialIcon);
/** 選び直したアイコンが https の URL でなければ、書かずに止める（もとからある字は、触らなければそのまま残す）。 */
const iconInvalid = computed(() => iconChanged.value && iconUrl.value !== '' && !safeConcrntMediaUrl(iconUrl.value));
const iconPreview = computed(() => iconUrl.value ? concrntEmojiUrl(iconUrl.value) : undefined);

async function pickEmoji(): Promise<void> {
	const component = (await import('@/components/concrnt/ConcrntEmojiPicker.vue')).default;
	const { dispose } = os.popup(component, { anchorElement: iconButton.value, mode: 'insert' }, {
		done: (emoji: ConcrntEmoji) => { iconUrl.value = emoji.imageUrl; },
		closed: () => dispose(),
	});
}

function chooseIcon(): void {
	if (!iconUrl.value) { void pickEmoji(); return; }
	void os.popupMenu([
		{ text: copy.chooseEmoji, icon: 'ti ti-mood-smile', action: () => { void pickEmoji(); } },
		{ text: copy.removeIcon, icon: 'ti ti-trash', danger: true, action: () => { iconUrl.value = ''; } },
	], iconButton.value);
}

// ===== 2 段目でのふるまい =====
const profiles = computed(() => concrntState.profiles);
const postProfile = computed(() => settings.defaultProfile ?? props.profile);
const homeLabel = computed(() => destCopyX.homeOf({ p: profiles.value.find(profile => profile.id === postProfile.value)?.name || postProfile.value }));
/** リストの中のコミュニティと、もう選んである TL（外せるように）。 */
const destinationCandidates = computed(() => [...new Set([...(list?.communities ?? []), ...settings.defaultPostTimelines])]);

function toggleDestination(timeline: string): void {
	const current = settings.defaultPostTimelines;
	settings.defaultPostTimelines = current.includes(timeline) ? current.filter(item => item !== timeline) : [...current, timeline];
}

/** 変えたふるまいの欄だけ（ほかの端末で変えた欄を、触っていないのに書き戻さない）。 */
function changedSettings(): Partial<Settings> {
	const patch: Partial<Settings> = {};
	for (const key of ['defaultPostHome', 'defaultPostTimelines', 'defaultProfile', 'excludeSelf', 'isIconTab'] as const) {
		if (JSON.stringify(settings[key]) !== JSON.stringify(initialSettings[key])) Object.assign(patch, { [key]: settings[key] });
	}
	return patch;
}

// ===== 中身 =====
function isCommunity(entry: ConcrntListEntry): boolean {
	return entry.schema === CONCRNT_SCHEMAS.communityTimeline || entry.schema === CONCRNT_SCHEMAS.apInboxTimeline;
}

const shownEntries = computed(() => (entries.value ?? []).filter(entry => isCommunity(entry) === (tab.value === 'community')));
const countsLabel = computed(() => {
	const all = entries.value ?? [];
	const communities = all.filter(isCommunity).length;
	return copyX.contentsCount({ c: numberFormatter.format(communities), u: numberFormatter.format(all.length - communities) });
});

function nameOf(timeline: string): string {
	return info[timeline]?.name ?? (failedInfo.value.has(timeline) ? copy.unknownName : copy.loading);
}

function avatarOf(timeline: string): string | undefined {
	return concrntAvatarUrl(info[timeline]?.iconUrl);
}

function readInfo(timelines: string[]): void {
	for (const timeline of new Set(timelines)) {
		if (info[timeline] || failedInfo.value.has(timeline)) continue;
		runConcrntAction(client => client.getTimelineInfo(timeline)).then(value => { info[timeline] = value; }, () => { failedInfo.value = new Set([...failedInfo.value, timeline]); });
	}
}

async function loadEntries(): Promise<void> {
	const uri = props.uri;
	if (!uri || !hasConcrntConsent()) return;
	entriesError.value = false;
	try {
		const result = await runConcrntAction(client => client.getListEntries(uri));
		entries.value = result;
		readInfo(result.map(entry => entry.href));
	} catch {
		entriesError.value = true;
	}
}

async function removeEntry(entry: ConcrntListEntry): Promise<void> {
	const uri = props.uri;
	if (!uri || busy.value || removing.value.has(entry.href) || !hasConcrntConsent()) return;
	removing.value = new Set([...removing.value, entry.href]);
	error.value = '';
	try {
		const result = await runConcrntAction(client => client.removeListItem(uri, entry.href));
		if (result.status !== 'complete') error.value = result.error || copy.removeFailed;
	} catch {
		error.value = copy.removeFailed;
	} finally {
		removing.value = new Set([...removing.value].filter(href => href !== entry.href));
	}
	await Promise.all([loadEntries(), refreshConcrntLists()]);
}

function closeExplore(): void {
	if (!exploring.value) return;
	exploring.value = false;
	// 探して足したものを並べ直す（リストの一覧は探すが読み直している）。
	void loadEntries();
}

// ===== 書く =====
const canSubmit = computed(() => consented && !busy.value && !blocked.value && name.value.trim() !== '' && !iconInvalid.value);

async function refresh(): Promise<void> {
	if (!hasConcrntConsent()) return;
	await Promise.all([refreshConcrntLists(), refreshConcrntPins()]);
}

function finish(uri?: string): void {
	emit('done', uri);
	close();
}

function close(): void {
	if (closing) return;
	closing = true;
	windowEl.value?.close();
}

function cancel(): void {
	if (busy.value) return;
	emit('close');
	close();
}

/** ほかの端末や公式アプリで消えていた：窓を閉じて知らせ、一覧を読み直す。 */
function gone(): void {
	void refresh();
	emit('close');
	close();
	void os.alert({ type: 'warning', text: copy.gone });
}

async function create(): Promise<void> {
	const icon = iconUrl.value ? safeConcrntMediaUrl(iconUrl.value) : null;
	const text = description.value.trim();
	const value = { name: name.value.trim(), ...(icon ? { iconURL: icon } : {}), ...(text ? { description: text } : {}) };
	const created = await runConcrntAction(client => client.createList(props.profile, value, pinOnCreate.value));
	if (created.result.status !== 'complete') {
		if (created.result.status === 'unknown' || created.result.status === 'partial') blocked.value = true;
		error.value = created.result.error || copy.saveFailed;
		await refresh();
		return;
	}
	await refresh();
	finish(created.uri);
	// ピン留めだけ失敗：リストは作れたまま、別に知らせる（公式アプリと同じ）。
	if (created.pinError) void os.alert({ type: 'warning', text: copy.pinFailed });
}

async function save(): Promise<void> {
	const uri = props.uri;
	if (!uri) return;
	const change: ConcrntListChange = {};
	if (name.value.trim() !== initialName) change.name = name.value.trim();
	if (iconChanged.value) change.iconURL = iconUrl.value ? safeConcrntMediaUrl(iconUrl.value) : null;
	if (description.value.trim() !== initialDescription.trim()) change.description = description.value.trim() || null;
	if (Object.keys(change).length) {
		const result = await runConcrntAction(client => client.updateList(uri, change));
		if (result.status !== 'complete') {
			error.value = result.error || copy.saveFailed;
			await refresh();
			return;
		}
	}
	const patch = changedSettings();
	if (pin.value && Object.keys(patch).length) {
		const result = await runConcrntAction(client => client.updatePinnedListSettings(props.profile, uri, patch));
		if (result.status !== 'complete') {
			error.value = result.error || copy.saveFailed;
			await refresh();
			return;
		}
	}
	await refresh();
	finish(uri);
}

async function submit(): Promise<void> {
	if (!canSubmit.value || !hasConcrntConsent()) return;
	busy.value = true;
	error.value = '';
	try {
		if (props.mode === 'create') await create();
		else await save();
	} catch (failure) {
		if (failure instanceof ConcrntListGoneError) {
			busy.value = false;
			gone();
			return;
		}
		error.value = copy.saveFailed;
	} finally {
		busy.value = false;
	}
}

/** 消すのは取り返せないので、確かめてから（設計書 8）。リストと中身をまとめて消し、ピン留めしていれば外す。 */
async function removeList(): Promise<void> {
	const uri = props.uri;
	if (!uri || busy.value || confirming.value || !hasConcrntConsent()) return;
	confirming.value = true;
	let canceled: boolean;
	try {
		({ canceled } = await os.confirm({
			type: 'warning', title: copy.delete, text: copyX.deleteConfirm({ name: initialName }), okText: copy.deleteOk, cancelText: copy.cancel,
		}));
	} finally {
		confirming.value = false;
	}
	if (canceled) return;
	busy.value = true;
	error.value = '';
	let result: Awaited<ReturnType<typeof deleteNow>>;
	try {
		result = await deleteNow(uri);
	} catch {
		error.value = copy.deleteFailed;
		busy.value = false;
		return;
	}
	busy.value = false;
	if (result.status !== 'complete') {
		error.value = result.error || copy.deleteFailed;
		await refresh();
		return;
	}
	// ナビバーで選んでいたリストなら、選びをホームに戻す（消えたリストを選んだまま投稿できなくならない）。
	if (concrntListState.uri === uri) await selectConcrntList('').catch(() => false);
	await refresh();
	finish();
	if (result.pinError) void os.alert({ type: 'warning', text: copy.unpinFailed });
}

function deleteNow(uri: string) {
	return runConcrntAction(client => client.deleteList(props.profile, uri));
}

// ===== 閉じる =====
/** 探すの中の Esc：「リストに足す」の小さな板が開いていればその板だけを閉じ、無ければ探すを閉じて窓に戻る。 */
function escapeExplore(): void {
	if (exploreEl.value?.escape()) return;
	closeExplore();
}

/** 入力欄の中の Esc も閉じる（Hataskey の窓は入力欄の Esc を見ない）。変換中の Esc では閉じない。探すの中では下の onExploreKeydown が先に受ける。 */
function onKeydown(event: KeyboardEvent): void {
	if (event.key !== 'Escape' || exploring.value || event.defaultPrevented) return;
	if (event.isComposing || event.keyCode === 229) return;
	event.preventDefault();
	event.stopPropagation();
	cancel();
}

/**
 * 探すの中の Esc は、窓（MkModal）と探すのどちらの見張りにも渡さず、捕まえる段でここが 1 度だけ扱う
 * （渡すと、小さな板を閉じたあとに探すや窓まで閉じる）。この窓の外（上に開いた並びのメニューなど）の Esc には触れない。変換中の Esc では閉じない。
 */
function onExploreKeydown(event: KeyboardEvent): void {
	if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
	const root = rootEl.value;
	const target = event.target;
	if (!root || !(target instanceof Node) || !(root.contains(target) || target.contains(root))) return;
	event.preventDefault();
	event.stopPropagation();
	escapeExplore();
}

watch(exploring, on => {
	if (on) window.document.addEventListener('keydown', onExploreKeydown, true);
	else window.document.removeEventListener('keydown', onExploreKeydown, true);
});
onBeforeUnmount(() => window.document.removeEventListener('keydown', onExploreKeydown, true));

function onModalEsc(): void {
	if (exploring.value) { escapeExplore(); return; }
	cancel();
}

onMounted(() => {
	if (props.mode !== 'edit') return;
	if (!list) {
		// 開いたときには、もう一覧に無い（消えた・読み直した）。何も読まずに知らせて閉じる。
		gone();
		return;
	}
	if (!consented) return;
	void loadEntries();
	if (pin.value) readInfo(destinationCandidates.value);
});
</script>

<style lang="scss" module>
.root {
	display: grid;
	gap: 14px;
	padding: 16px;
	word-break: auto-phrase;
	line-break: strict;
}

.explore {
	min-width: 0;
}

.notice {
	margin: 0;
	padding: 10px 12px;
	border-radius: 10px;
	background: var(--MI_THEME-buttonBg);
	font-size: 13px;
	line-height: 1.6;
	text-wrap: pretty;
}

.nameRow {
	display: flex;
	align-items: flex-end;
	gap: 12px;
}

.iconButton {
	display: grid;
	flex: none;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 12px;
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 20px;

	> img { width: 26px; height: 26px; object-fit: contain; }
	&:disabled { opacity: .5; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.field {
	display: grid;
	flex: 1;
	gap: 4px;
	min-width: 0;
	font-size: 12px;
	color: var(--MI_THEME-fgTransparentWeak);

	> span > small { margin-left: 6px; opacity: .8; }

	> input {
		box-sizing: border-box;
		width: 100%;
		height: 40px;
		padding: 0 12px;
		border: 0;
		border-radius: 10px;
		outline: 0;
		background: var(--MI_THEME-bg);
		box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
		color: var(--MI_THEME-fg);
		font: inherit;
		font-size: 14px;

		&:focus-visible { box-shadow: inset 0 0 0 2px var(--MI_THEME-accent); }
	}
}

.check {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 14px;

	> input { width: 18px; height: 18px; margin: 0; accent-color: var(--MI_THEME-accent); }
}

.hint {
	margin: 0;
	font-size: 12px;
	line-height: 1.6;
	color: var(--MI_THEME-fgTransparentWeak);
	text-wrap: pretty;
}

.error {
	margin: 0;
	font-size: 12px;
	line-height: 1.6;
	color: var(--MI_THEME-error);
	text-wrap: pretty;
}

.group {
	display: grid;
	gap: 10px;
	padding-top: 14px;
	border-top: 1px solid var(--MI_THEME-divider);
}

.groupHead {
	display: flex;
	align-items: baseline;
	gap: 8px;
	margin: 0;
	font-size: 13px;

	> small { font-weight: 400; font-size: 12px; color: var(--MI_THEME-fgTransparentWeak); }
}

.rowText {
	display: grid;
	gap: 2px;

	> span { font-size: 12px; line-height: 1.5; color: var(--MI_THEME-fgTransparentWeak); text-wrap: pretty; }
}

.rowTitle {
	font-size: 14px;
	font-weight: 600;
}

.chips {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.chip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	max-width: 100%;
	height: 30px;
	padding: 0 12px;
	border-radius: 999px;
	font-size: 13px;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);

	> i { color: var(--MI_THEME-fgTransparentWeak); }
	&[data-current] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); box-shadow: none; }
	&[data-current] > i { color: inherit; }
	&:disabled { opacity: .5; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 1px; }
}

.seg {
	display: inline-flex;
	justify-self: start;
	padding: 3px;
	border-radius: 999px;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);

	> button {
		height: 28px;
		padding: 0 14px;
		border-radius: 999px;
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: 13px;

		&[aria-selected='true'] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 700; }
		&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	}
}

.entries {
	margin: 0;
	padding: 0;
	list-style: none;
}

.entry {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 52px;
	padding: 6px 0;

	& + & { border-top: 1px solid var(--MI_THEME-divider); }
}

.thumb {
	display: grid;
	flex: none;
	place-items: center;
	width: 40px;
	height: 40px;
	overflow: hidden;
	border-radius: 10px;
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fgTransparentWeak);

	> img { width: 100%; height: 100%; object-fit: cover; }
}

.thumbRound { border-radius: 999px; }

.entryName {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	font-size: 14px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.capsule {
	display: inline-flex;
	flex: none;
	align-items: center;
	height: 30px;
	border-radius: 999px;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
}

.capsuleButton {
	display: grid;
	place-items: center;
	width: 30px;
	height: 30px;
	border-radius: 999px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 60%, transparent);

	&:hover:not(:disabled) { color: var(--MI_THEME-fg); }
	&:disabled { opacity: .4; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.textButton {
	display: inline-flex;
	justify-self: start;
	align-items: center;
	gap: 6px;
	height: 32px;
	padding: 0 12px;
	border-radius: 999px;
	color: var(--MI_THEME-accent);
	font-size: 13px;
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--MI_THEME-accent) 35%, transparent);

	&:hover:not(:disabled) { background: var(--MI_THEME-accentedBg); }
	&:disabled { opacity: .5; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 1px; }
}

.footer {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 12px 16px;
	border-top: 1px solid var(--MI_THEME-divider);
	word-break: auto-phrase;
	line-break: strict;
}

.grow { flex: 1; }

.plainButton, .primaryButton, .dangerButton {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	height: 36px;
	padding: 0 16px;
	border-radius: 999px;
	font-size: 14px;

	&:disabled { opacity: .5; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.plainButton {
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fg);
}

.primaryButton {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-weight: 700;
}

.dangerButton {
	padding: 0 8px;
	color: var(--MI_THEME-error);
}
</style>
