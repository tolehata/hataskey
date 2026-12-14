<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: 探すから開いたコミュニティの TL の頭（設計書 6.10）。バナー・アイコン・名前・サーバーと 30 日の投稿数・説明と、
右に絵だけのカプセル（リストに足す・このコミュニティで検索・…）。絵はどれもメディアプロキシで読む。
30 日の投稿数は TL の文書に無いので、探すのカードから開いたときだけ出す（hit）。
-->

<template>
<section :class="$style.root" data-concrnt-community-head>
	<div :class="$style.banner" :style="bannerStyle"></div>
	<div :class="$style.main">
		<img v-if="iconSrc" :class="$style.icon" :src="iconSrc" alt="" decoding="async" referrerpolicy="no-referrer">
		<span v-else :class="[$style.icon, $style.iconEmpty]" aria-hidden="true"><i class="ti ti-users-group"></i></span>
		<div :class="$style.title">
			<b :class="$style.name">{{ name }}</b>
			<span :class="$style.sub">
				<i class="concrnt-icon" :class="$style.serverIcon" aria-hidden="true"></i>
				<span>{{ server }}</span>
				<template v-if="hit?.postCount30d != null"><span aria-hidden="true">·</span><span>{{ postsText }}</span></template>
			</span>
		</div>
		<span :class="$style.capsule">
			<button
				ref="addButton" type="button" class="_button" :class="$style.capsuleButton" data-concrnt-add-opener
				:aria-expanded="addOpen" :aria-label="addOpen ? i18n.ts.close : copy.addToList" :title="addOpen ? i18n.ts.close : copy.addToList" @click="addOpen = !addOpen"
			>
				<i :class="['ti', addOpen ? 'ti-x' : inList ? 'ti-list-check' : 'ti-plus']" aria-hidden="true"></i>
			</button>
			<span :class="$style.divider" aria-hidden="true"></span>
			<button type="button" class="_button" :class="$style.capsuleButton" data-concrnt-search-here :aria-label="copy.searchHere" :title="copy.searchHere" @click="emit('search', { kind: 'in', value: uri }, name)">
				<i class="ti ti-search" aria-hidden="true"></i>
			</button>
			<span :class="$style.divider" aria-hidden="true"></span>
			<button type="button" class="_button" :class="$style.capsuleButton" :aria-label="copy.moreActions" :title="copy.moreActions" @click="menu">
				<i class="ti ti-dots" aria-hidden="true"></i>
			</button>
		</span>
	</div>
	<p v-if="description" :class="$style.description">{{ description }}</p>
	<p v-else-if="failed" :class="$style.description" role="alert">{{ copy.headFailed }}</p>
	<div v-if="addOpen" ref="popoverHost" :class="$style.popover">
		<ConcrntAddToListPopover :target="uri" :targetName="name" :lists="concrntListState.items" :pins="concrntPinState.items" @editLists="addOpen = false; emit('editLists')"/>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { ConcrntCommunityHit, ConcrntSearchFilter } from '@/utility/concrnt/explore.js';
import type { ConcrntTimelineInfo } from '@/utility/concrnt/types.js';
import ConcrntAddToListPopover from '@/components/concrnt/ConcrntAddToListPopover.vue';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { concrntListState, concrntPinState } from '@/utility/concrnt/composer.js';
import { runConcrntAction } from '@/utility/concrnt/runtime.js';
import { concrntProxiedMediaUrl } from '@/utility/concrnt/content.js';
import { concrntBannerUrl } from '@/utility/concrnt/media.js';
import { concrntWebUrl } from '@/utility/concrnt/service.js';
import { versatileLang } from '@/utility/intl-const.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._concrnt._explore;
const copyX = i18n.tsx._hata._concrnt._explore;

const props = defineProps<{
	uri: string;
	/** 探すのカードから開いたときの中身（30 日の投稿数など。TL の文書を読むまでの仮の見出しにも使う）。 */
	hit?: ConcrntCommunityHit;
}>();

const emit = defineEmits<{
	search: [filter: ConcrntSearchFilter, label: string];
	editLists: [];
}>();

const info = ref<ConcrntTimelineInfo | null>(null);
const failed = ref(false);
const addOpen = ref(false);
const addButton = ref<HTMLElement | null>(null);
const popoverHost = ref<HTMLElement | null>(null);
let request = 0;

