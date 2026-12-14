<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: 「『名前』をリストに足す」の小さな板（設計書 6.10）。ピン留めしたリストを並べ、入っているものに印を付ける。
ピン留めしていないリストも、この項目が入っているものだけは後ろに並べる（ピンの印は付けない）。
押すたびに足す・外す（リストの中身の参照 reference.json を書く・消す。書き込みは service の送った記録を通る）。下に「リストを編集」。
閉じる（Esc・外を押す・開いたボタン）は開いた側が受け持つ。板の中に × は置かない。
-->

<template>
<section :class="$style.root" :aria-label="title" data-concrnt-add-popover>
	<header :class="$style.header"><b>{{ title }}</b></header>
	<ul v-if="rows.length" :class="$style.rows">
		<li v-for="row in rows" :key="row.list.uri">
			<button
				type="button" class="_button" role="checkbox" :class="$style.row" :aria-checked="row.checked" :disabled="busy.has(row.list.uri)"
				@click="toggle(row.list.uri, row.checked)"
			>
				<i :class="['ti', row.checked ? 'ti-square-check-filled' : 'ti-square', $style.check]" aria-hidden="true"></i>
				<img v-if="row.iconSrc" :class="$style.icon" :src="row.iconSrc" alt="" aria-hidden="true" decoding="async" referrerpolicy="no-referrer">
				<i v-else class="ti ti-list" :class="$style.icon" aria-hidden="true"></i>
				<span :class="$style.name">{{ row.list.name }}</span>
			</button>
		</li>
	</ul>
	<p v-else :class="$style.empty">{{ copy.noPins }}</p>
	<p v-if="failure" :class="$style.error" role="alert">{{ failure }}</p>
	<footer :class="$style.footer">
		<button type="button" class="_button" :class="$style.textButton" data-concrnt-edit-lists @click="emit('editLists')">
			<i class="ti ti-adjustments-horizontal" aria-hidden="true"></i>{{ rowCopy.editLists }}
		</button>
	</footer>
</section>
</template>

<script lang="ts" setup>
import { computed, reactive, ref } from 'vue';
import type { ConcrntList, ConcrntPinnedList } from '@/utility/concrnt/types.js';
import { CONCRNT_SCHEMAS } from '@/utility/concrnt/service.js';
import { hasConcrntConsent } from '@/utility/concrnt/consent.js';
import { concrntVisiblePins, refreshConcrntLists } from '@/utility/concrnt/composer.js';
import { runConcrntAction } from '@/utility/concrnt/runtime.js';
import { concrntEmojiUrl } from '@/utility/concrnt/media.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._concrnt._explore;
const copyX = i18n.tsx._hata._concrnt._explore;
const rowCopy = i18n.ts._hata._concrnt._ctlRow;

const props = defineProps<{
	/** 足す・外す項目（コミュニティの TL の URI）。 */
	target: string;
	targetName: string;
	lists: ConcrntList[];
	pins: ConcrntPinnedList[];
}>();

const emit = defineEmits<{
	editLists: [];
}>();

const title = computed(() => copyX.addTitle({ name: props.targetName }));
/** 書いている間だけ、押した結果を先に映す（書き終わったらリストの読み直しの結果に戻す）。 */
const pending = reactive(new Map<string, boolean>());
const busy = reactive(new Set<string>());
/** 板を開いている間に外したピン無しのリスト。行が消えると押し直せないので、板を閉じるまで残す。 */
const kept = reactive(new Set<string>());
/** 書けなかった・結果が分からないときの知らせ（空なら出さない）。 */
const failure = ref('');

/** リストのアイコン（絵文字の大きさ。動く画像を止める設定のときは静止画）。 */
function iconOf(list: ConcrntList): string | undefined {
	return concrntEmojiUrl(list.iconUrl);
}

const rows = computed(() => {
	const byUri = new Map(props.lists.map(list => [list.uri, list]));
	const pinned = concrntVisiblePins(props.pins, props.lists).map(pin => byUri.get(pin.uri)!);
	const pinnedUris = new Set(pinned.map(list => list.uri));
	// ピン留めしていないリストでも、この項目が入っているものは並べる（カードの印と合わせ、ここで外せるように）。
	// 入っていないピン無しのリストは並べない。いま押して外したものは、書き終わるまで行を残す。
	const unpinned = props.lists.filter(list => !pinnedUris.has(list.uri) && (list.timelines.includes(props.target) || pending.has(list.uri) || kept.has(list.uri)));
	return [...pinned, ...unpinned].map(list => ({ list, iconSrc: iconOf(list), checked: pending.get(list.uri) ?? list.timelines.includes(props.target) }));
});

async function toggle(listUri: string, checked: boolean): Promise<void> {
	if (busy.has(listUri) || !hasConcrntConsent()) return;
	busy.add(listUri);
	if (!props.pins.some(pin => pin.uri === listUri)) kept.add(listUri);
	pending.set(listUri, !checked);
	failure.value = '';
	try {
		const result = await runConcrntAction(client => checked ? client.removeListItem(listUri, props.target) : client.addListItem(listUri, props.target, CONCRNT_SCHEMAS.communityTimeline));
		// 書けなかった・結果が分からない（failed・unknown など）も知らせる（リストの窓の removeEntry と同じ形）。
		if (result.status !== 'complete') failure.value = result.error || copy.saveFailed;
		await refreshConcrntLists();
	} catch {
		failure.value = copy.saveFailed;
	} finally {
		pending.delete(listUri);
		busy.delete(listUri);
	}
}
</script>

<style lang="scss" module>
.root {
	width: 260px;
	max-width: calc(100vw - 32px);
	overflow: hidden;
	border-radius: 14px;
	background: var(--MI_THEME-panel);
	box-shadow: 0 8px 28px rgba(0, 0, 0, .14), inset 0 0 0 1px var(--MI_THEME-divider);
	word-break: auto-phrase;
	line-break: strict;
}

.header {
	padding: 12px 14px 8px;
	font-size: 13px;
	text-wrap: balance;
}

.rows {
	margin: 0;
	padding: 0 6px 6px;
	list-style: none;
}

.row {
	display: flex;
	align-items: center;
	gap: 8px;
	width: 100%;
	height: 36px;
	padding: 0 8px;
	box-sizing: border-box;
	border-radius: 8px;
	font-size: 14px;

	&:hover:not(:disabled) { background: var(--MI_THEME-buttonBg); }
	&:disabled { opacity: .6; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	&[aria-checked='true'] > .check { color: var(--MI_THEME-accent); opacity: 1; }
}

.check {
	font-size: 18px;
	opacity: .8;
}

.icon {
	width: 16px;
	height: 16px;
	object-fit: contain;
	font-size: 16px;
}

.name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.empty, .error {
	margin: 0;
	padding: 0 14px 10px;
	font-size: 13px;
	text-wrap: pretty;
}

.empty { color: var(--MI_THEME-fgTransparentWeak); }
.error { color: var(--MI_THEME-error); }

.footer {
	padding: 6px 10px 10px;
	border-top: 1px solid var(--MI_THEME-divider);
}

.textButton {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	height: 28px;
	padding: 0 10px;
	border-radius: 999px;
	color: var(--MI_THEME-accent);
	font-size: 12px;
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--MI_THEME-accent) 35%, transparent);

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}
</style>
