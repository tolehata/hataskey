<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): まとめて追加の確認の表（キャンバス HataFeedEmojiZipPC / Mobile）。ZIP・リモート・自分の画像（2枚以上）で共通。
PC は表と、選んだ行の見え方。スマホは名前の列を左に固定した表で、行を押すと下のシートで直す。絵文字を追加の札の中に出す。
-->
<template>
<div :class="$style.import" :data-phone="phone || undefined">
	<div v-if="state.phase === 'run'" role="progressbar" :aria-label="importCopy.import" aria-valuemin="0" :aria-valuenow="state.doneCount" :aria-valuemax="state.queue.length" :class="$style.run"><span :style="{ width: `${state.queue.length ? state.doneCount / state.queue.length * 100 : 0}%` }"></span></div>

	<div :class="$style.main">
		<div :class="$style.left">
			<div :class="$style.tools">
				<div role="tablist" :aria-label="importCopy.status" :class="$style.filters"><button v-for="item in state.filters" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.filter" :aria-selected="state.filter === item.id" :aria-label="importCopyX.tabLabel({ label: item.label, count: item.count })" :title="item.label" :data-warn="item.id === 'bad' && item.count > 0 || undefined" @click="setFilter(item.id)"><HataFeedIcon :name="item.icon" :size="16" :stroke="2"/><HataTabLabel :on="state.filter === item.id" :gap="6">{{ item.label }}</HataTabLabel><span class="hfp-latin" aria-hidden="true">{{ item.count }}</span></button></div>
				<template v-if="!phone">
					<HataFeedExpandSearch :modelValue="state.query" :label="importCopy.searchLabel" :placeholder="importCopy.searchPlaceholder" :delay="120" @update:modelValue="setQuery"/>
					<span class="hfp-grow"></span>
					<div role="group" :aria-label="importCopy.imageBackground" class="hfp-seg"><button v-for="item in BACKGROUNDS" :key="item.id" type="button" :aria-pressed="background === item.id" :aria-label="item.label" :title="item.label" @click="background = item.id"><HataFeedIcon :name="item.icon" :size="16" :stroke="2"/></button></div>
				</template>
			</div>

			<div :class="$style.tableBox">
				<!-- スマホ：名前の列を左に固定する -->
				<div v-if="phone" class="hfp-table" :class="$style.phoneTable" role="table" :aria-label="importCopy.emojiImport" :style="{ '--hfp-cols': PHONE_COLS }">
					<div class="hfp-tr hfp-th" role="row"><span role="columnheader" :class="$style.sticky"><button type="button" class="hfp-tick" :class="$style.phoneTick" :aria-label="importCopy.selectAllShown" @click="state.pickAll()"><span class="hfp-check" :data-on="allPicked"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button>{{ importCopy.name }}</span><button v-for="item in COLUMNS" :key="item" type="button" role="columnheader" class="hfl-press" :aria-expanded="column === item" :aria-label="importCopyX.setColumnForAll({ p: IMPORT_COLUMNS[item].label })" :disabled="state.phase !== 'table'" @click="openColumn(item, 'shown')">{{ IMPORT_COLUMNS[item].label }}<HataFeedIcon class="hfp-caret" name="chevronDown" :size="13" :stroke="2.2"/></button><span role="columnheader">{{ importCopy.import }}</span></div>
					<div v-for="row in state.shown" :key="row.key" class="hfp-tr hfp-td" role="row" :data-bad="state.infoOf(row).kind === 'bad' || undefined" :data-off="isOff(row) || undefined">
						<span role="cell" data-keep="true" :class="$style.sticky"><button type="button" class="hfp-tick" :class="$style.phoneTick" :aria-label="importCopyX.selectName({ name: row.name })" :aria-pressed="state.picked.includes(row.key)" :disabled="!row.image || state.phase !== 'table'" @click="state.togglePick(row.key)"><span v-if="row.image" class="hfp-check" :data-on="state.picked.includes(row.key)"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button><button type="button" :class="$style.phoneName" :disabled="!row.image" @click="openRow(row.key)"><img v-if="row.url" :src="row.url" alt="" loading="lazy"><HataFeedIcon v-else name="document" :size="26" :stroke="1.6"/><b class="hfl-ell">{{ row.image ? row.name : row.fileName }}</b></button></span>
						<button type="button" class="hfl-ell" :class="$style.phoneCell" :disabled="!row.image" @click="openRow(row.key)">{{ row.category || '—' }}</button>
						<button type="button" class="hfl-ell" :class="$style.phoneCell" :disabled="!row.image" @click="openRow(row.key)">{{ row.tags || '—' }}</button>
						<button type="button" class="hfl-ell" :class="$style.phoneCell" :data-warn="row.image && !row.license.trim() || undefined" :disabled="!row.image" @click="openRow(row.key)">{{ row.license || (row.image ? importCopy.noSource : '—') }}</button>
						<span role="cell" class="hfp-center"><HataFeedEmojiToggle v-if="row.image" :on="row.isSensitive" :label="importCopy.sensitive" :disabled="state.phase !== 'table'" @toggle="state.patch(row.key, { isSensitive: !row.isSensitive })"/></span>
						<span role="cell" class="hfp-center"><HataFeedEmojiToggle v-if="row.image" :on="row.localOnly" :label="importCopy.localOnly" :disabled="state.phase !== 'table'" @toggle="state.patch(row.key, { localOnly: !row.localOnly })"/></span>
						<span role="cell" data-keep="true"><HataFeedEmojiImportAct :state="state" :row="row"/></span>
					</div>
				</div>

				<div v-else class="hfp-table" :class="$style.table" role="table" :aria-label="importCopy.emojiImport" :data-background="background" :style="{ '--hfp-cols': COLS, '--hfp-min': MIN }">
					<div class="hfp-tr hfp-th" role="row">
						<button type="button" class="hfp-tick" :aria-label="importCopy.selectAllShown" :disabled="state.phase !== 'table'" @click="state.pickAll()"><span class="hfp-check" :data-on="allPicked"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button>
						<span role="columnheader"><HataFeedIcon name="image" :size="15" :stroke="2"/>{{ importCopy.image }}</span>
						<span role="columnheader"><HataFeedIcon name="smile" :size="15" :stroke="2"/>{{ importCopy.name }}</span>
						<button v-for="item in COLUMNS" :key="item" type="button" role="columnheader" class="hfl-press" :aria-expanded="column === item && columnFrom === 'shown'" :aria-label="importCopyX.setColumnForAll({ p: IMPORT_COLUMNS[item].label })" :title="importCopy.setForAll" :disabled="state.phase !== 'table'" @click="openColumn(item, 'shown', $event)"><HataFeedIcon :name="IMPORT_COLUMNS[item].icon" :size="15" :stroke="2"/><span class="hfl-ell">{{ item === 'license' ? importCopy.licenseLabel : IMPORT_COLUMNS[item].label }}</span><HataFeedIcon class="hfp-caret" name="chevronDown" :size="13" :stroke="2.2"/></button>
						<span role="columnheader"><HataFeedIcon name="checks" :size="15" :stroke="2"/>{{ importCopy.import }}</span>
					</div>
					<p v-if="!state.shown.length" class="hfp-none">{{ importCopy.none }}</p>
					<div v-for="row in state.shown" :key="row.key" class="hfp-tr hfp-td" role="row" :data-current="state.focusKey === row.key || undefined" :data-bad="state.infoOf(row).kind === 'bad' || undefined" :data-off="isOff(row) || undefined" @click="focus(row.key)" @focusin="focus(row.key)">
						<button type="button" class="hfp-tick" :aria-label="importCopyX.selectName({ name: row.name })" :aria-pressed="state.picked.includes(row.key)" :disabled="!row.image || state.phase !== 'table'" @click.stop="state.togglePick(row.key)"><span v-if="row.image" class="hfp-check" :data-on="state.picked.includes(row.key)"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button>
						<span role="cell" class="hfp-center"><span v-if="row.image && row.url" class="hfp-both"><span><img :src="row.url" alt="" loading="lazy"></span><span><img :src="row.url" alt="" loading="lazy"></span></span><HataFeedIcon v-else :class="$style.file" :name="row.image ? 'image' : 'document'" :size="24" :stroke="1.7"/></span>
						<template v-if="row.image">
							<span role="cell"><input class="hfp-cell" data-strong="true" type="text" :aria-label="importCopy.name" maxlength="128" autocapitalize="off" autocomplete="off" spellcheck="false" :value="row.name" :data-bad="state.infoOf(row).kind === 'bad' || undefined" :disabled="state.phase !== 'table'" @input="state.patch(row.key, { name: textOf($event).trim() })"></span>
							<span role="cell"><HataFeedEmojiCategorySelect cell :modelValue="row.category" :categories="categories" @update:modelValue="state.patch(row.key, { category: $event })"/></span>
							<span role="cell"><input class="hfp-cell" type="text" :aria-label="importCopy.tags" autocapitalize="off" :value="row.tags" :disabled="state.phase !== 'table'" @input="state.patch(row.key, { tags: textOf($event) })"></span>
							<span role="cell"><input class="hfp-cell" type="text" :aria-label="importCopy.licenseLabel" maxlength="1024" :placeholder="importCopy.noSource" :value="row.license" :title="row.license" :data-empty="row.license.trim() === '' || undefined" :disabled="state.phase !== 'table'" @input="state.patch(row.key, { license: textOf($event) })"></span>
							<span role="cell" class="hfp-center"><HataFeedEmojiToggle :on="row.isSensitive" :label="importCopy.sensitive" :disabled="state.phase !== 'table'" @toggle="state.patch(row.key, { isSensitive: !row.isSensitive })"/></span>
							<span role="cell" class="hfp-center"><HataFeedEmojiToggle :on="row.localOnly" :label="importCopy.localOnly" :disabled="state.phase !== 'table'" @toggle="state.patch(row.key, { localOnly: !row.localOnly })"/></span>
						</template>
						<span v-else role="cell" class="hfl-ell" :class="$style.fileName">{{ row.fileName }}</span>
						<span role="cell" data-keep="true"><HataFeedEmojiImportAct :state="state" :row="row"/></span>
					</div>
				</div>

				<div v-if="column && !phone" class="hfp-pop hfl-drop" :class="$style.pop" role="dialog" :aria-label="importCopy.setForAll" :style="popStyle" @keydown.esc.stop="column = null"><HataFeedEmojiImportColumn :key="`${column}-${columnFrom}`" :state="state" :column="column" :categories="categories" :initialScope="columnFrom" @close="column = null"/></div>
				<div v-if="state.picked.length && state.phase === 'table'" role="toolbar" :aria-label="importCopy.selectedEmoji" :class="phone ? $style.phoneBulk : 'hfp-bulk'" class="hfp-up">
					<b><span class="hfp-latin" :class="$style.bulkCount">{{ state.picked.length }}</span> {{ importCopy.selectedUnit }}</b><i v-if="!phone"></i>
					<div :class="$style.bulkItems"><button v-for="item in COLUMNS" :key="item" type="button" class="hfl-press" :aria-expanded="column === item && columnFrom === 'picked'" @click="openColumn(item, 'picked')"><HataFeedIcon :name="IMPORT_COLUMNS[item].icon" :size="16" :stroke="2"/>{{ IMPORT_COLUMNS[item].label }}</button><i v-if="!phone"></i><button type="button" class="hfl-press" @click="state.setPicked('take')"><HataFeedIcon name="check" :size="16" :stroke="2.4"/>{{ importCopy.importAction }}</button><button type="button" class="hfl-press" @click="state.setPicked('skip')"><HataFeedIcon name="ban" :size="16" :stroke="2"/>{{ importCopy.exclude }}</button></div>
					<button type="button" class="hfl-press" :aria-label="importCopy.clearSelection" @click="clearPicked"><HataFeedIcon name="x" :size="16" :stroke="2.2"/></button>
				</div>
			</div>
		</div>

		<aside v-if="!phone" class="hfl-scroll" :class="$style.aside" :aria-label="importCopy.selectedRow">
			<template v-if="state.focused">
				<div :class="$style.asideHead"><b class="hfp-grow hfl-ell">:{{ state.focused.name }}:</b><span class="hfp-chip" :data-tone="state.infoOf(state.focused).tone">{{ state.infoOf(state.focused).label }}</span></div>
				<HataFeedEmojiPair :url="state.focused.url" :alt="`:${state.focused.name}:`" :height="118" :image="62" :radius="16"/>
				<div :class="$style.note"><HataFeedEmojiNote :url="state.focused.url"/></div>
				<HataFeedEmojiImportNotes :state="state" :row="state.focused"/>
				<span class="hfp-grow"></span>
				<span :class="$style.meta"><span class="hfl-ell">{{ state.focused.fileName }}</span><span>{{ fileText(state.focused) }}</span></span>
			</template>
		</aside>
	</div>

	<footer :class="$style.footer">
		<template v-if="state.phase === 'run'"><span class="hfp-spin" :class="$style.spin"><HataFeedIcon name="spin" :size="20" :stroke="2.4"/></span><b>{{ importCopy.importing }}</b><span class="hfp-grow hfl-ell" :class="$style.runName">{{ state.runningName ? `:${state.runningName}:` : '' }}</span><span class="hfp-latin" :class="$style.runCount" role="status">{{ state.doneCount }} / {{ state.queue.length }}</span></template>
		<template v-else-if="phone">
			<div :class="$style.sum"><span>{{ importCopy.new }} <b class="hfp-latin">{{ state.counts.fresh }}</b></span><span>{{ importCopy.overwrite }} <b class="hfp-latin">{{ state.counts.over }}</b></span><span>{{ importCopy.exclude }} <b class="hfp-latin">{{ state.counts.skip }}</b></span><button v-if="state.bad.length" type="button" class="hfl-press hfp-chip" data-tone="bad" @click="toBad"><HataFeedIcon name="alertCircle" :size="13" :stroke="2.4"/>{{ importCopyX.toFix({ badCount: state.bad.length }) }}</button></div>
			<div :class="$style.footRow"><button type="button" class="hfl-press hfp-icon" :class="$style.back" :aria-label="importCopy.back" @click="emit('back')"><HataFeedIcon name="chevronLeft" :size="20" :stroke="2.2"/></button><button type="button" class="hfl-press hfp-pri" :class="$style.start" :disabled="!state.canRun" @click="state.run()"><HataFeedIcon name="checks" :size="19" :stroke="2.2"/>{{ importCopyX.importCount({ readyCount: state.ready.length }) }}</button></div>
		</template>
		<template v-else>
			<button type="button" class="hfl-press hfp-sec" @click="emit('back')"><HataFeedIcon name="chevronLeft" :size="16" :stroke="2.2"/>{{ importCopy.back }}</button>
			<span class="hfp-grow"></span>
			<span :class="$style.sum"><span>{{ importCopy.new }} <b class="hfp-latin">{{ state.counts.fresh }}</b></span><span>{{ importCopy.overwrite }} <b class="hfp-latin">{{ state.counts.over }}</b></span><span>{{ importCopy.notImported }} <b class="hfp-latin">{{ state.counts.skip }}</b></span></span>
			<button v-if="state.bad.length" type="button" class="hfl-press hfp-del" @click="toBad"><HataFeedIcon name="alertCircle" :size="17" :stroke="2.2"/>{{ importCopyX.toFixCount({ badCount: state.bad.length }) }}</button>
			<button type="button" class="hfl-press hfp-pri" :disabled="!state.canRun" @click="state.run()"><HataFeedIcon name="checks" :size="18" :stroke="2.2"/>{{ importCopyX.importCount({ readyCount: state.ready.length }) }}</button>
		</template>
	</footer>

	<template v-if="phone">
		<HataFeedBottomSheet :open="sheet === 'row' && state.focused != null" :label="importCopy.oneItem" :to="sheetHost" @close="sheet = ''">
			<div v-if="state.focused" :class="$style.sheet" data-phone="true">
				<div :class="$style.asideHead"><h2 class="hfp-grow hfl-ell">:{{ state.focused.name }}:</h2><span class="hfp-chip" :data-tone="state.infoOf(state.focused).tone">{{ state.infoOf(state.focused).label }}</span></div>
				<HataFeedEmojiPair :url="state.focused.url" :height="106" :image="58" :radius="16"/>
				<HataFeedEmojiImportNotes :state="state" :row="state.focused"/>
				<HataFeedEmojiPortalFields phone :values="rowValues(state.focused)" :categories="categories" :nameError="state.infoOf(state.focused).kind === 'bad' ? state.infoOf(state.focused).message : ''" @patch="state.patch(state.focused.key, $event)"/>
				<button type="button" class="hfl-press hfp-pri" :class="$style.sheetDone" @click="sheet = ''"><HataFeedIcon name="check" :size="18" :stroke="2.6"/>{{ importCopy.done }}</button>
			</div>
		</HataFeedBottomSheet>
		<HataFeedBottomSheet :open="sheet === 'column' && column != null" :label="importCopy.setForAll" :to="sheetHost" @close="closeColumn"><div v-if="column" class="hfp-pop" :class="[$style.sheet, $style.phonePop]" data-phone="true"><HataFeedEmojiImportColumn :key="`${column}-${columnFrom}`" :state="state" :column="column" :categories="categories" :initialScope="columnFrom" @close="closeColumn"/></div></HataFeedBottomSheet>
	</template>
