<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: コンカレのプロフィールのページ（設計書 6.4）。Hataskey のユーザーページ（pages/user/index.vue・home.vue）の配置と部品の見た目に合わせる。
タブは概要・投稿・メディア・アクティビティ。モデレーションのメモ・実績・メモの欄は出さない。フォローのボタンは②で足す。
同意が無い間・つないでいない間は何も読まず、つなぐ案内を出す。絵はどれもメディアプロキシで読む。
-->

<template>
<PageWithHeader>
	<MkStickyContainer>
		<template #header>
			<div v-if="detail" :class="$style.htkPillTabs">
				<div :class="$style.htkPillTabsInner" role="tablist">
					<HataSlidingPill :selected="tab" :activeClass="$style.htkPillTabActive"/>
					<button
						v-for="t in tabs" :key="t.key" type="button" :aria-label="t.title" :title="t.title" class="_button" role="tab" :data-tab="t.key"
						:class="[$style.htkPillTab, { [$style.htkPillTabActive]: tab === t.key }]" :aria-selected="tab === t.key" @click="tab = t.key"
					>
						<HataPillLabel :icon="t.icon" :active="tab === t.key">{{ t.title }}</HataPillLabel>
					</button>
				</div>
			</div>
		</template>
		<div :class="$style.root">
			<div v-if="!consented || (state.initialized && state.status !== 'connected')" :class="$style.empty">
				<i class="concrnt-icon" :class="$style.emptyIcon" aria-hidden="true"></i>
				<p :class="$style.emptyTitle">{{ state.connection ? timelineCopy.checkConnection : timelineCopy.link }}</p>
				<p :class="$style.emptyText">{{ state.error || timelineCopy.linkLead }}</p>
				<MkButton link to="/settings/link/hata?focusSetting=ccProfile" primary rounded>{{ timelineCopy.openSettings }}</MkButton>
			</div>
			<MkLoading v-else-if="!state.initialized || (loading && !detail)"/>
			<div v-else-if="failed" :class="$style.empty" role="alert">
				<p :class="$style.emptyText">{{ copy.failed }}</p>
				<MkButton rounded data-retry @click="load()">{{ copy.retry }}</MkButton>
			</div>
			<div v-else-if="detail" class="_spacer" :style="{ '--MI_SPACER-w': '800px' }">
				<div v-if="tab === 'home'" class="concrntUser" style="container-type: inline-size;">
					<div class="main _gaps">
						<div class="profile _gaps">
							<div :key="`${detail.ccid}/${detail.id}`" class="main _panel">
								<div class="profileBgBlur" :style="bannerStyle" aria-hidden="true"></div>
								<div class="banner-container">
									<div class="banner" :style="bannerStyle"></div>
									<div class="fade"></div>
									<div class="title">
										<div class="name">{{ displayName }}</div>
										<div class="bottom">
											<span v-if="detail.alias" class="username">@{{ detail.alias }}</span>
											<span v-if="detail.domain" class="server"><i class="concrnt-icon" aria-hidden="true"></i>{{ detail.domain }}</span>
										</div>
									</div>
									<!-- Hataskey のユーザーページと同じく、バナーの左上の角（設計書 2）。遅いことがあるので、詳細を出したあとで来たら足す。 -->
									<span v-if="followsYou" class="followed">{{ copy.followsYou }}</span>
									<div class="actions">
										<button v-tooltip="copy.menu" class="menu _button" data-menu :aria-label="copy.menu" @click="menu"><i class="ti ti-dots"></i></button>
										<!-- その人の投稿を探す（設計書 6.10）。CTL に移り、author: の札付きで探すを開く。CTL の探すを出せる画面のときだけ。 -->
										<button v-if="concrntExploreHost" v-tooltip="copy.searchPosts" class="menu _button" data-explore-author :aria-label="copy.searchPosts" @click="searchPosts"><i class="ti ti-search"></i></button>
										<!-- フォローのボタン（②）は、このカプセルに足す。 -->
									</div>
								</div>
								<div class="avatar">
									<img v-if="avatarSrc" class="avatarImg" :src="avatarSrc" alt="" referrerpolicy="no-referrer"/>
									<span v-else class="avatarImg avatarFallback" aria-hidden="true"><i class="ti ti-user"></i></span>
									<button v-if="profileId !== 'main'" v-tooltip="copy.openMain" class="_button subAvatar" data-main-avatar :aria-label="copy.openMain" @click="openMain">
										<img v-if="mainAvatarSrc" :src="mainAvatarSrc" alt="" referrerpolicy="no-referrer"/>
										<i v-else class="ti ti-user" aria-hidden="true"></i>
									</button>
								</div>
								<div class="title">
									<div class="name">{{ displayName }}</div>
									<div class="bottom">
										<span v-if="detail.alias" class="username">@{{ detail.alias }}</span>
										<span v-if="detail.domain" class="server"><i class="concrnt-icon" aria-hidden="true"></i>{{ detail.domain }}</span>
									</div>
								</div>
								<div class="description">
									<!-- 自己紹介はコンカレの記法（CFM）。生の HTML・MFM には渡さない。 -->
									<ConcrntCfm v-if="detail.description" :body="detail.description" :emojis="{}" class="_selectable"/>
									<p v-else class="empty">{{ copy.noDescription }}</p>
								</div>
								<div class="fields">
									<dl v-for="link in detail.links" :key="link.url" class="field">
										<dt class="name"><i class="ti ti-fw" :class="linkKind(link.url).icon" aria-hidden="true"></i> {{ linkKind(link.url).label }}</dt>
										<dd class="value"><a class="link" :href="link.url" target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer">{{ link.title }}</a></dd>
									</dl>
									<dl class="field">
										<dt class="name"><i class="ti ti-id ti-fw" aria-hidden="true"></i> {{ copy.ccid }}</dt>
										<dd class="value">
											<span class="ccid" :title="detail.ccid">{{ shortCcid }}</span>
											<button v-tooltip="copy.copyCcid" class="_button copy" data-copy-ccid :aria-label="copy.copyCcid" @click="copyCcid"><i class="ti ti-copy"></i></button>
										</dd>
									</dl>
									<dl v-if="detail.profiles.length > 1" class="field">
										<dt class="name"><i class="ti ti-users ti-fw" aria-hidden="true"></i> {{ copy.profiles }}</dt>
										<dd class="value">
											<span class="chips">
												<MkA
													v-for="item in detail.profiles" :key="item.id" class="chip" data-profile-chip
													:to="concrntUserPath(detail.ccid, item.id)" :aria-current="item.id === profileId ? 'page' : undefined"
												>{{ item.id === 'main' ? copy.mainProfile : (item.name || item.id) }}</MkA>
											</span>
										</dd>
									</dl>
									<dl v-if="startedText" class="field">
										<dt class="name"><i class="ti ti-calendar ti-fw" aria-hidden="true"></i> {{ copy.startedAt }}</dt>
										<dd class="value">{{ startedText }}</dd>
									</dl>
								</div>
								<!-- 数が読めない欄は出さない（0 と出さない）。コンカレには投稿の総数が無い。 -->
								<div v-if="detail.followingCount !== null || detail.followersCount !== null" class="status">
									<div v-if="detail.followingCount !== null"><b>{{ formatCount(detail.followingCount) }}</b><span>{{ copy.following }}</span></div>
									<div v-if="detail.followersCount !== null"><b>{{ formatCount(detail.followersCount) }}</b><span>{{ copy.followers }}</span></div>
								</div>
							</div>
						</div>

						<div class="contents _gaps">
							<MkContainer>
								<template #icon><i class="ti ti-photo"></i></template>
								<template #header>{{ copy.media }}</template>
								<div :class="$style.mediaBox">
									<MkLoading v-if="feeds.media.loading && !feeds.media.loaded"/>
									<div v-else-if="gridItems.length" :class="$style.mediaGrid" data-media-grid>
										<button
											v-for="item in gridItems" :key="item.key" class="_button" :class="$style.mediaCell"
											:aria-label="item.cover ? coverCopy[item.cover].label : copy.openPost" :data-cover="item.cover ?? undefined" @click="openPost(item.uri)"
										>
											<span v-if="item.cover" :class="$style.mediaCover" aria-hidden="true"><i :class="coverCopy[item.cover].icon"></i><span>{{ coverCopy[item.cover].text }}</span></span>
											<img v-else-if="item.src" :class="$style.mediaImg" :src="item.src" :alt="item.alt ?? ''" loading="lazy" referrerpolicy="no-referrer"/>
											<span v-else :class="$style.mediaCover"><i class="ti ti-player-play" aria-hidden="true"></i></span>
										</button>
									</div>
									<p v-else :class="$style.boxEmpty">{{ copy.noMedia }}</p>
									<MkButton v-if="gridItems.length" rounded :class="$style.showAll" @click="tab = 'media'">{{ copy.showAllMedia }} <i class="ti ti-arrow-right" aria-hidden="true"></i></MkButton>
								</div>
							</MkContainer>
							<MkContainer>
								<template #icon><i class="ti ti-pencil"></i></template>
								<template #header>{{ copy.posts }}</template>
								<div :class="$style.recent" data-recent>
									<MkLoading v-if="feeds.posts.loading && !feeds.posts.loaded"/>
									<template v-else-if="recent.length">
										<ConcrntNote v-for="message in recent" :key="message.uri" :message="message" :visualMode="visualMode" @update="replace"/>
									</template>
									<p v-else :class="$style.boxEmpty">{{ copy.noPosts }}</p>
								</div>
							</MkContainer>
						</div>
					</div>
				</div>
				<div v-else :class="$style.feed">
					<MkInfo v-if="currentFeed.unavailable" role="status">{{ timelineCopyX.unavailable({ unavailable: currentFeed.unavailable }) }}</MkInfo>
					<MkLoading v-if="currentFeed.loading && !currentFeed.items.length"/>
					<div v-else-if="currentFeed.failed && !currentFeed.items.length" :class="$style.empty" role="alert">
						<p :class="$style.emptyText">{{ copy.timelineFailed }}</p>
						<MkButton rounded @click="loadFeed(tab as FeedKind)">{{ copy.retry }}</MkButton>
					</div>
					<p v-else-if="!currentFeed.items.length" :class="$style.boxEmpty">{{ emptyText }}</p>
					<div v-else :class="$style.notes" data-tab-notes>
						<ConcrntNote v-for="message in currentFeed.items" :key="message.uri" :class="$style.note" :message="message" :visualMode="visualMode" @update="replace"/>
					</div>
					<button
						v-if="currentFeed.next && currentFeed.items.length" v-appear="prefer.s.enableInfiniteScroll ? () => loadFeed(tab as FeedKind, true) : null"
						class="_button" :class="$style.more" data-more :disabled="currentFeed.loading" @click="loadFeed(tab as FeedKind, true)"
					>
						<MkLoading v-if="currentFeed.loading" :inline="true"/><span v-else>{{ copy.more }}</span>
					</button>
				</div>
			</div>
		</div>
	</MkStickyContainer>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onMounted, provide, reactive, ref, watch } from 'vue';
