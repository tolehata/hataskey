<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: CTL の 2 段目の「リストを編集」の板（設計書 6.11）。
「2段目に並べる」（先頭のホームは動かせない。ドラッグか、つまみを選んで上下の矢印で並べ替え）と「ピン留めしていない」に分けて並べる。
ピン留め・外す・並べ替えは saveConcrntPins（書く直前に読み直し、送った記録を通す）で書く。直す・新しいリストは、リストの窓（ConcrntListEditDialog）を開く。
窓を開いている間は、窓の中を押しても Esc でも板を閉じない（窓が閉じたら元どおり）。
中身の数（コミュニティ N・ユーザー N）は getListEntries（Task 12）が入るまで出さない。
閉じるのは 2 段目の開いたボタン（× に変わる）・Esc・外を押したとき。板の中に × は置かない。
-->

<template>
<section ref="rootEl" :class="$style.root" :aria-label="editorCopy.title" :aria-busy="concrntPinState.saving" tabindex="-1">
	<header :class="$style.header">
		<b>{{ editorCopy.title }}</b>
		<span :class="$style.count">{{ editorCopyX.count({ n: numberFormatter.format(lists.length) }) }}</span>
		<button type="button" class="_button" :class="$style.create" data-concrnt-create @click="openCreate"><i class="ti ti-plus" aria-hidden="true"></i>{{ editorCopy.create }}</button>
	</header>
	<p v-if="error" :class="$style.error" role="alert">{{ error }}</p>
	<div :class="$style.section" data-concrnt-list-section>
		<h5 :class="$style.sectionHead">{{ editorCopy.pinned }}<small>{{ editorCopy.pinnedHint }}</small></h5>
		<ul :class="$style.rows">
			<li :class="$style.row" data-concrnt-list-row data-fixed>
				<span :class="$style.gripSpace" aria-hidden="true"></span>
				<span :class="$style.icon"><i class="ti ti-home" aria-hidden="true"></i></span>
				<span :class="$style.body"><b data-concrnt-list-name>{{ i18n.ts._hata._concrnt._ctlRow.home }}</b><span>{{ editorCopy.homeNote }}</span></span>
			</li>
		</ul>
		<Sortable
			v-if="pinnedRows.length" :modelValue="pinnedRows" itemKey="uri" tag="ul" :class="$style.rows" :animation="150" :handle="'.' + $style.grip" :disabled="concrntPinState.saving"
			@update:modelValue="(rows: Row[]) => reorder(rows.map(row => row.uri))"
		>
			<template #item="{ element, index }">
				<li :class="$style.row" data-concrnt-list-row>
					<!-- 保存中も disabled にしない（選びが外れるため）。続けて押した矢印は save の関門で止める。 -->
					<button
						type="button" class="_button" :class="$style.grip" :data-concrnt-grip="element.uri"
						:aria-label="editorCopyX.reorder({ name: element.list.name })" :title="editorCopy.reorderHint"
						@keydown="moveByKey($event, index)"
					><i class="ti ti-grip-vertical" aria-hidden="true"></i></button>
					<button type="button" class="_button" :class="$style.open" data-concrnt-open @click="emit('open', element.uri)">
						<span :class="$style.icon"><img v-if="iconOf(element.list)" :src="iconOf(element.list)" alt="" decoding="async" referrerpolicy="no-referrer"><i v-else class="ti ti-list" aria-hidden="true"></i></span>
						<span :class="$style.body"><b data-concrnt-list-name>{{ element.list.name }}</b></span>
					</button>
					<span :class="$style.capsule">
						<button type="button" class="_button" :class="$style.capsuleButton" data-concrnt-pin data-on :aria-label="editorCopy.unpin" :title="editorCopy.unpin" :disabled="concrntPinState.saving" @click="unpin(element.uri)"><i class="ti ti-pin" aria-hidden="true"></i></button>
						<span :class="$style.capsuleDivider" aria-hidden="true"></span>
						<button type="button" class="_button" :class="$style.capsuleButton" data-concrnt-edit :aria-label="editorCopy.edit" :title="editorCopy.edit" @click="openEdit(element.uri)"><i class="ti ti-pencil" aria-hidden="true"></i></button>
					</span>
				</li>
			</template>
		</Sortable>
	</div>
	<div v-if="unpinnedLists.length" :class="$style.section" data-concrnt-list-section>
		<h5 :class="$style.sectionHead">{{ editorCopy.unpinned }}<small>{{ editorCopy.unpinnedHint }}</small></h5>
		<ul :class="$style.rows">
			<li v-for="list in unpinnedLists" :key="list.uri" :class="$style.row" data-concrnt-list-row>
				<button type="button" class="_button" :class="$style.open" data-concrnt-open @click="emit('open', list.uri)">
					<span :class="$style.icon"><img v-if="iconOf(list)" :src="iconOf(list)" alt="" decoding="async" referrerpolicy="no-referrer"><i v-else class="ti ti-list" aria-hidden="true"></i></span>
					<span :class="$style.body"><b data-concrnt-list-name>{{ list.name }}</b></span>
				</button>
				<span :class="$style.capsule">
					<button type="button" class="_button" :class="$style.capsuleButton" data-concrnt-pin :aria-label="editorCopy.pin" :title="editorCopy.pin" :disabled="concrntPinState.saving" @click="pin(list.uri)"><i class="ti ti-pin" aria-hidden="true"></i></button>
					<span :class="$style.capsuleDivider" aria-hidden="true"></span>
					<button type="button" class="_button" :class="$style.capsuleButton" data-concrnt-edit :aria-label="editorCopy.edit" :title="editorCopy.edit" @click="openEdit(list.uri)"><i class="ti ti-pencil" aria-hidden="true"></i></button>
				</span>
			</li>
		</ul>
	</div>
	<p v-if="!lists.length" :class="$style.empty">{{ editorCopy.empty }}</p>
	<footer :class="$style.footer"><p>{{ editorCopy.footer }}</p></footer>
	<p :class="$style.srOnly" role="status" aria-live="polite" aria-atomic="true">{{ announcement }}</p>
