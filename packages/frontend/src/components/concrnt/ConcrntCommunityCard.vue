<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: 探す（設計書 6.10）のコミュニティのカード。バナー（正方形）・名前・説明（2 行まで）・配っているサーバー・30 日の投稿数・
フォロー中の投稿者のアイコン（5 つまで）と、30 日の投稿の推移を細い線で薄く敷く（塗りも光も無し）。右上に絵だけのボタン（リストに足す）。
絵はどれも safeConcrntMediaUrl を通してからメディアプロキシで読む。購読者数はコンカレに数える手段が無いので出さない。
-->

<template>
<div :class="$style.root" data-concrnt-community-card>
	<!-- 旗鯖fork: 押せないとき（リストの窓の中の探す）は、ボタンの役を付けない。 -->
	<component
		:is="openable ? 'button' : 'div'" :type="openable ? 'button' : undefined" :class="[openable ? '_button' : null, $style.open, openable ? null : $style.static]"
		data-concrnt-community-open :aria-label="openable ? hit.name : undefined" @click="openable && emit('open')"
	>
		<img v-if="bannerSrc" :class="$style.thumb" :src="bannerSrc" alt="" decoding="async" loading="lazy" referrerpolicy="no-referrer" data-concrnt-banner>
		<span v-else :class="[$style.thumb, $style.thumbEmpty]" aria-hidden="true"><i class="ti ti-users-group"></i></span>
		<span :class="$style.body">
			<b :class="$style.name">{{ hit.name }}</b>
			<span v-if="hit.description" :class="$style.description">{{ hit.description }}</span>
			<span :class="$style.meta">
				<span v-if="hit.sourceServer" :class="$style.metaItem"><i class="concrnt-icon" :class="$style.serverIcon" aria-hidden="true"></i>{{ hit.sourceServer }}</span>
				<span v-if="hit.postCount30d != null" :class="$style.metaItem">{{ postsText }}</span>
				<span v-if="authors.length" :class="$style.faces" :title="copy.followedAuthors">
					<span v-for="author in authors" :key="author.ccid" :class="$style.face" data-concrnt-author>
						<img v-if="author.src" :src="author.src" alt="" decoding="async" loading="lazy" referrerpolicy="no-referrer">
						<i v-else class="ti ti-user" aria-hidden="true"></i>
					</span>
				</span>
			</span>
		</span>
	</component>
	<svg v-if="sparkPoints" :class="$style.spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" data-concrnt-spark>
		<polyline :points="sparkPoints" fill="none" stroke="currentColor" stroke-width="1.2" vector-effect="non-scaling-stroke"/>
	</svg>
	<span :class="$style.action">
		<button
			type="button" class="_button" :class="$style.actionButton" data-concrnt-add data-concrnt-add-opener
			:data-on="inList && !addOpen ? '' : undefined" :aria-expanded="addOpen" :aria-label="addLabel" :title="addLabel"
			@click.stop="emit('toggleAdd')"
		>
			<i :class="['ti', addOpen ? 'ti-x' : inList ? 'ti-list-check' : 'ti-plus']" aria-hidden="true"></i>
		</button>
	</span>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { ConcrntCommunityHit } from '@/utility/concrnt/explore.js';
import { concrntProxiedMediaUrl } from '@/utility/concrnt/content.js';
import { concrntAvatarUrl } from '@/utility/concrnt/media.js';
import { versatileLang } from '@/utility/intl-const.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._concrnt._explore;
const copyX = i18n.tsx._hata._concrnt._explore;

const props = withDefaults(defineProps<{
	hit: ConcrntCommunityHit;
	/** どれかのリスト（足す先があるときはそのリスト）に入っている。 */
	inList: boolean;
	/** 「リストに足す」の板を開いている（ボタンは × に変わる）。 */
	addOpen: boolean;
	/** フォロー中の投稿者のアイコン（CCID ごと。よそから来た URL のまま。描く前にプロキシを通す）。 */
	authorAvatars?: Record<string, string | undefined>;
	/** 押すとコミュニティを開く（既定）。false ならボタンの役を付けない（足す先があるときの探す）。 */
	openable?: boolean;
}>(), { openable: true, authorAvatars: undefined });

