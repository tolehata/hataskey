<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: デッキの CTL の列（設計書 6.2）。列の頭に、ナビバーの 2 段目と同じリストのタブ（ConcrntCtlRow）を置き、下に CTL の本体（ConcrntTimeline）を並べる。
- 選んだリストは列ごとに持つ（列の id＝columnId を鍵に HataskeyConcrnt/private へ保存。デッキの設定・同期には載せない）。タブを押しても、ナビバーの選びや別の列は動かない。
- 右のカプセルは列の幅が NARROW_PX 未満のとき、絵文字パックと送信履歴だけにする。
- つながっていない間・同意が無い間は、タブを出さず何も読まない（本体の TL が案内を出す）。
- 板（絵文字パック・リストを編集）は頭の下に重ねる。「探す」の板はまだ無く、ナビバーと同じく押しても何も開かない（Task 12 でつなぐ）。
-->

<template>
<div ref="rootEl" :class="$style.root" data-concrnt-deck-column :data-narrow="narrow || undefined">
	<div v-if="connected" :class="$style.head">
		<ConcrntCtlRow
			:class="$style.row" :lists="concrntListState.items" :pins="concrntPinState.items" :selected="rowSelected" :fresh="[]"
			:pendingCount="pendingCount" :openPanel="panel" :narrow="narrow" @select="select" @toggle="togglePanel"
		/>
		<button type="button" class="_button" :class="$style.compose" :aria-label="timelineCopy.post" :title="timelineCopy.post" @click="focusComposer()"><i class="ti ti-pencil" aria-hidden="true"></i></button>
		<ConcrntListEditor v-if="panel === 'lists'" :class="$style.panel" :lists="concrntListState.items" :pins="concrntPinState.items" @open="openList" @close="panel = null"/>
		<ConcrntEmojiPackPanel v-if="panel === 'emoji'" :class="$style.panel" @closed="panel = null"/>
	</div>
	<ConcrntTimeline ref="timeline" :listUri="selection ?? ''" :active="active && ready" :embedded="embedded" :hataskeyUi="hataskeyUi" :glassBg="glassBg"/>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { ConcrntCtlPanel } from '@/utility/concrnt/types.js';
import ConcrntCtlRow from '@/components/concrnt/ConcrntCtlRow.vue';
import ConcrntTimeline from '@/components/concrnt/ConcrntTimeline.vue';
import ConcrntListEditor from '@/components/concrnt/ConcrntListEditor.vue';
import ConcrntEmojiPackPanel from '@/components/concrnt/ConcrntEmojiPackPanel.vue';
import { concrntListState, concrntPinState, openConcrntHistory, refreshConcrntPins } from '@/utility/concrnt/composer.js';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { concrntState, loadConcrntListSelection, saveConcrntListSelection } from '@/utility/concrnt/runtime.js';
import { i18n } from '@/i18n.js';
const timelineCopy = i18n.ts._hata._concrnt._timeline;

/** 列の幅がこれ（px）より狭いときは、右のカプセルを絵文字パックと送信履歴だけにする。 */
const NARROW_PX = 360;

const props = withDefaults(defineProps<{
	/** 列の id。選んだリストの保存の鍵（列ごとに分かれる）。 */
	columnId: string;
	active?: boolean;
	embedded?: boolean;
	hataskeyUi?: boolean;
	glassBg?: boolean;
}>(), { active: true, embedded: true, hataskeyUi: false, glassBg: false });

const timeline = ref<{ reloadTimeline: () => Promise<void>; refreshFromPull: () => Promise<void>; focusComposer: () => Promise<void> } | null>(null);
const rootEl = ref<HTMLElement | null>(null);
const connected = computed(() => concrntState.status === 'connected');
const panel = ref<ConcrntCtlPanel | null>(null);
const narrow = ref(false);

