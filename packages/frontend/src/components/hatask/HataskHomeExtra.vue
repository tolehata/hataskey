<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask 統合の段階①b。PC の統合ホーム（HataskNewHome の5列、キャンバス MergedPC）に足すカードのうち、
Hatask のページの外のデータで出すもの（HataFeed・通知・Hatady・ログイン日数）。読み込みはカードごとに自分の分だけ行う。
行き先・作成・通知の画面はシェル（HATA_GOES_HOST の home）に任せる。シェルの外では何も出さない。
-->
<template>
<div v-if="kind === 'feed' && host?.home && feedVisible" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.list]" data-home-extra="feed">
	<div :class="$style.head">
		<h2 :class="[$style.title, $style.fill]" data-season-heading><span :class="$style.titleLine"><span :class="$style.titleText">{{ HATASK_COMPACT_HEADINGS.feed }}</span><span v-if="data.issues.status === 'ready'" :class="$style.circ" data-season-count>{{ issueViews.length }}</span></span></h2>
		<button type="button" :class="[$style.all, $style.press]" @click="go(HATAGOES_HOME_PATHS.issues)">ALL</button>
		<button type="button" :class="[$style.iconButton, $style.press]" :aria-label="extraCopy.postHatafeed" :title="extraCopy.post" :aria-expanded="feedMenu" @click="toggleFeedMenu"><svg :class="$style.plus" :data-open="feedMenu" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
	</div>
	<div v-if="feedMenu" role="group" :aria-label="extraCopy.postHatafeed" :class="$style.menu">
		<button type="button" :class="[$style.chip, $style.press]" @click="feedMenu = false; host.home.create('hatafeed', 'issue')">{{ extraCopy.issue }}</button>
		<button type="button" :class="[$style.chip, $style.press]" @click="feedMenu = false; host.home.create('hatafeed', 'emoji')">{{ extraCopy.emojiRequest }}</button>
		<!-- 段階⑥（キャンバス MergedPC）：自分の絵文字申請の状況と、管理者・モデレーターの申請の確認 -->
		<button type="button" :class="[$style.chip, $style.ghost, $style.press]" @click="openOwnEmoji">{{ extraCopy.requestStatus }}<span v-if="emojiPending" :class="[$style.num, $style.count]">{{ emojiPending }}</span></button>
		<button v-if="feedStaff" type="button" :class="[$style.chip, $style.ghost, $style.staff, $style.press]" @click="feedMenu = false; host.home.create('hatafeed', 'review')">{{ extraCopy.reviewRequests }}</button>
	</div>
	<p v-if="data.issues.status === 'error'" :class="$style.state" role="alert">{{ extraCopy.couldNotLoad }}<button type="button" @click="data.loaders.issues()">{{ extraCopy.retry }}</button></p>
	<!-- 段階⑥：空のときは犬のアイコンと「Nothing」 -->
	<HataskHomeEmpty v-else-if="data.issues.status === 'ready' && !issueViews.length" label="Nothing reported"/>
	<button v-for="issue in issueViews" :key="issue.id" type="button" :class="[$style.issue, $style.press]" @click="go(issue.path)">
		<span :class="$style.issueMeta"><span :class="$style.num">{{ issue.no }}</span><span v-if="issue.status" :class="$style.pill">{{ issue.status }}</span><span>{{ issue.kind }}</span></span>
		<span :class="$style.issueTitle">{{ issue.title }}</span>
		<span :class="$style.steps" role="img" :aria-label="issue.stepsLabel"><span v-for="step in 4" :key="step" :data-on="step <= issue.reached"></span></span>
	</button>
</div>

<div v-else-if="kind === 'notices' && host?.home" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.list, $style.flush]" data-home-extra="notices">
	<div :class="[$style.head, $style.flushHead]">
		<h2 :class="[$style.title, $style.fill]" data-season-heading><span :class="$style.titleLine"><span :class="$style.titleText">{{ HATASK_COMPACT_HEADINGS.notices }}</span><span v-if="data.unread.value" :class="[$style.circ, $style.circAccent]" data-season-count="fill">{{ data.unread.value > 99 ? '99+' : data.unread.value }}</span></span></h2>
		<button type="button" :class="[$style.all, $style.press]" @click="host.home.notifications()">ALL</button>
	</div>
	<p v-if="data.notices.status === 'error'" :class="[$style.state, $style.pad]" role="alert">{{ extraCopy.couldNotLoad }}<button type="button" @click="data.loaders.notices()">{{ extraCopy.retry }}</button></p>
	<p v-else-if="data.notices.status === 'ready' && !data.notices.data.length" :class="[$style.state, $style.pad]">{{ extraCopy.noNewNotifications }}</p>
	<button v-for="notice in data.notices.data" :key="notice.id" type="button" :class="[$style.notice, $style.press]" @click="openNotice(notice)">
		<img v-if="notice.avatarUrl" :class="$style.avatar" :src="notice.avatarUrl" alt="" loading="lazy" decoding="async">
		<span v-else :class="$style.avatar" aria-hidden="true">{{ notice.initial }}</span>
		<span :class="$style.noticeCopy"><span><b>{{ notice.name }}</b><span v-if="notice.what" :class="$style.what">{{ notice.what }}</span></span><small v-if="notice.snippet">{{ notice.snippet }}</small></span>
		<span :class="$style.age">{{ hataNoticeAge(notice.createdAt, now) }}</span>
	</button>
