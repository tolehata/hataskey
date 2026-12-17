<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/mute-block.emoji-mute.vue）は同期の切り替えも持っているので、一覧だけを写した -->
<template>
<div class="_gaps_m">
	<ul v-if="emojis.length > 0" :class="$style.emojis" :aria-label="def.label">
		<li v-for="emoji in emojis" :key="emoji">
			<button type="button" class="_button" :class="$style.emoji" :aria-label="`${i18n.ts.emojiUnmute}: ${emoji}`" :title="`${i18n.ts.emojiUnmute}: ${emoji}`" @click="remove(emoji)">
				<MkCustomEmoji v-if="emoji.startsWith(':')" :name="extractCustomEmojiName(emoji)" :host="extractCustomEmojiHost(emoji)" :normal="true" :menu="false" :menuReaction="false" :ignoreMuted="true"/>
				<MkEmoji v-else :emoji="emoji" :menu="false" :menuReaction="false" :ignoreMuted="true"/>
				<i class="ti ti-x" :class="$style.remove" aria-hidden="true"></i>
			</button>
		</li>
	</ul>
	<MkResult v-else type="empty"/>
	<MkButton primary rounded :class="$style.add" @click="add"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>
</div>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { extractCustomEmojiHost, extractCustomEmojiName, makeEmojiMuteKey } from '@/utility/emoji-mute.js';

const changer = inject(settingChangerKey)!;
const def = settingDefs.get('muteEmoji')!;
const emojis = computed<string[]>(() => changer.valueOf(def));

async function add(ev: MouseEvent): Promise<void> {
	const picked = await os.pickEmoji(ev.currentTarget as HTMLElement, { showPinned: false });
	if (!picked) return;
	// 保存する形は、ほかの画面の「絵文字ミュート」（emoji-mute.ts の mute）と同じ
	const emoji = picked.startsWith(':') && picked.endsWith(':')
		? makeEmojiMuteKey({ name: extractCustomEmojiName(picked), host: extractCustomEmojiHost(picked) })
		: picked;
	if (emojis.value.includes(emoji)) {
		void os.alert({ type: 'info', text: i18n.ts._hata._settingsHub._words.duplicate });
		return;
	}
	void changer.change(def, [...emojis.value, emoji]);
}

async function remove(emoji: string): Promise<void> {
	const { canceled } = await os.confirm({ type: 'question', title: i18n.tsx.unmuteX({ x: emoji }) });
	if (!canceled) void changer.change(def, emojis.value.filter(other => other !== emoji));
}
</script>

<style lang="scss" module>
.emojis {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.emoji {
	display: flex;
	align-items: center;
	gap: 8px;
	height: 44px;
	padding: 0 12px;
	border-radius: 22px;
	background: var(--MI_THEME-buttonBg);
	font-size: 1.4em;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.remove {
	color: var(--MI_THEME-fgMuted);
	font-size: 14px;
}

.add {
	margin-inline: auto;
}
</style>
