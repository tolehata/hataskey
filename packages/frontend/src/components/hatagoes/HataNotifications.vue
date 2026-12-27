<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: HataGoes の新しい通知ページ。見た目の正本はキャンバス「通知（PC）」「通知（スマホ）」。
3アプリ（Hatask / Hatady / HataFeed）の通知を今日・昨日・それ以前に分けて並べ、未読は色つき＋点。
上の見出し（もどる・ロゴ）はシェル（段階6.5）。件数はシェルの通知のしるしにも使うので、ページを開いていないあいだも数える。
-->
<template>
<section :class="$style.root" class="hg-new-home" :data-layout="layout" :data-motion="String(motion)" :style="rootStyle" :aria-label="noticeCopy.title">
	<div :class="$style.head">
		<h1 :class="$style.title">Notifications<span v-if="counts" :class="$style.circ">{{ counts.all > 99 ? '99+' : counts.all }}</span></h1>
		<template v-if="layout === 'desktop'">
			<button type="button" :class="[$style.readAll, $style.press]" :disabled="readingAll || !unreadInTab" @click="readAll"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12.5l4 4L15 8.5M10 16.5l1.5 1.5L21 8.5"/></svg>{{ noticeCopy.markAllAsRead }}</button>
			<button type="button" :class="[$style.refresh, $style.press]" :aria-label="noticeCopy.refreshNotifications" :title="noticeCopy.refresh" :disabled="loading" @click="refreshAll"><svg :class="$style.spin" :data-spinning="loading" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg></button>
			<button type="button" :class="[$style.gear, $style.press]" :aria-label="noticeCopy.notificationSettings" :title="noticeCopy.notificationSettings" @click="emit('navigate', '/settings/notify/receive')"><HataFeatureIcon feature="hatady-settings" :size="20" mode="theme" :class="$style.gearIcon"/></button>
		</template>
		<template v-else>
			<button type="button" :class="[$style.roundButton, $style.press]" :aria-label="noticeCopy.markAllAsRead" :title="noticeCopy.markAllAsRead" :disabled="readingAll || !unreadInTab" @click="readAll"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12.5l4 4L15 8.5M10 16.5l1.5 1.5L21 8.5"/></svg></button>
			<button type="button" :class="[$style.refresh, $style.small, $style.press]" :aria-label="noticeCopy.refreshNotifications" :title="noticeCopy.refresh" :disabled="loading" @click="refreshAll"><svg :class="$style.spin" :data-spinning="loading" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg></button>
		</template>
	</div>

	<div :class="$style.main">
		<nav v-if="layout === 'desktop'" :aria-label="noticeCopy.notificationApps" :class="[$style.side, $style.rise]">
			<button v-for="item in HATA_NOTICE_TABS" :key="item.id" type="button" :class="[$style.sideTab, $style.press]" :aria-pressed="tab === item.id" @click="tab = item.id">
				<span :class="$style.tile" aria-hidden="true"><HataAppMark :app="markOf(item.id)" :size="24" :cut="tab === item.id ? 'var(--hl-accent)' : 'var(--hl-accent-soft)'" :mid="tab === item.id ? 'var(--hl-on-accent)' : 'var(--hl-accent)'"/></span>
				<span :class="$style.sideLabel">{{ item.label }}</span>
				<span :class="$style.badge" :data-on="countOf(item.id) > 0">{{ countOf(item.id) }}</span>
			</button>
			<div :class="$style.divider"></div>
			<div :class="$style.switchRow"><span id="hgn-unread-only">{{ noticeCopy.unreadOnly }}</span><button type="button" role="switch" :class="$style.switch" :aria-checked="unreadOnly" aria-labelledby="hgn-unread-only" @click="unreadOnly = !unreadOnly"><span></span></button></div>
		</nav>
		<nav v-else :aria-label="noticeCopy.notificationApps" :class="$style.capsule">
			<button v-for="item in HATA_NOTICE_TABS" :key="item.id" type="button" :class="$style.capTab" :aria-label="item.label" :aria-pressed="tab === item.id" @click="tab = item.id">
				<span v-if="tab === item.id" :class="$style.capOn"><HataAppMark :class="$style.popIcon" :app="markOf(item.id)" :size="20" cut="var(--hl-accent)" mid="var(--hl-on-accent)"/><span :class="$style.wordIn">{{ item.label }}</span><span :class="$style.capCount">{{ countOf(item.id) }}</span></span>
				<span v-else :class="$style.capIdle"><HataAppMark :app="markOf(item.id)" :size="22" cut="var(--hl-panel)" mid="var(--hl-muted)"/><span :class="$style.capDot" :data-on="countOf(item.id) > 0"></span></span>
			</button>
		</nav>

		<section :aria-label="noticeCopy.list" :class="$style.list">
			<p v-if="error" :class="$style.state" role="alert">{{ noticeCopy.couldNotLoad }}<button type="button" @click="reload">{{ noticeCopy.retry }}</button></p>
			<div v-for="(group, index) in groups" :key="group.id" :class="$style.rise" :style="{ animationDelay: `${0.06 + index * 0.08}s` }">
				<h2 :class="$style.groupLabel">{{ HATA_NOTICE_GROUP_LABELS[group.id] }}</h2>
				<div :class="$style.card">
					<button v-for="row in group.rows" :key="row.id" type="button" :class="[$style.row, $style.press]" :data-unread="!row.isRead" @click="open(row)">
						<span :class="$style.face">
							<img v-if="row.avatarUrl" :class="$style.avatar" :src="row.avatarUrl" alt="" loading="lazy" decoding="async">
							<span v-else-if="row.what" :class="$style.avatar" :style="{ background: hataNoticeAvatarColor(row.name) }" aria-hidden="true">{{ row.initial }}</span>
							<HataFeatureIcon v-else :feature="row.feature" :size="layout === 'desktop' ? 46 : 42" mode="theme"/>
							<span :class="$style.appBadge" aria-hidden="true"><HataAppMark :app="row.brand === 'hataFeed' ? 'hatafeed' : row.brand" :size="layout === 'desktop' ? 18 : 16" :class="$style.accentMark"/></span>
						</span>
						<span :class="$style.copy"><span :class="$style.line"><b>{{ row.name }}</b>{{ row.what ? ` ${row.what}` : '' }}</span><span v-if="row.snippet" :class="$style.snippet">{{ row.snippet }}</span></span>
						<span :class="$style.meta"><span :class="$style.time">{{ hataNoticeTime(row.createdAt, now) }}</span><span :class="$style.dot" :data-on="!row.isRead" :aria-label="row.isRead ? noticeCopy.read : noticeCopy.unread"></span></span>
					</button>
				</div>
			</div>
			<div v-if="more && !error" :class="$style.moreRow"><button type="button" :class="[$style.more, $style.press]" :disabled="loadingMore" @click="loadMore">{{ noticeCopy.showMore }}</button></div>
			<div v-if="ready && !error && !groups.length" :class="[$style.empty, $style.rise]">
				<HataFeatureIcon feature="todo" :size="layout === 'desktop' ? 64 : 60" mode="theme"/>
				<p>{{ noticeCopy.allRead }}</p>
			</div>
		</section>
	</div>
