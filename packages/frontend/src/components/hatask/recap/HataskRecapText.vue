<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<span class="root"><template v-for="(t, i) in tokens" :key="i"><span v-if="t.kind === 'box'" class="box"><template v-for="(p, j) in parts(t.text)" :key="j"><slot v-if="p === SLOT_MARK"/><template v-else>{{ p }}</template></template></span><span v-else-if="t.kind === 'name'" class="name">{{ t.text }}</span><br v-else-if="t.kind === 'br'"><template v-else><template v-for="(p, j) in parts(t.text)" :key="j"><slot v-if="p === SLOT_MARK"/><template v-else>{{ p }}</template></template></template></template></span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { hataskRecapTextTokens } from '@/utility/hatask-recap.js';

// 字はすべて {{ }} で出す（名前を v-html に通さない）。根にコメントを置くとフラグメントになり、親の class が届かないので、説明はここに書く。
// 訳の文を文節の塊に分けて出す部品。ja-JP の `/` の区切りは箱（inline-block）になる。
// slotAt を渡すと、その差し込み（例 {n}）の所に、字の代わりに中身（slot）を置く。数え上げる数や太字の数を、文節の箱の中に入れるため。
const props = defineProps<{
	src: string;
	values?: Record<string, string>;
	slotAt?: string;
}>();

// 中身を置く所の印（訳の字には出てこない制御文字）
const SLOT_MARK = '\u0001';

const tokens = computed(() => hataskRecapTextTokens(props.src, props.slotAt != null ? { ...props.values, [props.slotAt]: SLOT_MARK } : props.values));

/** 塊の字を、印の所で分ける（印そのものも 1 つの部分として残す） */
function parts(text: string): string[] {
	if (props.slotAt == null || !text.includes(SLOT_MARK)) return [text];
	return text.split(SLOT_MARK).flatMap((p, i) => (i === 0 ? [p] : [SLOT_MARK, p])).filter(p => p !== '');
}
</script>

<style lang="scss" scoped>
.root {
	word-break: auto-phrase;
	line-break: strict;
}

.box {
	display: inline-block;
}

.name {
	overflow-wrap: anywhere;
}
</style>
