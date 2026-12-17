<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ふつうのノートと、折りたたまれるノートと、消えるノート。登録した語が無ければ、どれもそのまま出る -->
<template>
<div :class="$style.root">
	<MiniNote person="waving" :name="copy.taro"/>
	<div v-if="muted != null" :class="$style.folded" data-folded><i class="ti ti-fold" aria-hidden="true"></i>{{ muted }}</div>
	<MiniNote v-else person="vacation" :name="copy.jiro"/>
	<div v-if="hidden" :class="$style.hidden" data-hidden-sample><i class="ti ti-eye-off" aria-hidden="true"></i></div>
	<MiniNote v-else person="handingInviteCode" :name="copy.hana"/>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import MiniNote from './MiniNote.vue';
import { useSampleValue } from './use-sample-value.js';
import type { MutedWords } from '@/settings/muted-words.js';
import { i18n } from '@/i18n.js';
import { formatMutedWords } from '@/settings/muted-words.js';

const copy = i18n.ts._hata._settingsHub._sample;
const valueOf = useSampleValue();

/** 折りたたんだノートに出す文。実際のノートと同じ */
const muted = computed(() => {
	const word = formatMutedWords(valueOf<MutedWords>('muteWords')).at(0);
	if (word == null) return null;
	return valueOf<boolean>('showMutedWord') ? i18n.tsx.userSaysSomethingAbout({ name: copy.jiro, word }) : i18n.tsx.userSaysSomething({ name: copy.jiro });
});
const hidden = computed(() => valueOf<MutedWords>('hardMuteWords').length > 0);
</script>

<style lang="scss" module>
.root {
	display: grid;
	align-content: center;
	gap: 9px;
	zoom: var(--st-zoom, 1);
}

.folded,
.hidden {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
	box-sizing: border-box;
	width: 360px;
	height: 40px;
	padding: 0 18px;
	border-radius: 18px;
	color: var(--hl-sub);
	font-size: 12px;
	font-weight: 700;

	> i {
		flex: none;
		color: var(--st-color);
		font-size: 17px;
	}
}

.folded {
	background: color-mix(in oklab, var(--hl-panel) 60%, transparent);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.hidden {
	box-shadow: inset 0 0 0 2px color-mix(in oklab, var(--st-color) 30%, transparent);
}
</style>