// ===== 列ごとの選び（URI。空文字はホーム。null はまだ読んでいない） =====
const selection = ref<string | null>(null);
/** 読む・書くのたびに進め、遅れて届いた結果を捨てる。 */
let selectionToken = 0;
/** 選びを読み終えるまで、本体の TL は動かさない（ナビバーの選びで一度読んでしまわないように）。つながっていない間は読むものが無い。 */
const ready = computed(() => !connected.value || selection.value !== null);
/** 保存した選びが一覧に無い（消えた）ときは、ホームのタブを選んだものとして渡す。保存した値は書き換えない。 */
const rowSelected = computed(() => !selection.value || (concrntListState.ready && !concrntListState.items.some(list => list.uri === selection.value)) ? null : selection.value);
const pendingCount = computed(() => concrntState.operations.filter(operation => operation.status === 'unknown' || operation.status === 'partial').length);

async function readSelection(): Promise<void> {
	const token = ++selectionToken;
	selection.value = null;
	if (!connected.value) return;
	// 同意が無い間は何も読まない（ホームを出す）。
	if (!hasConcrntConsent()) { selection.value = ''; return; }
	let saved: string | null = null;
	try { saved = await loadConcrntListSelection(props.columnId); } catch { /* 読めないときはホーム */ }
	if (token === selectionToken) selection.value = saved ?? '';
}

async function select(uri: string | null): Promise<void> {
	if (panel.value === 'explore') panel.value = null;
	const next = uri ?? '';
	if (next === (selection.value ?? '')) return;
	const token = ++selectionToken;
	try {
		await saveConcrntListSelection(next || null, props.columnId);
	} catch {
		return; // 保存できなかったときは、選びを動かさない
	}
	if (token === selectionToken) selection.value = next;
}

function openList(uri: string): void {
	panel.value = null;
	void select(uri);
}

function togglePanel(next: ConcrntCtlPanel): void {
	if (panel.value === next) { panel.value = null; return; }
	panel.value = next;
	if (next === 'history') {
		const closed = () => { if (panel.value === 'history') panel.value = null; };
		openConcrntHistory(closed).catch(closed);
	}
}

function focusComposer(): Promise<void> | undefined { return timeline.value?.focusComposer(); }

// つながったとき・別のアカウントに替わったとき・列の id が替わったときに、選びとピンを読み直す。つながっていない間は読まない。
watch([connected, () => concrntState.revision, () => props.columnId], () => {
	void readSelection();
	if (connected.value) void refreshConcrntPins();
}, { immediate: true });
watch(connected, value => { if (!value) panel.value = null; });
// 狭くなったら、開き口の無くなる「探す」「リストを編集」の板は閉じる。
watch(narrow, value => { if (value && (panel.value === 'lists' || panel.value === 'explore')) panel.value = null; });

// ===== 列の幅 =====
let observer: ResizeObserver | null = null;
onMounted(() => {
	const el = rootEl.value;
	if (!el) return;
	if (el.clientWidth > 0) narrow.value = el.clientWidth < NARROW_PX;
	if (typeof ResizeObserver !== 'undefined') {
		observer = new ResizeObserver(entries => {
			const width = entries[entries.length - 1]?.contentRect.width;
			if (typeof width === 'number') narrow.value = width < NARROW_PX;
		});
		observer.observe(el);
	}
});
onBeforeUnmount(() => { observer?.disconnect(); });

defineExpose({
	reloadTimeline: () => timeline.value?.reloadTimeline(),
	refreshFromPull: () => timeline.value?.refreshFromPull(),
	focusComposer,
});
</script>

<style lang="scss" module>
.root {
	min-width: 0;
}

/* 列の頭。スクロールしても上に残し、板（絵文字パック・リストを編集）は頭の下に重ねる。 */
.head {
	position: sticky;
	top: var(--MI-stickyTop, 0px);
	z-index: 12;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 6px 8px;
	background: var(--MI_THEME-bg);
	border-bottom: 1px solid color-mix(in srgb, var(--MI_THEME-divider) 60%, transparent);
}

.row {
	flex: 1;
	min-width: 0;
}

.compose {
	display: grid;
	flex: none;
	place-items: center;
	width: 32px;
	height: 32px;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);

	&:hover { background: var(--MI_THEME-accentLighten, var(--MI_THEME-accent)); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.panel {
	position: absolute;
	top: calc(100% + 4px);
	right: 8px;
	z-index: 3;
	width: min(380px, calc(100% - 16px));
}
</style>
