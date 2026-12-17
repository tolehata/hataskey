<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 認証アプリとパスキー。以前の画面と同じ部品の、節の見出しだけを隠す（パネルの見出しと重なるため） -->
<template>
<div :class="$style.root"><X2fa first/></div>
</template>

<script lang="ts" setup>
import X2fa from '@/pages/settings/2fa.vue';
</script>

<style lang="scss" module>
// SearchMarker › FormSection › 見出し・説明・中身
.root > div > div > div {
	&:first-child {
		display: none;
	}

	&:last-child {
		margin-top: 0;
	}
}
</style>
