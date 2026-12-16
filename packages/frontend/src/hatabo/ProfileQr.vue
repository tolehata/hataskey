<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<figure :class="$style.card">
	<img :src="image" :alt="i18n.ts._hata._hatask._cardMaker.profileQrCode" width="226" height="226"/>
	<figcaption>@{{ user.username }}@{{ host }}</figcaption>
</figure>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { qrcode } from 'etiket/qr';
import { host, url } from '@@/js/config.js';
import { qrOptions } from '@/utility/qr-code.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ user: { id: string; username: string } }>();
// プロフィール共有画面と同じ公開プロフィールの URL だけをローカルで符号化する。
const image = computed(() => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrcode(url + '/users/' + props.user.id, {
	...qrOptions, margin: 4, size: 600, color: '#13151b', background: '#ffffff',
})));
</script>

<style lang="scss" module>
.card {
	margin: 0;
	display: inline-grid;
	max-width: 100%;
	justify-items: center;
	gap: 6px;
	img { background: white; border-radius: 17px; max-width: 100%; height: auto; }
	figcaption { color: var(--hl-sub); font-size: 13px; overflow-wrap: anywhere; }
}
</style>
