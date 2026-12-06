<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの表（キャンバス HataFeedEmojiManagePC の table）。全部の項目をその場で直し、直したところは枠を付ける。PC だけ。
-->
<template>
<div class="hfp-table" role="table" :aria-label="tableCopy.customEmojiTable" :style="{ '--hfp-cols': COLS, '--hfp-min': MIN }">
	<div class="hfp-tr hfp-th" role="row">
		<button type="button" class="hfp-tick" :aria-label="tableCopy.selectAll" @click="state.pickAll()"><span class="hfp-check" :data-on="allPicked"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button>
		<span v-for="item in HEADS" :key="item.label" role="columnheader"><HataFeedIcon :name="item.icon" :size="15" :stroke="2"/>{{ item.label }}</span>
	</div>
	<div v-for="emoji in state.rows" :key="emoji.id" class="hfp-tr hfp-td" role="row" :data-current="state.picked.includes(emoji.id) || undefined" :data-bad="errorOf(emoji) !== '' || undefined" :title="errorOf(emoji) || undefined">
		<button type="button" class="hfp-tick" :aria-label="tableCopyX.selectOne({ name: emoji.name })" :aria-pressed="state.picked.includes(emoji.id)" @click="state.togglePick(emoji.id)"><span class="hfp-check" :data-on="state.picked.includes(emoji.id)"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button>
		<span role="cell" class="hfp-center"><span class="hfp-both"><span><img :src="urlOf(emoji)" alt="" loading="lazy" decoding="async"></span><span><img :src="urlOf(emoji)" alt="" loading="lazy" decoding="async"></span></span></span>
		<span role="cell"><input class="hfp-cell" data-strong="true" type="text" :aria-label="tableCopy.name" maxlength="128" autocapitalize="off" autocomplete="off" spellcheck="false" :value="state.valuesOf(emoji).name" :data-changed="changed(emoji, 'name')" :data-bad="errorOf(emoji) !== '' || undefined" @input="state.patch(emoji.id, { name: textOf($event).trim() })"></span>
		<span role="cell"><HataFeedEmojiCategorySelect cell :modelValue="state.valuesOf(emoji).category" :categories="state.categories" :changed="changed(emoji, 'category')" @update:modelValue="state.patch(emoji.id, { category: $event })"/></span>
		<span role="cell"><input class="hfp-cell" type="text" :aria-label="tableCopy.tags" autocapitalize="off" :value="state.valuesOf(emoji).tags" :data-changed="changed(emoji, 'tags')" @input="state.patch(emoji.id, { tags: textOf($event) })"></span>
		<span role="cell"><input class="hfp-cell" type="text" :aria-label="tableCopy.authorSourceTerms" maxlength="1024" :placeholder="tableCopy.noSource" :value="state.valuesOf(emoji).license" :data-empty="state.valuesOf(emoji).license.trim() === '' || undefined" :data-changed="changed(emoji, 'license')" @input="state.patch(emoji.id, { license: textOf($event) })"></span>
		<span role="cell" class="hfp-center"><HataFeedEmojiToggle :on="state.valuesOf(emoji).isSensitive" :label="tableCopy.sensitive" @toggle="state.patch(emoji.id, { isSensitive: !state.valuesOf(emoji).isSensitive })"/></span>
		<span role="cell" class="hfp-center"><HataFeedEmojiToggle :on="state.valuesOf(emoji).localOnly" :label="tableCopy.useServerOnly" @toggle="state.patch(emoji.id, { localOnly: !state.valuesOf(emoji).localOnly })"/></span>
		<span role="cell"><HataFeedEmojiRoleButton :roles="state.valuesOf(emoji).roles" @change="state.patch(emoji.id, { roles: $event })"/></span>
		<span role="cell" class="hfp-latin" :class="$style.date">{{ emoji.updatedAt ? formatEmojiDay(emoji.updatedAt) : '' }}</span>
	</div>
	<div ref="sentinel" :class="$style.sentinel" aria-hidden="true"></div>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { PortalEmoji, PortalValues } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedEmojiCategorySelect from '@/components/hatafeed/HataFeedEmojiCategorySelect.vue';
import HataFeedEmojiRoleButton from '@/components/hatafeed/HataFeedEmojiRoleButton.vue';
import HataFeedEmojiToggle from '@/components/hatafeed/HataFeedEmojiToggle.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { formatEmojiDay } from '@/utility/hatafeed-emoji-format.js';
import { portalValues } from '@/utility/hatafeed-emoji-portal.js';
import { i18n } from '@/i18n.js';
const tableCopy = i18n.ts._hata._hatafeed._portalTable;
const tableCopyX = i18n.tsx._hata._hatafeed._portalTable;

// 広いときはキャンバスの幅。狭いときは MIN（下限の合計）まで縮め、それより狭いときだけ横に送る
const COLS = '44px 92px minmax(150px, 190px) minmax(120px, 150px) minmax(140px, 220px) minmax(180px, 1fr) minmax(112px, 120px) minmax(112px, 120px) minmax(104px, 124px) minmax(64px, 78px)';
const MIN = '1118px';
const HEADS: readonly { label: string; icon: HataFeedIconName }[] = [
	{ label: tableCopy.image, icon: 'image' }, { label: tableCopy.name, icon: 'smile' }, { label: tableCopy.category, icon: 'folder' }, { label: tableCopy.tags, icon: 'tag' }, { label: tableCopy.authorSourceTerms, icon: 'license' },
	{ label: tableCopy.sensitive, icon: 'eyeOff' }, { label: tableCopy.serverOnly, icon: 'homeSmall' }, { label: tableCopy.roles, icon: 'lock' }, { label: tableCopy.updated, icon: 'clock' },
];

const props = defineProps<{ state: HataFeedEmojiPortalState }>();

const sentinel = useTemplateRef('sentinel');
let observer: IntersectionObserver | undefined;

const allPicked = computed(() => props.state.filtered.length > 0 && props.state.filtered.every(emoji => props.state.picked.includes(emoji.id)));

function urlOf(emoji: PortalEmoji): string { return emoji.publicUrl || emoji.originalUrl; }

function textOf(event: Event): string { return (event.target as HTMLInputElement).value; }

function errorOf(emoji: PortalEmoji): string { return props.state.isDirty(emoji.id) ? props.state.nameErrorOf(emoji) || (emoji.id in props.state.failures ? props.state.failures[emoji.id] : '') : ''; }

function changed(emoji: PortalEmoji, key: keyof PortalValues): boolean | undefined { return props.state.isDirty(emoji.id) && props.state.valuesOf(emoji)[key] !== portalValues(emoji)[key] || undefined; }

onMounted(() => {
	if (typeof IntersectionObserver !== 'function' || !sentinel.value) return;
	observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) props.state.showMore(); }, { rootMargin: '400px' });
	observer.observe(sentinel.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style module>
.date { padding-left: 8px; font-size: 12px; color: var(--hl-muted); }

.sentinel { height: 1px; }
</style>
