<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	検索と HATabo の欄。ホームの本文と、ほかのページの板に置く。
	入力中は検索の候補、空の間は渡された物（簡易トグルなど）と HATabo の会話。
	HATabo の会話（HubHataboTalk）は、初めて送ったときに読み込む。開いただけでは同意も履歴も読まない
-->
<template>
<SetSearch ref="searchEl" :inPanel="inPanel" :hatabo="canUse" @select="def => emit('select', def)" @send="send">
	<HubHataboTalk v-if="canUse && started" :request="request" :field="field" @done="done"/>
	<slot/>
</SetSearch>
</template>

<script lang="ts">
import { ref } from 'vue';
import { forgetSent } from './hatabo-visit.js';

/** このページを開いている間に HATabo が受け付けたことがあるか。あれば次に開いた板でも、会話を読み込んで出す */
const talked = ref(false);

/** 試しのために、受け付けたことを忘れる */
export function resetHataboTalk(): void {
	talked.value = false;
	forgetSent();
}
</script>

<script lang="ts" setup>
import { computed, defineAsyncComponent, shallowRef, useTemplateRef } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import type { HataboInput } from '@/hatabo/HataboLog.vue';
import SetSearch from '@/components/settings-hub/SetSearch.vue';
import { $i } from '@/i.js';

const HubHataboTalk = defineAsyncComponent(() => import('./HubHataboTalk.vue'));

defineProps<{
	/** 高さに限りのある板の中 */
	inPanel?: boolean;
}>();

const emit = defineEmits<{
	select: [def: SettingDef];
}>();

const searchEl = useTemplateRef('searchEl');
const canUse = computed(() => $i?.policies.canUseHatabo === true);
const started = ref(talked.value);
/** 会話に渡す依頼。同じ字でも送り直せるよう、毎回新しい物にする */
const request = shallowRef<{ text: string } | null>(null);

/** 会話の「編集」や承認のあとに戻る先。stop は会話の側が持つ */
const field: HataboInput = {
	focus: () => searchEl.value?.focus(),
	stop: () => {},
	fill: message => searchEl.value?.fill(message),
	canLeaveInput: () => searchEl.value?.isEmpty() ?? true,
};

function send(text: string): void {
	if (!canUse.value) return;
	started.value = true;
	request.value = { text };
}

/** 受け付けたら欄を空にする。断られたら（同意の前・送信中など）、打った字は残す */
function done(accepted: boolean): void {
	if (!accepted) return;
	talked.value = true;
	searchEl.value?.clear();
}
</script>
