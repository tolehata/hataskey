<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホで、横から滑り込む面（キャンバス HataFeedMobile の detailStyle）。
右の外（104%）から .5 秒で入り、閉じるときは滑り終わってから見えなくする。見出しと下のナビも覆う。
開いているあいだのお知らせ（「保存しました」など）は、この面の中に出す（後ろの入れ物は隠れて見えないため）。
中身が自分のお知らせの場所（data-panel-notice）を持つときは、そこに出す（カスタム絵文字ポータルのタブの入れ物）。
-->
<template>
<Teleport v-if="to" :to="to">
	<section ref="panel" class="hatafeed-look-scope" :class="$style.panel" :data-open="open" :aria-label="label" :aria-hidden="!open" :inert="!open" @keydown.esc.stop="emit('close')" @transitionend="onTransitionEnd">
		<header v-if="!bare" :class="$style.head">
			<button ref="backButton" type="button" class="hfl-press" :class="$style.back" :aria-label="slideCopy.back" @click="emit('close')"><HataFeedIcon name="chevronLeft" :size="20" :stroke="2"/></button>
			<span :class="[$style.title, latin && $style.latin]">{{ title }}</span>
			<slot name="actions"></slot>
		</header>
		<HataFeedNoticeSlot ref="notice" :class="$style.notice"/>
		<slot v-if="mounted"></slot>
	</section>
</Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedNoticeSlot from '@/components/hatafeed/HataFeedNoticeSlot.vue';
import { registerHatadySurface } from '@/utility/hatady-ui.js';
import { i18n } from '@/i18n.js';
const slideCopy = i18n.ts._hata._hatafeed._slidePanel;

const props = withDefaults(defineProps<{
	open: boolean;
	label: string;
	title: string;
	/** 題名を英字の書体（Righteous）で出す */
	latin?: boolean;
	/** 見出しを出さない（中身が自分の見出しを持つ。戻るボタンに data-panel-back を付ける） */
	bare?: boolean;
	to: HTMLElement | null;
}>(), { latin: false, bare: false });
const emit = defineEmits<{ close: []; closed: [] }>();

const panel = ref<HTMLElement>();
const notice = ref<InstanceType<typeof HataFeedNoticeSlot>>();
const backButton = ref<HTMLButtonElement>();
// 閉じる動きのあいだは中身を残す
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いた状態で作られたときの最初の値。あとは下の watch
const mounted = ref(props.open);
let release: (() => void) | undefined;
let timer: number | undefined;

function releaseNotice(): void { release?.(); release = undefined; }

function finish(): void {
	window.clearTimeout(timer);
	if (props.open || !mounted.value) return;
	mounted.value = false;
	emit('closed');
}

function onTransitionEnd(event: TransitionEvent): void { if (event.target === panel.value && event.propertyName === 'transform') finish(); }

watch([() => props.open, () => props.to], async ([open]) => {
	window.clearTimeout(timer);
	if (!open) {
		releaseNotice();
		// 動きを止めている設定では transitionend が来ない
		timer = window.setTimeout(finish, 560);
		return;
	}
	mounted.value = true;
	await nextTick();
	releaseNotice();
	const target = panel.value?.querySelector<HTMLElement>('[data-panel-notice]') ?? notice.value?.host;
	if (target) release = registerHatadySurface(target);
	(backButton.value ?? panel.value?.querySelector<HTMLElement>('[data-panel-back]'))?.focus({ preventScroll: true });
}, { immediate: true });

onBeforeUnmount(() => { window.clearTimeout(timer); releaseNotice(); });
</script>

<style module>
.panel {
	position: absolute;
	inset: 0;
	z-index: 10;
	box-sizing: border-box;
	padding-top: env(safe-area-inset-top);
	display: flex;
	flex-direction: column;
	background: var(--hl-bg-image, none), var(--hl-bg);
	color: var(--hl-text);
	font-size: 15px;
	line-height: 1.6;
	word-break: auto-phrase;
	line-break: strict;
	transform: translateX(104%);
	visibility: hidden;
	transition: transform 0.5s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0.5s;
}

.panel[data-open='true'] {
	transform: translateX(0);
	visibility: visible;
	pointer-events: auto;
	transition: transform 0.5s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0s;
}

.head { flex: none; display: flex; align-items: center; gap: 4px; padding: 10px 10px 6px; }

.back {
	flex: none;
	width: 44px;
	height: 44px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	cursor: pointer;
}

.title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 17px; font-weight: 700; }

.latin { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 18px; letter-spacing: 0.02em; }

.notice { margin: 0 16px; }

.back:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) .panel { transition: none !important; }

@media (prefers-reduced-motion: reduce) { .panel { transition: none !important; } }
</style>