</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { PortalValues } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiImportState, ImportColumn, ImportFilter, ImportRow } from '@/utility/use-hatafeed-emoji-import.js';
import HataFeedBottomSheet from '@/components/hatafeed/HataFeedBottomSheet.vue';
import HataFeedEmojiCategorySelect from '@/components/hatafeed/HataFeedEmojiCategorySelect.vue';
import HataFeedEmojiImportAct from '@/components/hatafeed/HataFeedEmojiImportAct.vue';
import HataFeedEmojiImportColumn from '@/components/hatafeed/HataFeedEmojiImportColumn.vue';
import HataFeedEmojiImportNotes from '@/components/hatafeed/HataFeedEmojiImportNotes.vue';
import HataFeedEmojiNote from '@/components/hatafeed/HataFeedEmojiNote.vue';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiPortalFields from '@/components/hatafeed/HataFeedEmojiPortalFields.vue';
import HataFeedEmojiToggle from '@/components/hatafeed/HataFeedEmojiToggle.vue';
import HataFeedExpandSearch from '@/components/hatafeed/HataFeedExpandSearch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { IMPORT_COLUMNS } from '@/utility/use-hatafeed-emoji-import.js';
import { i18n } from '@/i18n.js';
const importCopy = i18n.ts._hata._hatafeed._emojiImport;
const importCopyX = i18n.tsx._hata._hatafeed._emojiImport;

