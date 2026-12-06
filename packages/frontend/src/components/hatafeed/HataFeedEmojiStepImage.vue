<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の申請の手順1「選択」（キャンバス HataFeedEmojiRequest の isStep1）。
自分の画像（アップロード／ドライブから選択／ここにドロップ）か、他サーバーの絵文字（検索は押すと伸びる・ページ送り・ロールが要る）。
-->
<template>
<div :class="$style.step" :data-phone="phone || undefined">
	<div v-if="state.quotaEmpty" role="note" :class="$style.notice"><HataFeedIcon name="alertCircle" :size="17" :stroke="2"/><span>{{ stepImageCopy.quotaUsed }}<template v-if="state.quota?.resetAt">{{ stepImageCopyX.quotaReset({ p: formatEmojiDay(state.quota.resetAt) }) }}</template></span></div>
	<div role="radiogroup" :aria-label="stepImageCopy.imageSource" :class="$style.sources" :data-three="state.adding || undefined">
		<button type="button" role="radio" class="hfl-press" :class="$style.source" :aria-checked="!state.zipMode && state.form.source === 'image'" @click="state.setSource('image')"><span :class="$style.tile"><HataFeedIcon name="imageUp" :size="22" :stroke="1.9"/></span><b>{{ stepImageCopy.ownImage }}</b></button>
		<button type="button" role="radio" class="hfl-press" :class="$style.source" :aria-checked="!state.zipMode && state.form.source === 'remote'" :disabled="state.quotaLoaded && !state.canRemote" @click="state.setSource('remote')"><span :class="$style.tile"><HataFeedIcon name="globe" :size="22" :stroke="1.9"/></span><b>{{ phone || state.adding ? stepImageCopy.otherServer : stepImageCopy.remoteEmoji }}</b><span v-if="state.quotaLoaded && !state.canRemote" :class="$style.role"><HataFeedIcon v-if="!phone" name="lock" :size="11" :stroke="2.4"/>{{ stepImageCopy.roleRequired }}</span></button>
		<button v-if="state.adding" type="button" role="radio" class="hfl-press" :class="$style.source" :aria-checked="state.zipMode" @click="state.setSource('zip')"><span :class="$style.tile"><HataFeedIcon name="archive" :size="22" :stroke="1.9"/></span><b>{{ phone ? 'ZIP' : stepImageCopy.zipBulk }}</b></button>
	</div>

	<HataFeedEmojiZipPick v-if="state.zipMode && importer" :state="importer" :phone="phone"/>
	<template v-else-if="state.form.source === 'image'">
		<div v-if="!state.form.file" :class="$style.drop" :data-over="over" @dragenter.prevent="over = true" @dragover.prevent="over = true" @dragleave.self="over = false" @drop.prevent="onDrop">
			<template v-if="!phone"><span :class="$style.dropMark"><HataFeedIcon name="cloudUp" :size="30" :stroke="1.8"/></span><b>{{ stepImageCopy.dropHere }}</b></template>
			<div :class="$style.dropButtons">
				<button type="button" class="hfl-press" :class="$style.upload" :disabled="state.quotaEmpty || state.uploading" @click="state.chooseAndUpload()"><HataFeedIcon name="upload" :size="19" :stroke="2"/>{{ state.uploading ? stepImageCopy.uploading : stepImageCopy.uploadImage }}</button>
				<div :class="$style.or" aria-hidden="true"><span></span><span lang="en">or</span><span></span></div>
				<button type="button" class="hfl-press" :class="$style.drive" :disabled="state.quotaEmpty || state.uploading" @click="state.pickDrive()"><HataFeedIcon name="cloud" :size="19" :stroke="1.9"/>{{ stepImageCopy.chooseFromDrive }}</button>
			</div>
			<span v-if="state.adding" :class="$style.many"><HataFeedIcon name="table" :size="14" :stroke="2"/>{{ stepImageCopy.multiInTable }}</span>
		</div>
		<div v-else :class="$style.picked">
			<span :class="$style.thumb"><img :src="state.form.file.url" alt=""></span>
			<span :class="$style.pickedText"><b class="hfl-ell">{{ state.form.file.name || stepImageCopy.previousImage }}</b><span>{{ formatEmojiFile(state.form.file) }}</span></span>
			<button type="button" class="hfl-press" :class="$style.change" :aria-label="stepImageCopy.changeImage" :title="stepImageCopy.changeImage" @click="state.unpick()"><HataFeedIcon name="refresh" :size="18" :stroke="2"/></button>
		</div>
	</template>

	<template v-else>
		<div :class="$style.remoteHead">
			<b>{{ state.remoteQuery.trim() || state.remoteHost.trim() ? stepImageCopy.searchResults : stepImageCopy.remoteEmoji }}</b>
			<form role="search" :class="$style.search" :data-open="state.remoteOpen" @submit.prevent="state.searchRemote(true)" @focusout="onFocusOut">
				<button type="button" class="hfl-press" :class="$style.searchButton" :aria-label="state.remoteOpen ? stepImageCopy.closeSearch : stepImageCopy.search" :aria-expanded="state.remoteOpen" @mousedown.prevent @click="toggleSearch"><HataFeedIcon name="search" :size="18" :stroke="2"/></button>
				<template v-if="state.remoteOpen">
					<input ref="input" v-model="remoteQuery" type="search" enterkeyhint="search" :class="$style.searchInput" :aria-label="stepImageCopy.emojiName" :placeholder="stepImageCopy.name">
					<span :class="$style.searchLine" aria-hidden="true"></span>
					<input v-model="remoteHost" type="text" enterkeyhint="search" autocapitalize="none" spellcheck="false" :class="[$style.searchInput, $style.searchHost]" :aria-label="stepImageCopy.server" :placeholder="stepImageCopy.server">
					<button type="submit" :class="$style.sr">{{ stepImageCopy.searchTheseConditions }}</button>
				</template>
			</form>
		</div>
		<p v-if="state.remoteLoading && !state.remotePageRows.length" :class="$style.empty">{{ stepImageCopy.searching }}</p>
		<p v-else-if="!state.remotePageRows.length" :class="$style.empty">{{ stepImageCopy.nothingFound }}</p>
		<div v-else role="listbox" :aria-label="stepImageCopy.remoteEmoji" :class="$style.remotes">
			<button v-for="row in state.remotePageRows" :key="row.id" type="button" role="option" class="hfl-press" :class="$style.remote" :aria-selected="state.form.remote?.url === row.url" :disabled="state.quotaEmpty" @click="state.pickRemote(row)"><img :src="row.url" alt="" loading="lazy"><b class="hfl-ell">:{{ row.name }}:</b><span class="hfl-ell">{{ row.host }}</span></button>
		</div>
		<div v-if="state.remotePage > 0 || state.remoteCanNext" :class="$style.pager">
			<button type="button" class="hfl-press" :aria-label="stepImageCopy.previousPage" :disabled="state.remoteLoading || state.remotePage === 0" @click="state.previousRemote()"><HataFeedIcon name="chevronLeft" :size="16" :stroke="2"/></button>
			<span role="status">{{ state.remotePage + 1 }}</span>
			<button type="button" class="hfl-press" :aria-label="stepImageCopy.nextPage" :disabled="state.remoteLoading || !state.remoteCanNext" @click="state.nextRemote()"><HataFeedIcon name="chevronRight" :size="16" :stroke="2"/></button>
		</div>
	</template>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiRequestState } from '@/utility/use-hatafeed-emoji-request.js';
