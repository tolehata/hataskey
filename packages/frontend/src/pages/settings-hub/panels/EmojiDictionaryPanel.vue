<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 絵文字の追加辞書。言語ごとに入り切りする。辞書はアプリに同梱した物を読み込む -->
<template>
<SetTiles :items="items"/>
</template>

<script lang="ts" setup>
import SetTiles from '@/components/settings-hub/SetTiles.vue';
import { emojiIndexDefs } from '@/settings/defs/reaction.js';

const ICONS: Record<string, string> = {
	'emojiDict.ja-JP': 'ti ti-language',
	'emojiDict.ja-JP_hira': 'ti ti-language-hiragana',
	'emojiDict.en-US': 'ti ti-abc',
};

const items = emojiIndexDefs.map(def => ({ def, icon: ICONS[def.key] }));
</script>