</section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { HataLookInput, HataTodayWindowLayout } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 組み込みの id のほか、当てているテーマの配色も受け取る
import type { HataNoticeCounts, HataNoticeGroup, HataNoticeRow, HataNoticeTab } from '@/utility/hata-notifications.js';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import { prefer } from '@/preferences.js';
import { useStream } from '@/stream.js';
import { hataLookVars } from '@/utility/hata-look.js';
import {
	HATA_NOTICE_GROUP_LABELS, HATA_NOTICE_TABS, hataNoticeAvatarColor, hataNoticeGroup, hataNoticeTime,
	loadHataNoticeCounts, loadHataNotices, markHataNoticeRead, markHataNoticesRead,
} from '@/utility/hata-notifications.js';
import { i18n } from '@/i18n.js';
import '@/components/hatask/hatask-fonts.scss';
const noticeCopy = i18n.ts._hata._hatask._notifications;

const props = withDefaults(defineProps<{
	/** 旗鯖fork(2026-11-19): null のときは新しいテーマの色を置かず、外側（呼び出し元のアプリの色）を受け継ぐ */
	theme: HataLookInput | null;
	layout?: HataTodayWindowLayout;
	/** 通知ページを見ているか。見ているあいだだけ一覧を読み直す。 */
	active?: boolean;
	/** シェルが表に出ているか。出ているあいだは件数を数え続ける（シェルの通知のしるし用）。 */
	pollingActive?: boolean;
	revision?: number;
	/** 旗鯖fork(2026-11-18 利用者の指示): 通知ボタンを押したときに使っていたアプリのタブで開く。nonce が変わるたびにそのタブへ */
	openTab?: { tab: HataNoticeTab; nonce: number } | null;
}>(), { layout: 'desktop', active: true, pollingActive: true, revision: 0, openTab: null });

