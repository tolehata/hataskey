<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 設定ファイルに入っていたスクリプトの中身を見せ、残すかどうかを選んでもらう窓。見た目は MkUrlWarningDialog に合わせる -->
<template>
<MkModal ref="modal" :preferType="'dialog'" :zPriority="'high'" @click="finish('cancel')" @esc="finish('cancel')" @closed="emit('closed')">
	<div :class="$style.root" class="_gaps" role="alertdialog" aria-modal="true" :aria-labelledby="titleId" :aria-describedby="descriptionId">
		<div :class="$style.header">
			<i class="ti ti-alert-triangle" :class="$style.icon" aria-hidden="true"></i>
			<div :id="titleId" :class="$style.title">{{ copy.scriptWarningTitle }}</div>
		</div>
		<div :id="descriptionId" :class="$style.description">{{ copy.scriptWarningDescription }}</div>
		<div :class="$style.scripts" class="_gaps_s" role="region" tabindex="0" :aria-label="copy.scriptWarningList">
			<div v-for="(item, index) in scripts" :key="index">
				<div :class="$style.scriptHeader">
					<b>{{ getHataSideWidgetDisplayLabel(item.kind) }}</b>
					<bdi v-if="item.label !== getHataSideWidgetDisplayLabel(item.kind)">{{ item.label }}</bdi>
				</div>
				<pre :class="$style.script" class="_monospace _selectable" data-script-content>{{ item.script }}</pre>
			</div>
		</div>
		<MkSwitch v-model="trusted">{{ copy.scriptWarningTrust }}</MkSwitch>
		<div :class="$style.buttons">
			<MkButton inline rounded data-choice="cancel" @click="finish('cancel')">{{ i18n.ts.cancel }}</MkButton>
			<MkButton inline rounded danger data-choice="include" :disabled="!trusted" @click="finish('include')">{{ copy.importWithScripts }}</MkButton>
			<MkButton inline rounded primary data-choice="exclude" @click="finish('exclude')">{{ copy.importWithoutScripts }}</MkButton>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { ref, useId, useTemplateRef } from 'vue';
import type { HataSideStudioScript } from '@/utility/hata-side-studio-scripts.js';
import MkModal from '@/components/MkModal.vue';
import MkButton from '@/components/MkButton.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { getHataSideWidgetDisplayLabel } from '@/utility/hata-side-studio-widgets.js';
import { i18n } from '@/i18n.js';

defineProps<{ scripts: HataSideStudioScript[] }>();

const emit = defineEmits<{
	(ev: 'done', choice: 'include' | 'exclude' | 'cancel'): void;
	(ev: 'closed'): void;
}>();

const copy = i18n.ts._hata._settingsTransfer._window;
const modal = useTemplateRef('modal');
const titleId = useId();
const descriptionId = useId();
const trusted = ref(false);

function finish(choice: 'include' | 'exclude' | 'cancel'): void {
	// 同意の切り替えを入れていないのに「スクリプトも読み込む」にはしない
	if (choice === 'include' && !trusted.value) return;
	emit('done', choice);
	modal.value?.close();
}
</script>

<style lang="scss" module>
.root {
	position: relative;
	margin: auto;
	padding: 32px;
	width: 100%;
	min-width: 320px;
	max-width: 560px;
	box-sizing: border-box;
	background: var(--MI_THEME-panel);
	border-radius: 16px;
	word-break: auto-phrase;
	line-break: strict;
}

.header {
	display: flex;
	align-items: center;
	gap: 0.75em;
}

.icon {
	font-size: 18px;
	color: var(--MI_THEME-warn);
}

.title {
	font-weight: bold;
	font-size: 1.1em;
	text-wrap: balance;
}

.description {
	white-space: pre-wrap;
	text-wrap: pretty;
}

.scripts {
	max-height: min(40vh, 320px);
	overflow: auto;
	padding: 12px 14px;
	border-radius: 8px;
	border: 1px solid var(--MI_THEME-divider);
}

.scriptHeader {
	display: flex;
	flex-wrap: wrap;
	gap: 0 8px;
	margin-bottom: 4px;
	font-size: 0.9em;
}

/* 横へ長い行に隠れた内容も見えるよう、折り返して全部出す */
.script {
	margin: 0;
	font-size: 0.85em;
	white-space: pre-wrap;
	word-break: normal;
	overflow-wrap: anywhere;
}

.buttons {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	justify-content: right;
}
</style>
