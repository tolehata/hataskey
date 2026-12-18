<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- スマホの画面に届くプッシュ通知と、メールで受け取る種類の数。オフなら通知は薄くなり、止まる -->
<template>
<div :class="$style.root">
	<div :class="$style.phone">
		<span :class="$style.time" aria-hidden="true">12:30</span>
		<div :class="$style.toast" :data-off="!push">
			<img :src="hatakyuAssetUrl('waving')" alt="">
			<span :class="$style.lines"><span></span><span></span></span>
		</div>
	</div>
	<div :class="$style.mail" :data-off="mails === 0">
		<i class="ti ti-mail" aria-hidden="true"></i>
		<b>{{ mails }}</b>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const MAIL_KEYS = ['mailMention', 'mailReply', 'mailQuote', 'mailFollow', 'mailFollowReq', 'mailGroup', 'mailNews'];

const valueOf = useSampleValue();
const push = computed(() => valueOf<boolean>('push'));
const mails = computed(() => MAIL_KEYS.filter(key => valueOf<boolean>(key)).length);
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	gap: 28px;
	zoom: var(--st-zoom, 1);
}

.phone {
	box-sizing: border-box;
	display: grid;
	align-content: start;
	justify-items: center;
	gap: 10px;
	width: 96px;
	height: 158px;
	padding: 12px 8px;
	border: 2px solid var(--hl-line2);
	border-radius: 18px;
	background: var(--hl-panel);
}

.time {
	font-size: 15px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.toast {
	display: flex;
	align-items: center;
	gap: 5px;
	box-sizing: border-box;
	width: 100%;
	height: 30px;
	padding: 0 6px;
	border-radius: 9px;
	background: var(--hl-bg);
	outline: 1.5px solid var(--st-color);
	transition: opacity .2s;

	&[data-off='true'] {
		opacity: .35;
		outline-color: transparent;
	}

	> img {
		flex: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		object-fit: cover;
	}
}

.lines {
	display: grid;
	flex: 1;
	gap: 4px;

	> span {
		height: 4px;
		border-radius: 2px;
		background: var(--hl-line2);

		&:last-child {
			width: 60%;
		}
	}
}

.mail {
	display: grid;
	justify-items: center;
	gap: 4px;
	color: var(--st-color);
	transition: opacity .2s;

	&[data-off='true'] {
		opacity: .35;
		color: var(--hl-muted);
	}

	> i {
		font-size: 44px;
		line-height: 1;
	}

	> b {
		font-size: 15px;
		font-variant-numeric: tabular-nums;
	}
}
</style>
