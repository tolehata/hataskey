<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<button v-if="usage" type="button" class="_button" :class="$style.mark" :aria-label="i18n.ts._aiUsage.title" :title="i18n.ts._aiUsage.title" @click.stop.prevent="show" @pointerdown.stop>⟨AI⟩</button>
</template>

<script setup lang="ts">
import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ usage?: Misskey.note.AiUsage; fileIds?: string[] }>();

async function show() {
	const usage = props.usage;
	if (!usage) return;
	const t = i18n.ts._aiUsage;
	const lines = usage.text ? [t.body + '　' + t[usage.text]] : [];
	for (const [i, id] of (props.fileIds ?? []).entries()) {
		const image = usage.images?.find(x => x.fileId === id);
		if (image) lines.push(i18n.tsx._aiUsage.image({ number: i + 1 }) + '　' + t[image.scope]);
	}
	const os = await import('@/os.js');
	void os.alert({ title: t.title, text: lines.join('\n') });
}
</script>

<style module>
.mark {
	color: var(--MI_THEME-accent);
	font: bold .95em/1.5 sans-serif;
	padding: 0 .35em;
	white-space: nowrap;
	border-radius: 12px;
}
.mark:hover { background: var(--MI_THEME-accentedBg); }
</style>