// 広いときはキャンバスの幅。狭いときは MIN（下限の合計）まで縮め、それより狭いときだけ横に送る
const COLS = '40px 84px minmax(120px, 148px) minmax(96px, 110px) minmax(100px, 140px) minmax(150px, 1fr) 128px 128px minmax(146px, 158px)';
const MIN = '992px';
const PHONE_COLS = '196px 100px 124px 176px 116px 116px 140px';
const COLUMNS: readonly ImportColumn[] = ['category', 'tags', 'license', 'sensitive', 'local'];
const BACKGROUNDS: readonly { id: 'both' | 'light' | 'dark'; label: string; icon: HataFeedIconName }[] = [{ id: 'both', label: importCopy.both, icon: 'columns' }, { id: 'light', label: importCopy.lightBackground, icon: 'sun' }, { id: 'dark', label: importCopy.darkBackground, icon: 'moon' }];
const POP_WIDTH = 300;

const props = withDefaults(defineProps<{
	state: HataFeedEmojiImportState;
	categories: readonly string[];
	phone?: boolean;
	/** スマホの下のシートを差し込む先（札の中） */
	sheetHost?: HTMLElement | null;
}>(), { phone: false, sheetHost: null });
const emit = defineEmits<{ back: [] }>();

const background = ref<'both' | 'light' | 'dark'>('both');
const column = ref<ImportColumn | null>(null);
const columnFrom = ref<'shown' | 'picked'>('shown');
const popLeft = ref(0);
const sheet = ref<'' | 'row' | 'column'>('');

