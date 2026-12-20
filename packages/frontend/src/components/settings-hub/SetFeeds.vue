<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- RSS のフィードの一覧。名前と URL は、離れるか Enter で保存する -->
<template>
<SetRowTools ref="toolsEl" :def="def" :class="$style.root">
	<h3 :class="$style.heading">
		<i :class="icon" aria-hidden="true"></i>{{ label ?? def.label }}
		<span :class="[$style.count, full && $style.full]">{{ feeds.length }}/{{ MAX_FEEDS }}</span>
	</h3>
	<ul v-if="feeds.length > 0" :class="$style.list" :aria-label="def.label">
		<li v-for="(feed, i) in feeds" :key="feed.id" :class="$style.row" :data-feed-id="feed.id">
			<label :class="$style.color" :style="{ '--c': feedColor(feed.color) }">
				<input type="color" :value="feedColor(feed.color)" :aria-label="copy.color({ name: nameOf(feed) })" @change="edit(feed.id, { color: feedColor(($event.target as HTMLInputElement).value) })">
			</label>
			<div :class="$style.fields">
				<input
					type="text"
					:class="[$style.input, $style.name]"
					:value="textOf(feed, 'name')"
					:aria-label="copy.name({ n: String(i + 1) })"
					:placeholder="hostOf(feed.url)"
					maxlength="100"
					data-field="name"
					@input="onInput(feed, 'name', $event)"
					@keydown.enter="onEnter"
					@blur="commit"
				>
				<input
					type="url"
					inputmode="url"
					:class="$style.input"
					:value="textOf(feed, 'url')"
					:aria-label="copy.url({ n: String(i + 1) })"
					:aria-invalid="errorAt(feed) != null"
					maxlength="8192"
					data-field="url"
					@input="onInput(feed, 'url', $event)"
					@keydown.enter="onEnter"
					@blur="commit"
				>
				<p v-if="errorAt(feed) != null" role="alert" :class="$style.error">{{ errorAt(feed) }}</p>
			</div>
			<div :class="$style.actions">
				<button type="button" class="_button" :aria-label="copy.up({ name: nameOf(feed) })" :title="rss.moveUp" :disabled="i === 0" data-action="up" @click="move(feed.id, -1)"><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
				<button type="button" class="_button" :aria-label="copy.down({ name: nameOf(feed) })" :title="rss.moveDown" :disabled="i === feeds.length - 1" data-action="down" @click="move(feed.id, 1)"><i class="ti ti-arrow-down" aria-hidden="true"></i></button>
				<button type="button" class="_button" :aria-label="i18n.tsx._hata._settingsHub._words.remove({ word: nameOf(feed) })" :title="i18n.ts.delete" data-action="remove" @click="remove(feed.id)"><i class="ti ti-x" aria-hidden="true"></i></button>
			</div>
		</li>
	</ul>
	<form v-if="!full" :class="$style.add" novalidate @submit.prevent="add">
		<input
			v-model="newUrl"
			type="url"
			inputmode="url"
			:class="$style.input"
			:aria-label="rss.feedUrl"
			:aria-invalid="newError != null"
			placeholder="https://example.com/feed.xml"
			maxlength="8192"
			data-field="new"
			@input="newError = null"
		>
		<button type="submit" class="_button" :class="$style.submit" :aria-label="i18n.ts.add" :title="i18n.ts.add" :disabled="newUrl.trim() === ''"><i class="ti ti-plus" aria-hidden="true"></i></button>
	</form>
	<p v-if="newError != null" role="alert" :class="$style.error">{{ newError }}</p>
	<p role="status" :class="$style.status">{{ status }}</p>
</SetRowTools>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onDeactivated, ref, useTemplateRef } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type { Feed } from '@/settings/rss-feeds.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { settingChangerKey } from '@/settings/change.js';
import { DEFAULT_FEED_COLOR, feedColor, feedName, isFeedUrl, MAX_FEEDS } from '@/settings/rss-feeds.js';
import { genId } from '@/utility/id.js';