import type { ConcrntMessage, ConcrntProfileDetail } from '@/utility/concrnt/types.js';
import MkButton from '@/components/MkButton.vue';
import MkContainer from '@/components/MkContainer.vue';
import MkInfo from '@/components/MkInfo.vue';
import HataSlidingPill from '@/components/HataSlidingPill.vue';
import HataPillLabel from '@/components/HataPillLabel.vue';
import ConcrntNote from '@/components/concrnt/ConcrntNote.vue';
import ConcrntCfm from '@/components/concrnt/ConcrntCfm.vue';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { prefer } from '@/preferences.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { versatileLang } from '@/utility/intl-const.js';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { concrntState as state, initializeConcrnt, runConcrntAction } from '@/utility/concrnt/runtime.js';
import { concrntExploreHost, concrntPostListKey, concrntUserPath, openConcrntExplore, openConcrntMessage } from '@/utility/concrnt/composer.js';
import { concrntCwOf, concrntDisplayName, concrntDriveFiles, concrntMediaIsSensitive } from '@/utility/concrnt/content.js';
import { shouldHideFileByDefault } from '@/utility/sensitive-file.js';
import { concrntAvatarUrl, concrntBannerUrl } from '@/utility/concrnt/media.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._concrnt._userPage;
const timelineCopy = i18n.ts._hata._concrnt._timeline;
const timelineCopyX = i18n.tsx._hata._concrnt._timeline;

