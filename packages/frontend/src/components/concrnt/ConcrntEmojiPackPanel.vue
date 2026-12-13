<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: CTL の 2 段目の「絵文字パック」の板（設計書 6.3）。
パックごとにアイコン・名前・数・配っているサーバー・見本 6 つと、絵だけのカプセル（更新・URL を写す・外す）を並べる。
上に「すべて更新」。下の欄に URL を入れて「先に見る」を押すと名前・数・アイコンを見せ、「足す」で一覧に書く（送った記録を通す）。
Twemoji は外せない（公式アプリで外してあれば一覧に無いので出さない）。前に読んだときから中身が変わったパックには「更新あり」の札。
外の URL は同意のあとに、押したときだけ、https のものだけ取りに行く。絵は safeConcrntMediaUrl とメディアプロキシを通し、パックの HTML は描かない。
閉じるのは 2 段目の開いたボタン（× に変わる）・Esc・外を押したとき。板の中に × は置かない。
-->

<template>
<section ref="rootEl" :class="$style.root" :aria-label="panelCopy.title" :aria-busy="loading" tabindex="-1" data-concrnt-emoji-panel>
	<header :class="$style.header">
		<b>{{ panelCopy.title }}</b>
		<span :class="$style.count">{{ panelCopyX.count({ n: numberFormatter.format(rows.length) }) }}</span>
		<button
			type="button" class="_button" :class="$style.refreshAll" data-concrnt-refresh-all
			:disabled="loading || !rows.length || rows.some(row => row.loading)" @click="refreshAll"
		><i class="ti ti-refresh" aria-hidden="true"></i>{{ panelCopy.refreshAll }}</button>
	</header>
	<p v-if="error" :class="$style.error" role="alert">{{ error }}</p>
	<ul v-if="rows.length" :class="$style.rows">
		<li v-for="row in rows" :key="row.url" :class="$style.row" data-concrnt-pack :data-url="row.url" :aria-busy="row.loading || row.busy">
			<span :class="$style.icon" data-concrnt-pack-icon>
				<img v-if="iconOf(row)" :src="iconOf(row)" alt="" decoding="async" referrerpolicy="no-referrer">
				<i v-else class="ti ti-mood-smile" aria-hidden="true"></i>
			</span>
			<span :class="$style.body">
				<span :class="$style.name">
					<b data-concrnt-pack-name>{{ row.pack?.name ?? row.host }}</b>
					<span v-if="row.twemoji" :class="$style.chip" data-concrnt-pack-builtin>{{ panelCopy.builtIn }}</span>
					<span v-if="row.stale" :class="$style.chip" data-warn data-concrnt-pack-stale>{{ panelCopy.stale }}</span>
				</span>
				<span :class="$style.meta" data-concrnt-pack-meta>{{ metaOf(row) }}</span>
				<span v-if="row.pack" :class="$style.peek" data-concrnt-pack-peek>
					<img v-for="emoji in peekOf(row)" :key="emoji.shortcode + emoji.src" :src="emoji.src" :alt="`:${emoji.shortcode}:`" :title="`:${emoji.shortcode}:`" decoding="async" loading="lazy" referrerpolicy="no-referrer">
				</span>
			</span>
			<span :class="$style.capsule">
				<button type="button" class="_button" :class="$style.capsuleButton" data-concrnt-pack-refresh :aria-label="panelCopy.refresh" :title="panelCopy.refresh" :disabled="row.loading || row.busy" @click="refresh(row)"><i class="ti ti-refresh" aria-hidden="true"></i></button>
				<span :class="$style.capsuleDivider" aria-hidden="true"></span>
				<button type="button" class="_button" :class="$style.capsuleButton" data-concrnt-pack-copy :aria-label="panelCopy.copy" :title="panelCopy.copy" @click="copyToClipboard(row.url, 'link')"><i class="ti ti-copy" aria-hidden="true"></i></button>
				<span :class="$style.capsuleDivider" aria-hidden="true"></span>
				<button
					type="button" class="_button" :class="$style.capsuleButton" data-concrnt-pack-remove
					:aria-label="panelCopy.remove" :title="row.twemoji ? panelCopy.twemojiRequired : panelCopy.remove" :disabled="row.twemoji || row.busy" @click="remove(row)"
				><i class="ti ti-trash" aria-hidden="true"></i></button>
			</span>
		</li>
	</ul>
	<p v-else-if="!loading && !error" :class="$style.empty">{{ panelCopy.empty }}</p>
	<footer :class="$style.footer">
		<form :class="$style.field" @submit.prevent="preview">
			<i class="ti ti-link" aria-hidden="true"></i>
			<input
				v-model="draft" type="url" inputmode="url" autocomplete="off" spellcheck="false"
				:aria-label="panelCopy.urlLabel" :placeholder="panelCopy.urlPlaceholder" data-concrnt-pack-url
			>
			<button type="submit" class="_button" :class="$style.previewButton" data-concrnt-pack-preview :aria-label="panelCopy.preview" :title="panelCopy.preview" :disabled="previewing || adding"><i class="ti ti-eye" aria-hidden="true"></i></button>
		</form>
		<div v-if="candidate" :class="$style.candidate" data-concrnt-pack-candidate>
			<span :class="$style.icon">
				<img v-if="candidateIcon" :src="candidateIcon" alt="" decoding="async" referrerpolicy="no-referrer">
				<i v-else class="ti ti-mood-smile" aria-hidden="true"></i>
			</span>
			<span :class="$style.body">
				<b>{{ candidate.name }}</b>
				<span :class="$style.meta">{{ panelCopyX.meta({ n: numberFormatter.format(candidate.emojis.length), host: hostOf(candidate.url) }) }}</span>
			</span>
			<button type="button" class="_button" :class="$style.add" data-concrnt-pack-add :disabled="adding" @click="add"><i class="ti ti-plus" aria-hidden="true"></i>{{ panelCopy.add }}</button>
		</div>
		<p v-if="message" :class="$style.message" role="alert" data-concrnt-pack-message>{{ message }}</p>
		<p :class="$style.note">{{ panelCopy.footer }}</p>
	</footer>
	<p :class="$style.srOnly" role="status" aria-live="polite" aria-atomic="true">{{ announcement }}</p>