</div>

<div v-else-if="kind === 'reading' && host?.home" data-kyu-card="after" data-kyu-static :class="$style.card" data-home-extra="reading">
	<!-- 旗鯖fork(2026-12-02): ハタキュテーマの PC では、右下で本を読むハタキュ -->
	<HataKyuArt :class="$style.kyuWide" name="readingBook" spot="sticker" size="54px" bottom="4px" right="50px"/>
	<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.reading }}</h2><button type="button" :class="[$style.iconButton, $style.press]" :aria-label="extraCopy.recordHatady" :title="extraCopy.record" @click="host.home.create('hatady', 'activity')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
	<p v-if="data.reading.status === 'error'" :class="$style.state" role="alert">{{ extraCopy.couldNotLoad }}<button type="button" @click="data.loaders.reading()">{{ extraCopy.retry }}</button></p>
	<template v-else-if="book">
		<button type="button" :class="[$style.book, $style.press]" @click="go(book.path)">
			<span :class="$style.cover" aria-hidden="true"><HyBookCover :title="book.title" :author="book.author" :colorIndex="book.coverColorIndex" :width="28" :showTitle="false"/></span>
			<span :class="$style.bookCopy"><b>{{ book.title }}</b><small v-if="pageLabel" :class="$style.num">{{ pageLabel }}</small></span>
		</button>
		<div v-if="book.progress != null" :class="$style.progress" role="img" :aria-label="extraCopyX.readUp({ progress: book.progress })"><div :style="{ width: `${book.progress}%` }"></div></div>
	</template>
	<button v-else-if="data.reading.status === 'ready'" type="button" :class="[$style.chip, $style.press]" @click="go(HATAGOES_HOME_PATHS.reading)">{{ extraCopy.openBookshelf }}</button>
</div>

<div v-else-if="kind === 'support' && host?.home && support?.visible" data-kyu-card="after" data-kyu-static :class="$style.card" data-home-extra="support">
	<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>Server Support</h2><span v-if="support.showStatus && supporter" :class="$style.pill">{{ extraCopy.supporting }}</span></div>
	<div :class="$style.supportRow">
		<a v-for="link in support.community" :key="link.url" :class="[$style.community, $style.press]" :href="link.url" target="_blank" rel="noopener noreferrer" :aria-label="link.label" :title="link.label"><i :class="hataCommunityIcon(link.url)" aria-hidden="true"></i></a>
		<span :class="$style.fill"></span>
		<button v-if="support.benefitsButton" type="button" :class="[$style.chip, $style.press]" @click="go('/hatask?tab=support')">{{ extraCopy.supporterPerks }}</button>
	</div>
</div>

<button v-else-if="kind === 'login' && host?.home && login" type="button" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.login, $style.press]" :aria-label="extraCopyX.loginDays({ days: login.days })" data-home-extra="login" @click="go('/my/achievements')">
	<span :class="$style.loginIcon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/></svg></span>
	<span :class="$style.loginBody">
		<span :class="$style.loginLine"><span :class="[$style.loginDays, $style.num]">{{ login.days }}</span><span>{{ extraCopy.loginDaysSuffix }}<template v-if="loginRank">{{ ' ' + extraCopyX.loginRank({ loginRank }) }}</template></span></span>
		<span v-if="login.next" :class="$style.loginBar" role="img" :aria-label="extraCopyX.nextAchievement({ left: login.next.left })"><span :style="{ width: `${login.next.ratio * 100}%` }"></span></span>
	</span>
