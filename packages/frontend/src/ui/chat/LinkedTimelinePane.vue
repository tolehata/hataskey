<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section :class="[$style.scroll, '_scrollContainer']" tabindex="0" :aria-label="title">
	<div :class="$style.body">
		<ConcrntTimeline v-if="source === 'ctl' && enabled" ref="concrnt" embedded hataskeyUi/>
		<MkExternalTimeline
			v-else-if="source !== 'ctl' && account"
			ref="external"
			:key="accountRevision"
			:src="source"
			:host="account.host"
			:token="account.token"
			hataskeyUi
			simpleUi
			sound
		/>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import type { LinkedTimeline } from './layout-model.js';
import { linkedTimelineEnabled } from './linked-timelines.js';
import { getExternalAccount } from '@/utility/external-api.js';
import { interceptConcrntPostRequest } from '@/utility/concrnt/post-interceptor.js';
import * as os from '@/os.js';

const MkExternalTimeline = defineAsyncComponent(() => import('@/components/MkExternalTimeline.vue'));
const ConcrntTimeline = defineAsyncComponent(() => import('@/components/concrnt/ConcrntTimeline.vue'));
const props = defineProps<{ source: LinkedTimeline; title: string }>();
const external = useTemplateRef('external');
const concrnt = useTemplateRef('concrnt');
const enabled = computed(() => linkedTimelineEnabled(props.source));
const account = computed(() => props.source !== 'ctl' && enabled.value ? getExternalAccount() : null);

// 接続を切り替えたら以前の投稿と購読を破棄する。キーや保存レイアウトに認証情報を入れない。
const accountRevision = ref(0);
watch([() => account.value?.host, () => account.value?.userId, () => account.value?.token], () => accountRevision.value++);

let pendingCompose = false;

async function compose(): Promise<void> {
	if (account.value) {
		await os.postDirect({ initialUseExternalAccount: true });
	} else if (props.source === 'ctl' && enabled.value) {
		if (concrnt.value) await concrnt.value.focusComposer();
		else pendingCompose = true;
	}
}

// CTL の読み込み中に押した投稿も、その画面が開いている間だけ受け付ける。
watch(concrnt, pane => {
	if (!pane || !pendingCompose) return;
	pendingCompose = false;
	if (enabled.value) void pane.focusComposer();
});

let release: (() => void) | undefined;
onMounted(() => {
	release = os.registerPostFormInterceptor(request => {
		if (!enabled.value) return false;
		if (props.source === 'ctl') return interceptConcrntPostRequest(request, compose);
		if (Object.keys(request).length || !account.value) return false;
		void compose();
		return true;
	});
});
onBeforeUnmount(() => release?.());

defineExpose({
	compose,
	refresh: () => props.source === 'ctl' ? concrnt.value?.reloadTimeline() : external.value?.reloadTimeline(),
});
</script>

<style module lang="scss">
.scroll {
	flex: 1;
	min-height: 0;
	overflow: hidden auto;
	overscroll-behavior: contain;
}
.body {
	box-sizing: border-box;
	max-width: 790px;
	margin-inline: auto;
	padding: 12px clamp(8px, 3%, 24px) max(16px, env(safe-area-inset-bottom));
	@media (max-width: 879px) { overflow-x: clip; }
}
</style>