import type { HataFeedEmojiImportState } from '@/utility/use-hatafeed-emoji-import.js';
import HataFeedEmojiZipPick from '@/components/hatafeed/HataFeedEmojiZipPick.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { formatEmojiDay, formatEmojiFile } from '@/utility/hatafeed-emoji-format.js';
import { i18n } from '@/i18n.js';
const stepImageCopy = i18n.ts._hata._hatafeed._emojiStepImage;
const stepImageCopyX = i18n.tsx._hata._hatafeed._emojiStepImage;

const props = withDefaults(defineProps<{ state: HataFeedEmojiRequestState; phone?: boolean; /** まとめて追加（直接の追加だけ） */ importer?: HataFeedEmojiImportState | null }>(), { phone: false, importer: null });

const over = ref(false);
const input = ref<HTMLInputElement>();
// state はウィザードで1つの共有の状態（reactive）。値は持ち主の中で変わる
const remoteQuery = computed({ get: () => props.state.remoteQuery, set: value => { props.state.remoteQuery = value; } });
const remoteHost = computed({ get: () => props.state.remoteHost, set: value => { props.state.remoteHost = value; } });

function onDrop(event: DragEvent): void {
	over.value = false;
	void props.state.upload(...event.dataTransfer?.files ?? []);
}