type Tab = 'home' | FeedKind;
type FeedKind = 'posts' | 'media' | 'activity';
interface Feed { items: ConcrntMessage[]; next: string | null; loading: boolean; loaded: boolean; failed: boolean; unavailable: number }

const props = defineProps<{
	ccid: string;
	/** 省くと main。 */
	profile?: string;
}>();

const router = useRouter();
// ページの中のカードからの返信・引用は、ホームだけを既定にする（共有の選びはここに見えていない。裁定 29）。
provide(concrntPostListKey, computed(() => ''));
const profileId = computed(() => props.profile || 'main');
const tab = ref<Tab>('home');
const tabs = computed<{ key: Tab; title: string; icon: string }[]>(() => [
	{ key: 'home', title: copy.overview, icon: 'ti ti-home' },
	{ key: 'posts', title: copy.posts, icon: 'ti ti-pencil' },
	{ key: 'media', title: copy.media, icon: 'ti ti-photo' },
	{ key: 'activity', title: copy.activity, icon: 'ti ti-activity' },
]);

const consented = computed(() => hasConcrntConsent());
const detail = ref<ConcrntProfileDetail | null>(null);
const mainAvatarUrl = ref<string | undefined>();
const followsYou = ref(false);
const loading = ref(false);
const failed = ref(false);
const emptyFeed = (): Feed => ({ items: [], next: null, loading: false, loaded: false, failed: false, unavailable: 0 });
const feeds = reactive<Record<FeedKind, Feed>>({ posts: emptyFeed(), media: emptyFeed(), activity: emptyFeed() });
let request = 0;