</section>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';
import { concrntPinState, concrntVisiblePins, saveConcrntPins } from '@/utility/concrnt/composer.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
import * as os from '@/os.js';
import { safeConcrntMediaUrl } from '@/utility/concrnt/content.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';
const editorCopy = i18n.ts._hata._concrnt._listEditor;
const editorCopyX = i18n.tsx._hata._concrnt._listEditor;

const Sortable = defineAsyncComponent(() => import('vuedraggable').then(x => x.default));

const props = defineProps<{
	lists: ConcrntList[];
	pins: ConcrntPinnedList[];
}>();

const emit = defineEmits<{
	open: [uri: string];
	edit: [uri: string];
	create: [];
	close: [];
}>();

type Row = { uri: string; list: ConcrntList };

const numberFormatter = new Intl.NumberFormat(versatileLang);
const rootEl = ref<HTMLElement | null>(null);
const error = ref('');
/** 矢印で動かしたときの読み上げ（「{name}を{n}番目へ」）。 */
const announcement = ref('');
/** 矢印で動かした行。保存が終わって並びを描き直したあとも、その行のつまみに選びを戻す。 */
let movedUri: string | null = null;
/** 並べ替えた直後は、書き終えて読み直すまで手元の順で出す（ドラッグした行が元に戻って見えないように）。 */
const order = ref<string[] | null>(null);

const visiblePins = computed(() => concrntVisiblePins(props.pins, props.lists));
const pinnedRows = computed<Row[]>(() => {
	const byUri = new Map(props.lists.map(list => [list.uri, list]));
	const uris = order.value ?? visiblePins.value.map(pin => pin.uri);
	return uris.flatMap(uri => { const list = byUri.get(uri); return list ? [{ uri, list }] : []; });
});
const unpinnedLists = computed(() => {
	const pinned = new Set(visiblePins.value.map(pin => pin.uri));
	return props.lists.filter(list => !pinned.has(list.uri));
});
watch(visiblePins, () => { if (!concrntPinState.saving) order.value = null; });

function iconOf(list: ConcrntList): string | undefined {
	const url = list.iconUrl ? safeConcrntMediaUrl(list.iconUrl) : null;
	return url ? getProxiedImageUrl(url, 'emoji') : undefined;
}

