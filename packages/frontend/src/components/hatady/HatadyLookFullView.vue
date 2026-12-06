<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-27 段階8g): スマホの Hatady の画面全体の面（キャンバス HatadyMobile の me.open。じぶん・管理）。
シェルの重ねる面（見出しと下のナビも覆う）に、← 戻る・題名・右の置き場（中身が差し込む）と中身を出す。右から少し滑って入る。
-->
<template>
<Teleport v-if="target" :to="target">
	<section role="dialog" aria-modal="true" :aria-labelledby="titleId" class="hatafeed-look-scope" :class="$style.root" data-hy-full-view @keydown.esc.stop="emit('back')">
		<div :class="$style.head">
			<button ref="backButton" type="button" class="hfl-press" :class="$style.circle" :aria-label="fullCopy.back" :title="fullCopy.back" @click="emit('back')"><HatadyIcon name="back" :size="20" :stroke="2"/></button>
			<h1 :id="titleId" :class="$style.title">{{ title }}</h1>
			<div ref="actionsEl" :class="$style.actions"></div>
		</div>
		<div :class="$style.body">
			<slot :actionsTarget="actionsEl"/>
		</div>
	</section>
</Teleport>
</template>

<script setup lang="ts">
import { nextTick, onMounted, shallowRef, useId } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import { i18n } from '@/i18n.js';
const fullCopy = i18n.ts._hata._hatady._fullView;

defineProps<{ target: HTMLElement | null; title: string }>();
const emit = defineEmits<{ (event: 'back'): void }>();

const titleId = useId();
const backButton = shallowRef<HTMLButtonElement | null>(null);
const actionsEl = shallowRef<HTMLElement | null>(null);

onMounted(() => { void nextTick(() => backButton.value?.focus({ preventScroll: true })); });
</script>

<style module>
.root { position: absolute; inset: 0; z-index: 50; box-sizing: border-box; display: flex; flex-direction: column; background: var(--hl-bg); color: var(--hl-text); pointer-events: auto; animation: hyFullIn .42s cubic-bezier(.2, .75, .2, 1) both; }
@keyframes hyFullIn { from { opacity: 0; transform: translateX(18px); } to { opacity: 1; transform: none; } }
.head { flex: none; display: flex; align-items: center; gap: 8px; padding: max(10px, env(safe-area-inset-top)) 12px 8px; }
.circle { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; box-sizing: border-box; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-text); cursor: pointer; }
.circle:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.title { flex: 1; min-width: 0; margin: 0; font-size: 17px; font-weight: 700; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.actions { flex: none; display: flex; align-items: center; gap: 6px; }
.actions:empty { display: none; }
.body { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; padding: 2px 12px max(24px, env(safe-area-inset-bottom)); box-sizing: border-box; }
.body::-webkit-scrollbar { display: none; }
:global([data-motion='false']) .root { animation: none; }
@media (prefers-reduced-motion: reduce) { .root { animation: none; } }
</style>
