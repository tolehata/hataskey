<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ほかのサーバーに送信される変更をためている間、下の端に出す帯 -->
<template>
<div :class="$style.root">
	<!-- 読み上げの場所は先に置いておく。帯の中だと、現れたときの件数が読まれないことがある -->
	<span role="status" :class="$style.unseen">{{ shown ? count : '' }}</span>
	<div ref="trayEl" role="region" :aria-label="copy.tray" :class="$style.tray" :data-on="shown" :inert="!shown" data-hub-tray>
		<i :class="[$style.icon, staged.applying.value ? ['ti ti-loader-2', $style.spin] : 'ti ti-world-share']" aria-hidden="true"></i>
		<span :class="$style.count" aria-hidden="true">{{ count }}</span>
		<!-- 押せなくすると焦点が外れるので、disabled にはしない -->
		<button type="button" class="_button" :class="$style.button" :aria-disabled="staged.applying.value" @click="act('discard')">{{ copy.revert }}</button>
		<button type="button" class="_button" :class="[$style.button, $style.apply]" :aria-disabled="staged.applying.value" @click="act('apply')">{{ copy.apply }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef, watch } from 'vue';
import { i18n } from '@/i18n.js';
import { staged } from '@/settings/staged.js';

const emit = defineEmits<{
	discard: [];
	apply: [];
	/** 中に焦点があるまま帯が消える。使う側が焦点を移す */
	blurred: [];
}>();

const copy = i18n.ts._hata._settingsHub._save;
const trayEl = useTemplateRef('trayEl');
const shown = computed(() => staged.size.value > 0);
/** 帯に出す件数。消えていく間は、直前の件数のまま */
const last = ref(staged.size.value);
const count = computed(() => i18n.tsx._hata._settingsHub._save.count({ n: String(last.value) }));

watch(staged.size, size => {
	if (size > 0) last.value = size;
	else if (trayEl.value?.contains(window.document.activeElement)) emit('blurred');
});

function act(name: 'discard' | 'apply'): void {
	if (staged.applying.value) return;
	if (name === 'apply') emit('apply'); else emit('discard');
}
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

// 知らせ（SetToast）より手前。知らせは、帯の後ろから出て、後ろへ消える
.root {
	position: absolute;
	z-index: 21;
	right: 0;
	bottom: 24px;
	left: 0;
	display: grid;
	justify-items: center;
	padding: 0 12px;
	pointer-events: none;
}

.unseen {
	@include hub.unseen;
}

.tray {
	display: flex;
	align-items: center;
	gap: 6px;
	box-sizing: border-box;
	max-width: 100%;
	height: hub.$tray;
	padding: 0 7px 0 20px;
	border-radius: 28px;
	background: var(--hl-text);
	color: var(--hl-bg);
	white-space: nowrap;
	translate: 0 110px;
	visibility: hidden;
	transition: translate .42s hub.$ease, visibility .42s;

	&[data-on="true"] {
		translate: 0;
		visibility: visible;
		pointer-events: auto;
	}
}

.icon {
	flex: none;
	font-size: 20px;
	line-height: 1;
}

.spin {
	animation: spin 1s linear infinite;
}

@keyframes spin {
	to { rotate: 360deg; }
}

.count {
	min-width: 0;
	margin: 0 10px 0 4px;
	overflow: hidden;
	font-size: 13.5px;
	font-weight: 700;
	text-overflow: ellipsis;
}

.button {
	flex: none;
	height: 42px;
	padding: 0 18px;
	border-radius: 21px;
	color: inherit;
	font-size: 13px;
	font-weight: 700;
	transition: opacity .2s;

	&:focus-visible {
		outline: 2.5px solid currentColor;
		outline-offset: -4px;
	}

	&[aria-disabled="true"] {
		opacity: .5;
	}
}

.apply {
	padding: 0 24px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
}

@include hub.phone {
	.root {
		bottom: 20px;
	}
}
</style>
