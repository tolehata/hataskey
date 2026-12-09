<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="hasRequireRefresh && prefer.s.requireRefreshBehavior === 'quiet'" :class="$style.root" class="_panel _shadow" @click="resetRequireRefresh">
	<div><i class="ti ti-alert-circle"></i> {{ i18n.ts.reloadToApplySetting2 }}</div>
	<div :class="$style.command" class="_buttons">
		<MkButton small primary @click="reload">{{ i18n.ts.reload }}</MkButton>
		<MkButton small>{{ i18n.ts.doNothing }}</MkButton>
	</div>
</div>
<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 切断の板は、置き場（帯・カード）がどこにもない UI のときだけ出す -->
<div v-if="connectionStatus.phase.value === 'down' && connectionHosts.current.value == null" :class="$style.root" class="_panel _shadow" @click="connectionStatus.dismiss()">
	<div><i class="ti ti-alert-triangle"></i> {{ i18n.ts.disconnectedFromServer }}</div>
	<div :class="$style.command" class="_buttons">
		<MkButton small primary @click="reload">{{ i18n.ts.reload }}</MkButton>
		<MkButton small>{{ i18n.ts.doNothing }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useStream } from '@/stream.js';
import { i18n } from '@/i18n.js';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { globalEvents } from '@/events.js';
import { bindConnectionStatus, connectionHosts, connectionStatus } from '@/utility/connection-status.js';

const zIndex = os.claimZIndex('high');

const hasRequireRefresh = ref(false);

function resetRequireRefresh() {
	hasRequireRefresh.value = false;
}

function reload() {
	window.location.reload();
}

// 旗鯖fork(2026-12-09): 接続の状態はアプリに 1 つ（utility/connection-status.ts）。ここはストリームをつなぐだけにする
let unbindStream: (() => void) | null = null;

// 設定を「控えめに表示」以外に変えたら、出している表示はすぐ消す
watch(prefer.r.serverDisconnectedBehavior, value => {
	if (value !== 'quiet') connectionStatus.reset();
});

onUnmounted(() => {
	unbindStream?.();
	unbindStream = null;
});

onMounted(() => {
	if (store.s.realtimeMode) unbindStream = bindConnectionStatus(connectionStatus, useStream());

	globalEvents.on('hasRequireRefresh', (value) => {
		hasRequireRefresh.value = value;
	});
});
</script>

<style lang="scss" module>
.root {
	position: fixed;
	z-index: v-bind(zIndex);
	bottom: calc(var(--MI-minBottomSpacing) + var(--MI-margin));
	right: var(--MI-margin);
	margin: 0;
	padding: 12px;
	font-size: 0.9em;
	max-width: 320px;
}

.command {
	margin-top: 8px;
}
</style>
