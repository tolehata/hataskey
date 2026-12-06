<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルのスマホ（キャンバス HataFeedEmojiManageMobile）。PC の狭い窓（デッキ）でも使う（bare でない＝見出しなし）。
カスタム絵文字／リモートのタブ、カテゴリ（サーバー）の札、4列（3列）の絵文字。押すと下のシートで編集、選ぶと下に操作の帯。
お知らせ（保存・書き出しなど）は、HataFeed の入れ物と同じく、タブの入れ物が下に伸びて出る（利用者の指示 2026-11-25）。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.portal" data-phone="true">
	<header v-if="heading" :class="$style.head"><div><button type="button" class="hfl-press hfp-icon" data-bare="true" data-panel-back :aria-label="mPortalCopy.backEmoji" @click="emit('close')"><HataFeedIcon name="chevronLeft" :size="22" :stroke="2.2"/></button></div><h1 lang="en">Emoji Portal</h1><div :class="$style.headRight"><button type="button" class="hfl-press hfp-icon" data-bare="true" :aria-label="mPortalCopy.more" aria-haspopup="menu" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen"><HataFeedIcon name="dots" :size="22" :stroke="2.6"/></button></div></header>
	<div v-if="menuOpen" role="menu" class="hfl-drop" :class="$style.menu" @keydown.esc.stop="menuOpen = false"><button type="button" role="menuitem" @click="runMenu('pick')"><HataFeedIcon name="select" :size="19" :stroke="2"/>{{ mPortalCopy.select }}</button><button type="button" role="menuitem" @click="runMenu('export')"><HataFeedIcon name="download" :size="19" :stroke="2"/>{{ mPortalCopy.exportAsZip }}</button><button type="button" role="menuitem" @click="runMenu('log')"><HataFeedIcon name="history" :size="19" :stroke="2"/>{{ mPortalCopy.activityLog }}</button></div>

	<HataFeedNoticeCase v-if="heading" :class="$style.case"><div role="tablist" :aria-label="mPortalCopy.emojiType" :class="$style.tabs"><button v-for="item in TABS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.tab" :aria-selected="state.source === item.id" :aria-label="item.label" @click="setSource(item.id)"><HataFeedIcon :name="item.icon" :size="18" :stroke="2"/><HataTabLabel :on="state.source === item.id" :gap="7">{{ item.label }}</HataTabLabel><span v-if="countOf(item.id) != null" :class="$style.tabCount" aria-hidden="true">{{ countOf(item.id) }}</span></button></div></HataFeedNoticeCase>

	<div :class="$style.tools">
		<HataFeedExpandSearch v-if="isLocal" key="local" :modelValue="state.filter.query" :label="mPortalCopy.searchLocalLabel" :placeholder="mPortalCopy.searchLocalPlaceholder" :delay="120" @update:modelValue="state.setFilter({ query: $event })"/>
		<HataFeedExpandSearch v-else key="remote" :modelValue="state.remoteQuery" :label="mPortalCopy.searchName" :placeholder="mPortalCopy.name" @update:modelValue="setRemoteQuery"/>
		<span class="hfp-latin" :class="$style.count" role="status">{{ isLocal ? `${state.filtered.length} / ${state.total}` : state.remoteRows.length }}</span>
		<span class="hfp-grow"></span>
		<button type="button" class="hfl-press hfp-icon" :data-on="isLocal ? state.filtering : state.onlyNew || state.onlyLicensed" :aria-label="mPortalCopy.sortFilter" aria-haspopup="dialog" @click="sheet = 'filter'"><HataFeedIcon name="filter" :size="19" :stroke="2"/></button>
		<button type="button" class="hfl-press hfp-icon" :data-on="state.picking" :aria-pressed="state.picking" :aria-label="state.picking ? mPortalCopy.stopSelecting : mPortalCopy.select" @click="togglePicking"><HataFeedIcon name="select" :size="20" :stroke="2"/></button>
	</div>
	<div v-if="isLocal" key="cats" role="group" :aria-label="mPortalCopy.category" :class="$style.chips"><button v-for="item in state.categoryRows" :key="item.id" type="button" class="hfl-press" :aria-pressed="state.filter.category === item.id" @click="state.setFilter({ category: item.id })">{{ item.label }}<span class="hfp-latin">{{ item.count }}</span></button></div>
	<div v-else key="hosts" role="group" :aria-label="mPortalCopy.server" :class="$style.chips"><button type="button" class="hfl-press" :aria-pressed="state.remoteHost == null" @click="setHost(null)">{{ mPortalCopy.all }}</button><button v-for="item in state.hosts" :key="item.host" type="button" class="hfl-press" :aria-pressed="state.remoteHost === item.host" @click="setHost(item.host)">{{ item.host }}<span class="hfp-latin">{{ item.count }}</span></button></div>

	<div :class="$style.body">
		<div v-if="isLocal && state.failed && !state.ready || !isLocal && state.remoteFailed && !state.remoteRows.length" class="hfp-none" role="alert">{{ mPortalCopy.couldNotLoad }}<button type="button" class="hfl-press hfp-sec" @click="isLocal ? state.load() : state.loadRemote(false)"><HataFeedIcon name="refresh" :size="16" :stroke="2"/>{{ mPortalCopy.reload }}</button></div>
		<div v-else-if="isLocal ? !state.ready : !state.remoteReady" class="hfp-none" role="status">{{ mPortalCopy.loading }}</div>
		<div v-else-if="isLocal ? !state.filtered.length : !state.remoteRows.length && !state.remoteLoading" class="hfp-none"><HataFeedIcon name="search" :size="30" :stroke="1.6"/>{{ mPortalCopy.nothingFound }}</div>
		<HataFeedEmojiPortalGrid v-else :key="state.source" phone :state="state" @open="open"/>
	</div>

	<div v-if="!state.picking && heading" class="hfp-up" :class="$style.add"><button type="button" class="hfl-press hfp-pri" @click="emit('add')"><HataFeedIcon name="plus" :size="20" :stroke="2.4"/>{{ mPortalCopy.addEmoji }}</button></div>
	<div v-else-if="pickedCount" role="toolbar" :aria-label="mPortalCopy.selectedEmoji" class="hfp-up" :class="$style.bar">
		<b><span class="hfp-latin">{{ pickedCount }}</span> {{ mPortalCopy.selectedUnit }}</b>
		<template v-if="isLocal"><button type="button" class="hfl-press" data-accent="true" @click="sheet = 'bulk'"><HataFeedIcon name="pen" :size="18" :stroke="2"/>{{ mPortalCopy.edit }}</button><button type="button" class="hfl-press" data-danger="true" @click="ask(state.picked)"><HataFeedIcon name="trash" :size="18" :stroke="2"/>{{ mPortalCopy.delete }}</button></template>
		<button v-else type="button" class="hfl-press" data-fill="true" @click="emit('importRemote', [...state.remotePickedEmojis])"><HataFeedIcon name="table" :size="18" :stroke="2"/>{{ mPortalCopy.reviewTable }}</button>
		<button type="button" class="hfl-press" :aria-label="mPortalCopy.clearSelection" @click="state.stopPicking()"><HataFeedIcon name="x" :size="18" :stroke="2.2"/></button>
	</div>

	<HataFeedBottomSheet :open="sheet === 'edit' && state.current != null" :label="mPortalCopy.editEmoji" :to="overlay" @close="sheet = ''">
		<div v-if="state.current" :class="$style.sheet" data-phone="true">
			<h2 class="hfl-ell">:{{ state.valuesOf(state.current).name }}:</h2>
			<HataFeedEmojiPair :url="urlOf(state.current)" :alt="`:${state.current.name}:`" :height="112" :image="64" :radius="16"/>
			<div class="hfp-band"><button type="button" :disabled="state.busy" @click="swap(state.current.id)"><HataFeedIcon name="swap" :size="16" :stroke="2"/>{{ mPortalCopy.replaceImage }}</button><button type="button" @click="copyUrl(urlOf(state.current))"><HataFeedIcon name="link" :size="16" :stroke="2"/>{{ mPortalCopy.copyUrl }}</button></div>
			<HataFeedEmojiPortalFields phone :values="state.valuesOf(state.current)" :categories="state.categories" :nameError="state.nameErrorOf(state.current)" @patch="state.patch(state.current.id, $event)"/>
			<span v-if="state.current.id in state.failures" role="alert" class="hfp-error"><HataFeedIcon name="alertCircle" :size="14" :stroke="2.2"/>{{ state.failures[state.current.id] }}</span>
			<div :class="$style.foot"><button type="button" class="hfl-press hfp-del" :disabled="state.busy" @click="ask([state.current.id])"><HataFeedIcon name="trash" :size="18" :stroke="2"/>{{ mPortalCopy.delete }}</button><button type="button" class="hfl-press hfp-pri" :disabled="state.busy || !state.isDirty(state.current.id) || state.nameErrorOf(state.current) !== ''" @click="saveCurrent"><HataFeedIcon name="check" :size="18" :stroke="2.6"/>{{ mPortalCopy.save }}</button></div>
		</div>
	</HataFeedBottomSheet>
	<HataFeedBottomSheet :open="sheet === 'remote' && state.remoteCurrent != null" :label="mPortalCopy.remoteEmoji" :to="overlay" @close="sheet = ''">
		<div v-if="state.remoteCurrent" :class="$style.sheet" data-phone="true">
			<h2 class="hfl-ell">:{{ state.remoteCurrent.name }}:</h2>
			<HataFeedEmojiPair :url="getProxiedImageUrl(state.remoteCurrent.url, 'emoji')" :alt="`:${state.remoteCurrent.name}:`" :height="110" :image="60" :radius="16"/>
			<HataFeedEmojiPortalRemote phone :state="state" :emoji="state.remoteCurrent"/>
			<div :class="$style.foot"><button v-if="state.remoteCurrent.id in state.added" type="button" class="hfl-press hfp-sec" @click="showAdded(state.added[state.remoteCurrent.id])"><HataFeedIcon name="smile" :size="18" :stroke="2"/>{{ mPortalCopy.viewInCustom }}</button><button v-else type="button" class="hfl-press hfp-pri" :disabled="!state.canAddRemote(state.remoteCurrent)" @click="addCurrent"><HataFeedIcon name="plus" :size="19" :stroke="2.4"/>{{ mPortalCopy.addServer }}</button></div>
		</div>
	</HataFeedBottomSheet>
	<HataFeedBottomSheet :open="sheet === 'bulk' && state.picked.length > 0" :label="mPortalCopy.editTogether" :to="overlay" @close="sheet = ''">
		<div :class="$style.sheet" data-phone="true">
			<h2><span class="hfp-latin" :class="$style.big">{{ state.picked.length }}</span> {{ mPortalCopy.bulkEditSuffix }}</h2>
			<HataFeedEmojiPortalBulk :state="state"/>
			<div :class="$style.foot"><button type="button" class="hfl-press hfp-pri" :disabled="state.busy || !state.bulkReady" @click="applyBulk"><HataFeedIcon name="checks" :size="19" :stroke="2.2"/>{{ mPortalCopy.changeTogether }}</button></div>
		</div>
	</HataFeedBottomSheet>
	<HataFeedBottomSheet :open="sheet === 'filter'" :label="mPortalCopy.sortFilter" :to="overlay" @close="sheet = ''">
		<div :class="$style.sheet" data-phone="true">
			<h2>{{ mPortalCopy.sortFilter }}</h2>
			<template v-if="isLocal">
				<label class="hfp-field">{{ mPortalCopy.sort }}<span class="hfp-select"><select :value="state.filter.sort" @change="state.setFilter({ sort: ($event.target as HTMLSelectElement).value as PortalSort })"><option v-for="item in PORTAL_SORTS" :key="item.id" :value="item.id">{{ item.label }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></span></label>
				<div class="hfp-field"><span>{{ mPortalCopy.category }}</span><HataFeedEmojiPortalCategories phone :state="state"/></div>
				<div class="hfp-list"><button v-for="item in state.flagRows" :key="item.id" type="button" class="hfl-press hfp-item" data-phone="true" :aria-pressed="state.filter.flag === item.id" @click="state.setFilter({ flag: state.filter.flag === item.id ? '' : item.id })"><HataFeedIcon :name="item.icon" :size="20" :stroke="1.9"/><span class="hfp-grow">{{ item.label }}</span><span class="hfp-latin">{{ item.count }}</span></button></div>
				<HataFeedEmojiPortalNarrow :state="state"/>
			</template>
			<template v-else>
				<label class="hfp-field">{{ mPortalCopy.findServer }}<input v-model="hostQuery" class="hfp-in" type="search" autocapitalize="none" spellcheck="false" :placeholder="mPortalCopy.server"></label>
				<div class="hfp-list"><button type="button" class="hfl-press hfp-item" data-phone="true" :aria-pressed="state.onlyNew" @click="toggle('onlyNew')"><HataFeedIcon name="plus" :size="20" :stroke="2"/><span class="hfp-grow">{{ mPortalCopy.notAddedYet }}</span></button><button type="button" class="hfl-press hfp-item" data-phone="true" :aria-pressed="state.onlyLicensed" @click="toggle('onlyLicensed')"><HataFeedIcon name="license" :size="20" :stroke="1.9"/><span class="hfp-grow">{{ mPortalCopy.hasSource }}</span></button></div>
			</template>
		</div>
	</HataFeedBottomSheet>
	<HataFeedBottomSheet :open="sheet === 'log'" :label="mPortalCopy.activityLog" :to="overlay" @close="sheet = ''"><div :class="$style.sheet" data-phone="true"><h2>{{ mPortalCopy.activityLog }}</h2><HataFeedEmojiPortalLogs :state="state"/></div></HataFeedBottomSheet>
	<HataFeedAdminConfirm phone :open="asking.length > 0" :title="askTitle" :body="mPortalCopy.deleteBody" :to="overlay" :busy="state.busy" @cancel="asking = []" @confirm="confirmRemove"/>
</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { PortalEmoji, PortalRemoteEmoji, PortalSort } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedAdminConfirm from '@/components/hatafeed/HataFeedAdminConfirm.vue';
import HataFeedBottomSheet from '@/components/hatafeed/HataFeedBottomSheet.vue';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiPortalBulk from '@/components/hatafeed/HataFeedEmojiPortalBulk.vue';
import HataFeedEmojiPortalCategories from '@/components/hatafeed/HataFeedEmojiPortalCategories.vue';
import HataFeedEmojiPortalFields from '@/components/hatafeed/HataFeedEmojiPortalFields.vue';
import HataFeedEmojiPortalGrid from '@/components/hatafeed/HataFeedEmojiPortalGrid.vue';
import HataFeedEmojiPortalLogs from '@/components/hatafeed/HataFeedEmojiPortalLogs.vue';
import HataFeedEmojiPortalNarrow from '@/components/hatafeed/HataFeedEmojiPortalNarrow.vue';
import HataFeedEmojiPortalRemote from '@/components/hatafeed/HataFeedEmojiPortalRemote.vue';
import HataFeedExpandSearch from '@/components/hatafeed/HataFeedExpandSearch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedNoticeCase from '@/components/hatafeed/HataFeedNoticeCase.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { PORTAL_SORTS } from '@/utility/hatafeed-emoji-portal.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { useEmojiPortalActions } from '@/utility/use-emoji-portal-actions.js';
import { i18n } from '@/i18n.js';
const mPortalCopy = i18n.ts._hata._hatafeed._emojiPortalMobile;
const mPortalCopyX = i18n.tsx._hata._hatafeed._emojiPortalMobile;

const TABS: readonly { id: 'local' | 'remote'; label: string; icon: HataFeedIconName }[] = [{ id: 'local', label: mPortalCopy.customEmoji, icon: 'smile' }, { id: 'remote', label: mPortalCopy.remote, icon: 'globe' }];

const props = withDefaults(defineProps<{
	state: HataFeedEmojiPortalState;
	overlay: HTMLElement | null;
	/** 自分の見出し・タブ・追加のボタンを出す（狭い窓では、上の帯にあるので出さない） */
	heading?: boolean;
}>(), { heading: true });
const emit = defineEmits<{ close: []; add: []; importRemote: [emojis: PortalRemoteEmoji[]] }>();

const menuOpen = ref(false);
const sheet = ref<'' | 'edit' | 'remote' | 'bulk' | 'filter' | 'log'>('');
// state は画面で1つの共有の状態（reactive）。値は持ち主の中で変わる
const hostQuery = computed({ get: () => props.state.hostQuery, set: value => { props.state.hostQuery = value; } });
const { swap, copyUrl } = useEmojiPortalActions(() => props.state);

const isLocal = computed(() => props.state.source === 'local');
const pickedCount = computed(() => props.state.picking ? isLocal.value ? props.state.picked.length : props.state.remotePicked.length : 0);

function countOf(id: 'local' | 'remote'): number | null { return id === 'local' ? props.state.ready ? props.state.total : null : props.state.remoteTotal; }

function urlOf(emoji: PortalEmoji): string { return emoji.publicUrl || emoji.originalUrl; }

function setHost(host: string | null): void { props.state.remoteHost = host; }

function setRemoteQuery(value: string): void { props.state.remoteQuery = value; }

function toggle(key: 'onlyNew' | 'onlyLicensed'): void { props.state[key] = !props.state[key]; }

function togglePicking(): void { if (props.state.picking) props.state.stopPicking(); else props.state.picking = true; }

function setSource(source: 'local' | 'remote'): void {
	props.state.source = source;
	sheet.value = '';
	menuOpen.value = false;
}

function runMenu(item: 'pick' | 'export' | 'log'): void {
	menuOpen.value = false;
	if (item === 'pick') props.state.picking = true;
	else if (item === 'export') void props.state.exportZip();
	else {
		sheet.value = 'log';
		void props.state.loadLogs();
	}
}

function open(id: string): void {
	if (isLocal.value) { props.state.currentId = id; sheet.value = 'edit'; return; }
	props.state.remoteId = id;
	sheet.value = 'remote';
}

async function saveCurrent(): Promise<void> {
	if (props.state.current && await props.state.save([props.state.current.id])) sheet.value = '';
}

async function addCurrent(): Promise<void> {
	if (props.state.remoteCurrent && await props.state.addRemote(props.state.remoteCurrent)) sheet.value = '';
}

async function applyBulk(): Promise<void> {
	if (await props.state.applyBulk()) sheet.value = '';
}

function showAdded(name: string): void {
	props.state.showLocal(name);
	sheet.value = props.state.current ? 'edit' : '';
}

// ---- 削除の確認
const asking = ref<string[]>([]);
const askTitle = computed(() => asking.value.length > 1 ? mPortalCopyX.deleteMany({ valueCount: asking.value.length }) : mPortalCopyX.deleteOne({ p: props.state.list.find(emoji => emoji.id === asking.value[0])?.name ?? '' }));

function ask(ids: readonly string[]): void {
	asking.value = [...ids];
	sheet.value = '';
}

async function confirmRemove(): Promise<void> {
	await props.state.remove(asking.value);
	asking.value = [];
}

/** 上の帯（狭い窓）の操作の記録 */
function openLogs(): void { runMenu('log'); }

defineExpose({ openLogs });
</script>

<style module>
.portal { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; color: var(--hl-text); font-size: 15px; line-height: 1.6; }

.head { flex: none; padding: 10px 10px 4px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }

.head > h1 { margin: 0; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 19px; letter-spacing: 0.02em; }

.headRight { display: flex; justify-content: flex-end; }

.menu { position: absolute; top: 58px; right: 12px; z-index: 25; width: 212px; padding: 6px; display: flex; flex-direction: column; border: 1px solid var(--hl-line2); border-radius: 20px; background: var(--hl-panel); box-shadow: 0 20px 50px rgb(0 0 0 / 40%); }

.menu > button { height: 48px; padding: 0 14px; display: flex; align-items: center; gap: 11px; border: 0; border-radius: 14px; background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.menu > button > svg { color: var(--hl-accent); }

.case { flex: none; margin: 4px 16px 0; }

.tabs { display: flex; gap: 2px; }

.tab { flex: 1 1 0; min-width: 0; height: 42px; padding: 0 10px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; transition: flex-grow 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s; }

.tab[aria-selected='true'] { flex-grow: 2; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.tabCount { box-sizing: border-box; min-width: 20px; height: 20px; margin-left: 6px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-panel2); color: var(--hl-text); font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 11px; }

.tab[aria-selected='true'] > .tabCount { background: var(--hl-on-accent); color: var(--hl-accent); }

.tools { flex: none; padding: 12px 16px 8px; display: flex; align-items: center; gap: 8px; }

.count { font-size: 14px; color: var(--hl-muted); white-space: nowrap; }

.chips { flex: none; padding: 0 16px 10px; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }

.chips > button { flex: none; height: 38px; padding: 0 14px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-text); font: inherit; font-size: 13px; white-space: nowrap; cursor: pointer; transition: background-color 0.3s, color 0.3s; }

.chips > button[aria-pressed='true'] { border-color: transparent; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font-weight: 700; }

.chips > button > span { font-size: 11px; opacity: 0.75; }

.body { flex: 1; min-height: 0; padding: 2px 16px 96px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.add { position: absolute; left: 16px; right: 16px; bottom: max(18px, env(safe-area-inset-bottom)); z-index: 10; display: flex; }

.add > button { flex: 1; height: 52px; box-shadow: 0 12px 30px rgb(0 0 0 / 35%); }

.bar { position: absolute; left: 12px; right: 12px; bottom: max(16px, env(safe-area-inset-bottom)); z-index: 10; padding: 6px; display: flex; align-items: center; gap: 2px; border: 1px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel); box-shadow: 0 16px 40px rgb(0 0 0 / 40%); }

.bar > b { flex: 1; padding-left: 14px; font-size: 14px; white-space: nowrap; }

.bar > b > span { font-size: 17px; color: var(--hl-accent); }

.bar > button { height: 44px; min-width: 44px; padding: 0 14px; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 14px; white-space: nowrap; cursor: pointer; }

.bar > button[data-accent='true'] { color: var(--hl-accent); font-weight: 700; }

.bar > button[data-danger='true'] { color: var(--hfp-danger); }

.bar > button[data-fill='true'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font-weight: 700; }

.sheet { min-width: 0; display: flex; flex-direction: column; gap: 14px; }

.sheet > h2 { margin: 0; font-size: 18px; }

.big { color: var(--hl-accent); }

.foot { position: sticky; bottom: calc(-1 * max(24px, env(safe-area-inset-bottom))); margin: 0 -16px; padding: 10px 16px max(18px, env(safe-area-inset-bottom)); display: flex; gap: 8px; border-top: 1px solid var(--hl-line); background: var(--hl-panel); }

.foot > * { height: 50px; }

.foot > :last-child { flex: 1; }

:is(.menu > button, .tab, .chips > button, .bar > button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.tab, .chips > button) { transition: none; }

@media (prefers-reduced-motion: reduce) { .tab, .chips > button { transition: none; } }
</style>
