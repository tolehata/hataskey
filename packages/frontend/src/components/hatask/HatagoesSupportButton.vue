<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<button v-if="visible" type="button" :class="$style.button" :aria-label="miscCopy.supportInfo" :title="miscCopy.supportInfo" :aria-current="current ? 'page' : undefined" @click="emit('open')">
	<HataFeatureIcon feature="support" :size="24" :bare="bare" :mode="bare ? 'theme' : monochrome ? 'mono-dark' : 'color'"/>
</button>
</template>

<script lang="ts" setup>
import { onActivated, onMounted, onUnmounted, ref } from 'vue';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const miscCopy = i18n.ts._hata._hatask._misc;

// bare: 旗鯖fork。HataGoes の新しい見出しのタブの入れ物では、ほかの画面タブと同じく地の無い形をテーマ色で描く。
// current: 支援情報を開いているとき（一時タブを足さず、このボタンを選択中にする）。
defineProps<{ monochrome?: boolean; bare?: boolean; current?: boolean }>();

const emit = defineEmits<{ open: [] }>();
const visible = ref(false);
let request: AbortController | undefined;
let generation = 0;

async function refresh(force = false) {
	if (request && !force) return;
	request?.abort();
	const controller = new AbortController();
	request = controller;
	const current = ++generation;
	try {
		const result = await misskeyApi('hatask/support/show', {}, undefined, controller.signal);
		if (!controller.signal.aborted && current === generation) visible.value = result.navButtonVisible;
	} catch {
		if (!controller.signal.aborted && current === generation) visible.value = false;
	} finally {
		if (current === generation) request = undefined;
	}
}

function onFocus() { void refresh(true); }

onMounted(() => { void refresh(); window.addEventListener('focus', onFocus); });
onActivated(() => { void refresh(true); });
onUnmounted(() => { generation++; request?.abort(); window.removeEventListener('focus', onFocus); });
</script>

<style lang="scss" module>
.button {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 36px;
	height: 36px;
	border: 0;
	border-radius: 10px;
	background: transparent;
	color: inherit;
	cursor: pointer;
}
.button:hover, .button:focus-visible { background: var(--MI_THEME-buttonHoverBg); }
</style>