const emit = defineEmits<{ count: [value: number]; navigate: [path: string] }>();

const tab = ref<HataNoticeTab>(props.openTab?.tab ?? 'all');
const unreadOnly = ref(false);
const rows = ref<HataNoticeRow[]>([]);
const counts = ref<HataNoticeCounts | null>(null);
const loading = ref(false);
const loadingMore = ref(false);
const readingAll = ref(false);
const ready = ref(false);
const error = ref(false);
const more = ref(false);
const lastId = ref<string | null>(null);
const now = ref(new Date());
const systemReduced = ref(false);
let media: MediaQueryList | undefined;
let listRequest = 0;
let countRequest = 0;
let timer: number | undefined;
let streamTimer: number | undefined;
let disposeStream: (() => void) | undefined;

const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
const rootStyle = computed(() => props.theme ? hataLookVars(props.theme) : undefined);

function markOf(id: HataNoticeTab): 'hatagoes' | 'hatask' | 'hatady' | 'hatafeed' {
	return id === 'all' ? 'hatagoes' : id === 'hataFeed' ? 'hatafeed' : id;
}

function countOf(id: HataNoticeTab): number {
	return counts.value ? counts.value[id] : 0;
}

const unreadInTab = computed(() => countOf(tab.value) > 0 || rows.value.some(row => !row.isRead));

// 未読だけ（PC）は見え方だけを変える。スマホはキャンバスどおり切り替えを置かない。
const groups = computed(() => {
	const shown = props.layout === 'desktop' && unreadOnly.value ? rows.value.filter(row => !row.isRead) : rows.value;
	return (['today', 'yesterday', 'earlier'] as HataNoticeGroup[])
		.map(id => ({ id, rows: shown.filter(row => hataNoticeGroup(row.createdAt, now.value) === id) }))
		.filter(group => group.rows.length > 0);
});

async function refreshCounts(): Promise<void> {
	const current = ++countRequest;
	try {
		const result = await loadHataNoticeCounts();
		if (current !== countRequest) return;
		counts.value = result;
		emit('count', result.all);
	} catch { /* 件数が取れないときは前の件数のまま */ }
}

async function reload(): Promise<void> {
	const current = ++listRequest;
	const target = tab.value;
	loading.value = true;
	error.value = false;
	now.value = new Date();
	try {
		const result = await loadHataNotices(target);
		if (current !== listRequest) return;
		rows.value = result.rows;
		more.value = result.more;
		lastId.value = result.lastId;
		ready.value = true;
	} catch {
		if (current === listRequest) error.value = true;
	} finally {
		if (current === listRequest) loading.value = false;
	}
}

async function loadMore(): Promise<void> {
	if (!lastId.value || loadingMore.value) return;
	const current = listRequest;
	loadingMore.value = true;
	try {
		const result = await loadHataNotices(tab.value, lastId.value);
		if (current !== listRequest) return;
		const seen = new Set(rows.value.map(row => row.id));
		rows.value = [...rows.value, ...result.rows.filter(row => !seen.has(row.id))];
		more.value = result.more;
		lastId.value = result.lastId;
	} catch {
		error.value = true;
	} finally {
		loadingMore.value = false;
	}
}

function refreshAll(): void {
	void refreshCounts();
	void reload();
}

