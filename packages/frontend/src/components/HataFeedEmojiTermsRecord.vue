<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div :class="$style.record" data-emoji-terms-record>
	<span v-if="exempt">{{ copy.notApplicable }}</span>
	<span v-else-if="request.termsRequired && request.termsAcceptedAt && safeUrl"><i class="ti ti-check" aria-hidden="true"></i> {{ copy.accepted }} · <MkTime :time="request.termsAcceptedAt" mode="detail"/></span>
	<span v-else-if="request.termsRequired === false">{{ copy.notRequired }}</span>
	<span v-else>{{ copy.unrecorded }}</span>
	<a v-if="safeUrl" :href="safeUrl" target="_blank" rel="noopener noreferrer">{{ safeUrl }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
</div>
</template>
<script lang="ts" setup>
import { computed } from 'vue';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import { i18n } from '@/i18n.js';
const props = defineProps<{ request: Pick<HataFeedEmojiRequest, 'termsRequired' | 'termsUrl' | 'termsAcceptedAt'>; exempt?: boolean }>();
const copy = i18n.ts._hata._hatafeed._emojiTerms;
const safeUrl = computed(() => {
	try {
		const url = new URL(props.request.termsUrl ?? '');
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
	} catch { return null; }
});
</script>
<style module>
.record { display: grid; gap: 4px; color: var(--hy-ink, var(--MI_THEME-fg)); font-size: .85em; line-height: 1.6; overflow-wrap: anywhere; }
.record a { color: var(--hy-accent, var(--MI_THEME-accent)); text-decoration: underline; text-underline-offset: .18em; }
</style>