</section>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, reactive, ref, watch, computed } from 'vue';
import type { ConcrntEmojiPackage } from '@/utility/concrnt/types.js';
import { CONCRNT_TWEMOJI_URL } from '@/utility/concrnt/service.js';
import {
	acceptConcrntEmojiPack, addConcrntEmojiPack, fetchConcrntEmojiPack, isConcrntEmojiPackStale, readConcrntEmojiPackUrls, removeConcrntEmojiPack,
} from '@/utility/concrnt/emoji-cache.js';
import { safeConcrntMediaUrl } from '@/utility/concrnt/content.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';
const panelCopy = i18n.ts._hata._concrnt._emojiPackPanel;
const panelCopyX = i18n.tsx._hata._concrnt._emojiPackPanel;

const emit = defineEmits<{
	closed: [];
}>();

type Row = { url: string; host: string; twemoji: boolean; pack: ConcrntEmojiPackage | null; loading: boolean; failed: boolean; stale: boolean; busy: boolean };

const numberFormatter = new Intl.NumberFormat(versatileLang);
const rootEl = ref<HTMLElement | null>(null);
const rows = ref<Row[]>([]);
const loading = ref(false);
const error = ref('');
const announcement = ref('');
const draft = ref('');
const candidate = ref<ConcrntEmojiPackage | null>(null);
const message = ref('');
const previewing = ref(false);
const adding = ref(false);
let disposed = false;

function hostOf(url: string): string {
	try { return new URL(url).hostname; } catch { return url; }
}

/** よそから来た絵の URL は https の公開のものだけを、メディアプロキシ（絵文字の大きさ）で読む。 */
function proxied(url: string | undefined): string | undefined {
	const safe = url ? safeConcrntMediaUrl(url) : null;
	return safe ? getProxiedImageUrl(safe, 'emoji') : undefined;
}

function iconOf(row: Row): string | undefined {
	return proxied(row.pack?.iconUrl) ?? proxied(row.pack?.emojis[0]?.imageUrl);
}

function peekOf(row: Row): { shortcode: string; src: string }[] {
	return (row.pack?.emojis ?? []).flatMap(emoji => {
		const src = proxied(emoji.imageUrl);
		return src ? [{ shortcode: emoji.shortcode, src }] : [];
	}).slice(0, 6);
}