async function save(change: (current: ConcrntPinnedList[]) => ConcrntPinnedList[]): Promise<void> {
	if (concrntPinState.saving) return;
	error.value = '';
	try {
		const result = await saveConcrntPins(change);
		if (!result || result.status !== 'complete') error.value = result?.error || editorCopy.saveFailed;
	} catch {
		error.value = editorCopy.saveFailed;
	} finally {
		order.value = null;
		if (movedUri) {
			const uri = movedUri;
			movedUri = null;
			await nextTick();
			focusGrip(uri);
		}
	}
}

function focusGrip(uri: string): void {
	const active = window.document.activeElement;
	// 選びが板の外へ移っていたら（ほかを押した・閉じた）取り戻さない。
	if (active && active !== window.document.body && !rootEl.value?.contains(active)) return;
	[...rootEl.value?.querySelectorAll<HTMLElement>('[data-concrnt-grip]') ?? []].find(grip => grip.dataset.concrntGrip === uri)?.focus();
}

/**
 * 並べ替え。読み直した文書の中で、見えているピンが占めていた場所に新しい順で入れ直す。
 * リストの消えたピン・ほかで足されたピンは元の場所に残し、知らない欄も落とさない。
 */
function reorder(uris: string[]): void {
	if (concrntPinState.saving) return;
	order.value = uris;
	const moved = new Set(uris);
	void save(current => {
		const queue = uris.flatMap(uri => current.find(item => item.uri === uri) ?? []);
		let index = 0;
		return current.map(item => moved.has(item.uri) ? queue[index++] ?? item : item);
	});
}

/** つまみを選んで上下の矢印で 1 つ動かす。先頭のホームより上には行かない。 */
function moveByKey(event: KeyboardEvent, index: number): void {
	const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
	if (!delta) return;
	event.preventDefault();
	if (concrntPinState.saving) return;
	const rows = pinnedRows.value;
	const uris = rows.map(row => row.uri);
	const target = index + delta;
	if (target < 0 || target >= uris.length) return;
	[uris[index], uris[target]] = [uris[target], uris[index]];
	const moved = rows[index];
	movedUri = moved.uri;
	reorder(uris);
	// 先頭のホームを 1 番目として数える。
	announcement.value = editorCopyX.moved({ name: moved.list.name, n: numberFormatter.format(target + 2) });
	// 描き直した並びで、動かした行のつまみに選びを残す。
	void nextTick(() => focusGrip(moved.uri));
}

function pin(uri: string): void {
	// 新しいピンは末尾に足す（既定の配る先はホーム）。ほかで先にピン留めされていれば何もしない。
	void save(current => current.some(item => item.uri === uri) ? current : [...current, { uri, defaultPostHome: true, defaultPostTimelines: [] }]);
}

function unpin(uri: string): void {
	void save(current => current.filter(item => item.uri !== uri));
}

// ===== リストの窓（作る・直す。設計書 6.11） =====
/** 窓を開いている間は、板を閉じない（窓の中の操作や Esc で、うしろの板まで閉じないように）。 */
let dialogOpen = false;

async function openDialog(props: { mode: 'create' } | { mode: 'edit'; uri: string }): Promise<void> {
	if (dialogOpen) return;
	dialogOpen = true;
	try {
		const component = (await import('@/components/concrnt/ConcrntListEditDialog.vue')).default;
		const { dispose } = os.popup(component, { ...props, profile: concrntState.settings.profile }, {
			closed: () => { dialogOpen = false; dispose(); },
		});
	} catch {
		// 窓を読み込めなかった（つながらないなど）。板はそのまま使えるようにする。
		dialogOpen = false;
	}
}

function openCreate(): void {
	emit('create');
	void openDialog({ mode: 'create' });
}

function openEdit(uri: string): void {
	emit('edit', uri);
	void openDialog({ mode: 'edit', uri });
}

// ===== 閉じる（Esc・外を押したとき） =====
let restoreFocus: HTMLElement | null = null;

function onKeydown(event: KeyboardEvent): void {
	if (event.key !== 'Escape' || event.defaultPrevented || dialogOpen) return;
	event.preventDefault();
	emit('close');
	if (restoreFocus?.isConnected) restoreFocus.focus();
}

