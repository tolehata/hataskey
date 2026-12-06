<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の管理の画面の削除の確認（キャンバス HataFeedIssueAdmin の role=alertdialog）。
PC は真ん中の 440px の札（上から下りる）、スマホは下に付く面。シェルの重ねる面に差し込み、見出しと下のナビも覆う。
-->
<template>
<Teleport v-if="to && open" :to="to">
	<div class="hatafeed-look-scope" :class="$style.layer" :data-phone="phone || undefined" @keydown.esc.stop="emit('cancel')" @keydown.tab="trap">
		<div ref="dialog" role="alertdialog" aria-modal="true" :aria-labelledby="`${uid}-title`" :aria-describedby="`${uid}-body`" :class="[$style.dialog, phone ? undefined : 'hfl-drop']">
			<h2 :id="`${uid}-title`" :class="$style.title">{{ title }}</h2>
			<p :id="`${uid}-body`" :class="$style.body">{{ body }}</p>
			<div :class="$style.buttons">
				<button ref="cancelButton" type="button" class="hfl-press" :class="$style.cancel" :disabled="busy" @click="emit('cancel')"><HataFeedIcon name="x" :size="16" :stroke="2.2"/>{{ aConfirmCopy.cancel }}</button>
				<button type="button" class="hfl-press" :class="$style.confirm" :disabled="busy" @click="emit('confirm')"><HataFeedIcon name="trash" :size="16" :stroke="2.2"/>{{ aConfirmCopy.delete }}</button>
			</div>
		</div>
	</div>
</Teleport>
</template>

<script setup lang="ts">
import { nextTick, ref, useId, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { i18n } from '@/i18n.js';
const aConfirmCopy = i18n.ts._hata._hatafeed._adminConfirm;

const props = withDefaults(defineProps<{ open: boolean; title: string; body: string; to: HTMLElement | null; phone?: boolean; busy?: boolean }>(), { phone: false, busy: false });
const emit = defineEmits<{ cancel: []; confirm: [] }>();

const uid = useId();
const dialog = ref<HTMLElement>();
const cancelButton = ref<HTMLButtonElement>();
let returnFocus: HTMLElement | null = null;

function trap(event: KeyboardEvent): void {
	const buttons = [...(dialog.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
	if (buttons.length === 0) return;
	const first = buttons[0];
	const last = buttons[buttons.length - 1];
	if (event.shiftKey && window.document.activeElement === first) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && window.document.activeElement === last) {
		event.preventDefault();
		first.focus();
	}
}

// 取り消せない操作なので、はじめはキャンセルにフォーカスを置く
watch(() => props.open, async shown => {
	if (!shown) {
		returnFocus?.focus({ preventScroll: true });
		returnFocus = null;
		return;
	}
	returnFocus = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
	await nextTick();
	cancelButton.value?.focus({ preventScroll: true });
});
</script>

<style module>
.layer {
	position: absolute;
	inset: 0;
	z-index: 60;
	display: flex;
	align-items: center;
	justify-content: center;
	background: rgb(0 0 0 / 50%);
	color: var(--hl-text);
	pointer-events: auto;
	font-size: 14px;
	line-height: 1.5;
}

.layer[data-phone='true'] { align-items: flex-end; font-size: 15px; line-height: 1.6; }

.dialog {
	box-sizing: border-box;
	width: min(440px, calc(100% - 32px));
	padding: 22px;
	display: flex;
	flex-direction: column;
	gap: 12px;
	border: 1px solid var(--hl-line2);
	border-radius: 22px;
	background: var(--hl-panel);
}

.layer[data-phone='true'] > .dialog { width: 100%; padding: 22px 18px max(30px, env(safe-area-inset-bottom)); border: 0; border-radius: 26px 26px 0 0; }

.title { margin: 0; font-size: 18px; overflow-wrap: anywhere; }

.body { margin: 0; font-size: 14px; line-height: 1.7; color: var(--hl-sub); }

.buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }

.layer[data-phone='true'] .buttons { flex-direction: column-reverse; gap: 12px; margin-top: 0; }

.cancel, .confirm {
	height: 44px;
	padding: 0 18px 0 14px;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	border-radius: 999px;
	font: inherit;
	font-size: 14px;
	cursor: pointer;
}

.layer[data-phone='true'] :is(.cancel, .confirm) { height: 52px; font-size: 15px; }

.cancel { border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); }

.confirm { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-weight: 700; }

:is(.cancel, .confirm):disabled { opacity: 0.6; cursor: default; }

:is(.cancel, .confirm):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