const allPicked = computed(() => props.state.shownImages.length > 0 && props.state.shownImages.every(row => props.state.picked.includes(row.key)));
const popStyle = computed(() => columnFrom.value === 'picked' ? { left: '50%', bottom: '72px', marginLeft: `${-POP_WIDTH / 2}px` } : { left: `${popLeft.value}px`, top: '46px' });

function textOf(event: Event): string { return (event.target as HTMLInputElement).value; }

function isOff(row: ImportRow): boolean { return ['skip', 'off'].includes(props.state.infoOf(row).kind); }

function setFilter(id: ImportFilter): void { props.state.filter = id; }

function setQuery(value: string): void { props.state.query = value; }

function focus(key: string): void { props.state.focusKey = key; }

function clearPicked(): void { props.state.picked = []; column.value = null; }

function openColumn(next: ImportColumn, from: 'shown' | 'picked', event?: MouseEvent): void {
	if (column.value === next && columnFrom.value === from) { closeColumn(); return; }
	const head = event?.currentTarget;
	if (head instanceof HTMLElement) popLeft.value = Math.max(8, Math.min(head.offsetLeft, (head.offsetParent?.clientWidth ?? 0) - POP_WIDTH - 8));
	columnFrom.value = from;
	column.value = next;
	if (props.phone) sheet.value = 'column';
}

