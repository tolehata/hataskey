<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: タブの名前の2段の動き（キャンバス HataFeedPC の hf-tl と tlMove）。HataFeed・Hatady の画面タブ・状態のカプセル・審査タブで共通。
選んだとき：幅が開いてアイコンが左へ寄る（0〜.46s）→ .2s 遅れて文字が右から滑り込む。
外したとき：文字が先に右へ抜けて消える（〜.22s）→ .1s 遅れて幅が閉じ、アイコンが戻る。動きを減らす設定では動かさない。
読み上げはタブの aria-label で伝えるので、ここは aria-hidden。
-->
<template>
<span :class="$style.tl" :data-on="on" :style="{ '--hl-tl-gap': `${gap}px` }" aria-hidden="true"><span :class="$style.in"><slot/></span></span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
	on: boolean;
	/** アイコンと名前のあいだ（選んだときだけ開く） */
	gap?: number;
}>(), { gap: 7 });
</script>

<style module>
.tl {
	display: inline-grid;
	grid-template-columns: 0fr;
	margin-left: 0;
	overflow: hidden;
	white-space: nowrap;
	transition: grid-template-columns 0.46s cubic-bezier(0.3, 0.7, 0.2, 1) 0.1s, margin-left 0.46s cubic-bezier(0.3, 0.7, 0.2, 1) 0.1s;
}

.in {
	display: block;
	min-width: 0;
	opacity: 0;
	transform: translateX(12px);
	transition: opacity 0.14s ease 0s, transform 0.22s cubic-bezier(0.16, 1, 0.3, 1) 0s;
}

.tl[data-on='true'] {
	grid-template-columns: 1fr;
	margin-left: var(--hl-tl-gap);
	transition-delay: 0s;
}

.tl[data-on='true'] > .in {
	opacity: 1;
	transform: translateX(0);
	transition: opacity 0.34s ease 0.2s, transform 0.56s cubic-bezier(0.16, 1, 0.3, 1) 0.2s;
}

@media (prefers-reduced-motion: reduce) {
	.tl, .in { transition: none !important; }
}

:global([data-motion='false']) .tl, :global([data-motion='false']) .in { transition: none !important; }
</style>
