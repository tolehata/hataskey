<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの PC（キャンバス HataFeedEmojiManagePC）。左＝しぼり込み／中＝一覧／右＝1件またはまとめて編集。
表のときは左右の列をたたみ、幅いっぱいの表で直す（下に「変更 ◯件」）。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.portal" :data-view="tableShown ? 'table' : 'grid'">
	<section class="hfp-panel hfl-rise" :class="$style.side" :aria-label="portalCopy.filters" :inert="tableShown">
		<div v-if="isLocal" key="local" class="hfl-scroll hfl-fade" :class="$style.sideBody">
			<p class="hfp-caption">{{ portalCopy.category }}</p>
			<HataFeedEmojiPortalCategories :state="state"/>
			<p class="hfp-caption" :class="$style.later">{{ portalCopy.filters }}</p>
			<div class="hfp-list"><button v-for="item in state.flagRows" :key="item.id" type="button" class="hfl-press hfp-item" :aria-pressed="state.filter.flag === item.id" @click="state.setFilter({ flag: state.filter.flag === item.id ? '' : item.id })"><HataFeedIcon :name="item.icon" :size="17" :stroke="1.9"/><span class="hfp-grow hfl-ell">{{ item.label }}</span><span class="hfp-latin">{{ item.count }}</span></button></div>
			<HataFeedEmojiPortalNarrow :state="state"/>
		</div>
		<div v-else key="remote" class="hfl-scroll hfl-fade" :class="$style.sideBody">
			<p class="hfp-caption">{{ portalCopy.server }}</p>
			<input v-model="hostQuery" class="hfp-in" :class="$style.hostSearch" type="search" :aria-label="portalCopy.findServer" :placeholder="portalCopy.findServer" autocapitalize="none" spellcheck="false">
			<HataFeedEmojiPortalList :label="portalCopy.server" :items="hostItems" :selected="state.remoteHost ?? ''" :full="state.hostQuery.trim() !== ''" @select="setHost($event || null)"/>
			<p class="hfp-caption" :class="$style.later">{{ portalCopy.filters }}</p>
			<div class="hfp-list"><button type="button" class="hfl-press hfp-item" :aria-pressed="state.onlyNew" @click="toggle('onlyNew')"><HataFeedIcon name="plus" :size="17" :stroke="2"/><span class="hfp-grow">{{ portalCopy.notAddedYet }}</span></button><button type="button" class="hfl-press hfp-item" :aria-pressed="state.onlyLicensed" @click="toggle('onlyLicensed')"><HataFeedIcon name="license" :size="17" :stroke="1.9"/><span class="hfp-grow">{{ portalCopy.hasSource }}</span></button></div>
		</div>
	</section>

	<section class="hfp-panel hfl-rise" :class="$style.center" :style="{ animationDelay: '.04s' }" :aria-label="portalCopy.emojiList">
		<div class="hfp-head" :class="$style.tools">
			<HataFeedExpandSearch v-if="isLocal" key="local" :modelValue="state.filter.query" :label="portalCopy.searchLocalLabel" :placeholder="portalCopy.searchLocalPlaceholder" :delay="120" @update:modelValue="state.setFilter({ query: $event })"/>
			<HataFeedExpandSearch v-else key="remote" :modelValue="state.remoteQuery" :label="portalCopy.searchName" :placeholder="portalCopy.name" @update:modelValue="setRemoteQuery"/>
			<template v-if="isLocal">
				<span v-if="tableShown" class="hfp-select hfl-fade" data-pill="true"><select :value="state.filter.category" :aria-label="portalCopy.category" @change="state.setFilter({ category: valueOf($event) })"><option v-for="item in state.categoryRows" :key="item.id" :value="item.id">{{ item.id === '*' ? portalCopy.allCategories : item.label }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></span>
				<span class="hfp-select" data-pill="true"><select :value="state.filter.sort" :aria-label="portalCopy.sort" @change="state.setFilter({ sort: valueOf($event) as PortalSort })"><option v-for="item in PORTAL_SORTS" :key="item.id" :value="item.id">{{ item.label }}</option></select><HataFeedIcon name="chevronDown" :size="14" :stroke="2"/></span>
			</template>
			<span class="hfp-latin" :class="$style.count" role="status">{{ isLocal ? `${state.filtered.length} / ${state.total}` : state.remoteRows.length }}</span>
			<span class="hfp-grow"></span>
			<button v-if="state.picking && !tableShown" type="button" class="hfl-press hfp-chip hfp-popin" :class="$style.all" @click="isLocal ? state.pickAll() : state.pickAllRemote()"><HataFeedIcon name="checks" :size="16" :stroke="2.2"/>{{ portalCopy.selectAll }}</button>
			<button type="button" class="hfl-press hfp-icon" data-small="true" :data-on="state.picking" :aria-pressed="state.picking" :aria-label="state.picking ? portalCopy.stopSelecting : portalCopy.select" :title="state.picking ? portalCopy.stopSelecting : portalCopy.select" @click="togglePicking"><HataFeedIcon name="select" :size="18" :stroke="2"/></button>
			<div v-if="isLocal" role="group" :aria-label="portalCopy.view" :class="$style.view"><button type="button" :aria-label="portalCopy.grid" :title="portalCopy.grid" :aria-pressed="!tableShown" @click="setView('grid')"><HataFeedIcon name="grid" :size="16" :stroke="2"/></button><button type="button" :aria-label="portalCopy.table" :title="portalCopy.table" :aria-pressed="tableShown" @click="setView('table')"><HataFeedIcon name="table" :size="17" :stroke="2"/></button></div>
		</div>

		<div v-if="isLocal && state.failed && !state.ready" class="hfp-none" role="alert">{{ portalCopy.couldNotLoad }}<button type="button" class="hfl-press hfp-sec" @click="state.load()"><HataFeedIcon name="refresh" :size="16" :stroke="2"/>{{ portalCopy.reload }}</button></div>
		<div v-else-if="!isLocal && state.remoteFailed && !state.remoteRows.length" class="hfp-none" role="alert">{{ portalCopy.couldNotLoad }}<button type="button" class="hfl-press hfp-sec" @click="state.loadRemote(false)"><HataFeedIcon name="refresh" :size="16" :stroke="2"/>{{ portalCopy.reload }}</button></div>
		<div v-else-if="isLocal ? !state.ready : !state.remoteReady" class="hfp-none" role="status">{{ portalCopy.loading }}</div>
		<div v-else-if="isLocal ? !state.filtered.length : !state.remoteRows.length && !state.remoteLoading" class="hfp-none"><HataFeedIcon name="search" :size="30" :stroke="1.6"/>{{ portalCopy.nothingFound }}</div>
		<HataFeedEmojiPortalTable v-else-if="tableShown" :state="state"/>
		<div v-else class="hfl-scroll" :class="$style.scroll"><HataFeedEmojiPortalGrid :key="state.source" :state="state" @open="open"/></div>

		<div v-if="tableShown && state.dirtyIds.length" class="hfp-foot hfp-up" role="status"><b :class="$style.changed">{{ portalCopy.changes }} <span class="hfp-latin">{{ state.dirtyIds.length }}</span> {{ portalCopy.itemsUnit }}</b><span v-if="state.badIds.length" class="hfp-error"><HataFeedIcon name="alertCircle" :size="14" :stroke="2.2"/>{{ portalCopyX.toFix({ badIdsCount: state.badIds.length }) }}</span><span class="hfp-grow"></span><button type="button" class="hfl-press hfp-sec" :disabled="state.busy" @click="state.revert(state.dirtyIds)"><HataFeedIcon name="undo" :size="17" :stroke="2"/>{{ portalCopy.undo }}</button><button type="button" class="hfl-press hfp-pri" :disabled="state.busy || state.badIds.length > 0" @click="state.save(state.dirtyIds)"><HataFeedIcon name="check" :size="17" :stroke="2.6"/>{{ portalCopy.save }}</button></div>
		<div v-if="tableShown && state.picked.length" role="toolbar" :aria-label="portalCopy.selectedEmoji" class="hfp-bulk hfp-up" :data-raised="state.dirtyIds.length > 0 || undefined" :class="$style.bulk"><b><span class="hfp-latin">{{ state.picked.length }}</span> {{ portalCopy.selectedSuffix }}</b><i></i><button type="button" class="hfl-press" @click="setView('grid')"><HataFeedIcon name="pen" :size="16" :stroke="2"/>{{ portalCopy.editTogether }}</button><button type="button" class="hfl-press" data-danger="true" @click="ask(state.picked)"><HataFeedIcon name="trash" :size="16" :stroke="2"/>{{ portalCopy.delete }}</button><i></i><button type="button" class="hfl-press" :aria-label="portalCopy.clearSelection" @click="state.stopPicking()"><HataFeedIcon name="x" :size="16" :stroke="2"/></button></div>
	</section>

	<section class="hfp-panel hfl-rise" :class="$style.detail" :style="{ animationDelay: '.08s' }" :aria-label="portalCopy.edit" :inert="tableShown">
		<template v-if="isLocal && state.picked.length">
			<div class="hfp-head"><h2 class="hfp-grow"><span class="hfp-latin" :class="$style.big">{{ state.picked.length }}</span> {{ portalCopy.bulkEditSuffix }}</h2><button type="button" class="hfl-press hfp-icon" data-small="true" :aria-label="portalCopy.clearSelection" @click="state.stopPicking()"><HataFeedIcon name="x" :size="16" :stroke="2.2"/></button></div>
			<div class="hfp-fields hfl-scroll"><HataFeedEmojiPortalBulk :state="state"/></div>
			<div class="hfp-foot"><button type="button" class="hfl-press hfp-del" :disabled="state.busy" @click="ask(state.picked)"><HataFeedIcon name="trash" :size="17" :stroke="2"/>{{ portalCopy.delete }}</button><span class="hfp-grow"></span><button type="button" class="hfl-press hfp-pri" :disabled="state.busy || !state.bulkReady" @click="state.applyBulk()"><HataFeedIcon name="checks" :size="18" :stroke="2.2"/>{{ portalCopy.changeTogether }}</button></div>
		</template>
		<template v-else-if="isLocal && state.current">
			<div class="hfp-head"><h2 class="hfp-grow hfl-ell" :class="$style.name">:{{ state.valuesOf(state.current).name }}:</h2></div>
			<div class="hfp-fields hfl-scroll">
				<HataFeedEmojiPair :url="urlOf(state.current)" :alt="`:${state.current.name}:`" :height="120" :image="72" :radius="16"/>
				<div class="hfp-band"><button type="button" :disabled="state.busy" @click="swap(state.current.id)"><HataFeedIcon name="swap" :size="16" :stroke="2"/>{{ portalCopy.replaceImage }}</button><button type="button" @click="copyUrl(urlOf(state.current))"><HataFeedIcon name="link" :size="16" :stroke="2"/>{{ portalCopy.copyUrl }}</button></div>
				<div :class="$style.note"><HataFeedEmojiNote :url="urlOf(state.current)" :alt="`:${state.current.name}:`"/></div>
				<HataFeedEmojiPortalFields :values="state.valuesOf(state.current)" :categories="state.categories" :nameError="state.nameErrorOf(state.current)" @patch="state.patch(state.current.id, $event)"/>
				<span v-if="state.current.id in state.failures" role="alert" class="hfp-error"><HataFeedIcon name="alertCircle" :size="14" :stroke="2.2"/>{{ state.failures[state.current.id] }}</span>
				<span :class="$style.meta"><span v-if="state.current.updatedAt">{{ portalCopy.updated }}<span class="hfp-latin">{{ formatEmojiTime(state.current.updatedAt) }}</span></span><span>{{ emojiTypeLabel(state.current.type) }}</span></span>
			</div>
			<div class="hfp-foot"><button type="button" class="hfl-press hfp-del" :disabled="state.busy" @click="ask([state.current.id])"><HataFeedIcon name="trash" :size="17" :stroke="2"/>{{ portalCopy.delete }}</button><span class="hfp-grow"></span><button v-if="state.isDirty(state.current.id)" type="button" class="hfl-press hfp-icon hfp-popin" :aria-label="portalCopy.undo" :title="portalCopy.undo" @click="state.revert([state.current.id])"><HataFeedIcon name="undo" :size="18" :stroke="2"/></button><button type="button" class="hfl-press hfp-pri" :disabled="state.busy || !state.isDirty(state.current.id) || state.nameErrorOf(state.current) !== ''" @click="state.save([state.current.id])"><HataFeedIcon name="check" :size="17" :stroke="2.6"/>{{ portalCopy.save }}</button></div>
		</template>
		<template v-else-if="!isLocal && state.remotePicked.length">
			<div class="hfp-head"><h2 class="hfp-grow"><span class="hfp-latin" :class="$style.big">{{ state.remotePicked.length }}</span> {{ portalCopy.selectedSuffix }}</h2><button type="button" class="hfl-press hfp-icon" data-small="true" :aria-label="portalCopy.clearSelection" @click="state.stopPicking()"><HataFeedIcon name="x" :size="16" :stroke="2.2"/></button></div>
			<div class="hfp-fields hfl-scroll"><span class="hfp-thumbs"><span v-for="(emoji, index) in state.remotePickedEmojis" :key="emoji.id" class="hfp-popin" :style="{ '--hfp-d': `${Math.min(index, 20) * 0.03}s` }"><img :src="getProxiedImageUrl(emoji.url, 'emoji')" :alt="`:${emoji.name}:`" loading="lazy"></span></span></div>
			<div class="hfp-foot"><span class="hfp-grow"></span><button type="button" class="hfl-press hfp-pri" @click="emit('importRemote', [...state.remotePickedEmojis])"><HataFeedIcon name="table" :size="18" :stroke="2"/>{{ portalCopy.reviewAndAdd }}</button></div>
		</template>
		<template v-else-if="!isLocal && state.remoteCurrent">
			<div class="hfp-head"><h2 class="hfp-grow hfl-ell" :class="$style.name">:{{ state.remoteCurrent.name }}:</h2><span v-if="state.remoteCurrent.id in state.added" class="hfp-chip hfp-popin" data-tone="accent"><HataFeedIcon name="check" :size="12" :stroke="3"/>{{ portalCopy.added }}</span></div>
			<div class="hfp-fields hfl-scroll"><HataFeedEmojiPair :url="getProxiedImageUrl(state.remoteCurrent.url, 'emoji')" :alt="`:${state.remoteCurrent.name}:`" :height="124" :image="68" :radius="16"/><HataFeedEmojiPortalRemote :state="state" :emoji="state.remoteCurrent"/></div>
			<div class="hfp-foot"><span class="hfp-grow"></span><button v-if="state.remoteCurrent.id in state.added" type="button" class="hfl-press hfp-sec" @click="state.showLocal(state.added[state.remoteCurrent.id])"><HataFeedIcon name="smile" :size="17" :stroke="2"/>{{ portalCopy.viewInCustom }}</button><button v-else type="button" class="hfl-press hfp-pri" :disabled="!state.canAddRemote(state.remoteCurrent)" @click="state.addRemote(state.remoteCurrent)"><HataFeedIcon name="plus" :size="18" :stroke="2.4"/>{{ portalCopy.addServer }}</button></div>
		</template>
		<div v-else class="hfp-none"><HataFeedIcon name="smile" :size="34" :stroke="1.5"/></div>
	</section>

	<aside v-if="logOpen" class="hfp-panel" :class="$style.drawer" :aria-label="portalCopy.activityLog" @keydown.esc.stop="emit('update:logOpen', false)"><div class="hfp-head"><HataFeedIcon :class="$style.drawerIcon" name="history" :size="18" :stroke="2"/><h2 class="hfp-grow">{{ portalCopy.activityLog }}</h2><button ref="logClose" type="button" class="hfl-press hfp-icon" data-small="true" :aria-label="portalCopy.close" @click="emit('update:logOpen', false)"><HataFeedIcon name="x" :size="16" :stroke="2.2"/></button></div><div class="hfl-scroll" :class="$style.drawerBody"><HataFeedEmojiPortalLogs :state="state"/></div></aside>
	<HataFeedAdminConfirm :open="asking.length > 0" :title="askTitle" :body="portalCopy.deleteBody" :to="overlay" :busy="state.busy" @cancel="asking = []" @confirm="confirmRemove"/>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { PortalEmoji, PortalRemoteEmoji, PortalSort } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedAdminConfirm from '@/components/hatafeed/HataFeedAdminConfirm.vue';
import HataFeedEmojiNote from '@/components/hatafeed/HataFeedEmojiNote.vue';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiPortalBulk from '@/components/hatafeed/HataFeedEmojiPortalBulk.vue';
import HataFeedEmojiPortalCategories from '@/components/hatafeed/HataFeedEmojiPortalCategories.vue';
import HataFeedEmojiPortalFields from '@/components/hatafeed/HataFeedEmojiPortalFields.vue';
import HataFeedEmojiPortalGrid from '@/components/hatafeed/HataFeedEmojiPortalGrid.vue';
import HataFeedEmojiPortalList from '@/components/hatafeed/HataFeedEmojiPortalList.vue';
import HataFeedEmojiPortalLogs from '@/components/hatafeed/HataFeedEmojiPortalLogs.vue';
import HataFeedEmojiPortalNarrow from '@/components/hatafeed/HataFeedEmojiPortalNarrow.vue';
import HataFeedEmojiPortalRemote from '@/components/hatafeed/HataFeedEmojiPortalRemote.vue';
import HataFeedEmojiPortalTable from '@/components/hatafeed/HataFeedEmojiPortalTable.vue';
import HataFeedExpandSearch from '@/components/hatafeed/HataFeedExpandSearch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { PORTAL_SORTS, emojiTypeLabel } from '@/utility/hatafeed-emoji-portal.js';
import { formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { useEmojiPortalActions } from '@/utility/use-emoji-portal-actions.js';
import { i18n } from '@/i18n.js';
const portalCopy = i18n.ts._hata._hatafeed._emojiPortal;
const portalCopyX = i18n.tsx._hata._hatafeed._emojiPortal;

const props = withDefaults(defineProps<{ state: HataFeedEmojiPortalState; overlay?: HTMLElement | null; logOpen?: boolean }>(), { overlay: null, logOpen: false });
const emit = defineEmits<{ importRemote: [emojis: PortalRemoteEmoji[]]; 'update:logOpen': [open: boolean] }>();

const logClose = useTemplateRef('logClose');
// state は画面で1つの共有の状態（reactive）。値は持ち主の中で変わる
const hostQuery = computed({ get: () => props.state.hostQuery, set: value => { props.state.hostQuery = value; } });
const { swap, copyUrl } = useEmojiPortalActions(() => props.state);

const isLocal = computed(() => props.state.source === 'local');
const hostItems = computed(() => [{ id: '', label: portalCopy.allServers, icon: 'server' as const }, ...props.state.hosts.map(item => ({ id: item.host, label: item.host, icon: 'server' as const, count: item.count }))]);
const tableShown = computed(() => isLocal.value && props.state.view === 'table');

function valueOf(event: Event): string { return (event.target as HTMLSelectElement).value; }

function urlOf(emoji: PortalEmoji): string { return emoji.publicUrl || emoji.originalUrl; }

function setHost(host: string | null): void { props.state.remoteHost = host; }

function setRemoteQuery(value: string): void { props.state.remoteQuery = value; }

function toggle(key: 'onlyNew' | 'onlyLicensed'): void { props.state[key] = !props.state[key]; }

function setView(view: 'grid' | 'table'): void { props.state.view = view; }

function togglePicking(): void { if (props.state.picking) props.state.stopPicking(); else props.state.picking = true; }

function open(id: string): void {
	if (isLocal.value) props.state.currentId = id;
	else props.state.remoteId = id;
}

// 右の列が空のまま始まらないよう、最初の1件を開いておく
watch(() => isLocal.value ? props.state.ready && props.state.currentId == null ? props.state.filtered[0]?.id : undefined : props.state.remoteReady && props.state.remoteId == null ? props.state.remoteRows[0]?.id : undefined, id => { if (id != null) open(id); }, { immediate: true });

// ---- 削除の確認
const asking = ref<string[]>([]);
const askTitle = computed(() => asking.value.length > 1 ? portalCopyX.deleteMany({ valueCount: asking.value.length }) : portalCopyX.deleteOne({ p: props.state.list.find(emoji => emoji.id === asking.value[0])?.name ?? '' }));

function ask(ids: readonly string[]): void { asking.value = [...ids]; }

async function confirmRemove(): Promise<void> {
	await props.state.remove(asking.value);
	asking.value = [];
}

watch(() => props.logOpen, async shown => {
	if (!shown) return;
	void props.state.loadLogs();
	await nextTick();
	logClose.value?.focus({ preventScroll: true });
});
</script>

<style module>
.portal { position: relative; flex: 1; min-width: 0; min-height: 0; display: flex; color: var(--hl-text); font-size: 14px; line-height: 1.5; }

.side { flex: none; width: 232px; margin-right: 14px; transition: width 0.55s cubic-bezier(0.2, 0.75, 0.2, 1), margin 0.55s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.3s; }

.side > * { width: 230px; }

.center { position: relative; flex: 1; min-width: 0; }

.detail { flex: none; width: 372px; margin-left: 14px; transition: width 0.55s cubic-bezier(0.2, 0.75, 0.2, 1), margin 0.55s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.3s; }

.detail > * { box-sizing: border-box; width: 370px; }

.portal[data-view='table'] > :is(.side, .detail) { width: 0; margin: 0; border-width: 0; opacity: 0; visibility: hidden; }

.sideBody { flex: 1; min-height: 0; box-sizing: border-box; padding: 14px 8px; display: flex; flex-direction: column; gap: 8px; }

.sideBody > * { flex: none; }

.later { margin-top: 10px; }

.hostSearch { width: auto; height: 38px; margin: 0 4px; font-size: 13px; }

.tools { padding-left: 12px; }

.count { font-size: 13px; color: var(--hl-muted); white-space: nowrap; }

.tools > .all { height: 36px; padding: 0 14px 0 11px; font-size: 12.5px; }

.view { flex: none; display: grid; grid-template-columns: 1fr 1fr; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; }

.view > button { width: 38px; height: 30px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; transition: background-color 0.35s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.3s; }

.view > button[aria-pressed='true'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.view > button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

.scroll { flex: 1; min-height: 0; padding: 14px; }

.changed { font-size: 13px; }

.changed > span { font-size: 15px; color: var(--hl-accent); }

.bulk[data-raised='true'] { bottom: 86px; }

.big { font-size: 19px; color: var(--hl-accent); }

.detail .name { font-size: 17px; }

.note { padding: 11px 13px; border-radius: 14px; background: var(--hl-panel2); }

.meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11.5px; color: var(--hl-muted); }

.drawer { position: absolute; top: 0; right: 0; bottom: 0; z-index: 30; width: min(400px, 100%); border-color: var(--hl-line2); box-shadow: -20px 0 60px rgb(0 0 0 / 40%); animation: drawerIn 0.5s cubic-bezier(0.2, 0.75, 0.2, 1) both; }

.drawerIcon { color: var(--hl-accent); }

.drawerBody { flex: 1; min-height: 0; padding: 6px 16px; }

@keyframes drawerIn { from { transform: translateX(100%); } }

:global([data-motion='false']) :is(.side, .detail, .view > button) { transition: none; }

:global([data-motion='false']) .drawer { animation: none; }

@media (prefers-reduced-motion: reduce) {
	.side, .detail, .view > button { transition: none; }

	.drawer { animation: none; }
}
</style>