function closeColumn(): void {
	column.value = null;
	sheet.value = '';
}

function openRow(key: string): void {
	focus(key);
	sheet.value = 'row';
}

function toBad(): void {
	props.state.filter = 'bad';
	if (props.state.bad[0]) focus(props.state.bad[0].key);
}

function rowValues(row: ImportRow): PortalValues { return { name: row.name, category: row.category, tags: row.tags, license: row.license, isSensitive: row.isSensitive, localOnly: row.localOnly, roles: row.roles }; }

function fileText(row: ImportRow): string {
	const size = row.size == null ? null : row.size >= 1024 * 1024 ? `${Math.round(row.size / 1024 / 1024 * 10) / 10}MB` : `${Math.max(1, Math.round(row.size / 1024))}KB`;
	return [row.typeLabel, row.width != null && row.height != null ? `${row.width}×${row.height}` : null, size].filter(Boolean).join(' ・ ');
}
</script>

<style module>
.import { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }

.run { flex: none; height: 3px; background: var(--hl-line); }

.run > span { display: block; height: 100%; background: var(--hl-accent); transition: width 0.3s cubic-bezier(0.2, 0.75, 0.2, 1); }

.main { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 270px; grid-template-rows: minmax(0, 1fr); }

.import[data-phone='true'] > .main { grid-template-columns: minmax(0, 1fr); }

