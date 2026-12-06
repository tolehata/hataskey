<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): スマホの絵文字の審査（キャンバス HataFeedEmojiAdminMobile）。横から滑り込む面（HataFeedSlidePanel bare）の中身。
見出し（戻る・Review）→ 3つの種類のタブ（選んだものが2倍の幅に伸びる・.45 秒）→ 中身。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.root">
	<header :class="$style.head">
		<div :class="$style.side"><button type="button" class="hfl-press" data-panel-back :class="$style.round" :aria-label="rPanelCopy.backEmoji" @click="emit('close')"><HataFeedIcon name="chevronLeft" :size="22" :stroke="2"/></button></div>
		<h1 :class="$style.title"><span lang="en" aria-hidden="true">Review</span><span :class="$style.sr">{{ rPanelCopy.emojiReview }}</span></h1>
		<div></div>
	</header>
	<div role="tablist" :aria-label="rPanelCopy.requestType" :class="$style.tabs" :data-kind="state.kind">
		<span :class="$style.pill" aria-hidden="true"></span>
		<button v-for="item in EMOJI_REVIEW_KINDS" :key="item.id" type="button" role="tab" :class="$style.tab" :aria-selected="state.kind === item.id" :aria-label="item.id === 'log' ? item.label : rPanelCopyX.tabCount({ label: item.label, p: countOf(item.id) })" @click="state.setKind(item.id)"><HataFeedIcon :key="String(state.kind === item.id)" :class="state.kind === item.id ? $style.icon : undefined" :name="item.icon" :size="17" :stroke="2.1"/><HataTabLabel :on="state.kind === item.id" :gap="5">{{ item.label }}</HataTabLabel><span v-if="item.id !== 'log'" :class="$style.count">{{ countOf(item.id) }}</span></button>
	</div>
	<HataFeedEmojiReviewMobile :state="state" :log="log" :overlay="overlay"/>
</div>
</template>

<script setup lang="ts">
import { onMounted, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { EmojiReviewKind } from '@/utility/hatafeed-emoji-review.js';
import HataFeedEmojiReviewMobile from '@/components/hatafeed/HataFeedEmojiReviewMobile.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { EMOJI_REVIEW_KINDS } from '@/utility/hatafeed-emoji-review.js';
import { useHataFeedEmojiReview } from '@/utility/use-hatafeed-emoji-review.js';
import { useHataFeedEmojiReviewLog } from '@/utility/use-hatafeed-emoji-review-log.js';
import { i18n } from '@/i18n.js';
const rPanelCopy = i18n.ts._hata._hatafeed._reviewPanel;
const rPanelCopyX = i18n.tsx._hata._hatafeed._reviewPanel;

const props = withDefaults(defineProps<{
	kind?: EmojiReviewKind;
	/** 開いておく申請（通知・「アクションが必要です」から） */
	focus?: { id: string; change: boolean } | null;
	overlay: HTMLElement | null;
}>(), { kind: 'add', focus: null });
const emit = defineEmits<{ close: []; kind: [kind: EmojiReviewKind]; changed: [] }>();

const log = useHataFeedEmojiReviewLog();
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いたときの種類。あとの変化は下の watch
const state = useHataFeedEmojiReview({ kind: props.kind, onChanged: () => {
	emit('changed');
	if (log.ready) void log.load();
} });

function countOf(id: EmojiReviewKind): number { return id === 'add' ? state.openAdd : state.openChg; }

watch(() => props.kind, kind => { state.setKind(kind); });
watch(() => state.kind, kind => { if (kind !== props.kind) emit('kind', kind); });
watch(() => props.focus, focus => { if (focus && state.ready) void state.focus(focus.id, focus.change); });
onMounted(async () => {
	await state.init();
	if (props.focus) await state.focus(props.focus.id, props.focus.change);
});
</script>

<style module>
.root { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; color: var(--hl-text); font-size: 15px; line-height: 1.6; }

.head { flex: none; padding: 10px 10px 4px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }

.side { display: flex; }

.round { width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.title { margin: 0; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 19px; letter-spacing: 0.02em; }

.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

.tabs { position: relative; flex: none; box-sizing: border-box; height: 50px; margin: 4px 16px 0; padding: 4px; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr); border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); transition: grid-template-columns 0.45s cubic-bezier(0.2, 0.75, 0.2, 1); }

.tabs[data-kind='chg'] { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr); }

.tabs[data-kind='log'] { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2fr); }

.pill { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc((100% - 8px) * 0.5); border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); transition: left 0.45s cubic-bezier(0.2, 0.75, 0.2, 1); }

.tabs[data-kind='chg'] > .pill { left: calc(4px + (100% - 8px) * 0.25); }

.tabs[data-kind='log'] > .pill { left: calc(4px + (100% - 8px) * 0.5); }

.tab { position: relative; z-index: 1; min-width: 0; height: 40px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: color 0.45s; }

.tab[aria-selected='true'] { color: var(--hl-on-accent); }

.count { margin-left: 5px; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 12px; opacity: 0.8; }

.icon { animation: hferTabIcon 0.6s cubic-bezier(0.2, 0.75, 0.2, 1) both; }

@keyframes hferTabIcon {
	0% { opacity: 0; transform: scale(0.3) rotate(-35deg); }
	55% { opacity: 1; transform: scale(1.2) rotate(6deg); }
	100% { opacity: 1; transform: none; }
}

:is(.round, .tab):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.tabs, .pill, .tab) { transition: none; }

:global([data-motion='false']) .icon { animation: none; }

@media (prefers-reduced-motion: reduce) {
	.tabs, .pill, .tab { transition: none; }

	.icon { animation: none; }
}
</style>
