<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
絵文字パレットの編集。操作と文は以前の画面（pages/settings/emoji-palette.palette.vue）と同じ。
パレットは、同期・別のタブ・絵文字のメニューの「パレットに追加」でも変わるので、写しを持たず、いつも保存されている値を描き、そこから次の値を作る
-->
<template>
<div class="_gaps_m">
	<section v-for="palette in palettes" :key="palette.id" :class="$style.palette" :data-palette="palette.id">
		<h3 :class="$style.heading"><i class="ti ti-palette" aria-hidden="true"></i>{{ nameOf(palette) }}</h3>
		<Sortable
			:key="`${palette.id}:${round}`"
			tag="ul"
			:modelValue="itemsOf(palette)"
			itemKey="key"
			draggable="[data-emoji-key]"
			:animation="150"
			:delay="100"
			:delayOnTouchOnly="true"
			:ghostClass="$style.ghost"
			:class="$style.emojis"
			:aria-label="nameOf(palette)"
			@end="(ev: DropEvent) => onDropped(palette.id, ev)"
		>
			<template #item="{ element, index }: { element: EmojiItem, index: number }">
				<li :data-emoji-key="element.key">
					<button
						type="button"
						class="_button"
						:class="$style.emoji"
						:aria-label="i18n.tsx._hata._settingsHub._order.grip({ name: element.emoji, n: String(index + 1) })"
						aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
						:title="element.emoji"
						@click="openEmojiMenu(palette.id, element.emoji, $event)"
						@keydown="onKeydown($event, palette.id, element.key, index)"
					>
						<MkCustomEmoji v-if="element.emoji.startsWith(':')" :name="element.emoji" :normal="true" :fallbackToImage="true" :menu="false" :menuReaction="false"/>
						<MkEmoji v-else :emoji="element.emoji" :normal="true" :menu="false" :menuReaction="false"/>
					</button>
				</li>
			</template>
			<template #footer>
				<li>
					<button type="button" class="_button" :class="[$style.emoji, $style.add]" :aria-label="i18n.ts.add" :title="i18n.ts.add" data-palette-add @click="pick(palette.id, $event)">
						<i class="ti ti-plus" aria-hidden="true"></i>
					</button>
				</li>
			</template>
		</Sortable>
		<p :class="$style.caption">{{ i18n.ts.reactionSettingDescription2 }}</p>
		<div class="_buttons">
			<MkButton data-palette-rename @click="rename(palette.id)"><i class="ti ti-pencil"></i> {{ i18n.ts.rename }}</MkButton>
			<MkButton data-palette-copy @click="copy(palette.id)"><i class="ti ti-copy"></i> {{ i18n.ts.copy }}</MkButton>
			<MkButton danger data-palette-paste @click="paste(palette.id)"><i class="ti ti-clipboard"></i> {{ i18n.ts.paste }}</MkButton>
			<MkButton danger iconOnly :aria-label="i18n.ts.delete" :title="i18n.ts.delete" :class="$style.delete" data-palette-delete @click="del(palette.id, $event)"><i class="ti ti-trash"></i></MkButton>
		</div>
	</section>
	<MkButton primary rounded :class="$style.addPalette" data-palette-new @click="save(addPalette(palettes, genId()))"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>
	<p role="status" :class="$style.status">{{ status }}</p>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, ref } from 'vue';
import Sortable from 'vuedraggable';
import type { EmojiPalette } from '@/settings/emoji-palettes.js';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { addPalette, moveEmoji, parsePastedEmojis, removePalette, updatePalette } from '@/settings/emoji-palettes.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { genId } from '@/utility/id.js';

type EmojiItem = { key: string; emoji: string };
type DropEvent = { item: HTMLElement; oldIndex: number; newIndex: number };

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

const changer = inject(settingChangerKey)!;
const def = settingDefs.get('palettes')!;
/** 保存されている値。操作のたびに、ここから次の値を作る */
const palettes = computed<EmojiPalette[]>(() => changer.valueOf(def));
/** 並びの DOM を作り直す合図 */
const round = ref(0);
/** 動かしたことの読み上げ */
const status = ref('');

function save(next: EmojiPalette[]): void {
	void changer.change(def, next);
}

function find(id: string): EmojiPalette | undefined {
	return palettes.value.find(palette => palette.id === id);
}

function nameOf(palette: EmojiPalette): string {
	return palette.name === '' ? `(${i18n.ts.noName})` : palette.name;
}

/** 同じ絵文字が 2 つあっても、札を見分けられるようにする（以前の貼り付けで入った物） */
function itemsOf(palette: EmojiPalette): EmojiItem[] {
	const seen = new Map<string, number>();
	return palette.emojis.map(emoji => {
		const n = seen.get(emoji) ?? 0;
		seen.set(emoji, n + 1);
		return { key: `${emoji}#${n}`, emoji };
	});
}