</button>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { HataHomeNotice } from '@/utility/hata-home-notices.js';
import { HATASK_COMPACT_HEADINGS } from '@/utility/hatask-home-layout.js';
import HyBookCover from '@/components/HyBookCover.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import HataskHomeEmpty from '@/components/hatask/HataskHomeEmpty.vue';
import { $i } from '@/i.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { HATAGOES_HOME_PATHS } from '@/utility/hatagoes-home.js';
import { hataIssueView, useHataHomeData } from '@/utility/hata-home-data.js';
import { hataNoticeAge } from '@/utility/hata-home-notices.js';
import { hataLoginProgress } from '@/utility/hatask-new-home.js';
import { hataCommunityIcon, loadHataAppsExtras } from '@/utility/hata-apps-carousel.js';
import type { HataSupportColumn } from '@/utility/hata-apps-carousel.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const extraCopy = i18n.ts._hata._hatask._homeExtra;
const extraCopyX = i18n.tsx._hata._hatask._homeExtra;

const props = withDefaults(defineProps<{
	kind: 'feed' | 'notices' | 'reading' | 'login' | 'support';
	/** ホームが見えているあいだ。見え始めたときに読み直す */
	active?: boolean;
}>(), { active: true });

const host = inject(HATA_GOES_HOST, null);
const data = useHataHomeData();
const feedMenu = ref(false);
const now = ref(new Date());
let clockTimer: number | undefined;

const feedVisible = computed(() => !(data.issues.status === 'ready' && data.issues.data?.unavailable));
const issueViews = computed(() => (data.issues.data?.rows ?? []).map(hataIssueView).slice(0, 3));
const book = computed(() => data.reading.data?.rows[0] ?? null);
const pageLabel = computed(() => book.value?.currentPage != null ? `P.${book.value.currentPage}${book.value.totalPages ? ` / ${book.value.totalPages}` : ''}` : '');
const login = computed(() => {
	const days = ($i as { loggedInDays?: unknown } | null)?.loggedInDays;
	return typeof days === 'number' && days > 0 ? hataLoginProgress(days) : null;
});

// 段階④: 支援の欄（中身はコントロールパネル「Apps のカルーセル」）。支援しているかは支援情報の API で見る。
const support = ref<HataSupportColumn | null>(null);
const supporter = ref(false);
// 段階④: ログイン日数のサーバー内の順位（既存の hata/login-ranking）。取れなければ出さない。
const loginRank = ref<number | null>(null);

async function loadSupport(): Promise<void> {
	try {
		const { support: column } = await loadHataAppsExtras();
		support.value = column;
		if (column.visible && column.showStatus) supporter.value = (await misskeyApi('hatask/support/show', {})).isSupporter === true;
	} catch { /* 読めないときは欄を出さない */ }
}

async function loadLoginRank(): Promise<void> {
	try {
		const { rank } = await misskeyApi('hata/login-ranking', {});
		loginRank.value = typeof rank === 'number' && rank > 0 ? rank : null;
	} catch { /* 順位が取れなくても日数は出す */ }
}

function go(path: string): void { host?.home?.navigate(path); }

// 段階⑥：HataFeed の＋。開いたときに、自分の絵文字申請のうち審査待ちの数と、管理の権限（HataFeed の既存の判定）を読む
const emojiPending = ref(0);
const feedStaff = ref(false);

async function loadFeedMenu(): Promise<void> {
	try {
		const [available, own] = await Promise.all([
			misskeyApi('hata/feedback/available', {}),
			misskeyApi('hata/feedback/emoji-requests', { mine: true, limit: 20 }),
		]);
		feedStaff.value = available.isStaff === true;
		emojiPending.value = (own as { status?: string }[]).filter(request => request.status === 'pending').length;
	} catch { /* 読めないときは数と管理の行を出さない（イシュー・絵文字申請・申請の状況は出す） */ }
}

function toggleFeedMenu(): void {
	feedMenu.value = !feedMenu.value;
	if (feedMenu.value) void loadFeedMenu();
}

/** 申請の状況は HataFeed の絵文字（自分の申請）で見る */
function openOwnEmoji(): void {
	feedMenu.value = false;
	host?.home?.create('hatafeed', 'ownEmoji');
}

function openNotice(notice: HataHomeNotice): void {
	if (notice.path) go(notice.path);
	else host?.home?.notifications();
}

function load(): void {
	if (!host?.home) return;
	if (props.kind === 'feed') void data.loaders.issues();
	else if (props.kind === 'notices') void data.loaders.notices();
	else if (props.kind === 'reading') void data.loaders.reading();
	else if (props.kind === 'support') void loadSupport();
	else if (props.kind === 'login' && login.value) void loadLoginRank();
}