function metaOf(row: Row): string {
	if (row.pack) return panelCopyX.meta({ n: numberFormatter.format(row.pack.emojis.length), host: row.host });
	return `${row.loading ? panelCopy.loading : row.failed ? panelCopy.failed : ''} · ${row.host}`;
}

const candidateIcon = computed(() => proxied(candidate.value?.iconUrl) ?? proxied(candidate.value?.emojis[0]?.imageUrl));

/** パックを読み直す。accept のときは、いまの中身を取り込んだものとする（「更新あり」を消す）。 */
async function loadRow(row: Row, accept = false): Promise<void> {
	row.loading = true;
	row.failed = false;
	try {
		const pack = await fetchConcrntEmojiPack(row.url);
		if (!pack || disposed) return;
		if (accept) {
			await acceptConcrntEmojiPack(pack);
			row.stale = false;
		} else {
			row.stale = await isConcrntEmojiPackStale(pack).catch(() => false);
		}
		row.pack = pack;
	} catch {
		row.failed = true;
	} finally {
		row.loading = false;
	}
}

/** 一覧を読み直す。読んであるパックはそのまま使い、新しく出たものだけ取りに行く。 */
async function load(): Promise<void> {
	loading.value = true;
	error.value = '';
	try {
		const urls = await readConcrntEmojiPackUrls();
		if (disposed) return;
		if (!urls) { error.value = panelCopy.loadFailed; return; }
		const known = new Map(rows.value.map(row => [row.url, row]));
		rows.value = urls.map(url => known.get(url) ?? reactive<Row>({ url, host: hostOf(url), twemoji: url === CONCRNT_TWEMOJI_URL, pack: null, loading: false, failed: false, stale: false, busy: false }));
		await Promise.all(rows.value.filter(row => !row.pack && !row.loading).map(row => loadRow(row)));
	} catch {
		if (!disposed) error.value = panelCopy.loadFailed;
	} finally {
		loading.value = false;
	}
}

function refresh(row: Row): Promise<void> {
	return loadRow(row, true);
}

async function refreshAll(): Promise<void> {
	await Promise.all(rows.value.map(row => loadRow(row, true)));
}

async function remove(row: Row): Promise<void> {
	if (row.twemoji || row.busy) return;
	row.busy = true;
	error.value = '';
	try {
		const result = await removeConcrntEmojiPack(row.url);
		if (!result || disposed) return;
		if (result.status !== 'complete') { error.value = result.error || panelCopy.saveFailed; return; }
		announcement.value = panelCopyX.removed({ name: row.pack?.name ?? row.host });
		await load();
	} catch {
		error.value = panelCopy.saveFailed;
	} finally {
		row.busy = false;
	}
}

// 入れた URL が変わったら、前に見たパックは足せないようにする。
watch(draft, () => { candidate.value = null; message.value = ''; });

/** 押したときだけ取りに行く。https でない・もうある URL は取りに行かない。 */
async function preview(): Promise<void> {
	const typed = draft.value.trim();
	candidate.value = null;
	message.value = '';
	if (!typed || previewing.value) return;
	const href = safeConcrntMediaUrl(typed);
	if (!href) { message.value = panelCopy.httpsOnly; return; }
	if (rows.value.some(row => row.url === href)) { message.value = panelCopy.alreadyAdded; return; }
	previewing.value = true;
	try {
		const pack = await fetchConcrntEmojiPack(href);
		if (pack && !disposed && draft.value.trim() === typed) candidate.value = pack;
	} catch {
		message.value = panelCopy.previewFailed;
	} finally {
		previewing.value = false;
	}
}

async function add(): Promise<void> {
	const pack = candidate.value;
	if (!pack || adding.value) return;
	adding.value = true;
	message.value = '';
	try {
		const result = await addConcrntEmojiPack(pack.url, pack);
		if (!result || disposed) return;
		if (result.alreadyAdded) { message.value = panelCopy.alreadyAdded; return; }
		if (result.status !== 'complete') { message.value = result.error || panelCopy.saveFailed; return; }
		announcement.value = panelCopyX.added({ name: pack.name });
		draft.value = '';
		candidate.value = null;
		await load();
	} catch {
		message.value = panelCopy.saveFailed;
	} finally {
		adding.value = false;
	}
}

// ===== 閉じる（Esc・外を押したとき）。リストの板（ConcrntListEditor）と同じ形 =====
let restoreFocus: HTMLElement | null = null;

