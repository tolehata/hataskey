<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-29 利用者の指示): Hatask のホームの、カード1枚ぶんの差し込み口。
カードの中身は HataskNewHome.vue に書いたまま、Teleport で body（下の口）へ差し込む（置き場所を変えても、カードの状態は作り直さない）。
並べ替え中の帯などは head（上）に出す。口を分けておかないと、あとから出した帯がカードの下に付く。
差し込み口は列をまたいで動くと作り直されるので、できた・無くなったを自分の要素つきで知らせる
（要素を付けないと、新しい口ができたあとに古い口が無くなった知らせが来て、行き先を見失う）。
ふだんは箱を作らない（display: contents）ので、カードはそのまま列の中の1枚として並ぶ。
-->
<template>
<div :class="$style.root" :data-editing="editing || undefined" :data-grow="grow || undefined">
	<div :class="$style.head"><slot/></div>
	<div ref="body" :class="$style.body" data-slot-body></div>
</div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, shallowRef } from 'vue';

defineProps<{ editing?: boolean; /** 伸びるカード（時間割・ToDo など）。並べ替え中も残りの高さを分け合う */ grow?: boolean }>();
const emit = defineEmits<{ ready: [el: HTMLElement]; gone: [el: HTMLElement] }>();
const body = shallowRef<HTMLElement | null>(null);

onMounted(() => { if (body.value) emit('ready', body.value); });
onBeforeUnmount(() => { if (body.value) emit('gone', body.value); });
</script>

<style lang="scss" module>
.root, .head, .body { display: contents; }

.root[data-editing] {
	display: flex;
	flex-direction: column;
	gap: 6px;
	flex: none;
	min-height: 0;
	padding: 5px;
	border: 1.5px dashed var(--hl-accent);
	border-radius: 20px;
	cursor: grab;
	transition: opacity 0.2s, box-shadow 0.15s;

	.head { display: flex; flex-direction: column; gap: 4px; }
	.body { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
}

.root[data-editing][data-grow] { flex: 1 1 0px; }
.root[data-editing][data-dragging] { opacity: 0.45; }
// 落とす場所の線（このカードの上に入る）
.root[data-editing][data-drop='before'] { box-shadow: 0 -5px 0 -1px var(--hl-accent); }
</style>
