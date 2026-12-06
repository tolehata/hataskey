<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 申請ウィザードの1項目の見出しと「？」（キャンバス HataFeedEmojiRequest の help）。
押すと項目の下に書き方の吹き出しが開く。もう一度押す・×・Esc で閉じる。ほかの「？」を押すと切り替わる。手順を移ると閉じる。
-->
<template>
<div :class="$style.root">
	<div ref="head" :class="$style.head" :data-row="row || undefined">
		<slot name="before"></slot>
		<span :class="$style.label" :data-row="row || undefined"><slot></slot><button ref="button" type="button" class="hfl-press" :class="$style.button" :aria-label="helpCopyX.howTo({ label: item.label })" :aria-expanded="open" :aria-controls="boxId" @click="state.toggleHelp(name)" @keydown.esc.stop="close"><span aria-hidden="true" lang="en">?</span></button><slot name="after"></slot></span>
		<slot name="end"></slot>
	</div>
	<div v-if="open" :id="boxId" role="note" class="hfl-drop" :class="$style.box" :data-row="row || undefined">
		<span :class="$style.arrow" :style="{ left: `${arrow}px` }" aria-hidden="true"></span>
		<span>{{ item.text }}</span><span v-if="item.example" :class="$style.example">{{ item.example }}</span>
		<button type="button" class="hfl-press" :class="$style.close" :aria-label="helpCopy.closeExplanation" @click="close"><HataFeedIcon name="x" :size="14" :stroke="2.2"/></button>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiHelp, HataFeedEmojiRequestState } from '@/utility/use-hatafeed-emoji-request.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_EMOJI_HELP } from '@/utility/use-hatafeed-emoji-request.js';
import { i18n } from '@/i18n.js';
const helpCopy = i18n.ts._hata._hatafeed._helpField;
const helpCopyX = i18n.tsx._hata._hatafeed._helpField;

const props = withDefaults(defineProps<{
	state: HataFeedEmojiRequestState;
	name: HataFeedEmojiHelp;
	/** スイッチの行（余白のある枠の中） */
	row?: boolean;
}>(), { row: false });

const boxId = useId();
const head = ref<HTMLElement>();
const button = ref<HTMLButtonElement>();
const arrow = ref(40);
const item = computed(() => HATAFEED_EMOJI_HELP[props.name]);
const open = computed(() => props.state.help === props.name);

function close(): void {
	if (!open.value) return;
	props.state.toggleHelp(props.name);
	button.value?.focus({ preventScroll: true });
}

// 吹き出しの角は「？」の真下に合わせる
watch(open, async shown => {
	if (!shown) return;
	await nextTick();
	if (!button.value || !head.value) return;
	arrow.value = Math.max(12, button.value.getBoundingClientRect().left - head.value.getBoundingClientRect().left + 7 - (props.row ? 12 : 0));
}, { immediate: true });
</script>

<style module>
.root { display: flex; flex-direction: column; }

.head { display: flex; align-items: center; gap: 6px; }

.head[data-row='true'] { gap: 12px; padding: 12px 14px; }

.label { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; }

.label[data-row='true'] { flex: 1; font-size: 14px; font-weight: 400; }

.button {
	flex: none;
	box-sizing: border-box;
	width: 24px;
	height: 24px;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1.5px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	cursor: pointer;
	transition: background-color 0.2s, color 0.2s, border-color 0.2s;
}

.button > span { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 13px; line-height: 1; }

.button[aria-expanded='true'] { border-color: var(--hl-accent); background: var(--hl-accent); color: var(--hl-on-accent); }

.box { position: relative; margin: 10px 0 2px; padding: 12px 40px 12px 14px; display: flex; flex-direction: column; gap: 4px; border-radius: 14px; background: var(--hl-text); color: var(--hl-bg); font-size: 13px; font-weight: 400; line-height: 1.7; }

.box[data-row='true'] { margin: 0 12px 12px; }

.arrow { position: absolute; top: -5px; width: 10px; height: 10px; border-radius: 2px; background: var(--hl-text); transform: rotate(45deg); }

.example { opacity: 0.75; }

.close { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; }

.button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

.close:focus-visible { outline: 2px solid currentcolor; outline-offset: -2px; }
</style>