watch(() => props.active, active => { if (active) load(); }, { immediate: true });

onMounted(() => {
	if (props.kind === 'notices') clockTimer = window.setInterval(() => { now.value = new Date(); }, 60_000);
});

onBeforeUnmount(() => { window.clearInterval(clockTimer); });
</script>

<style lang="scss" module>
// HataskNewHome のカードと同じ寸法・色（--hl-*）。
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

/* 旗鯖fork(2026-12-02): ハタキュの絵のうち、PC の広いカードにだけ置くもの（スマホの細いカードではボタンに重なる） */
@media (max-width: 699px) {
	.kyuWide { display: none !important; }
}

.card {
	box-sizing: border-box;
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px 14px;
	background: var(--hl-panel);
	border: 1px solid var(--hl-line);
	border-radius: 20px;
	color: var(--hl-text);
	font: inherit;
	text-align: left;
}

.list { gap: 4px; }
.flush { padding: 0 0 6px; gap: 0; overflow: hidden; }
.flushHead { padding: 12px 14px 8px; }
.pad { padding: 0 14px 10px; }

.head { display: flex; align-items: center; gap: 6px; }
.fill { flex: 1; min-width: 0; }

.title {
	margin: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	font-family: Righteous, sans-serif !important;
	font-weight: 400 !important;
	font-synthesis: none;
	font-size: 16px;
	letter-spacing: 0.02em;
	// 細い列でも見出しは折り返さない（「Notificatio／ns」と折り返していた 2026-11-18）
	white-space: nowrap;
}

// 旗鯖fork(2026-12-13 前からあったこと): 細い列（5 列のホームの幅 1100px 前後でカード 185px）で、HataFeed の件数の丸が「ALL」に重なっていた。
// 見出しは折り返さず、幅を 0 まで縮められる（.fill）ので、入りきらない分が右のボタンの上にはみ出していた。
// 字と件数は 1 行の入れ物に入れ、入りきらないときは件数が 2 行目に回って隠れる（HataFeed の件数は下に並ぶ件数と同じ。通知の未読はナビの鐘にもある）。
// 字も入りきらなければ「…」で切る。ボタンの上には何も重ねない。
// 季節の見出しの模様（h2::before）が先に縮むよう、入れ物は縮ませず、見出しの幅を超えないようにする（縮ませると、1px 足りないだけで件数が消えていた）
.titleLine {
	flex: none;
	max-width: 100%;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	column-gap: 8px;
	height: 20px;
	overflow: hidden;
}

.titleText {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	line-height: 20px;
}

.circ {
	flex: none;
	min-width: 20px;
	height: 20px;
	padding: 0 6px;
	box-sizing: border-box;
	border-radius: 999px;
	background: var(--hl-line);
	color: var(--hl-sub);
	font-size: 11px;
	line-height: 20px;
	text-align: center;
}

.circAccent { background: var(--hl-accent); color: var(--hl-on-accent); }
.num { font-family: Righteous, sans-serif; font-synthesis: none; font-variant-numeric: tabular-nums; }

.all {
	flex: none;
	height: 28px;
	padding: 0 10px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font-family: Righteous, sans-serif !important;
	font-size: 13px;
	letter-spacing: 0.03em;
	cursor: pointer;
}

.iconButton {
	flex: none;
	width: 36px;
	height: 36px;
	margin-right: -6px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	cursor: pointer;
}

// 細い列（5 列のホームの幅 960〜1239px。カードは 185〜230px）では、ボタンの間と「ALL」の左右を詰めて、見出しの字と件数の入る幅を空ける。
// このカードはホーム（HataskNewHome の .root が入れ物 htn）の中に置かれる。シェルの枠へ移したときは効かないが、件数が引っ込むので重ならない
@container htn (min-width: 960px) and (max-width: 1239px) {
	.head { gap: 4px; }
	.all { padding: 0 6px; }
}

.plus { transition: transform 0.3s $ease; }
.plus[data-open='true'] { transform: rotate(45deg); }

.menu { display: flex; flex-wrap: wrap; gap: 6px; }
// 段階⑥：HataFeed の＋の「申請の状況」「申請を確認（管理）」
.ghost { display: inline-flex; align-items: center; gap: 6px; }
.count { color: var(--hl-accent); }
.staff { border-color: var(--hl-accent); color: var(--hl-accent); }

.chip {
	height: 32px;
	padding: 0 12px;
	// 2026-11-19：細い列で「支援特典」が2行に折り返していた
	flex: none;
	white-space: nowrap;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font-size: 13px;
	cursor: pointer;
	align-self: flex-start;
}