function onKeydown(event: KeyboardEvent): void {
	// ほかの部品が先に受けた Esc では閉じない（2 つの板が同時に応えないように）。日本語の変換中の Esc は変換を取り消すだけ。
	if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
	event.preventDefault();
	emit('closed');
	if (restoreFocus?.isConnected) restoreFocus.focus();
}

function onPointerdown(event: Event): void {
	const target = event.target as Node | null;
	if (!target || rootEl.value?.contains(target)) return;
	// 2 段目の開いたボタンは、自分で開け閉めする（ここで閉じると、押した知らせで開き直す）。
	// 旗鯖fork: デッキの列のなかでは、同じ列の開いたボタンだけを無視する（ほかの列のボタンを押したら、この列の板は閉じる）。
	const opener = target instanceof Element ? target.closest('[data-concrnt-panel-opener]') : null;
	if (opener) {
		const column = rootEl.value?.closest('[data-concrnt-deck-column]');
		if (!column || column.contains(opener)) return;
	}
	emit('closed');
}

onMounted(() => {
	restoreFocus = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
	window.document.addEventListener('keydown', onKeydown);
	window.document.addEventListener('pointerdown', onPointerdown, true);
	rootEl.value?.focus({ preventScroll: true });
	void load();
});
onBeforeUnmount(() => {
	disposed = true;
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

.refreshAll {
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

	&:hover:not(:disabled) { background: var(--MI_THEME-accentedBg); }
	&:disabled { opacity: .5; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 1px; }
}

.error {
	margin: 0 16px 8px;
	font-size: 12px;
	color: var(--MI_THEME-error);
	text-wrap: pretty;
}

.rows {
	margin: 0;
	padding: 0 8px;
	list-style: none;
}

.row {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 8px;
	border-top: 1px solid var(--MI_THEME-divider);
}

.icon {
	display: grid;
	flex: none;
	place-items: center;
	width: 36px;
	height: 36px;
	border-radius: 10px;
	color: var(--MI_THEME-fgTransparentWeak);

	> img { width: 32px; height: 32px; object-fit: contain; }
	> i { font-size: 20px; }
}

.body {
	display: grid;
	flex: 1;
	gap: 2px;
	min-width: 0;
}

.name {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;

	> b { overflow: hidden; font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
}

.chip {
	flex: none;
	padding: 1px 6px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 10px;
	font-weight: 600;
	white-space: nowrap;

	&[data-warn] {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}

.meta {
	overflow: hidden;
	font-size: 11px;
	color: var(--MI_THEME-fgTransparentWeak);
	text-overflow: ellipsis;
	white-space: nowrap;
}

.peek {
	display: flex;
	gap: 4px;
	margin-top: 4px;

	> img { width: 18px; height: 18px; object-fit: contain; }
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
	&:disabled { opacity: .35; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.capsuleDivider {
	width: 1px;
	height: 14px;
	background: var(--MI_THEME-divider);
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
}

.field {
	display: flex;
	align-items: center;
	gap: 8px;
	height: 36px;
	padding: 0 4px 0 12px;
	border-radius: 10px;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);

	&:focus-within { box-shadow: inset 0 0 0 1px var(--MI_THEME-accent); }

	> i { color: var(--MI_THEME-fgTransparentWeak); }

	> input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-size: 13px;
	}
}

.previewButton {
	display: grid;
	flex: none;
	place-items: center;
	width: 30px;
	height: 30px;
	border-radius: 8px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 60%, transparent);

	&:hover:not(:disabled) { color: var(--MI_THEME-fg); }
	&:disabled { opacity: .4; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.candidate {
	display: flex;
	align-items: center;
	gap: 10px;
	margin-top: 8px;
	padding: 8px 10px;
	border-radius: 10px;
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--MI_THEME-accent) 35%, transparent);

	.body > b { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
}

.add {
	display: inline-flex;
	flex: none;
	align-items: center;
	gap: 4px;
	height: 30px;
	padding: 0 12px;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-size: 13px;
	font-weight: 600;

	&:disabled { opacity: .5; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.message {
	margin: 8px 2px 0;
	font-size: 12px;
	color: var(--MI_THEME-error);
	text-wrap: pretty;
}

.note {
	margin: 10px 2px 0;
	font-size: 12px;
	line-height: 1.6;
	color: var(--MI_THEME-fgTransparentWeak);
	text-wrap: pretty;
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
</style>
