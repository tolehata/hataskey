<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<Mfm v-if="author.host" :text="text" :plain="true" :nowrap="nowrap" :punctuationWrap="punctuationWrap" :author="author" :emojiUrls="urls"/>
<span v-else>{{ text }}</span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { entities } from 'cherrypick-js';
import type { ExternalEmojiUrls } from '@/utility/external-text-emoji.js';
import { externalTextEmojiUrls } from '@/utility/external-text-emoji.js';
import Mfm from '@/components/global/MkMfm.js';

const props = defineProps<{
	text: string;
	user?: entities.UserLite | null;
	emojis?: ExternalEmojiUrls;
	connectedHost?: string | null;
	catalog: Record<string, string> | null;
	punctuationWrap?: boolean;
	nowrap?: boolean;
}>();
const author = computed(() => ({
	...props.user,
	host: (props.user?.host === '.' ? props.connectedHost : props.user?.host ?? props.connectedHost) ?? null,
}) as entities.UserLite);
// A local user has a null host. A missing user has no known origin at all.
const urls = computed(() => externalTextEmojiUrls(props.emojis, props.user?.host, [props.text], props.user ? props.connectedHost : null, props.catalog));
</script>
