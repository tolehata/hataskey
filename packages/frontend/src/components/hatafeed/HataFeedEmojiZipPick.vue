<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 絵文字を追加の「ZIP でまとめて」（キャンバス HataFeedEmojiAdd* の isZip）。
ZIP を選ぶと中身を読み、件数（新規・同じ名前・直すところ・画像ではない）を出す。読むだけでは何も登録しない。
-->
<template>
<div :class="$style.zip" :data-phone="phone || undefined">
	<div v-if="!state.zipName" :class="$style.drop" :data-over="over" @dragenter.prevent="over = true" @dragover.prevent="over = true" @dragleave.self="over = false" @drop.prevent="onDrop">
		<template v-if="!phone"><span :class="$style.mark"><HataFeedIcon name="archive" :size="30" :stroke="1.7"/></span><b>{{ zipCopy.dropZip }}</b></template>
		<div :class="$style.buttons">
			<button type="button" class="hfl-press hfp-pri" @click="choose"><HataFeedIcon name="upload" :size="19" :stroke="2"/>{{ zipCopy.uploadZip }}</button>
			<div :class="$style.or" aria-hidden="true"><span></span><span lang="en">or</span><span></span></div>
			<button type="button" class="hfl-press hfp-sec" @click="fromDrive"><HataFeedIcon name="cloud" :size="19" :stroke="1.9"/>{{ zipCopy.chooseFromDrive }}</button>
		</div>
	</div>
	<template v-else>
		<div class="hfl-rise" :class="$style.file">
			<span :class="$style.tile"><HataFeedIcon name="archive" :size="28" :stroke="1.7"/></span>
			<span :class="$style.fileText"><b class="hfl-ell">{{ state.zipName }}</b>
				<template v-if="state.zipReading"><span>{{ state.zipProgress < 1 ? zipCopy.sending : zipCopy.reading }}</span><span role="progressbar" :aria-label="zipCopy.readingZip" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(state.zipProgress * 100)" :class="$style.progress" :data-busy="state.zipProgress >= 1 || state.zipProgress === 0"><span :style="{ width: `${state.zipProgress * 100}%` }"></span></span></template>
				<span v-else-if="state.zip">{{ zipCopyX.total({ total: state.zipStats.total }) }}{{ sizeText ? ` ・ ${sizeText}` : '' }}{{ state.zip.hasMeta ? zipCopy.hasMeta : '' }}</span>
			</span>
			<button type="button" class="hfl-press hfp-icon" :aria-label="zipCopy.changeZip" :title="zipCopy.changeZip" @click="state.clearZip()"><HataFeedIcon name="refresh" :size="18" :stroke="2"/></button>
		</div>
		<div v-if="state.zip" class="hfl-rise" :class="$style.stats"><span v-for="item in stats" :key="item.label"><HataFeedIcon :name="item.icon" :size="17" :stroke="2"/><b class="hfp-latin">{{ item.count }}</b>{{ item.label }}</span></div>
	</template>
	<span v-if="state.zipError" role="alert" class="hfp-error"><HataFeedIcon name="alertCircle" :size="15" :stroke="2.2"/>{{ state.zipError }}</span>
	<div class="hfp-rows"><div><HataFeedIcon name="folder" :size="17" :stroke="1.9"/><span class="hfp-grow">{{ zipCopy.useFolderNamesAs }}</span><HataFeedEmojiToggle :on="state.folderCategory" :label="zipCopy.useFolderNamesAs" :phone="phone" @toggle="toggleFolder"/></div></div>
	<span v-if="phone && state.zip" class="hfp-thumbs"><span v-for="(entry, index) in previews.slice(0, 48)" :key="`${entry.path}-${index}`" class="hfp-popin" :style="{ '--hfp-d': `${Math.min(index, 24) * 0.02}s` }"><img :src="entry.preview!" :alt="`:${entry.name}:`" loading="lazy"></span></span>
</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedEmojiImportState } from '@/utility/use-hatafeed-emoji-import.js';
import HataFeedEmojiToggle from '@/components/hatafeed/HataFeedEmojiToggle.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';
import { i18n } from '@/i18n.js';
const zipCopy = i18n.ts._hata._hatafeed._zipPick;
const zipCopyX = i18n.tsx._hata._hatafeed._zipPick;

const props = withDefaults(defineProps<{ state: HataFeedEmojiImportState; phone?: boolean }>(), { phone: false });

const pickers = useHataGoesPickers();
const over = ref(false);