const visualMode = computed(() => (prefer.r['simpleUi.deckMode']?.value ?? false) ? 'hataskey-deck' as const : 'hataskey-normal' as const);
const displayName = computed(() => concrntDisplayName(detail.value?.name));
const avatarSrc = computed(() => concrntAvatarUrl(detail.value?.avatarUrl));
const mainAvatarSrc = computed(() => concrntAvatarUrl(mainAvatarUrl.value));
const bannerStyle = computed(() => {
	const src = concrntBannerUrl(detail.value?.bannerUrl);
	return src ? { backgroundImage: `url(${JSON.stringify(src)})` } : {};
});
const shortCcid = computed(() => {
	const ccid = detail.value?.ccid ?? '';
	return ccid.length > 16 ? `${ccid.slice(0, 10)}…${ccid.slice(-4)}` : ccid;
});

const numberFormatter = new Intl.NumberFormat(versatileLang);
const formatCount = (value: number): string => numberFormatter.format(value);
const dateFormatter = new Intl.DateTimeFormat(versatileLang, { year: 'numeric', month: '2-digit', day: '2-digit' });
const startedText = computed(() => {
	const value = detail.value?.startedAt;
	const date = value ? new Date(value) : null;
	return date && Number.isFinite(date.getTime()) ? dateFormatter.format(date) : '';
});

const currentFeed = computed(() => feeds[tab.value === 'home' ? 'posts' : tab.value]);
const emptyText = computed(() => tab.value === 'media' ? copy.noMedia : tab.value === 'activity' ? copy.noActivity : copy.noPosts);
const recent = computed(() => feeds.posts.items.slice(0, 2));

type Cover = 'cw' | 'sensitive' | 'hidden';
const coverCopy: Record<Cover, { icon: string; text: string; label: string }> = {
	cw: { icon: 'ti ti-eye-off', text: copy.cw, label: copy.openCwPost },
	sensitive: { icon: 'ti ti-eye-exclamation', text: copy.sensitive, label: copy.openSensitivePost },
	hidden: { icon: 'ti ti-eye-off', text: copy.hidden, label: copy.openHiddenPost },
};

/**
 * 概要のメディアの格子（6 列で 1 段）。覆った絵は読まない。サムネイルの無い動画も読まずに印だけ出す。
 * 覆いは投稿のカードと同じ決まり：CW は「CW を常に開く」でない限り覆い（ConcrntNote）、
 * センシティブ・「常に隠す」・データセーバーは shouldHideFileByDefault（ConcrntMediaList）。
 */
const gridItems = computed(() => feeds.media.items.flatMap(message => {
	const cw = Boolean(concrntCwOf(message)) && !prefer.s.alwaysShowCw;
	const files = concrntDriveFiles(message, message.media.map(media => ({ ...media, sensitive: concrntMediaIsSensitive(message, media) })));
	return files.map(file => {
		const cover: Cover | null = cw ? 'cw' : shouldHideFileByDefault(file) ? (file.isSensitive ? 'sensitive' : 'hidden') : null;
		return { key: file.id, uri: message.uri, cover, alt: file.comment, src: cover ? undefined : file.thumbnailUrl ?? undefined };
	});
}).slice(0, 6));