const props = defineProps<{
	def: SettingDef;
	icon: string;
	label?: string;
}>();

const rss = i18n.ts._hata._hataskeyUi3._rss;
const copy = i18n.tsx._hata._settingsHub._ui._feeds;

const changer = inject(settingChangerKey)!;
const toolsEl = useTemplateRef('toolsEl');
const feeds = computed<Feed[]>(() => changer.valueOf(props.def));
const full = computed(() => feeds.value.length >= MAX_FEEDS);
/** 打っている途中の、まだ保存していない字。error があれば、直すまで残す */
const draft = ref<{ id: string; field: 'name' | 'url'; text: string; error?: string } | null>(null);
const newUrl = ref('');
const newError = ref<string | null>(null);
const status = ref('');

function hostOf(url: string): string {
	return URL.canParse(url) ? new URL(url).hostname : url;
}

function nameOf(feed: Feed): string {
	return feed.name || hostOf(feed.url);
}

function textOf(feed: Feed, field: 'name' | 'url'): string {
	return draft.value?.id === feed.id && draft.value.field === field ? draft.value.text : feed[field] ?? '';
}

function errorAt(feed: Feed): string | undefined {
	return draft.value?.id === feed.id ? draft.value.error : undefined;
}

function save(next: Feed[]): void {
	void changer.change(props.def, next);
}

function edit(id: string, change: Partial<Feed>): void {
	save(feeds.value.map(feed => feed.id === id ? { ...feed, ...change } : feed));
}

/** 使えない URL の理由。id は、今その URL を持っている物 */
function urlError(url: string, id?: string): string | undefined {
	if (!isFeedUrl(url)) return rss.invalidUrl;
	if (feeds.value.some(feed => feed.id !== id && feed.url === url.trim())) return i18n.ts._hata._settingsHub._words.duplicate;
	return undefined;
}

function onInput(feed: Feed, field: 'name' | 'url', ev: Event): void {
	draft.value = { id: feed.id, field, text: (ev.target as HTMLInputElement).value };
}

function commit(): void {
	if (draft.value == null || draft.value.error != null) return;
	const { id, field, text } = draft.value;
	const feed = feeds.value.find(other => other.id === id);
	if (feed != null && field === 'url' && text.trim() !== feed.url) {
		const error = urlError(text, id);
		if (error != null) {
			draft.value = { id, field, text, error };
			return;
		}
	}
	draft.value = null;
	if (feed == null) return;
	const value = field === 'url' ? text.trim() : feedName(text);
	if (value !== feed[field]) edit(id, { [field]: value });
}

function onEnter(ev: KeyboardEvent): void {
	// Safari は、変換を決める Enter を、変換が終わったあとに keyCode 229 で届ける
	if (!ev.isComposing && ev.keyCode !== 229) commit();
}

async function focusOn(selector: string): Promise<void> {
	await nextTick();
	(toolsEl.value?.$el as HTMLElement | undefined)?.querySelector<HTMLElement>(selector)?.focus();
}

const actionOf = (id: string, action: string) => `[data-feed-id="${CSS.escape(id)}"] [data-action="${action}"]:not(:disabled)`;

function move(id: string, step: -1 | 1): void {
	const next = [...feeds.value];
	const from = next.findIndex(feed => feed.id === id);
	if (from < 0 || next[from + step] == null) return;
	const [moved] = next.splice(from, 1);
	next.splice(from + step, 0, moved);
	save(next);
	status.value = i18n.tsx._hata._settingsHub._order.moved({ name: nameOf(moved), n: String(from + step + 1) });
	// 端まで動かすと、押したボタンは使えなくなる
	const atEnd = next[from + step * 2] == null;
	void focusOn(actionOf(id, (step < 0) === atEnd ? 'down' : 'up'));
}

function remove(id: string): void {
	const index = feeds.value.findIndex(feed => feed.id === id);
	const rest = feeds.value.filter(feed => feed.id !== id);
	save(rest);
	// 押したボタンは消える
	const next = rest[Math.min(index, rest.length - 1)];
	void focusOn(next == null ? '[data-field="new"]' : actionOf(next.id, 'remove'));
}

