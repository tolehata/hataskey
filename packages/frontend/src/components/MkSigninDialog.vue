<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal
	ref="modal"
	:preferType="'dialog'"
	@closed="emit('closed')"
>
	<!-- 旗鯖fork: コンカレントの QR・未連携と、未連携から続けるログインだけ、高さの上限を上げる -->
	<div :class="[$style.root, { [$style.sizeTall]: size === 'tall', [$style.sizeLink]: size === 'link' }]" :data-signin-size="size">
		<div :class="$style.header">
			<div :class="$style.headerText"><i class="ti ti-login-2"></i> {{ i18n.ts.login }}</div>
			<button :class="$style.closeButton" class="_button" @click="onClose"><i class="ti ti-x"></i></button>
		</div>
		<div :class="$style.content">
			<MkSignin ref="signin" :autoSet="autoSet" :message="message" :openOnRemote="openOnRemote" :initialUsername="initialUsername" :concrntMode="concrntMode" @login="onLogin" @signupOpened="onSignupOpened" @signupToAdd="onSignupToAdd" @sizeChange="size = $event"/>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import * as Misskey from 'cherrypick-js';
import { ref, useTemplateRef } from 'vue';
import type { OpenOnRemoteOptions } from '@/utility/please-login.js';
import type { SigninSize } from '@/components/MkSignin.vue';
import type { HandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import MkSignin from '@/components/MkSignin.vue';
import MkModal from '@/components/MkModal.vue';
import { i18n } from '@/i18n.js';

withDefaults(defineProps<{
	autoSet?: boolean;
	message?: string,
	openOnRemote?: OpenOnRemoteOptions,
	initialUsername?: string;
	// 旗鯖fork: アプリから別のタブに戻ったとき、ログインするアカウントを切り替えるか、加えるだけか
	concrntMode?: 'switch' | 'add';
}>(), {
	autoSet: false,
	message: '',
	openOnRemote: undefined,
	initialUsername: undefined,
	concrntMode: 'switch',
});

const emit = defineEmits<{
	(ev: 'done', v: Misskey.entities.SigninFlowResponse & { finished: true }): void;
	(ev: 'closed'): void;
	(ev: 'cancelled'): void;
	// 旗鯖fork: 「アカウントを追加」で、未連携の画面から登録へ進んだ（concrntMode が add のときだけ）
	(ev: 'signupToAdd', concrnt: HandedProof | undefined): void;
}>();

const modal = useTemplateRef('modal');
// 旗鯖fork: 窓の高さと、閉じたときにコンカレントの承認待ちを止めるための参照
const signin = useTemplateRef('signin');
const size = ref<SigninSize>('default');

// 旗鯖fork: 未連携の画面から登録の窓を開いた。やめたわけではないので cancelled は出さない（出すと元のページへ移る所がある）
function onSignupOpened() {
	if (modal.value) modal.value.close();
}

function onSignupToAdd(concrnt: HandedProof | undefined) {
	emit('signupToAdd', concrnt);
	if (modal.value) modal.value.close();
}

function onClose() {
	signin.value?.cancelConcrnt();
	emit('cancelled');
	if (modal.value) modal.value.close();
}

function onLogin(res: Misskey.entities.SigninFlowResponse & { finished: true }) {
	emit('done', res);
	if (modal.value) modal.value.close();
}
</script>

<style lang="scss" module>
.root {
	overflow: auto;
	margin: auto;
	position: relative;
	width: 100%;
	max-width: 400px;
	height: 100%;
	max-height: 450px;
	box-sizing: border-box;
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
}

.sizeTall {
	height: auto;
	max-height: min(560px, 100%);
}

.sizeLink {
	height: auto;
	max-height: min(620px, 100%);
}

.header {
	position: sticky;
	top: 0;
	left: 0;
	width: 100%;
	height: 50px;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	font-weight: bold;
	backdrop-filter: var(--MI-blur, blur(15px));
	background: color(from var(--MI_THEME-bg) srgb r g b / 0.5);
	z-index: 1;
}

.headerText {
	padding: 0 20px;
	box-sizing: border-box;
}

.closeButton {
	margin-left: auto;
	padding: 16px;
	font-size: 16px;
	line-height: 16px;
}

.content {
	padding: 32px;
	box-sizing: border-box;
}
</style>
