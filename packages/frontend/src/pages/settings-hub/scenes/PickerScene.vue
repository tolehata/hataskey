<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
絵文字ピッカーの見本。本物の部品を押せない形で置くので、選ぶことはなく、最近使った絵文字も変わらない。
先頭には、投稿で使用するパレットを出す（表示の確認で開くピッカーと同じ）。表示方法（ポップアップ・ドロワー）は、開くときの枠の違いなので、見本には出ない
-->
<template>
<div :class="$style.root" inert>
	<MkEmojiPicker :showPinned="true" :pinnedEmojis="pinned" :asReactionPicker="false" :autofocus="false"/>
</div>
</template>

<script lang="ts" setup>
import MkEmojiPicker from '@/components/MkEmojiPicker.vue';
import { prefer } from '@/preferences.js';

// 設定が変わるたびに作り直されるので、作ったときに 1 度だけ読む
const main = prefer.s.emojiPaletteForMain;
const pinned = (main == null ? prefer.s.emojiPalettes[0] : prefer.s.emojiPalettes.find(palette => palette.id === main))?.emojis ?? [];
</script>

<style lang="scss" module>
// ピッカーは地の色を持たないので、開いたときと同じく、テーマのポップアップの色の上に置く
.root {
	// 見本の枠より背が高いので、上（投稿で使うパレットの行）から見せる
	align-self: start;
	border-radius: 16px;
	background: var(--MI_THEME-popup);
	color: var(--MI_THEME-fg);
	overflow: clip;
	zoom: calc(.8 * var(--st-zoom, 1));
}
</style>
