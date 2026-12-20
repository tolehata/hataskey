<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 文の中の Hataskey・アプリ・HATabo の名前だけを、ロゴの字（HubAppName）で出す。ほかの字はそのまま -->
<template>
<span><template v-for="(part, i) in parts" :key="i"><HubAppName v-if="part.brand != null" :app="part.brand"/><template v-else>{{ part.text }}</template></template></span>
</template>

<script lang="ts">
import { hataBrandNames } from '@/utility/hata-app-brand.js';
import type { HataBrand } from '@/utility/hata-app-brand.js';

type Part = { text: string; brand: HataBrand | null };

// 長い名前から当てる（Hataskey を Hatask と読まない）
const byName = new Map(Object.entries(hataBrandNames).map(([brand, name]) => [name.head + name.tail, brand as HataBrand]));
const pattern = new RegExp([...byName.keys()].sort((a, b) => b.length - a.length).join('|'), 'g');

export function splitBrands(text: string): Part[] {
	const parts: Part[] = [];
	let at = 0;
	for (const hit of text.matchAll(pattern)) {
		if (hit.index > at) parts.push({ text: text.slice(at, hit.index), brand: null });
		parts.push({ text: hit[0], brand: byName.get(hit[0]) ?? null });
		at = hit.index + hit[0].length;
	}
	if (at < text.length) parts.push({ text: text.slice(at), brand: null });
	return parts;
}
</script>

<script lang="ts" setup>
import { computed } from 'vue';
import HubAppName from './HubAppName.vue';

const props = defineProps<{ text: string }>();
const parts = computed(() => splitBrands(props.text));
</script>