const emit = defineEmits<{
	open: [];
	toggleAdd: [];
}>();

const numberFormatter = new Intl.NumberFormat(versatileLang);
const postsText = computed(() => copyX.posts30d({ n: numberFormatter.format(props.hit.postCount30d ?? 0) }));
// バナーが無ければアイコン。どちらも safeConcrntMediaUrl を通らなければ描かない。
const bannerSrc = computed(() => concrntProxiedMediaUrl(props.hit.banner, 'preview') ?? concrntProxiedMediaUrl(props.hit.icon, 'preview'));
const authors = computed(() => (props.hit.topAuthors ?? []).slice(0, 5).map(ccid => ({ ccid, src: concrntAvatarUrl(props.authorAvatars?.[ccid]) })));
const addLabel = computed(() => props.addOpen ? i18n.ts.close : props.inList ? copy.inList : copy.addToList);

/** 30 日の推移（最後の 30 点）を 100×30 の枠に引く。点が 2 つ未満・全部 0 なら引かない。 */
const sparkPoints = computed(() => {
	const posts = (props.hit.activityHistory?.posts ?? []).slice(-30).map(value => Math.max(0, value));
	const max = Math.max(0, ...posts);
	if (posts.length < 2 || max === 0) return '';
	return posts.map((value, index) => `${(index / (posts.length - 1) * 100).toFixed(1)},${(28 - value / max * 24).toFixed(1)}`).join(' ');
});
</script>

<style lang="scss" module>
.root {
	position: relative;
	min-width: 0;
	overflow: hidden;
	border-radius: 14px;
	background: var(--MI_THEME-panel);
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
	word-break: auto-phrase;
	line-break: strict;
}

.open {
	position: relative;
	z-index: 1;
	display: flex;
	gap: 12px;
	width: 100%;
	min-height: 96px;
	box-sizing: border-box;
	padding: 12px;
	text-align: start;

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; border-radius: 14px; }
}

// 旗鯖fork: 押せないカード（足す先があるときの探す）。＋ だけが動く。
.static {
	cursor: default;
}

.thumb {
	flex: none;
	width: 72px;
	height: 72px;
	border-radius: 10px;
	object-fit: cover;
}

.thumbEmpty {
	display: grid;
	place-items: center;
	background: var(--MI_THEME-buttonBg);
	color: color-mix(in srgb, var(--MI_THEME-fg) 45%, transparent);
	font-size: 24px;
}

.body {
	display: grid;
	flex: 1;
	align-content: start;
	gap: 3px;
	min-width: 0;
	padding-right: 36px;
}

.name {
	overflow: hidden;
	font-size: 15px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.description {
	display: -webkit-box;
	overflow: hidden;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 13px;
	line-height: 1.5;
	text-wrap: pretty;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
}

.meta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 10px;
	margin-top: 4px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 12px;
}

.metaItem {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.serverIcon {
	font-size: 12px;
	opacity: .7;
}

.faces {
	display: inline-flex;
	margin-left: auto;
}

.face {
	display: grid;
	place-items: center;
	width: 20px;
	height: 20px;
	overflow: hidden;
	border-radius: 50%;
	background: var(--MI_THEME-buttonBg);
	box-shadow: 0 0 0 2px var(--MI_THEME-panel);
	font-size: 11px;

	& + & { margin-left: -6px; }

	> img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
}

/* 30 日の推移：塗りも光も無い、細く薄い線。 */
.spark {
	position: absolute;
	right: 0;
	bottom: 0;
	width: 46%;
	height: 34px;
	color: var(--MI_THEME-accent);
	opacity: .22;
	pointer-events: none;
}

.action {
	position: absolute;
	top: 10px;
	right: 10px;
	z-index: 2;
	display: inline-flex;
	border-radius: 999px;
	background: var(--MI_THEME-panel);
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
}

.actionButton {
	display: grid;
	place-items: center;
	width: 30px;
	height: 30px;
	border-radius: 999px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 60%, transparent);

	&:hover { color: var(--MI_THEME-fg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	&[data-on] { color: var(--MI_THEME-accent); }
	&[aria-expanded='true'] { color: var(--MI_THEME-accent); }
}
</style>