/** リンクの見出し。よく使われるサービスだけブランドの絵にし、ほかは「Web」。 */
function linkKind(url: string): { icon: string; label: string } {
	let host = '';
	try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* 字のまま */ }
	if (host === 'bsky.app') return { icon: 'ti-brand-bluesky', label: 'Bluesky' };
	if (host === 'github.com') return { icon: 'ti-brand-github', label: 'GitHub' };
	if (host === 'x.com' || host === 'twitter.com') return { icon: 'ti-brand-x', label: 'X' };
	if (host === 'youtube.com' || host === 'youtu.be' || host.endsWith('.youtube.com')) return { icon: 'ti-brand-youtube', label: 'YouTube' };
	return { icon: 'ti-link', label: copy.web };
}

function reset(): void {
	detail.value = null;
	mainAvatarUrl.value = undefined;
	followsYou.value = false;
	failed.value = false;
	for (const kind of ['posts', 'media', 'activity'] as const) feeds[kind] = emptyFeed();
}

/** 同意とつながりを確かめてから読む。同意が無い間は、つなぐ処理も読みも始めない。 */
async function load(): Promise<void> {
	if (!hasConcrntConsent()) return;
	await initializeConcrnt();
	if (!hasConcrntConsent() || state.status !== 'connected') return;
	const id = ++request;
	const ccid = props.ccid;
	const profile = profileId.value;
	reset();
	loading.value = true;
	try {
		const result = await runConcrntAction(client => client.getProfileDetail(ccid, profile));
		if (id !== request) return;
		detail.value = result;
	} catch {
		if (id === request) failed.value = true;
		return;
	} finally {
		if (id === request) loading.value = false;
	}
	// ここからは飾り。読めなくてもページは止めない。
	// 「フォローされています」は、自分あての ack をたどるので遅いことがある。詳細とは別に読み、来たら札を出す（上限・覚えは service）。
	runConcrntAction(client => client.getFollowsYou(ccid))
		.then(value => { if (id === request) followsYou.value = value; })
		.catch(() => { /* 札を出さない */ });
	if (profile !== 'main') {
		runConcrntAction(client => client.getUserProfile(ccid, 'main'))
			.then(main => { if (id === request) mainAvatarUrl.value = main.avatarUrl; })
			.catch(() => { /* 重ねる絵を出さない */ });
	}
	void loadFeed('posts');
	void loadFeed('media');
	if (tab.value === 'activity') void loadFeed('activity');
}

async function loadFeed(kind: FeedKind, more = false): Promise<void> {
	const feed = feeds[kind];
	if (feed.loading || !detail.value || (more && !feed.next)) return;
	const id = request;
	const ccid = props.ccid;
	const profile = profileId.value;
	const cursor = more ? feed.next ?? undefined : undefined;
	feed.loading = true;
	feed.failed = false;
	try {
		const page = await runConcrntAction(client => client.getUserTimeline(ccid, profile, kind, cursor));
		if (id !== request) return;
		const known = new Set(more ? feed.items.map(item => item.uri) : []);
		feed.items = more ? [...feed.items, ...page.items.filter(item => !known.has(item.uri))] : page.items;
		feed.next = page.next;
		feed.unavailable = (more ? feed.unavailable : 0) + page.unavailable;
		feed.loaded = true;
	} catch {
		if (id === request) feed.failed = true;
	} finally {
		if (id === request) feed.loading = false;
	}
}

/** 同じ投稿の差し替え（リアクションのあとなど）。並びの中の同じ URI だけを入れ替え、ほかの投稿は作り直さない。 */
function replace(message: ConcrntMessage): void {
	for (const feed of Object.values(feeds)) {
		const index = feed.items.findIndex(item => item.uri === message.uri);
		if (index >= 0) feed.items.splice(index, 1, message);
	}
}

function copyCcid(): void {
	if (!detail.value) return;
	copyToClipboard(detail.value.ccid);
	os.toast(copy.ccidCopied);
}

function menu(ev: MouseEvent): void {
	const current = detail.value;
	if (!current) return;
	os.popupMenu([
		{ text: copy.copyCcid, icon: 'ti ti-copy', action: copyCcid },
		{ type: 'divider' },
		{ text: copy.openInConcrnt, icon: 'ti ti-external-link', action: () => { window.open(current.webUrl, '_blank', 'noopener,noreferrer'); } },
	], (ev.currentTarget ?? ev.target) as HTMLElement);
}

/** CTL に移り、この人（CCID）の投稿を探す。札の見出しは表示名。 */
function searchPosts(): void {
	void openConcrntExplore({ target: 'posts', filters: [{ kind: 'author', value: props.ccid }], labels: { [props.ccid]: displayName.value } });
}

function openMain(): void {
	router.pushByPath(concrntUserPath(props.ccid));
}