.left { position: relative; min-width: 0; min-height: 0; display: flex; flex-direction: column; }

.tools { flex: none; padding: 10px 14px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--hl-line); }

.import[data-phone='true'] .tools { padding: 10px 16px; border: 0; overflow-x: auto; scrollbar-width: none; }

.filters { flex: none; display: flex; gap: 2px; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); }

.filter { flex: none; height: 36px; min-width: 36px; padding: 0 10px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 12.5px; cursor: pointer; transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1); }

.import[data-phone='true'] .filter { height: 40px; }

.filter > :last-child { margin-left: 5px; font-size: 12px; opacity: 0.85; }

.filter[data-warn='true'] { color: var(--hfp-danger); }

.filter[aria-selected='true'] { padding: 0 13px 0 10px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font-weight: 700; }

.tableBox { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }

.table { padding-bottom: 70px; }

.table[data-background='light'] :global(.hfp-both) > span + span, .table[data-background='dark'] :global(.hfp-both) > span:first-child { display: none; }

.file { color: var(--hl-muted); }

.fileName { grid-column: 3 / 9; padding: 0 14px; font-size: 13px; }

.pop { position: absolute; z-index: 30; }

.bulkItems { display: contents; }

.bulkCount { font-size: 15px; color: var(--hl-accent); }

.phoneBulk { position: absolute; left: 10px; right: 10px; bottom: 10px; z-index: 20; padding: 5px; display: flex; align-items: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel); box-shadow: 0 16px 40px rgb(0 0 0 / 42%); }

