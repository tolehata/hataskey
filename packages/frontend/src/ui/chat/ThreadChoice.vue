<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow ref="dialog" fitContent fitDrawer :width="440" :height="500" @close="close()" @esc="close()" @closed="emit('closed', selection)">
	<template #header>{{ reply ? copy.replyDestination : copy.conversationDestination }}</template>
	<div :class="$style.body" :style="themeVars">
		<div class="_ellipsis" :class="$style.target">{{ item.name }}</div>
		<button type="button" class="_button" :class="$style.option" @click="close('here')">
			<Reply v-if="reply" :size="19"/><MessageCircle v-else :size="19"/>
			<span>
				{{ copy.continueHere }}
				<small><span v-for="(line, index) in splitJapaneseLines(reply ? copy.replyHere : dm ? copy.messageHere : copy.readHere)" :key="index">{{ line }}</span></small>
			</span>
			<ChevronRight :size="16"/>
		</button>
		<button type="button" class="_button" :class="$style.option" @click="close(limitHint ? 'manage' : 'save')">
			<MessagesSquare :size="19"/>
			<span>
				{{ limitHint ? copy.manageThreads : copy.addToThread }}
				<small><span v-for="(line, index) in splitJapaneseLines(limitHint ?? (existing ? copy.existingThread : reply ? copy.replySeparate : copy.keepThread))" :key="index">{{ line }}</span></small>
			</span>
			<ChevronRight :size="16"/>
		</button>
	</div>
</MkModalWindow>
</template>

<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { ChevronRight, MessageCircle, MessagesSquare, Reply } from '@lucide/vue';
import type { ChatItem } from './layout-model.js';
import { themeVars } from './workspace.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { i18n } from '@/i18n.js';
import { splitJapaneseLines } from '@/utility/hata-today-window.js';

defineProps<{ item: ChatItem; reply: boolean; dm: boolean; existing: boolean; limitHint?: string }>();
const emit = defineEmits<{ closed: [selection?: 'here' | 'save' | 'manage'] }>();
const copy = i18n.ts._hata._uiC;
const dialog = useTemplateRef('dialog');
let selection: 'here' | 'save' | 'manage' | undefined;

function close(result?: 'here' | 'save' | 'manage') {
	selection = result;
	dialog.value?.close();
}
</script>

<style lang="scss" module>
.body { padding: 12px; background: var(--hl-panel); color: var(--hl-text); }
.target { margin: 0 12px 6px; font-size: .88em; color: var(--hl-sub); }
.option {
	display: flex;
	width: 100%;
	align-items: center;
	gap: 12px;
	padding: 13px 12px;
	border-radius: 14px;
	text-align: start;
	line-height: 1.5;
	font-weight: 600;
	&:hover, &:active { background: var(--hl-panel2); }
	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }
	> svg { flex: none; color: var(--hl-sub); }
	> span { flex: 1; min-width: 0; }
	small { display: block; margin-top: 3px; font-size: 13px; font-weight: 400; color: var(--hl-sub); line-break: strict; }
	small > span { display: inline-block; max-width: 100%; text-wrap: balance; word-break: auto-phrase; overflow-wrap: anywhere; }
}
</style>
