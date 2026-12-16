<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.answer">
	<p v-if="answer.text">{{ answer.text }}</p>
	<ProfileQr v-if="answer.profileQr && $i" :user="$i"/>
	<figure v-if="answer.images?.length" :class="$style.tiles">
		<div v-for="image in answer.images" :key="image.url + image.name"><img :src="image.url" loading="lazy" alt=""/><small>{{ image.name }}</small></div>
	</figure>
	<div v-if="answer.themes?.length" :class="$style.palette">
		<button v-for="theme in answer.themes" :key="theme" type="button" class="_button" :style="hataLookVars(theme)" :disabled="busy" @click="emit('theme', theme)">
			<span></span>{{ HATA_LOOK_NAMES[theme].en }}
		</button>
	</div>
	<article v-for="(preview, index) in answer.notes" :key="preview.note?.id || index" :class="$style.note" :data-deleted="!!preview.deleted">
		<MkNoteSimple v-if="preview.note" :note="preview.note" :enableNoteClick="!preview.deleted"/>
		<div v-else-if="$i" :class="$style.draft">
			<MkAvatar :user="$i" :disableLink="true" :class="$style.avatar"/>
			<div>
				<header>
					<strong class="_ellipsis"><MkUserName :user="$i" rich/></strong><span class="_ellipsis">@{{ $i.username }}</span>
					<small v-if="preview.visibility"><i :class="visibilityIcon(preview.visibility)"></i> {{ visibilityName(preview.visibility) }}</small>
					<small v-if="preview.localOnly"><i class="ti ti-rocket-off"></i> {{ i18n.ts.localOnly }}</small>
				</header>
				<del v-if="preview.previous">{{ preview.previous }}</del>
				<Mfm v-if="preview.text" :text="preview.text" :author="$i" :nyaize="'respect'" :isNote="true"/>
			</div>
		</div>
		<small v-if="preview.deleted" :class="$style.removed">{{ copy.deleted }}</small>
	</article>
	<OrderEditor v-if="answer.order" :draft="answer.order" :busy="busy" @apply="(draft, items) => emit('arrange', draft, items)"/>
	<NotificationCards v-if="answer.notices?.length" :items="answer.notices"/>
	<div v-if="answer.resultFilters?.length" :class="[$style.links, $style.resultFilters]" role="group" :aria-label="i18n.ts._hata._hatask._goesSearch.searchIn">
		<button v-for="filter in answer.resultFilters" :key="filter.label" type="button" class="_button" :aria-pressed="filter.active" :disabled="busy || filter.active" @click="emit('resultPage', filter.intent, filter.label)">
			<Check v-if="filter.active" :size="14" aria-hidden="true"/>{{ filter.label }}
		</button>
	</div>
	<div v-if="answer.table?.rows.length" :data-layout="answer.table.layout" :class="[$style.table, { [$style.apps]: answer.linkedRows }]" tabindex="0" role="region" :aria-label="answer.text">
		<table>
			<thead><tr><th v-for="(column, index) in answer.table.columns" :key="index" scope="col">{{ column }}</th></tr></thead>
			<tbody>
				<tr v-for="(row, n) in answer.table.rows" :key="n">
					<td v-for="(cell, i) in row" :key="i">
						<button v-if="answer.linkedRows && i === 0 && answer.links?.[n]" type="button" class="_button" :class="$style.appLink" @click="follow(answer.links[n])">
							{{ cell }}<ArrowUpRight :size="14" aria-hidden="true"/>
						</button>
						<button v-else-if="answer.exampleRequests && i > 0 && typeof cell === 'string'" type="button" class="_button" :class="$style.example" :disabled="busy" @click="emit('suggest', cell)">{{ cell }}</button>
						<template v-else>{{ cell }}</template>
						<span v-if="i === answer.table.barColumn && typeof cell === 'number'" aria-hidden="true" :class="$style.bar" :style="{ width: (barMax ? Math.max(0, cell) / barMax * 100 : 0) + '%' }"></span>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
	<div v-if="answer.resultPages" :class="$style.links">
		<button v-if="answer.resultPages.previous" type="button" class="_button" :disabled="busy" @click="emit('resultPage', answer.resultPages.previous)"><ChevronLeft :size="15" aria-hidden="true"/>{{ i18n.ts._hata._hatask._main.previousPage }}</button>
		<button v-if="answer.resultPages.next" type="button" class="_button" :disabled="busy" @click="emit('resultPage', answer.resultPages.next)">{{ i18n.ts._hata._hatask._main.nextPage }}<ChevronRight :size="15" aria-hidden="true"/></button>
	</div>
	<div v-if="answer.form" :class="$style.links">
		<span v-if="saved" role="status" :class="$style.saved"><Check :size="16"/>{{ copy.formSaved }}</span>
		<button v-else type="button" class="_button" :class="$style.review" :disabled="busy || opened" @click="openForm">
			{{ answer.form.label }}<ArrowUpRight :size="15"/>
		</button>
	</div>
	<div v-if="otherLinks?.length || suggestions?.length" :class="$style.links">
		<button v-for="(link, index) in otherLinks" :key="index" type="button" class="_button" @click="follow(link)">
			{{ link.label }}<ArrowUpRight :size="14"/>
		</button>
		<button v-for="example in suggestions" :key="example" type="button" class="_button" :disabled="busy" @click="emit('suggest', example)">{{ example }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, ref } from 'vue';