.phoneBulk > b { padding: 0 6px 0 12px; font-size: 13px; white-space: nowrap; }

.phoneBulk > .bulkItems { flex: 1; min-width: 0; display: flex; overflow-x: auto; scrollbar-width: none; }

.phoneBulk button { flex: none; height: 44px; min-width: 44px; padding: 0 9px; display: flex; align-items: center; justify-content: center; gap: 5px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 12.5px; cursor: pointer; }

.phoneTable { scrollbar-width: none; background: var(--hl-bg); }

.phoneTable > :global(.hfp-th) { background: var(--hl-bg); }

.sticky { position: sticky; left: 0; z-index: 2; height: 100%; display: flex; align-items: center; border-right: 1px solid var(--hl-line); background: var(--hl-bg); box-shadow: 8px 0 12px -10px rgb(0 0 0 / 50%); }

.phoneTable :global(.hfp-tr) > .sticky { padding: 0; }

.phoneTable > :global(.hfp-th) > .sticky { z-index: 5; }

.phoneTable > :global(.hfp-td[data-bad='true']) > .sticky { background: color-mix(in srgb, var(--hfp-danger) 10%, var(--hl-bg)); }

.phoneTable > :global(.hfp-td[data-off='true']) > .sticky > .phoneName { opacity: 0.45; }

.phoneTick { flex: none; width: 40px; }

.phoneName { flex: 1; min-width: 0; height: 100%; padding: 0 8px 0 0; display: flex; align-items: center; gap: 9px; border: 0; background: transparent; color: var(--hl-text); font: inherit; font-size: 13.5px; text-align: left; }

.phoneName > img { flex: none; width: 32px; height: 32px; object-fit: contain; }

.phoneTable :global(.hfp-td) > .phoneCell { height: 100%; padding: 0 10px; border: 0; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; text-align: left; }

.phoneTable .phoneCell[data-warn='true'] { color: var(--hfp-danger); font-weight: 700; }

.aside { min-height: 0; padding: 16px; display: flex; flex-direction: column; gap: 12px; border-left: 1px solid var(--hl-line); background: var(--hl-panel2); }

.aside > * { flex: none; }

.aside > :global(.hfp-grow) { flex: 1; }

.asideHead { display: flex; align-items: center; gap: 8px; font-size: 16px; }

.asideHead > h2 { margin: 0; font-size: 18px; }

.note { padding: 11px 13px; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel); }

.meta { display: flex; flex-direction: column; font-size: 11.5px; color: var(--hl-muted); }

.footer { flex: none; padding: 12px 22px 16px; display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--hl-line); }

.import[data-phone='true'] > .footer { padding: 10px 16px max(18px, env(safe-area-inset-bottom)); flex-wrap: wrap; background: var(--hl-panel); }

.sum { display: flex; align-items: center; gap: 14px; margin-right: 8px; font-size: 13px; color: var(--hl-sub); white-space: nowrap; }

.sum b { font-size: 17px; color: var(--hl-text); }

.import[data-phone='true'] .sum { width: 100%; margin: 0; justify-content: center; }

.footRow { flex: 1; display: flex; gap: 8px; }

.back { width: 52px; height: 52px; }

.footRow > .start { flex: 1; height: 52px; font-size: 15px; }

.spin { color: var(--hl-accent); }

.runName { color: var(--hl-muted); }

.runCount { font-size: 18px; }

.sheet { min-width: 0; display: flex; flex-direction: column; gap: 14px; }

.phonePop { width: auto; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }

.sheetDone { height: 52px; font-size: 15px; }

:is(.filter, .phoneName, .phoneCell, .phoneBulk button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

/* デッキの窓など、狭いとき：見え方の列を外す */
@container (max-width: 980px) {
	.import:not([data-phone='true']) > .main { grid-template-columns: minmax(0, 1fr); }

	.import:not([data-phone='true']) .aside { display: none; }
}

:global([data-motion='false']) :is(.run > span, .filter) { transition: none; }

@media (prefers-reduced-motion: reduce) { .run > span, .filter { transition: none; } }
</style>
