<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<Mfm :text="name" :author="user" :plain="!inlineNodes" :parsedNodes="inlineNodes" :nowrap="nowrap" :emojiUrls="user.emojis" :enableEmojiMenu="enableEmojiMenu"/>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { MfmNode } from 'mfm-js';
import { parseMfmCached } from '@/utility/mfm-cache.js';
import * as Misskey from 'cherrypick-js';
import { userName } from '@/filters/user.js';

const props = withDefaults(defineProps<{
	user: Misskey.entities.User;
	nowrap?: boolean;
	enableEmojiMenu?: boolean;
	rich?: boolean;
}>(), {
	nowrap: true,
	enableEmojiMenu: false,
});

const name = computed(() => userName(props.user));

// プロフィールへのリンクの中に、別のリンクやブロック要素を入れない。
function inline(nodes: MfmNode[]): boolean {
	return nodes.every(node => {
		if (['text', 'unicodeEmoji', 'emojiCode', 'plain'].includes(node.type)) return true;
		if (node.type === 'fn' || node.type === 'bold' || node.type === 'italic' || node.type === 'strike' || node.type === 'small') return inline(node.children);
		return false;
	});
}

const inlineNodes = computed(() => {
	if (!props.rich) return null;
	const nodes = parseMfmCached(name.value);
	return inline(nodes) ? nodes : null;
});
</script>