function onPointerdown(event: Event): void {
	const target = event.target as Node | null;
	if (!target || dialogOpen || rootEl.value?.contains(target)) return;
	// 2 段目の開いたボタンは、自分で開け閉めする（ここで閉じると、押した知らせで開き直す）。
	// 旗鯖fork: デッキの列のなかでは、同じ列の開いたボタンだけを無視する（ほかの列のボタンを押したら、この列の板は閉じる）。
	const opener = target instanceof Element ? target.closest('[data-concrnt-panel-opener]') : null;
	if (opener) {
		const column = rootEl.value?.closest('[data-concrnt-deck-column]');
		if (!column || column.contains(opener)) return;
	}
	emit('close');
}

onMounted(() => {
	restoreFocus = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
	window.document.addEventListener('keydown', onKeydown);
	window.document.addEventListener('pointerdown', onPointerdown, true);
	rootEl.value?.focus({ preventScroll: true });
});
onBeforeUnmount(() => {
	window.document.removeEventListener('keydown', onKeydown);
	window.document.removeEventListener('pointerdown', onPointerdown, true);
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	max-height: min(640px, calc(var(--MI-viewport-height, 100dvh) - 160px));
	overflow: auto;
	overscroll-behavior: contain;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	box-shadow: 0 0 0 1px var(--MI_THEME-divider), 0 12px 32px rgba(0, 0, 0, .14);
	word-break: auto-phrase;
	line-break: strict;

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.header {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 14px 16px 10px;

	> b { font-size: 15px; }
}

.count {
	font-size: 12px;
	color: var(--MI_THEME-fgTransparentWeak);
}

.create {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	height: 28px;
	margin-left: auto;
	padding: 0 10px;
	border-radius: 999px;
	color: var(--MI_THEME-accent);
	font-size: 12px;
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--MI_THEME-accent) 35%, transparent);

	&:hover { background: var(--MI_THEME-accentedBg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 1px; }
}

.error {
	margin: 0 16px 8px;
	font-size: 12px;
	color: var(--MI_THEME-error);
	text-wrap: pretty;
}

.sectionHead {
	display: flex;
	align-items: baseline;
	gap: 8px;
	margin: 6px 16px 4px;
	font-size: 12px;
	color: var(--MI_THEME-fgTransparentWeak);

	> small { font-weight: 400; opacity: .8; }
}

.rows {
	margin: 0;
	padding: 0 8px;
	list-style: none;
}

.section > .rows:last-child { margin-bottom: 6px; }

.row {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 48px;
	padding: 4px 8px 4px 0;
	border-top: 1px solid var(--MI_THEME-divider);
}

.rows:first-of-type > .row:first-child { border-top: 0; }

.row[data-fixed] { padding-left: 0; }

.grip, .gripSpace {
	display: grid;
	flex: none;
	place-items: center;
	width: 22px;
	height: 32px;
}

.grip {
	border-radius: 8px;
	color: var(--MI_THEME-fgTransparentWeak);
	cursor: grab;

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.open {
	display: flex;
	flex: 1;
	align-items: center;
	gap: 10px;
	min-width: 0;
	padding: 4px;
	border-radius: 10px;
	text-align: start;

	&:hover { background: color-mix(in srgb, var(--MI_THEME-fg) 5%, transparent); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.row[data-fixed] > .icon { margin-left: 4px; }

.icon {
	display: grid;
	flex: none;
	place-items: center;
	width: 32px;
	height: 32px;
	border-radius: 10px;
	background: var(--MI_THEME-buttonBg);

	> img { width: 18px; height: 18px; object-fit: contain; }
}

.body {
	display: grid;
	flex: 1;
	gap: 1px;
	min-width: 0;

	> b { overflow: hidden; font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
	> span { font-size: 12px; color: var(--MI_THEME-fgTransparentWeak); }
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
	&[data-on] { color: var(--MI_THEME-accent); }
}

.capsuleDivider {
	width: 1px;
	height: 14px;
	background: var(--MI_THEME-divider);
}

.srOnly {
	position: absolute;
	width: 1px;
	height: 1px;
	margin: -1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}

.empty {
	margin: 4px 16px 10px;
	font-size: 13px;
	color: var(--MI_THEME-fgTransparentWeak);
}

.footer {
	margin-top: auto;
	padding: 12px 16px 14px;
	border-top: 1px solid var(--MI_THEME-divider);

	> p {
		margin: 0;
		font-size: 12px;
		line-height: 1.6;
		color: var(--MI_THEME-fgTransparentWeak);
		text-wrap: pretty;
	}
}
</style>