import { ArrowUpRight, Check, ChevronLeft, ChevronRight } from '@lucide/vue';
import { copy } from './core.js';
import type { Answer, Intent, OrderDraft } from './types.js';
import MkNoteSimple from '@/components/MkNoteSimple.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useAppLauncher } from './launch.js';
import { HATA_LOOK_NAMES, hataLookVars } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';

const ProfileQr = defineAsyncComponent(() => import('./ProfileQr.vue'));
const OrderEditor = defineAsyncComponent(() => import('./OrderEditor.vue'));
const NotificationCards = defineAsyncComponent(() => import('./NotificationCards.vue'));
const props = defineProps<{ answer: Answer; busy?: boolean }>();
const emit = defineEmits<{ resultPage: [intent: Intent, filter?: string]; suggest: [value: string]; theme: [theme: HataLookTheme]; arrange: [draft: OrderDraft, items: OrderDraft['items']] }>();
const follow = useAppLauncher();
const opened = ref(false);
const saved = ref(false);
const otherLinks = computed(() => props.answer.linkedRows ? props.answer.links?.slice(props.answer.table?.rows.length) : props.answer.links);
const suggestions = computed(() => props.answer.exampleRequests && props.answer.table ? undefined : props.answer.suggestions);
const barMax = computed(() => {
	const table = props.answer.table;
	const index = table?.barColumn;
	if (!table || index == null) return 0;
	return Math.max(0, ...table.rows.map(row => Number(row[index]) || 0));
});

async function openForm() {
	const form = props.answer.form;
	if (!form || saved.value || opened.value || props.busy) return;
	opened.value = true;
	const launched = await follow({
		label: form.label,
		open: () => form.open(() => { saved.value = true; }, () => { opened.value = false; }),
	});
	if (!launched) opened.value = false;
}

function visibilityIcon(value: string) {
	return 'ti ti-' + (value === 'public' ? 'world' : value === 'home' ? 'home' : value === 'followers' ? 'lock' : 'mail');
}

function visibilityName(value: string) {
	const labels = i18n.ts._visibility;
	return value === 'public' ? labels.public : value === 'home' ? labels.home : value === 'followers' ? labels.followers : labels.specified;
}
</script>