async function readAll(): Promise<void> {
	if (readingAll.value) return;
	readingAll.value = true;
	const target = tab.value;
	try {
		await markHataNoticesRead(target);
		rows.value = rows.value.map(row => target === 'all' || row.brand === target ? { ...row, isRead: true } : row);
	} catch {
		error.value = true;
	} finally {
		readingAll.value = false;
		void refreshCounts();
	}
}

// 開くと既読にして、行き先があればそこへ。既読にできなくても行き先へは進む。
function open(row: HataNoticeRow): void {
	if (!row.isRead) {
		rows.value = rows.value.map(item => item.id === row.id ? { ...item, isRead: true } : item);
		void markHataNoticeRead(row.id).catch(() => { /* サーバーの件数で次に正しくなる */ }).finally(() => { void refreshCounts(); });
	}
	if (row.path) emit('navigate', row.path);
}

function onStream(): void {
	window.clearTimeout(streamTimer);
	streamTimer = window.setTimeout(() => {
		void refreshCounts();
		if (props.active) void reload();
	}, 300);
}

watch(tab, () => { void reload(); });
watch(() => props.openTab?.nonce, () => { if (props.openTab) tab.value = props.openTab.tab; });
watch(() => props.active, active => { if (active) refreshAll(); });
watch(() => props.pollingActive, active => { if (active) void refreshCounts(); });
watch(() => props.revision, () => { if (props.active) refreshAll(); });

// 隠れている間は未読の数を取りに行かないので、戻ったらすぐ読む
function onVisibilityChange(): void {
	if (window.document.hidden) return;
	now.value = new Date();
	if (props.pollingActive) void refreshCounts();
}

function onMediaChange(): void { systemReduced.value = media?.matches ?? false; }

onMounted(() => {
	media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	onMediaChange();
	media?.addEventListener?.('change', onMediaChange);
	void refreshCounts();
	if (props.active) void reload();
	timer = window.setInterval(() => {
		now.value = new Date();
		if (props.pollingActive && !window.document.hidden) void refreshCounts();
	}, 30_000);
	window.document.addEventListener('visibilitychange', onVisibilityChange);
	const connection = useStream().useChannel('main');
	connection.on('notification', onStream);
	connection.on('readNotification', onStream);
	connection.on('readAllNotifications', onStream);
	connection.on('notificationChanged', onStream);
	disposeStream = () => connection.dispose();
});

onUnmounted(() => {
	listRequest++;
	countRequest++;
	media?.removeEventListener?.('change', onMediaChange);
	window.clearInterval(timer);
	window.document.removeEventListener('visibilitychange', onVisibilityChange);
	window.clearTimeout(streamTimer);
	disposeStream?.();
});

defineExpose({ refresh: refreshAll });
</script>

<style lang="scss" module>
// 寸法・色はキャンバス「通知（PC）」「通知（スマホ）」。色は --hl-* だけを使う。
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	box-sizing: border-box;
	width: 100%;
	min-height: 100%;
	padding: 14px max(32px, calc((100% - 1312px) / 2)) 24px;
	display: flex;
	flex-direction: column;
	gap: 18px;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image, none);
	// 段階⑤: オーロラ系統のにじみは画面に固定する（入れ子の面どうしで継ぎ目が出ない）
	background-attachment: fixed;
	color: var(--hl-text);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-size: 14px;
	line-height: 1.5;
	word-break: auto-phrase;
	line-break: strict;

	&[data-layout='mobile'] { padding: 6px 0 40px; gap: 0; }

	button { font-family: inherit; }
	button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}

.head {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 52px;

	.root[data-layout='mobile'] & { gap: 8px; min-height: 0; padding: 0 16px 10px; }
}

.title {
	flex: 1;
	margin: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 24px;
	letter-spacing: 0.02em;

	.root[data-layout='mobile'] & { gap: 8px; font-size: 22px; }
}

.circ {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 26px;
	height: 26px;
	padding: 0 7px;
	border: 1.5px solid var(--hl-accent);
	border-radius: 999px;
	color: var(--hl-accent);
	font-family: 'Righteous', sans-serif;
	font-size: 13px;
	line-height: 1;
}