async function toggleSearch(): Promise<void> {
	props.state.toggleRemoteSearch();
	if (!props.state.remoteOpen) return;
	await nextTick();
	input.value?.focus();
}

function onFocusOut(event: FocusEvent): void {
	if (event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget)) return;
	props.state.blurRemoteSearch();
}
</script>

<style module>
.step { display: flex; flex-direction: column; gap: 14px; }

.step[data-phone='true'] { gap: 12px; }

.notice { padding: 12px 14px; display: flex; align-items: center; gap: 10px; border: 1px solid var(--hl-accent); border-radius: 14px; background: var(--hl-accent-soft); font-size: 13px; }

.notice > svg { flex: none; color: var(--hl-accent); }

.sources { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }

.sources[data-three='true'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }

.step[data-phone='true'] .sources { gap: 8px; }

.many { height: 26px; padding: 0 10px; display: flex; align-items: center; gap: 5px; border: 1px solid var(--hl-line2); border-radius: 999px; font-size: 11.5px; white-space: nowrap; }

.source { min-width: 0; min-height: 72px; padding: 12px 14px; display: flex; align-items: center; gap: 12px; border: 1px solid var(--hl-line2); border-radius: 18px; background: var(--hl-panel); color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.source > b { font-size: 15px; }

.step[data-phone='true'] .source { padding: 12px 10px; flex-direction: column; justify-content: center; gap: 6px; text-align: center; }

.step[data-phone='true'] .source > b { font-size: 14px; }

.source[aria-checked='true'] { border: 2px solid var(--hl-accent); background: var(--hl-accent-soft); }

.source:disabled { opacity: 0.55; cursor: not-allowed; }

.tile { flex: none; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 14px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.role { padding: 1px 8px; display: inline-flex; align-items: center; gap: 3px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 11px; font-weight: 700; white-space: nowrap; }

.drop { box-sizing: border-box; min-height: 240px; padding: 24px 20px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; border: 2px dashed var(--hl-line2); border-radius: 20px; background: var(--hl-panel2); transition: border-color 0.25s, background-color 0.25s; }

.drop[data-over='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.step[data-phone='true'] .drop { min-height: 200px; padding: 20px; background: var(--hl-panel); }

.drop > b { font-size: 15px; }

.dropMark { width: 64px; height: 64px; display: flex; align-items: center; justify-content: center; border-radius: 20px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.dropButtons { width: min(268px, 100%); display: flex; flex-direction: column; gap: 10px; }

.step[data-phone='true'] .dropButtons { width: 100%; gap: 12px; }

.upload, .drive { height: 46px; padding: 0 18px; display: flex; align-items: center; justify-content: center; gap: 8px; border-radius: 999px; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }

.step[data-phone='true'] :is(.upload, .drive) { height: 52px; font-size: 15px; }

.upload { border: 0; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.drive { border: 1px solid var(--hl-line2); background: var(--hl-panel); color: var(--hl-text); }

.step[data-phone='true'] .drive { background: var(--hl-panel2); }

:is(.upload, .drive):disabled { opacity: 0.5; cursor: not-allowed; }

.or { display: flex; align-items: center; gap: 12px; color: var(--hl-muted); }

.or > span:nth-child(odd) { flex: 1; height: 1px; background: var(--hl-line2); }

.or > span:nth-child(2) { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 13px; letter-spacing: 0.08em; line-height: 1; }

.picked { padding: 14px; display: flex; align-items: center; gap: 14px; border: 1px solid var(--hl-line2); border-radius: 18px; background: var(--hl-panel2); }

.step[data-phone='true'] .picked { padding: 12px; gap: 12px; background: var(--hl-panel); }

.thumb { flex: none; width: 72px; height: 72px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel); }

.step[data-phone='true'] .thumb { width: 60px; height: 60px; border-radius: 14px; background: var(--hl-panel2); }

.thumb > img { max-width: 80%; max-height: 80%; object-fit: contain; }

.pickedText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }

.pickedText > b { font-size: 15px; }

.pickedText > span { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 12px; color: var(--hl-muted); }

.change { flex: none; width: 42px; height: 42px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.remoteHead { display: flex; align-items: center; gap: 8px; }

.remoteHead > b { flex: 1; min-width: 0; font-size: 13px; color: var(--hl-sub); }

.search { flex: none; box-sizing: border-box; width: 40px; height: 40px; display: flex; align-items: center; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 999px; background: transparent; transition: width 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.3s, border-color 0.3s; }

.search[data-open='true'] { width: min(360px, 100%); border-color: var(--hl-accent); background: var(--hl-panel2); }

.step[data-phone='true'] .search { width: 44px; height: 44px; }

.step[data-phone='true'] .search[data-open='true'] { width: 260px; background: var(--hl-panel); }

.searchButton { flex: none; width: 38px; height: 38px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

.step[data-phone='true'] .searchButton { width: 42px; height: 42px; }

.searchInput { flex: 1; min-width: 0; height: 38px; padding: 0; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; }

.step[data-phone='true'] .searchInput { font-size: 15px; }

.searchLine { flex: none; width: 1px; height: 20px; background: var(--hl-line2); }

.searchHost { flex: none; width: 150px; padding: 0 12px; box-sizing: border-box; }

.step[data-phone='true'] .searchHost { width: 110px; }

.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

.empty { margin: 0; padding: 40px 0; text-align: center; font-size: 13px; color: var(--hl-muted); }

.remotes { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }

.step[data-phone='true'] .remotes { grid-template-columns: repeat(3, minmax(0, 1fr)); }

.remote { min-width: 0; padding: 12px 6px 10px; display: flex; flex-direction: column; align-items: center; gap: 4px; border: 1px solid var(--hl-line); border-radius: 16px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; cursor: pointer; }

.remote[aria-selected='true'] { border: 2px solid var(--hl-accent); background: var(--hl-accent-soft); }

.remote:disabled { opacity: 0.5; cursor: not-allowed; }

.remote > img { max-width: 84%; height: 44px; object-fit: contain; }

.remote > b { max-width: 100%; font-size: 12px; }

.remote > span { max-width: 100%; font-size: 11px; color: var(--hl-muted); }

.pager { display: flex; align-items: center; justify-content: center; gap: 8px; }

.pager > button { width: 36px; height: 36px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.step[data-phone='true'] .pager > button { width: 44px; height: 44px; }

.pager > button:disabled { opacity: 0.5; color: var(--hl-muted); cursor: default; }

.pager > span { min-width: 20px; text-align: center; font-family: Righteous, sans-serif; font-synthesis: none; }

:is(.source, .upload, .drive, .change, .searchButton, .remote, .pager > button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.search, .drop) { transition: none; }

@media (prefers-reduced-motion: reduce) { .search, .drop { transition: none; } }
</style>