function setEmojis(id: string, emojis: string[]): void {
	save(updatePalette(palettes.value, id, { emojis }));
}

function move(id: string, key: string, to: number): void {
	const palette = find(id);
	if (palette == null) return;
	const from = itemsOf(palette).findIndex(item => item.key === key);
	if (from < 0 || from === to || to < 0 || to >= palette.emojis.length) return;
	const emoji = palette.emojis[from];
	setEmojis(id, moveEmoji(palette.emojis, from, to));
	status.value = i18n.tsx._hata._settingsHub._order.moved({ name: emoji, n: String(to + 1) });
}

/** つかんでいる間に、ほかの所で並びが変わることがある。番号はそのときの並びとずれるので、放した札と、見えていた場所で動かす */
function onDropped(id: string, { item, oldIndex, newIndex }: DropEvent): void {
	const key = item.dataset.emojiKey!;
	const palette = find(id);
	if (palette == null) return;
	const items = itemsOf(palette);
	// vuedraggable は札の DOM をつかんだときの番号に戻すので、並びが変わっていると Vue の見ている順とずれる
	if (items[oldIndex]?.key !== key) round.value++;
	move(id, key, Math.min(newIndex, items.length - 1));
}

async function focusEmoji(id: string, key: string): Promise<void> {
	await nextTick();
	window.document.querySelector<HTMLElement>(`[data-palette="${CSS.escape(id)}"] [data-emoji-key="${CSS.escape(key)}"] button`)?.focus();
}

function onKeydown(ev: KeyboardEvent, id: string, key: string, index: number): void {
	const step = STEPS[ev.key];
	if (step == null || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	ev.preventDefault();
	move(id, key, index + step);
	// 並べ直すと、フォーカスが外れることがある
	void focusEmoji(id, key);
}

function openEmojiMenu(id: string, emoji: string, ev: MouseEvent): void {
	os.popupMenu([{
		text: i18n.ts.remove,
		action: () => {
			const palette = find(id);
			if (palette != null) setEmojis(id, palette.emojis.filter(other => other !== emoji));
		},
	}], ev.currentTarget as HTMLElement);
}

async function pick(id: string, ev: MouseEvent): Promise<void> {
	const emoji = await os.pickEmoji(ev.currentTarget as HTMLElement, { showPinned: false });
	// 選んでいる間に変わっていることがあるので、今の値に足す
	const palette = find(id);
	if (palette == null || palette.emojis.includes(emoji)) return;
	setEmojis(id, [...palette.emojis, emoji]);
}

async function rename(id: string): Promise<void> {
	const { canceled, result: name } = await os.inputText({ title: i18n.ts.rename, default: find(id)?.name ?? '' });
	if (canceled || name == null) return;
	save(updatePalette(palettes.value, id, { name }));
}

function copy(id: string): void {
	copyToClipboard(find(id)?.emojis.join(' ') ?? '');
}

/** 今の絵文字を置き換えるので、確かめてから書く。読み取れない物（絵文字でない字や、空）なら何もしない */
async function paste(id: string): Promise<void> {
	let text: string;
	try {
		text = await navigator.clipboard.readText();
	} catch {
		return;
	}
	const emojis = parsePastedEmojis(text);
	if (emojis == null) return;
	const { canceled } = await os.confirm({ type: 'warning', text: i18n.ts.overwriteContentConfirm });
	if (!canceled) setEmojis(id, emojis);
}

function del(id: string, ev: MouseEvent): void {
	os.popupMenu([{
		text: i18n.ts.delete,
		danger: true,
		// 使用中のパレットなら、使用先は「自動」に戻る。最後の 1 つなら、空のパレットが残る（defs/reaction.ts・emoji-palettes.ts）
		action: () => save(removePalette(palettes.value, id, genId())),
	}], ev.currentTarget as HTMLElement);
}
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.palette {
	@include hub.card;

	padding: 14px;
}

.heading {
	@include hub.heading;
}

.emojis {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
	margin: 0;
	padding: 8px;
	border-radius: 12px;
	background: var(--hl-panel2);
	list-style: none;
}

.emoji {
	@include hub.control;

	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 10px;
	font-size: 1.4em;
	cursor: grab;

	&:hover {
		background: var(--hl-line);
	}
}

.add {
	color: var(--hl-accent);
	font-size: 18px;
	cursor: pointer;
}

.ghost {
	opacity: .45;
}

.caption {
	margin: 8px 0 12px;
	color: var(--hl-muted);
	font-size: 12px;
	line-height: 1.6;
}

.delete {
	margin-left: auto;
}

.addPalette {
	margin-inline: auto;
}

.status {
	@include hub.unseen;

	margin: 0;
}
</style>