.readAll {
	height: 40px;
	padding: 0 16px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font-size: 13px;
	display: flex;
	align-items: center;
	gap: 6px;
	cursor: pointer;
}

.roundButton {
	flex: none;
	width: 40px;
	height: 40px;
	padding: 0;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.refresh {
	flex: none;
	width: 44px;
	height: 44px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.small { width: 40px; height: 40px; }

.gear {
	flex: none;
	width: 44px;
	height: 44px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

// 歯車は線画として見せる（タイルの地を透明に）。
.gearIcon { --hl-accent-soft: transparent; --hl-accent: var(--hl-sub); --hl-panel: var(--hl-bg); }

.main {
	display: flex;
	gap: 24px;
	align-items: flex-start;

	.root[data-layout='mobile'] & { flex-direction: column; align-items: stretch; gap: 0; }
}

.side {
	position: sticky;
	top: 14px;
	flex: 0 0 260px;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.sideTab {
	height: 54px;
	padding: 0 12px;
	border: 1px solid transparent;
	border-radius: 16px;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	align-items: center;
	gap: 12px;
	cursor: pointer;
	transition: background-color 0.3s, border-color 0.3s;

	&[aria-pressed='true'] { border-color: var(--hl-line2); background: var(--hl-panel); }
}

.tile {
	flex: none;
	width: 34px;
	height: 34px;
	border-radius: 11px;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);

	.sideTab[aria-pressed='true'] & { background: var(--hl-accent); color: var(--hl-on-accent); }
}

.sideLabel { flex: 1; text-align: left; font-family: 'Righteous', sans-serif; font-size: 16px; letter-spacing: 0.02em; }

.badge {
	box-sizing: border-box;
	min-width: 22px;
	height: 22px;
	padding: 0 6px;
	border: 1.5px solid var(--hl-line2);
	border-radius: 999px;
	color: var(--hl-muted);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	font-family: 'Righteous', sans-serif;
	font-size: 12px;

	&[data-on='true'] { border-color: var(--hl-accent); color: var(--hl-accent); }
}

.divider { height: 1px; margin: 8px 4px; background: var(--hl-line); }

.switchRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 6px 12px;
	font-size: 13px;
}

.switch {
	position: relative;
	flex: none;
	width: 44px;
	height: 26px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: var(--hl-line2);
	cursor: pointer;
	transition: background-color 0.35s;

	> span {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 20px;
		height: 20px;
		border-radius: 999px;
		background: #FFFFFF;
		transition: transform 0.35s $ease;
	}

	&[aria-checked='true'] { background: var(--hl-accent); }
	&[aria-checked='true'] > span { transform: translateX(18px); }
}

.capsule {
	margin: 0 16px;
	padding: 4px;
	display: flex;
	gap: 4px;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel);
}

.capTab {
	flex: 1 1 0;
	min-width: 0;
	height: 42px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	cursor: pointer;
	transition: flex-grow 0.55s $ease, background-color 0.4s, color 0.4s;

	&[aria-pressed='true'] { flex-grow: 3; background: var(--hl-accent); color: var(--hl-on-accent); }
}

.capOn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	white-space: nowrap;
}

.wordIn { font-family: 'Righteous', sans-serif; font-size: 14px; }
.capCount { font-family: 'Righteous', sans-serif; font-size: 12px; opacity: 0.8; }
.capIdle { position: relative; display: inline-flex; }

.capDot {
	position: absolute;
	top: -2px;
	right: -4px;
	width: 8px;
	height: 8px;
	border-radius: 999px;
	background: var(--hl-accent);
	opacity: 0;

	&[data-on='true'] { opacity: 1; }
}

.list {
	flex: 1;
	min-width: 0;
	max-width: 780px;
	display: flex;
	flex-direction: column;
	gap: 18px;

	.root[data-layout='mobile'] & { max-width: none; gap: 16px; padding: 14px 16px 0; }
}

.groupLabel {
	margin: 0 0 8px 4px;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 13px;
	letter-spacing: 0.1em;
	color: var(--hl-muted);

	.root[data-layout='mobile'] & { font-size: 12px; }
}