function openPost(uri: string): void {
	void openConcrntMessage(uri, router);
}

watch(tab, value => {
	if (value !== 'home' && detail.value && !feeds[value].loaded && !feeds[value].loading) void loadFeed(value);
});
watch(() => [props.ccid, profileId.value], () => { void load(); });
watch(() => [state.status, state.busy] as const, ([status, busy]) => {
	if (status === 'connected' && !busy && !detail.value && !loading.value) void load();
});
onMounted(() => { void load(); });

definePage(() => ({
	title: detail.value ? displayName.value : copy.title,
	icon: 'concrnt-icon',
	...(detail.value?.alias ? { subtitle: `@${detail.value.alias}` } : {}),
}));
</script>

<style lang="scss" scoped>
/* pages/user/home.vue の .ftskorzw（プロフィールのカード）と同じ形。コンカレに無い欄（役職・メモ・実績）は持たない。 */
.concrntUser {
	> .main {
		> .profile {
			> .main {
				position: relative;
				overflow: clip;

				> .banner-container {
					position: relative;
					--bannerHeight: 250px;
					height: var(--bannerHeight);
					overflow: clip;

					> .banner {
						width: 100%;
						height: 100%;
						background-size: cover;
						background-color: #4c5e6d;
						background-repeat: repeat-y;
						background-position-x: center;
						background-position-y: 50%;
					}

					> .fade {
						position: absolute;
						bottom: 0;
						left: 0;
						width: 100%;
						height: 78px;
						background: linear-gradient(transparent, rgba(#000, 0.7));
					}

					> .followed {
						position: absolute;
						top: 12px;
						left: 12px;
						padding: 4px 8px;
						color: #fff;
						background: rgba(0, 0, 0, 0.7);
						font-size: 0.7em;
						border-radius: 6px;
					}

					> .actions {
						position: absolute;
						top: 12px;
						right: 12px;
						-webkit-backdrop-filter: var(--MI-blur, blur(8px));
						backdrop-filter: var(--MI-blur, blur(8px));
						background: rgba(0, 0, 0, 0.2);
						padding: 8px;
						border-radius: 24px;

						> .menu {
							vertical-align: bottom;
							height: 31px;
							width: 31px;
							color: #fff;
							text-shadow: 0 0 8px #000;
							font-size: 16px;
						}
					}

					> .title {
						position: absolute;
						bottom: 0;
						left: 0;
						width: 100%;
						padding: 0 0 8px 154px;
						box-sizing: border-box;
						color: #fff;

						> .name {
							margin: -10px;
							padding: 10px;
							line-height: 32px;
							font-weight: bold;
							font-size: 1.8em;
							filter: drop-shadow(0 0 4px #000);
							overflow: hidden;
							white-space: nowrap;
							text-overflow: ellipsis;
						}

						> .bottom > * {
							display: inline-flex;
							align-items: center;
							gap: 4px;
							margin-right: 16px;
							line-height: 20px;
							opacity: 0.8;

							&.username {
								font-weight: bold;
							}
						}
					}
				}

				> .title {
					display: none;
					text-align: center;
					padding: 50px 8px 16px 8px;
					font-weight: bold;
					border-bottom: solid 0.5px var(--MI_THEME-divider);

					> .name {
						overflow-wrap: anywhere;
					}

					> .bottom > * {
						display: inline-flex;
						align-items: center;
						gap: 4px;
						margin-right: 8px;
						opacity: 0.8;
					}
				}

				> .avatar {
					display: block;
					position: absolute;
					top: 170px;
					left: 16px;
					z-index: 2;
					width: 120px;
					height: 120px;

					> .avatarImg {
						display: block;
						box-sizing: border-box;
						width: 100%;
						height: 100%;
						border-radius: 100%;
						object-fit: cover;
						background: var(--MI_THEME-panel);
						box-shadow: 1px 1px 3px rgba(#000, 0.2);
					}

					> .avatarFallback {
						display: grid;
						place-items: center;
						color: var(--MI_THEME-fgTransparentWeak);
						font-size: 48px;
					}

					/* サブプロフィールでは、メインのアイコンを右下に小さく重ねる。 */
					> .subAvatar {
						position: absolute;
						right: -4px;
						bottom: -4px;
						display: grid;
						place-items: center;
						box-sizing: border-box;
						width: 44%;
						height: 44%;
						overflow: hidden;
						border: 3px solid var(--MI_THEME-panel);
						border-radius: 100%;
						background: var(--MI_THEME-panel);
						color: var(--MI_THEME-fgTransparentWeak);

						> img {
							width: 100%;
							height: 100%;
							object-fit: cover;
						}

						&:focus-visible {
							outline: 2px solid var(--MI_THEME-focus);
							outline-offset: 2px;
						}
					}
				}

				> .description {
					padding: 24px 24px 24px 154px;
					font-size: 0.95em;
					white-space: pre-wrap;
					overflow-wrap: anywhere;

					> .empty {
						margin: 0;
						opacity: 0.5;
					}
				}

				> .fields {
					padding: 24px;
					font-size: 0.9em;
					border-top: solid 0.5px var(--MI_THEME-divider);

					> .field {
						display: flex;
						padding: 0;
						margin: 0;
						align-items: center;

						&:not(:last-child) {
							margin-bottom: 8px;
						}

						> .name {
							width: 30%;
							overflow: hidden;
							white-space: nowrap;
							text-overflow: ellipsis;
							font-weight: bold;
							text-align: center;
						}

						> .value {
							display: flex;
							align-items: center;
							gap: 4px;
							width: 70%;
							min-width: 0;
							overflow: hidden;
							white-space: nowrap;
							text-overflow: ellipsis;
							margin: 0;

							> .link {
								overflow: hidden;
								text-overflow: ellipsis;
								color: var(--MI_THEME-link);
							}

							> .ccid {
								font-family: Fira code, Fira Mono, Consolas, Menlo, Courier, monospace;
								font-size: 0.95em;
							}

							> .copy {
								display: inline-grid;
								place-items: center;
								width: 26px;
								height: 26px;
								border-radius: 6px;
								opacity: 0.7;

								&:hover {
									opacity: 1;
									background: var(--MI_THEME-buttonHoverBg);
								}
							}

							> .chips {
								display: flex;
								flex-wrap: wrap;
								gap: 6px;
								white-space: normal;

								> .chip {
									padding: 2px 12px;
									border: solid 1px var(--MI_THEME-divider);
									border-radius: 999px;
									color: var(--MI_THEME-fg);

									&:hover {
										text-decoration: none;
										background: var(--MI_THEME-buttonHoverBg);
									}

									&[aria-current='page'] {
										border-color: var(--MI_THEME-accent);
										color: var(--MI_THEME-accent);
									}
								}
							}
						}
					}
				}

				> .status {
					display: flex;
					padding: 24px;
					border-top: solid 0.5px var(--MI_THEME-divider);

					> div {
						flex: 1;
						text-align: center;

						> b {
							display: block;
							line-height: 16px;
						}

						> span {
							font-size: 70%;
						}
					}
				}
			}
		}
	}
}

@container (max-width: 500px) {
	.concrntUser {
		> .main > .profile > .main {
			> .banner-container {
				--bannerHeight: 140px;
				height: var(--bannerHeight);

				> .fade,
				> .title {
					display: none;
				}
			}

			> .title {
				display: block;
			}

			> .avatar {
				top: 90px;
				left: 0;
				right: 0;
				width: 92px;
				height: 92px;
				margin: auto;
			}

			> .description {
				padding: 16px;
				text-align: center;
			}

			> .fields,
			> .status {
				padding: 16px;
			}
		}
	}
}
</style>

<style lang="scss">
/* 旗鯖fork: Hataskey UI のガラス面（home.vue と同じ）。バナーをぼかしてカードの下に敷く。 */
html:is(.hataGlassUi, [data-hk3-ui]) .concrntUser > .main > .profile > .main {
	background: var(--hk3-glass-soft, color-mix(in srgb, var(--MI_THEME-panel) 70%, transparent));
	-webkit-backdrop-filter: var(--MI-blur, blur(20px)) saturate(1.5);
	backdrop-filter: var(--MI-blur, blur(20px)) saturate(1.5);
}
.concrntUser .profileBgBlur {
	display: none;
}
html:is(.hataGlassUi, [data-hk3-ui]) .concrntUser > .main > .profile > .main > .profileBgBlur {
	display: block;
	position: absolute;
	inset: -60px;
	z-index: 0;
	background-size: cover;
	background-position: center;
	filter: blur(48px) saturate(1.3);
	transform: scale(1.2);
	pointer-events: none;
}
html:is(.hataGlassUi, [data-hk3-ui]).hataProfileNoBannerBg .concrntUser > .main > .profile > .main > .profileBgBlur {
	display: none !important;
}
html:is(.hataGlassUi, [data-hk3-ui]).hataProfileNoBannerBg .concrntUser > .main > .profile > .main {
	background: var(--MI_THEME-panel) !important;
	-webkit-backdrop-filter: none !important;
	backdrop-filter: none !important;
}
html:is(.hataGlassUi, [data-hk3-ui]) .concrntUser > .main > .profile > .main > .profileBgBlur::after {
	content: "";
	position: absolute;
	inset: 0;
	background: color-mix(in srgb, var(--MI_THEME-bg) 72%, transparent);
}
/* ⚠️.profile > .main の直下に子を足したら、このリストにも足す（ぼかしの層の下に隠れないように）。 */
html:is(.hataGlassUi, [data-hk3-ui]) .concrntUser > .main > .profile > .main > :is(.banner-container, .title, .description, .fields, .status) {
	position: relative;
	z-index: 1;
}
</style>

<style lang="scss" module>
.root {
	word-break: auto-phrase;
	line-break: strict;
}

/* pages/user/index.vue のピル型のタブと同じ。 */
.htkPillTabs {
	display: flex;
	justify-content: center;
	padding: 12px 16px;
	/* 旗鯖fork: 「UIにぼかし効果を使用」に従い、オフのときは地の色を足して透けないようにする */
	background: color-mix(in srgb, var(--MI_THEME-bg) var(--hata-no-blur-opacity, 0%), var(--MI-page-controls-background, color-mix(in srgb, var(--MI_THEME-bg) 80%, transparent)));
	backdrop-filter: var(--MI-blur, blur(12px));
	-webkit-backdrop-filter: var(--MI-blur, blur(12px));
	margin-bottom: 8px;
}

.htkPillTabsInner {
	position: relative;
	isolation: isolate;
	display: inline-flex;
	gap: 4px;
	padding: 4px;
	background: var(--MI-page-tabs-background, var(--MI_THEME-panel));
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	max-width: 100%;
	overflow-x: auto;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

.htkPillTab {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: 0 0 auto;
	gap: 0;
	min-width: 38px;
	padding: 6px 12px;
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
	font-weight: 500;
	border-radius: 999px;
	white-space: nowrap;
	transition: background 0.15s, color 0.15s;

	&:hover {
		background: var(--MI_THEME-accentedBg);
	}

	&.htkPillTabActive {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent, #fff);
	}

	i {
		font-size: 1em;
		line-height: 1;
	}
}

.htkPillTabsInner[data-pill-ready] .htkPillTab {
	color: color-mix(in srgb, var(--MI_THEME-fgOnAccent, #fff) calc(var(--hata-pill-cover, 0) * 100%), var(--MI_THEME-fg));
	transition: background 0.15s;

	&.htkPillTabActive {
		background: transparent;
	}
}

.empty {
	display: grid;
	justify-items: center;
	gap: 8px;
	padding: 48px 24px;
	text-align: center;
	text-wrap: balance;
}

.emptyIcon {
	font-size: 32px;
	opacity: 0.6;
}

.emptyTitle {
	margin: 0;
	font-weight: bold;
}

.emptyText {
	margin: 0;
	opacity: 0.75;
	text-wrap: pretty;
}

.mediaBox {
	display: grid;
	gap: 12px;
	padding: 12px;
}

/* 概要のメディアは 6 列の格子（設計書 6.4）。 */
.mediaGrid {
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
	gap: 6px;
}

.mediaCell {
	position: relative;
	aspect-ratio: 1;
	overflow: hidden;
	border-radius: 6px;
	background: var(--MI_THEME-bg);

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: 2px;
	}
}

.mediaImg {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.mediaCover {
	display: grid;
	place-content: center;
	justify-items: center;
	gap: 2px;
	width: 100%;
	height: 100%;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.75em;
}

.showAll {
	justify-self: center;
}

.recent {
	display: grid;
	gap: var(--MI-margin, 12px);
	padding: 8px;
}

.boxEmpty {
	margin: 0;
	padding: 16px;
	text-align: center;
	opacity: 0.6;
}

.feed {
	display: grid;
	gap: var(--MI-margin, 12px);
}

.notes {
	display: grid;
	gap: var(--MI-margin, 12px);
}

.note {
	min-width: 0;
}

.more {
	display: block;
	width: 100%;
	padding: 12px;
	border-radius: var(--MI-radius, 12px);
	background: var(--MI_THEME-panel);

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

@container (max-width: 500px) {
	.mediaGrid {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
}
</style>