const previews = computed(() => props.state.zip?.entries.filter(entry => entry.preview != null) ?? []);
const stats = computed<{ label: string; count: number; icon: HataFeedIconName }[]>(() => [
	{ label: zipCopy.new, count: props.state.zipStats.fresh, icon: 'sparkle' }, { label: zipCopy.sameName, count: props.state.zipStats.dup, icon: 'copy' }, { label: zipCopy.needsFixing, count: props.state.zipStats.bad, icon: 'alertCircle' }, { label: zipCopy.notImage, count: props.state.zipStats.off, icon: 'ban' },
]);
const sizeText = computed(() => props.state.zipSize == null ? '' : props.state.zipSize >= 1024 * 1024 ? `${Math.round(props.state.zipSize / 1024 / 1024 * 10) / 10}MB` : `${Math.max(1, Math.round(props.state.zipSize / 1024))}KB`);

const isZip = (name: string, type: string): boolean => /\.zip$/iu.test(name) || type === 'application/zip' || type === 'application/x-zip-compressed';

function take(file: File | undefined): void {
	if (!file) return;
	if (!isZip(file.name, file.type)) { hataFeedNotify(zipCopy.pleaseChooseZipFile); return; }
	void props.state.pickZip(file);
}

async function choose(): Promise<void> {
	const os = await import('@/os.js');
	const [file] = await os.chooseFileFromPc({ multiple: false }).catch(() => []);
	take(file as File | undefined);
}

async function fromDrive(): Promise<void> {
	const [file] = await pickers.selectDriveFiles({ multiple: false }).catch(() => []);
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- 選ばずに閉じると空
	if (!file) return;
	if (!isZip(file.name, file.type)) { hataFeedNotify(zipCopy.pleaseChooseZipFile); return; }
	void props.state.pickDriveZip(file);
}

function onDrop(event: DragEvent): void {
	over.value = false;
	take(event.dataTransfer?.files[0]);
}

function toggleFolder(): void { props.state.folderCategory = !props.state.folderCategory; }
</script>

<style module>
.zip { display: flex; flex-direction: column; gap: 14px; }

.drop { box-sizing: border-box; min-height: 240px; padding: 24px 20px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; border: 2px dashed var(--hl-line2); border-radius: 20px; background: var(--hl-panel2); transition: border-color 0.25s, background-color 0.25s; }

.drop[data-over='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.zip[data-phone='true'] .drop { min-height: 200px; padding: 20px; background: var(--hl-panel); }

.drop > b { font-size: 15px; }

.mark { width: 64px; height: 64px; display: flex; align-items: center; justify-content: center; border-radius: 20px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.buttons { width: min(268px, 100%); display: flex; flex-direction: column; gap: 10px; }

.buttons > button { height: 46px; }

.zip[data-phone='true'] .buttons { width: 100%; gap: 12px; }

.zip[data-phone='true'] .buttons > button { height: 52px; font-size: 15px; }

.or { display: flex; align-items: center; gap: 12px; color: var(--hl-muted); }

.or > span:nth-child(odd) { flex: 1; height: 1px; background: var(--hl-line2); }

.or > span:nth-child(2) { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 13px; letter-spacing: 0.08em; line-height: 1; }

.file { padding: 14px; display: flex; align-items: center; gap: 14px; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel2); }

.zip[data-phone='true'] .file { background: var(--hl-panel); }

.tile { flex: none; width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; border-radius: 16px; background: var(--hl-panel); color: var(--hl-accent); }

.zip[data-phone='true'] .tile { background: var(--hl-panel2); }

.fileText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 12.5px; color: var(--hl-muted); }

.fileText > b { font-size: 15px; color: var(--hl-text); }

.progress { position: relative; height: 6px; margin-top: 4px; overflow: hidden; border-radius: 999px; background: var(--hl-line2); }

.progress > span { display: block; height: 100%; border-radius: 999px; background: var(--hl-accent); transition: width 0.2s linear; }

.progress[data-busy='true'] > span { width: 40% !important; animation: zipBusy 1.2s ease-in-out infinite; }

@keyframes zipBusy { from { transform: translateX(-100%); } to { transform: translateX(260%); } }

.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }

.zip[data-phone='true'] .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }

.stats > span { padding: 12px 10px; display: flex; flex-direction: column; align-items: center; gap: 2px; border: 1px solid var(--hl-line); border-radius: 16px; font-size: 12px; color: var(--hl-sub); }

.zip[data-phone='true'] .stats > span { background: var(--hl-panel); }

.stats b { font-size: 22px; line-height: 1.2; color: var(--hl-text); }

.stats svg { color: var(--hl-accent); }

:global([data-motion='false']) :is(.drop, .progress > span) { transition: none; animation: none; }

@media (prefers-reduced-motion: reduce) {
	.drop, .progress > span { transition: none; }

	.progress[data-busy='true'] > span { animation: none; }
}
</style>