.state { margin: 0; color: var(--hl-muted); font-size: 13px; }
.state button { margin-left: 6px; border: 0; background: none; color: var(--hl-accent); cursor: pointer; }

.issue {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 8px 0;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	cursor: pointer;
}

.issueMeta { display: flex; align-items: center; gap: 6px; color: var(--hl-muted); font-size: 11px; }
.pill { padding: 1px 8px; border-radius: 999px; background: var(--hl-accent-soft, var(--hl-line)); color: var(--hl-accent); font-weight: 700; }
.issueTitle { font-size: 13px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.steps {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 3px;

	> span { height: 4px; border-radius: 999px; background: var(--hl-line); }
	> span[data-on='true'] { background: var(--hl-accent); }
}

.notice {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 14px;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	cursor: pointer;
}

.avatar {
	flex: none;
	width: 34px;
	height: 34px;
	border-radius: 999px;
	object-fit: cover;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--hl-line);
	color: var(--hl-sub);
	font-weight: 700;
}

.noticeCopy {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	font-size: 13px;

	> span, > small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	> small { color: var(--hl-muted); }
}

.what { margin-left: 6px; color: var(--hl-sub); }
.age { flex: none; color: var(--hl-muted); font-size: 11px; }

.book {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	cursor: pointer;
}

.cover { flex: none; }

.bookCopy {
	min-width: 0;
	display: flex;
	flex-direction: column;

	> b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	> small { color: var(--hl-muted); font-size: 12px; }
}

.progress {
	height: 6px;
	border-radius: 999px;
	background: var(--hl-line);
	overflow: hidden;

	> div { height: 100%; border-radius: inherit; background: var(--hl-accent); }
}

.login {
	flex-direction: row;
	align-items: center;
	gap: 12px;
	width: 100%;
	cursor: pointer;
}

.loginIcon {
	flex: none;
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
	background: var(--hl-accent-soft, var(--hl-line));
	color: var(--hl-accent);
}

.supportRow { display: flex; align-items: center; gap: 6px; }

.community {
	flex: none;
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	color: var(--hl-text);
	font-size: 20px;
	text-decoration: none;

	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}

.loginBody { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
/* 細い列でも日数の数字は1行のまま。後ろの文は数字の右・下に折り返す（実機で確認 2026-11-18） */
.loginLine { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; color: var(--hl-sub); font-size: 13px; }
.loginDays { flex: none; white-space: nowrap; color: var(--hl-text); font-size: 24px; line-height: 1; }

.loginBar {
	height: 6px;
	border-radius: 999px;
	background: var(--hl-line);
	overflow: hidden;

	> span { display: block; height: 100%; border-radius: inherit; background: var(--hl-accent); }
}

.press { transition: transform 0.3s $ease; }
.press:active { transform: scale(0.97); }
// Safari は段組みの中で transform を持った物を描き損ね、段ごと消える（UI V の板で 2026-12-09。HataskNewHome の data-flow の段組み）
:global(.hg-new-home[data-flow]) .press:active { transform: none; }

button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

// 2026-11-19 利用者の選択「中身を縮めて収める」：統合ホームの5列が低い画面（高さ 800px 以下）のときは、ログイン日数・Hatady などのカードも詰める
// （HataskNewHome の同じ条件の指定と対で使う。コンテナ htn は HataskNewHome のいちばん外側）
@mixin htnExtraCompact {
	.card { gap: 4px; padding-top: 7px; padding-bottom: 7px; }
	.flush { padding-top: 0; padding-bottom: 4px; }
	.flushHead { padding-top: 8px; padding-bottom: 6px; }
	.iconButton { width: 30px; height: 30px; }
	// ログイン日数の飾りのアイコンは省いて、文を1〜2行に収める
	.loginIcon { display: none; }
	.loginBody { gap: 4px; }
	.loginLine { font-size: 12px; }
	.loginDays { font-size: 20px; }
}
@container htn (min-width: 960px) {
	@media (max-height: 800px) { @include htnExtraCompact; }
}
// 2026-11-19：列が細い（1280px 以下）と文字の折り返しで背が伸びるので、高さ 960px 以下でも同じように詰める（1180×820 の実機で Today 82px・きろく 189px はみ出していた）
@container htn (min-width: 960px) and (max-width: 1280px) {
	@media (max-height: 960px) { @include htnExtraCompact; }
}

@media (prefers-reduced-motion: reduce) {
	.press, .plus { transition: none; }
}
</style>