<style lang="scss" module>
.answer { display: grid; gap: 12px; min-width: 0; grid-template-columns: minmax(0, 1fr); margin: 8px 0; overflow-wrap: anywhere; }
.answer p { margin: 0; line-height: 1.78; white-space: pre-wrap; text-wrap: pretty; line-break: strict; }
.links, .tiles, .palette { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.links button, .palette button { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; padding: 8px 12px; background: var(--hl-panel); border: 1px solid var(--hl-line); border-radius: 11px; text-align: left; max-width: 100%; line-height: 1.5; &:hover { background: var(--hl-panel2); border-color: var(--hl-line2); } }
.tiles { margin: 0; align-items: start; }
.tiles > div { display: grid; justify-items: center; max-width: 78px; }
.tiles img { width: 60px; height: 60px; object-fit: contain; }
.tiles small { font-size: 11px; color: var(--hl-sub); }
.palette button { background: var(--hl-bg); background-image: var(--hl-bg-image); color: var(--hl-text); min-height: 45px; font-weight: 600; }
.palette button > span { display: inline-block; width: 16px; height: 16px; background: var(--hl-accent-fill); border-radius: 50%; }
.note { padding: 15px; background: var(--hl-panel); border: 1px solid var(--hl-line); border-radius: 19px; color: var(--hl-text); }
.note[data-deleted=true] { border-color: color-mix(in srgb, var(--MI_THEME-error) 32%, transparent); }
.draft { display: grid; grid-template-columns: 38px minmax(0, 1fr); align-items: start; gap: 12px; line-height: 1.65; }
.avatar { width: 38px; height: 38px; }
.draft header { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; margin-bottom: 5px; }
.draft header span, .draft header small, .draft del { color: var(--hl-sub); font-size: 13px; }
.draft del { display: block; white-space: pre-wrap; }
.removed { display: block; margin: 8px 0 0; color: var(--MI_THEME-error); }
// 例文はその場で入力欄に転記する。数値は棒がなくても読める状態を保つ。
.example {
	display: block; width: 100%; text-align: start; line-height: 1.6; padding: 5px 7px;
	border-radius: 8px; color: var(--hl-text); background: var(--hl-accent-soft); text-wrap: pretty;
	&:hover, &:focus-visible { background: var(--hl-panel2); outline: 1px solid var(--hl-accent); }
}
.appLink {
	display: inline-flex; align-items: center; gap: 3px; min-height: 36px; padding: 4px 6px;
	border-radius: 8px; background: var(--hl-accent-soft); color: var(--hl-text); text-align: left; font-weight: 600;
	overflow-wrap: anywhere; text-wrap: pretty;
	svg { flex: 0 0 auto; }
	&:hover, &:focus-visible { outline: 1px solid var(--hl-accent); }
}
.bar { display: block; height: 4px; margin-block-start: 4px; border-radius: 4px; background: var(--hl-accent); }
.table { max-width: 100%; overflow: auto; border-block: 1px solid var(--hl-line); scrollbar-width: thin; }
.table table { border-collapse: collapse; width: 100%; font-size: 13px; text-align: left; white-space: pre-line; line-height: 1.65; font-variant-numeric: tabular-nums; }
.table tr + tr, .table thead { border-bottom: 1px solid var(--hl-line); }
.table tbody tr + tr { border-top: 1px solid var(--hl-line); }
.table th, .table td { padding: 8px 14px 8px 4px; min-width: 3.5em; vertical-align: top; }
.table th { color: var(--hl-sub); font-weight: 540; white-space: nowrap; }
.table td:last-child { min-width: 6em; }
.apps td { text-wrap: pretty; line-break: strict; }
.apps td:first-child { width: 30%; }
.apps .appLink { max-width: 100%; }
@container (min-width: 561px) {
	.apps[data-layout="results"] td { vertical-align: middle; }
	.apps[data-layout="results"] td:first-child { width: 54%; }
}
// 名前と説明の対応は表のまま、狭い会話欄ではアプリごとに縦に並べる。
@container (max-width: 560px) {
	.apps table, .apps tbody, .apps tr { display: block; }
	.apps thead { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
	.apps td:first-child, .apps td:last-child { display: block; width: auto; min-width: 0; padding: 0 4px; }
	.apps tbody tr { padding: 12px 0; border-bottom: 0; }
	.apps td + td { margin-top: 6px; }
	.apps .appLink { padding-inline: 10px; }
}
.saved { display: inline-flex; gap: 6px; align-items: center; color: var(--hl-accent); }
.links.resultFilters {
	gap: 6px;
	button { min-height: 36px; padding: 6px 10px; border-radius: 20px; }
	button[aria-pressed="true"] { opacity: 1; color: var(--hl-text); border-color: var(--hl-accent); background: var(--hl-accent-soft); }
	button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 1px; }
}
.links button.review { background: var(--hl-accent-fill); color: var(--hl-on-accent); border: none; min-height: 42px; }
.links button.review:hover { filter: brightness(.94); }
</style>
