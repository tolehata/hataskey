<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: コンカレントに同時投稿したノートを削除するときの確認。
「両方から削除」（最初から選ばれている）・「Hataskeyのみ削除」を選んで削除するか、キャンセルする。
コンカレントの投稿は削除すると元に戻せない。コンカレントにつないでいない端末では、つないでいる端末が次に開いたときに削除される。
-->

<template>
<MkModal ref="modal" preferType="dialog" zPriority="high" @click="finish('cancel')" @closed="emit('closed')" @esc="finish('cancel')">
	<div :class="$style.root" role="alertdialog" aria-modal="true" :aria-labelledby="titleId" data-concrnt-copy-delete-dialog>
		<div :class="$style.icon"><i class="ti ti-alert-triangle" aria-hidden="true"></i></div>
		<header :id="titleId" :class="$style.title">{{ copy.title }}</header>
		<p :class="$style.lead">{{ pending ? copy.leadWaiting : copy.lead }}</p>
		<p v-if="kind === 'deleteAndEdit'" :class="$style.note" data-concrnt-copy-delete-edit-note>{{ copy.editNote }}</p>
		<div :class="$style.choices" role="radiogroup" :aria-labelledby="titleId">
			<label v-for="option in options" :key="option.value" :class="[$style.choice, { [$style.selected]: choice === option.value }]">
				<input v-model="choice" type="radio" name="concrnt-copy-delete" :value="option.value" :class="$style.radio" :data-choice="option.value">
				<span :class="$style.choiceText">
					<span :class="$style.choiceLabel">{{ option.label }}</span>
					<span :class="$style.choiceHint">{{ option.hint }}</span>
				</span>
			</label>
		</div>
		<p v-if="choice === 'both' && !connected && !pending" :class="$style.note" data-concrnt-copy-delete-offline role="status"><i class="ti ti-plug-connected-x" aria-hidden="true"></i> {{ copy.offline }}</p>
		<div :class="$style.buttons">
			<MkButton inline rounded data-concrnt-copy-delete-cancel @click="finish('cancel')">{{ i18n.ts.cancel }}</MkButton>
			<MkButton inline rounded danger data-concrnt-copy-delete-ok @click="finish(choice)">{{ copy.delete }}</MkButton>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, ref, useId, useTemplateRef } from 'vue';
import MkModal from '@/components/MkModal.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
const copy = i18n.ts._hata._concrnt._copyDelete;

const props = defineProps<{
	kind: 'delete' | 'deleteAndEdit';
	/** いまコンカレントにつないでいて、その写しのアカウントと同じ（違えば、つないでいる端末が次に開いたときに削除する）。 */
	connected: boolean;
	/** 写しはまだ無く、同時投稿を待っている（両方から削除は、送信の取り消し）。 */
	pending?: boolean;
}>();

const emit = defineEmits<{
	(ev: 'done', choice: 'both' | 'hataskey' | 'cancel'): void;
	(ev: 'closed'): void;
}>();

const modal = useTemplateRef('modal');
const titleId = useId();
/** 最初に選ばれているのは「両方から削除」。 */
const choice = ref<'both' | 'hataskey'>('both');

const options = computed(() => [
	{ value: 'both' as const, label: copy.both, hint: props.pending ? copy.bothHintWaiting : copy.bothHint },
	{ value: 'hataskey' as const, label: copy.hataskey, hint: props.pending ? copy.hataskeyHintWaiting : copy.hataskeyHint },
]);

function finish(result: 'both' | 'hataskey' | 'cancel') {
	emit('done', result);
	modal.value?.close();
}
</script>

<style lang="scss" module>
.root {
	position: relative;
	margin: auto;
	padding: 28px 32px 24px;
	width: min(440px, calc(100vw - 32px));
	box-sizing: border-box;
	background: var(--MI_THEME-panel);
	border-radius: 16px;
	word-break: auto-phrase;
	line-break: strict;
}

.icon {
	text-align: center;
	font-size: 28px;
	color: var(--MI_THEME-warn);
}

.title {
	margin: 8px 0 0;
	text-align: center;
	font-weight: bold;
	font-size: 1.1em;
	text-wrap: balance;
}

.lead {
	margin: 12px 0 0;
	text-align: center;
	text-wrap: pretty;
}

.note {
	margin: 10px 0 0;
	font-size: 0.9em;
	opacity: 0.8;
	text-wrap: pretty;
}

.choices {
	margin-top: 16px;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.choice {
	display: flex;
	align-items: flex-start;
	gap: 10px;
	padding: 10px 12px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 10px;
	cursor: pointer;

	&.selected {
		border-color: var(--MI_THEME-accent);
	}

	&:has(:focus-visible) {
		outline: 2px solid var(--MI_THEME-accent);
		outline-offset: 2px;
	}
}

.radio {
	margin: 4px 0 0;
	accent-color: var(--MI_THEME-accent);
}

.choiceText {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.choiceLabel {
	font-weight: bold;
}

.choiceHint {
	font-size: 0.85em;
	opacity: 0.75;
	text-wrap: pretty;
}

.buttons {
	margin-top: 18px;
	display: flex;
	gap: 8px;
	justify-content: center;
	flex-wrap: wrap;
}
</style>