const name = computed(() => info.value?.name ?? props.hit?.name ?? '');
const description = computed(() => info.value?.description ?? props.hit?.description ?? '');
const server = computed(() => props.hit?.sourceServer ?? (() => { try { return new URL(props.uri).hostname; } catch { return ''; } })());
const iconSrc = computed(() => concrntProxiedMediaUrl(info.value?.iconUrl ?? props.hit?.icon, 'avatar'));
const bannerStyle = computed(() => {
	const src = concrntBannerUrl(info.value?.banner ?? props.hit?.banner);
	return src ? { backgroundImage: `url(${JSON.stringify(src)})` } : {};
});
const numberFormatter = new Intl.NumberFormat(versatileLang);
const postsText = computed(() => copyX.posts30d({ n: numberFormatter.format(props.hit?.postCount30d ?? 0) }));
const inList = computed(() => concrntListState.items.some(list => list.timelines.includes(props.uri)));

async function load(): Promise<void> {
	const id = ++request;
	info.value = null;
	failed.value = false;
	if (!hasConcrntConsent()) return;
	try {
		const result = await runConcrntAction(client => client.getTimelineInfo(props.uri));
		if (id === request) info.value = result;
	} catch {
		if (id === request) failed.value = true;
	}
}

function menu(ev: MouseEvent): void {
	os.popupMenu([
		{ text: i18n.ts._hata._concrnt._userPage.openInConcrnt, icon: 'ti ti-external-link', action: () => { window.open(concrntWebUrl(props.uri), '_blank', 'noopener,noreferrer'); } },
	], (ev.currentTarget ?? ev.target) as HTMLElement);
}

// ＋ の板は、Esc（変換中を除く）・外を押すと閉じる。開いたボタンは自分で開け閉めする。
function onKeydown(event: KeyboardEvent): void {
	if (!addOpen.value || event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
	event.preventDefault();
	addOpen.value = false;
	addButton.value?.focus();
}

function onPointerdown(event: Event): void {
	const target = event.target as Node | null;
	if (!addOpen.value || !target || popoverHost.value?.contains(target) || addButton.value?.contains(target)) return;
	addOpen.value = false;
}

watch(() => props.uri, () => { addOpen.value = false; void load(); });
onMounted(() => {
	window.document.addEventListener('keydown', onKeydown);
	window.document.addEventListener('pointerdown', onPointerdown, true);
	void load();
});
onBeforeUnmount(() => {
	request++;
	window.document.removeEventListener('keydown', onKeydown);
	window.document.removeEventListener('pointerdown', onPointerdown, true);
});
</script>

<style lang="scss" module>
.root {
	position: relative;
	margin: 0 0 8px;
	border-radius: 14px;
	background: var(--MI_THEME-panel);
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
	word-break: auto-phrase;
	line-break: strict;
}

.banner {
	height: 96px;
	border-radius: 14px 14px 0 0;
	background: var(--MI_THEME-buttonBg) center / cover;
}

.main {
	display: flex;
	align-items: flex-end;
	gap: 12px;
	margin-top: -28px;
	padding: 0 14px;
}

.icon {
	flex: none;
	width: 64px;
	height: 64px;
	border-radius: 14px;
	object-fit: cover;
	box-shadow: 0 0 0 3px var(--MI_THEME-panel);
}

.iconEmpty {
	display: grid;
	place-items: center;
	background: var(--MI_THEME-buttonBg);
	color: color-mix(in srgb, var(--MI_THEME-fg) 45%, transparent);
	font-size: 26px;
}

.title {
	display: grid;
	flex: 1;
	gap: 2px;
	min-width: 0;
	padding-bottom: 2px;
}

.name {
	overflow: hidden;
	font-size: 17px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.sub {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 12px;
}

.serverIcon { font-size: 12px; }

.capsule {
	display: inline-flex;
	flex: none;
	align-items: center;
	align-self: center;
	height: 30px;
	margin-top: 28px;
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

	&:hover { color: var(--MI_THEME-fg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	&[aria-expanded='true'] { color: var(--MI_THEME-accent); }
}

.divider {
	width: 1px;
	height: 14px;
	background: var(--MI_THEME-divider);
}

.description {
	margin: 10px 14px 14px;
	font-size: 14px;
	line-height: 1.6;
	text-wrap: pretty;
}

.popover {
	position: absolute;
	top: 112px;
	right: 14px;
	z-index: 5;
}
</style>