function add(): void {
	if (newUrl.value.trim() === '') return;
	newError.value = urlError(newUrl.value) ?? null;
	if (newError.value != null) return;
	const id = genId();
	save([...feeds.value, { id, url: newUrl.value.trim(), color: DEFAULT_FEED_COLOR }]);
	newUrl.value = '';
	void focusOn(`[data-feed-id="${CSS.escape(id)}"] [data-field="name"]`);
}

onDeactivated(commit);
onBeforeUnmount(commit);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	--set-tools-inset: 12px 12px auto auto;
	padding: 14px;
}

.heading {
	@include hub.heading;
}

@include hub.hover {
	.heading {
		padding-right: 34px;
	}
}

.count {
	margin-left: auto;
	color: var(--hl-muted);
	font-size: 12px;
	font-variant-numeric: tabular-nums;
}

.full {
	color: color-mix(in oklab, var(--hl-accent) 70%, var(--hl-text));
}

.list {
	display: grid;
	gap: 8px;
	margin: 0 0 8px;
	padding: 0;
	list-style: none;
}

.row {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr) auto;
	align-items: center;
	gap: 10px;
	padding: 8px 10px;
	border-radius: 14px;
	background: var(--hl-panel2);
}

.color {
	position: relative;
	display: grid;
	place-items: center;
	width: 36px;
	height: 44px;
	cursor: pointer;

	&::before {
		content: '';
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--c);
		box-shadow: inset 0 0 0 1px var(--hl-line2);
	}

	&:has(:focus-visible)::before {
		outline: 2.5px solid var(--hl-accent);
		outline-offset: 2px;
	}

	> input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		opacity: 0;
		cursor: pointer;
	}
}

.fields {
	min-width: 0;
}

.input {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	height: 26px;
	margin: 0;
	padding: 0 6px;
	border: 0;
	border-radius: 7px;
	outline: none;
	background: none;
	color: var(--hl-sub);
	font: inherit;
	font-size: 12px;
	font-weight: 600;
	text-overflow: ellipsis;
	user-select: text;
	-webkit-user-select: text;

	&:focus {
		background: var(--hl-panel);
		box-shadow: inset 0 0 0 2px var(--hl-accent);
		color: var(--hl-text);
	}

	&::placeholder {
		color: var(--hl-muted);
		opacity: 1;
	}
}

.name {
	color: var(--hl-text);
	font-size: 13.5px;
	font-weight: 700;
}

.actions {
	display: flex;
	border-radius: 20px;
	background: var(--hl-panel);
	overflow: clip;

	> button {
		@include hub.control;

		display: grid;
		place-items: center;
		width: 38px;
		height: 40px;
		color: var(--hl-sub);
		font-size: 16px;
		line-height: 1;

		&:focus-visible {
			outline-offset: -4px;
			border-radius: 14px;
		}

		&:hover {
			background: var(--hl-line);
			color: var(--hl-text);
		}

		& + button {
			border-left: 1px solid var(--hl-line);
		}
	}
}

.add {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 4px 4px 4px 10px;
	border: 1.5px dashed var(--hl-line2);
	border-radius: 14px;

	> .input {
		height: 36px;
		font-size: 13.5px;
	}
}

.submit {
	@include hub.round-button;

	color: var(--hl-accent);
}

.error {
	margin: 4px 6px 0;
	color: var(--st-error);
	font-size: 12px;
	line-height: 1.5;
	font-weight: 600;
}

.status {
	@include hub.unseen;

	margin: 0;
}

// 16px より小さいと、iOS は欄に触れたときに画面を拡大する
@include hub.phone {
	.row {
		grid-template-columns: auto minmax(0, 1fr);
	}

	.actions {
		grid-column: 2;
		justify-self: end;

		> button {
			width: 46px;
			height: 44px;
		}
	}

	.input,
	.add > .input {
		height: 34px;
		font-size: 16px;
	}
}
</style>