.card {
	overflow: hidden;
	border: 1px solid var(--hl-line);
	border-radius: 20px;
	background: var(--hl-panel);

	.root[data-layout='mobile'] & { border-radius: 18px; }
}

.row {
	box-sizing: border-box;
	width: 100%;
	padding: 14px 18px;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	display: flex;
	align-items: center;
	gap: 14px;
	cursor: pointer;

	& + & { border-top: 1px solid var(--hl-line); }
	&[data-unread='true'] { background: var(--hl-accent-soft); }

	.root[data-layout='mobile'] & { gap: 12px; padding: 12px 14px; }
}

.face {
	position: relative;
	flex: none;
	width: 46px;
	height: 46px;

	.root[data-layout='mobile'] & { width: 42px; height: 42px; }
}

.avatar {
	width: 100%;
	height: 100%;
	border-radius: 999px;
	object-fit: cover;
	display: flex;
	align-items: center;
	justify-content: center;
	color: #F4F6FA;
	font-weight: 700;
	font-size: 16px;
}

.appBadge {
	position: absolute;
	right: -4px;
	bottom: -4px;
	width: 22px;
	height: 22px;
	border-radius: 999px;
	background: var(--hl-panel);
	display: flex;
	align-items: center;
	justify-content: center;

	.root[data-layout='mobile'] & { width: 20px; height: 20px; }
}

.accentMark { color: var(--hl-accent); }

.copy {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.line {
	font-size: 14px;

	.root[data-layout='mobile'] & { font-size: 13px; }
}

.snippet {
	font-size: 13px;
	color: var(--hl-sub);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;

	.root[data-layout='mobile'] & { font-size: 12px; }
}

.meta { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }

.time {
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	color: var(--hl-muted);

	.root[data-layout='mobile'] & { font-size: 11px; }
}

.dot {
	width: 9px;
	height: 9px;
	border-radius: 999px;
	background: var(--hl-accent);
	opacity: 0;
	transform: scale(0.3);
	transition: transform 0.35s, opacity 0.35s;

	&[data-on='true'] { opacity: 1; transform: scale(1); }
}

.state {
	margin: 0;
	color: var(--hl-muted);
	font-size: 13px;

	button { margin-left: 6px; padding: 0; border: 0; background: none; color: var(--hl-accent); text-decoration: underline; cursor: pointer; }
}

.moreRow { display: flex; justify-content: center; }

.more {
	height: 40px;
	padding: 0 18px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font-size: 13px;
	cursor: pointer;
}

.empty {
	padding: 60px 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	color: var(--hl-sub);
	text-align: center;

	p { margin: 0; font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif; font-size: 18px; }

	.root[data-layout='mobile'] & p { font-size: 17px; }
}

.press {
	transition: transform 0.18s $ease, background-color 0.25s, color 0.25s, border-color 0.25s, opacity 0.25s;

	&:hover { opacity: 0.92; }
}

button.press:disabled { opacity: 0.5; cursor: default; }

.root[data-motion='true'] {
	.press:active { transform: scale(0.97); }
	.rise { animation: hgRise 0.72s $ease both; }
	.spin[data-spinning='true'] { animation: hgSpin 0.9s linear infinite; }
	.popIcon { animation: hgPop 0.38s $ease; }
	.wordIn { animation: hgWordIn 0.8s $ease both; }
}

.root[data-motion='false'] {
	.press, .sideTab, .switch, .switch > span, .capTab, .dot { transition: none; }
}

@keyframes hgRise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes hgSpin { to { transform: rotate(360deg); } }
@keyframes hgPop { 0% { transform: scale(1); } 40% { transform: scale(1.18); } 100% { transform: scale(1); } }
@keyframes hgWordIn {
	0%, 50% { opacity: 0; transform: translateY(8px); letter-spacing: 0.32em; filter: blur(3px); }
	100% { opacity: 1; transform: none; letter-spacing: 0.02em; filter: blur(0); }
}

@media (prefers-reduced-motion: reduce) {
	.rise, .spin, .popIcon, .wordIn { animation: none !important; }
}
</style>
